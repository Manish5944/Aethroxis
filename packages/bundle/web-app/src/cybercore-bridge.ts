/**
 * CyberCore native runtime bridge for Aethroxis (`@deepseek-ai/dsh-web-app`).
 *
 * Keeps CyberCore in its separate repository (`CYBERCORE_HOME`, defaulting to
 * `F:\Aethroxis Lab\CyberCore`) while allowing the Aethroxis Host (Web + Desktop)
 * to start, inspect, proxy, and mount/unmount CyberCore's MCP tools and system
 * prompt instructions live on `ctx.tools` / `ctx.systemPrompt` via the user's
 * Account Menu ON/OFF switch.
 *
 * @module @deepseek-ai/dsh-web-app/cybercore-bridge
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import { scrubbedParentEnv } from '@deepseek-ai/dsh-subprocess'
import type { } from '@deepseek-ai/dsh-system-prompt'
import {
  type CyberCoreNativeEnforcementContext,
  type ToolDefinition,
  type PreToolDecision,
  type PostToolDecision,
  checkCyberCoreGuard,
  evaluateCyberCorePostExecute,
  evaluateCyberCorePreExecute,
  readCyberCoreBridgeToken,
  setCyberCoreRuntimeState,
} from '@deepseek-ai/dsh-tools'
import type { JsonValue } from '@deepseek-ai/dsh-util-values'

const DEFAULT_API_URL = 'http://127.0.0.1:8000'
const STATE_DIR = join(homedir(), '.dsh')
const STATE_FILE = join(STATE_DIR, 'cybercore-bridge.json')
const PROMPT_SECTION_NAME = 'cybercore:autonomous-platform'
const PROMPT_SECTION_ORDER = 3150
const REQUEST_BODY_LIMIT = 1_048_576
const MCP_CALL_TIMEOUT_MS = 120_000

const ALLOWED_CORS_ORIGIN = /^(?:dsh-app:\/\/app|https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?)$/

/** Persistent bridge configuration stored under `~/.dsh/cybercore-bridge.json`. */
interface PersistedBridgeState {
  enabled: boolean
}

/** Live CyberCore runtime status exposed to Aethroxis Web & Desktop UI. */
export interface CyberCoreBridgeStatus {
  enabled: boolean
  home: string | null
  apiUrl: string
  backendHealthy: boolean
  managedBackend: boolean
  mcpConnected: boolean
  registeredTools: string[]
  lastError: string | null
  dashboard?: Record<string, unknown>
}

interface McpToolDescriptor {
  name: string
  description?: string
  inputSchema?: Record<string, unknown>
}

interface PendingRpc {
  resolve: (value: Record<string, unknown>) => void
  reject: (reason: Error) => void
  timer: ReturnType<typeof setTimeout>
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function toJsonValue(value: unknown): JsonValue {
  if (
    value === null
    || typeof value === 'string'
    || typeof value === 'boolean'
  ) {
    return value
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) && !Object.is(value, -0) ? value : 0
  }
  if (Array.isArray(value)) {
    return value.map(item => toJsonValue(item))
  }
  if (isPlainObject(value)) {
    const out: { [key: string]: JsonValue } = {}
    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined) out[key] = toJsonValue(item)
    }
    return out
  }
  if (typeof value === 'symbol' || typeof value === 'bigint' || typeof value === 'function') {
    return String(value)
  }
  try {
    return JSON.stringify(value)
  } catch {
    return '[unserializable]'
  }
}

/**
 * Normalize an external MCP JSON Schema node to the strict subset accepted by
 * `@deepseek-ai/dsh-tools`'s `assertSupportedJsonSchema`.
 */
function sanitizeJsonSchema(raw: unknown): Record<string, unknown> {
  if (!isPlainObject(raw)) {
    return { type: 'object', properties: {}, additionalProperties: true }
  }
  const out: Record<string, unknown> = {}
  if (typeof raw.description === 'string') out.description = raw.description
  if (typeof raw.title === 'string') out.title = raw.title

  const validTypes = ['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'] as const
  const rawType = raw.type
  if (typeof rawType === 'string') {
    const matched = validTypes.find(candidate => candidate === rawType)
    if (matched !== undefined) out.type = matched
  }

  if (out.type === 'object' || isPlainObject(raw.properties)) {
    out.type = 'object'
    const props: Record<string, Record<string, unknown>> = {}
    if (isPlainObject(raw.properties)) {
      for (const [propName, propSchema] of Object.entries(raw.properties)) {
        props[propName] = sanitizeJsonSchema(propSchema)
      }
    }
    out.properties = props
    if (Array.isArray(raw.required)) {
      const req = raw.required.filter((entry): entry is string => typeof entry === 'string' && Object.hasOwn(props, entry))
      if (req.length > 0) out.required = req
    }
    if (typeof raw.additionalProperties === 'boolean') {
      out.additionalProperties = raw.additionalProperties
    }
    return out
  }

  if (out.type === 'array') {
    if (isPlainObject(raw.items)) {
      out.items = sanitizeJsonSchema(raw.items)
    }
    return out
  }

  if (Array.isArray(raw.enum) && out.type !== undefined) {
    const filtered = raw.enum.filter(
      (entry): entry is string | number | boolean | null =>
        entry === null || typeof entry === 'string' || typeof entry === 'number' || typeof entry === 'boolean',
    )
    if (filtered.length > 0) out.enum = filtered
  }
  return out
}

function resolveCyberCoreHome(): string | null {
  const configured = process.env.CYBERCORE_HOME?.trim()
  const candidates = [
    ...(configured ? [configured] : []),
    'F:\\Aethroxis Lab\\CyberCore',
    resolve(process.cwd(), 'CyberCore'),
    resolve(process.cwd(), '..', 'CyberCore'),
    join(homedir(), 'CyberCore'),
  ]
  for (const candidate of candidates) {
    if (existsSync(join(candidate, 'backend', 'mcp_server.py'))) {
      return candidate
    }
  }
  return null
}

function resolvePythonBin(cybercoreHome: string): string {
  const configured = process.env.CYBERCORE_PYTHON?.trim()
  if (configured) return configured
  const winVenv = join(cybercoreHome, '.venv', 'Scripts', 'python.exe')
  if (existsSync(winVenv)) return winVenv
  const posixVenv = join(cybercoreHome, '.venv', 'bin', 'python')
  if (existsSync(posixVenv)) return posixVenv
  return 'python'
}

function readPersistedState(): boolean {
  try {
    if (!existsSync(STATE_FILE)) return false
    const parsed: unknown = JSON.parse(readFileSync(STATE_FILE, 'utf8'))
    return isPlainObject(parsed) && parsed.enabled === true
  } catch {
    return false
  }
}

function writePersistedState(enabled: boolean): void {
  try {
    mkdirSync(STATE_DIR, { recursive: true })
    const payload: PersistedBridgeState = { enabled }
    writeFileSync(STATE_FILE, JSON.stringify(payload, null, 2), 'utf8')
  } catch {
    // Non-fatal if home config directory is read-only.
  }
}

function killProcessTree(proc: ChildProcess | null): void {
  if (!proc || proc.pid === undefined || proc.killed) return
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
        stdio: 'ignore',
        windowsHide: true,
      })
    } else {
      proc.kill('SIGTERM')
    }
  } catch {
    // Best-effort cleanup.
  }
}

/** Minimal newline-delimited JSON-RPC 2.0 client over CyberCore's stdio MCP server. */
class CyberCoreMcpClient {
  private proc: ChildProcess | null = null
  private nextId = 1
  private buffer = ''
  private readonly pending = new Map<number, PendingRpc>()
  private readonly stderrTail: string[] = []
  connected = false

  constructor(
    private readonly pythonBin: string,
    private readonly cybercoreHome: string,
    private readonly apiUrl: string,
    private readonly onDisconnect: (reason: string) => void,
  ) { }

  async start(): Promise<McpToolDescriptor[]> {
    const child = spawn(this.pythonBin, ['-m', 'backend.mcp_server'], {
      cwd: this.cybercoreHome,
      env: {
        ...scrubbedParentEnv(),
        CYBERCORE_API_URL: this.apiUrl,
        PYTHONPATH: this.cybercoreHome,
        PYTHONUNBUFFERED: '1',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    })
    this.proc = child

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      this.handleStdoutChunk(chunk)
    })

    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => {
      for (const line of chunk.split(/\r?\n/)) {
        const trimmed = line.trim()
        if (!trimmed) continue
        this.stderrTail.push(trimmed)
        if (this.stderrTail.length > 15) this.stderrTail.shift()
      }
    })

    child.on('exit', (code, signal) => {
      this.connected = false
      const detail = this.stderrTail.slice(-3).join(' | ')
      const msg = `CyberCore MCP exited (code=${String(code)}, signal=${String(signal)})${detail ? `: ${detail}` : ''}`
      for (const entry of this.pending.values()) {
        clearTimeout(entry.timer)
        entry.reject(new Error(msg))
      }
      this.pending.clear()
      if (this.proc === child) {
        this.proc = null
        this.onDisconnect(msg)
      }
    })

    child.on('error', (err) => {
      this.connected = false
      const msg = `CyberCore MCP spawn failed: ${err.message}`
      for (const entry of this.pending.values()) {
        clearTimeout(entry.timer)
        entry.reject(new Error(msg))
      }
      this.pending.clear()
      this.onDisconnect(msg)
    })

    await this.request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'aethroxis-web-app', version: '1.0.0' },
    })
    this.notify('notifications/initialized', {})
    const listed = await this.request('tools/list', {})
    this.connected = true
    const toolsRaw = listed.tools
    if (!Array.isArray(toolsRaw)) return []
    const descriptors: McpToolDescriptor[] = []
    for (const item of toolsRaw) {
      if (!isPlainObject(item) || typeof item.name !== 'string') continue
      const desc: McpToolDescriptor = { name: item.name }
      if (typeof item.description === 'string') desc.description = item.description
      if (isPlainObject(item.inputSchema)) desc.inputSchema = item.inputSchema
      descriptors.push(desc)
    }
    return descriptors
  }

  async callTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<{ text: string; isError: boolean }> {
    const result = await this.request('tools/call', { name, arguments: args }, MCP_CALL_TIMEOUT_MS, signal)
    const isError = result.isError === true
    const blocks = Array.isArray(result.content) ? result.content : []
    const texts: string[] = []
    for (const block of blocks) {
      if (isPlainObject(block) && typeof block.text === 'string') {
        texts.push(block.text)
      } else {
        texts.push(JSON.stringify(block))
      }
    }
    const text = texts.length > 0 ? texts.join('\n') : JSON.stringify(result)
    return { text, isError }
  }

  stop(): void {
    this.connected = false
    const proc = this.proc
    this.proc = null
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer)
      entry.reject(new Error('CyberCore MCP client stopped'))
    }
    this.pending.clear()
    try {
      proc?.stdin?.end()
    } catch {
      // Ignore closed stream.
    }
    killProcessTree(proc)
  }

  private handleStdoutChunk(chunk: string): void {
    this.buffer += chunk
    for (; ;) {
      const nl = this.buffer.indexOf('\n')
      if (nl === -1) break
      const line = this.buffer.slice(0, nl).trim()
      this.buffer = this.buffer.slice(nl + 1)
      if (!line) continue
      let parsed: unknown
      try {
        parsed = JSON.parse(line)
      } catch {
        continue
      }
      if (!isPlainObject(parsed) || typeof parsed.id !== 'number') continue
      const pending = this.pending.get(parsed.id)
      if (!pending) continue
      this.pending.delete(parsed.id)
      clearTimeout(pending.timer)
      if (isPlainObject(parsed.error)) {
        const msg = typeof parsed.error.message === 'string' ? parsed.error.message : 'MCP RPC error'
        pending.reject(new Error(msg))
        continue
      }
      pending.resolve(isPlainObject(parsed.result) ? parsed.result : {})
    }
  }

  private notify(method: string, params: Record<string, unknown>): void {
    if (!this.proc?.stdin || this.proc.stdin.destroyed) return
    this.proc.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`)
  }

  private request(
    method: string,
    params: Record<string, unknown>,
    timeoutMs = 20_000,
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    const stdin = this.proc?.stdin
    if (!stdin || stdin.destroyed) {
      return Promise.reject(new Error('CyberCore MCP stdio transport is not running'))
    }
    if (signal?.aborted) {
      return Promise.reject(new Error('CyberCore tool call aborted'))
    }
    const id = this.nextId++
    return new Promise<Record<string, unknown>>((resolvePromise, rejectPromise) => {
      const onAbort = (): void => {
        const item = this.pending.get(id)
        if (!item) return
        this.pending.delete(id)
        clearTimeout(item.timer)
        rejectPromise(new Error('CyberCore tool call aborted'))
      }
      const timer = setTimeout(() => {
        this.pending.delete(id)
        signal?.removeEventListener('abort', onAbort)
        rejectPromise(new Error(`CyberCore MCP request "${method}" timed out after ${String(timeoutMs)}ms`))
      }, timeoutMs)
      signal?.addEventListener('abort', onAbort, { once: true })
      this.pending.set(id, {
        resolve: (value) => {
          signal?.removeEventListener('abort', onAbort)
          resolvePromise(value)
        },
        reject: (err) => {
          signal?.removeEventListener('abort', onAbort)
          rejectPromise(err)
        },
        timer,
      })
      stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`)
    })
  }
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 4000,
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const controller = new AbortController()
  const timer = setTimeout(() => { controller.abort() }, timeoutMs)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    const text = await response.text()
    let data: unknown = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = { raw: text }
    }
    return { ok: response.ok, status: response.status, data }
  } finally {
    clearTimeout(timer)
  }
}

function parseApiPort(apiUrl: string): string {
  try {
    const parsed = new URL(apiUrl)
    return parsed.port || '8000'
  } catch {
    return '8000'
  }
}

function applyCorsHeaders(req: IncomingMessage, res: ServerResponse): void {
  const origin = req.headers.origin
  if (typeof origin === 'string' && ALLOWED_CORS_ORIGIN.test(origin)) {
    res.setHeader('access-control-allow-origin', origin)
    res.setHeader('vary', 'origin')
  }
  res.setHeader('access-control-allow-methods', 'GET, POST, DELETE, OPTIONS')
  res.setHeader('access-control-allow-headers', 'content-type, authorization')
}

function sendJson(req: IncomingMessage, res: ServerResponse, status: number, payload: unknown): void {
  applyCorsHeaders(req, res)
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(payload))
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Uint8Array[] = []
  let total = 0
  for await (const chunk of req as AsyncIterable<Uint8Array | string>) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk
    total += buf.byteLength
    if (total > REQUEST_BODY_LIMIT) {
      throw new Error('Request payload exceeds 1 MiB limit')
    }
    chunks.push(buf)
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim()
  if (!raw) return {}
  const parsed: unknown = JSON.parse(raw)
  return isPlainObject(parsed) ? parsed : {}
}

export type { CyberCoreNativeEnforcementContext }

/**
 * Mandatory pre-dispatch CyberCore enforcement gate evaluated across Aethroxis
 * native filesystem, bash/PowerShell, dependency install, browser/computer,
 * PTC `run_code`, worktree, jobs/schedule, and build/deployment tools.
 */
export async function evaluateNativeToolPreExecute(
  toolName: string,
  args: unknown,
  policyCtx: CyberCoreNativeEnforcementContext,
): Promise<PreToolDecision> {
  return evaluateCyberCorePreExecute(toolName, args, {
    ...policyCtx,
    authToken: policyCtx.authToken ?? readCyberCoreBridgeToken(),
    fetchJson: policyCtx.fetchJson ?? fetchJsonWithTimeout,
  })
}

/**
 * Mandatory post-dispatch check scrubbing/blocking accidental secret leakage in
 * tool outputs when CyberCore is active.
 */
export function evaluateNativeToolPostExecute(
  toolName: string,
  resultText: string,
  enabled: boolean,
): PostToolDecision {
  return evaluateCyberCorePostExecute(toolName, resultText, enabled)
}

/**
 * Mount the CyberCore host runtime bridge into Aethroxis (`web-app`).
 * Registers `/api/cybercore/status`, `/api/cybercore/toggle`, and `/api/cybercore/proxy`
 * on `ctx.webServer`, and dynamically registers/disposes CyberCore's MCP tools
 * and safety prompt section whenever CyberCore is toggled ON or OFF.
 */
export function installCyberCoreBridge(ctx: Context): void {
  const apiUrl = process.env.CYBERCORE_API_URL?.trim() || DEFAULT_API_URL
  let cybercoreHome = resolveCyberCoreHome()
  let enabled = readPersistedState()
  let backendProc: ChildProcess | null = null
  let managedBackend = false
  let mcpClient: CyberCoreMcpClient | null = null
  let mcpDescriptors: McpToolDescriptor[] = []
  let lastError: string | null = null
  let transitionChain: Promise<void> = Promise.resolve()

  const isEnabled = (): boolean => enabled
  const hasBackendProc = (): boolean => backendProc !== null
  const currentLastError = (): string | null => lastError

  let toolsCtx: Context | null = null
  let toolDisposers: (() => void)[] = []
  let registeredToolNames: string[] = []

  let promptCtx: Context | null = null
  let promptDisposer: (() => void) | null = null

  const clearRegisteredTools = (): void => {
    for (const dispose of toolDisposers) {
      try { dispose() } catch { /* already disposed */ }
    }
    toolDisposers = []
    registeredToolNames = []
  }

  const clearPromptSection = (): void => {
    if (promptDisposer) {
      try { promptDisposer() } catch { /* already disposed */ }
      promptDisposer = null
    }
  }

  const syncPromptRegistration = (): void => {
    clearPromptSection()
    if (!enabled || !promptCtx) return
    promptDisposer = promptCtx.systemPrompt.section({
      name: PROMPT_SECTION_NAME,
      order: PROMPT_SECTION_ORDER,
      text: [
        '## CyberCore Autonomous Cybersecurity & Virtual Computer Platform (ACTIVE)',
        'CyberCore mode is currently ON and merged into this Aethroxis session.',
        `All CyberCore defensive, offensive, and isolated Virtual Computer tools are available under \`mcp__cybercore__*\` (API backend: ${apiUrl}).`,
        '- Virtual Linux Computer: execute isolated commands with `mcp__cybercore__cybercore_vm_exec` and manipulate sandbox files with `mcp__cybercore__cybercore_vm_files`.',
        '- Isolated Browser, Vault & Trust Check: drive headless Chromium (`mcp__cybercore__cybercore_browser_action`), read/store AES-256-GCM credentials & TOTP (`mcp__cybercore__cybercore_vault`), use Telegram/WhatsApp/Gmail/Slack (`mcp__cybercore__cybercore_channels_apps`), and check high-impact commitments via `mcp__cybercore__cybercore_trust_check`.',
        '- Only scan, assess, inspect, or test explicitly authorized targets in scope (`mcp__cybercore__cybercore_scope_validate`).',
        '- Prefer `mcp__cybercore__cybercore_unified_assess` or `mcp__cybercore__cybercore_scan` before proposing remediations; cite exact findings.',
        '- Respect HITL approvals and `mcp__cybercore__cybercore_emergency_stop` immediately when triggered.',
      ].join('\n'),
    })
  }

  const syncToolsRegistration = (): void => {
    clearRegisteredTools()
    if (!enabled || !toolsCtx || !mcpClient || mcpDescriptors.length === 0) return

    const activeClient = mcpClient
    const activeCtx = toolsCtx
    const nextDisposers: (() => void)[] = []
    const nextNames: string[] = []

    try {
      for (const descriptor of mcpDescriptors) {
        const publicName = `mcp__cybercore__${descriptor.name.replace(/[^A-Za-z0-9_-]/g, '_')}`.slice(0, 64)
        const definition: ToolDefinition = {
          name: publicName,
          description: `[CyberCore] ${descriptor.description ?? descriptor.name}`,
          parameters: sanitizeJsonSchema(descriptor.inputSchema),
          timeoutMs: MCP_CALL_TIMEOUT_MS,
          output: {
            schema: {
              type: 'object',
              properties: {
                content: { type: 'array', items: {} },
              },
              required: ['content'],
              additionalProperties: false,
            },
            render(_args: unknown, value: JsonValue): ContentBlock[] {
              if (isPlainObject(value) && Array.isArray(value.content)) {
                const lines = value.content.map(entry => (typeof entry === 'string' ? entry : JSON.stringify(entry)))
                return [{ type: 'text', text: lines.join('\n') }]
              }
              return [{ type: 'text', text: JSON.stringify(value) }]
            },
          },
          async execute(args: unknown, exec): Promise<JsonValue> {
            const argsObj = isPlainObject(args) ? args : {}
            const outcome = await activeClient.callTool(descriptor.name, argsObj, exec.signal)
            if (outcome.isError) {
              throw new Error(outcome.text)
            }
            return toJsonValue({ content: [outcome.text] })
          },
        }
        nextDisposers.push(activeCtx.tools.register(definition))
        nextNames.push(publicName)
      }
      toolDisposers = nextDisposers
      registeredToolNames = nextNames
    } catch (err) {
      for (const dispose of nextDisposers) {
        try { dispose() } catch { /* ignore */ }
      }
      lastError = err instanceof Error ? err.message : String(err)
      ctx.logger.warn(`cybercore-bridge: failed registering MCP tools: ${lastError}`)
    }
  }

  const checkBackendHealth = async (): Promise<boolean> => {
    try {
      const res = await fetchJsonWithTimeout(`${apiUrl}/api/health`, { method: 'GET' }, 1500)
      return res.ok
    } catch {
      return false
    }
  }

  const ensureBackendRunning = async (home: string): Promise<boolean> => {
    if (await checkBackendHealth()) {
      managedBackend = backendProc !== null
      return true
    }
    const pythonBin = resolvePythonBin(home)
    const port = parseApiPort(apiUrl)
    const proc = spawn(pythonBin, ['-m', 'uvicorn', 'backend.api.main:app', '--host', '127.0.0.1', '--port', port], {
      cwd: home,
      env: {
        ...scrubbedParentEnv(),
        PYTHONPATH: home,
        PYTHONUNBUFFERED: '1',
      },
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
    })
    backendProc = proc
    managedBackend = true

    const errTail: string[] = []
    proc.stderr.setEncoding('utf8')
    proc.stderr.on('data', (chunk: string) => {
      for (const line of chunk.split(/\r?\n/)) {
        const trimmed = line.trim()
        if (trimmed) {
          errTail.push(trimmed)
          if (errTail.length > 10) errTail.shift()
        }
      }
    })
    proc.on('exit', () => {
      if (backendProc === proc) {
        backendProc = null
        managedBackend = false
      }
    })
    proc.on('error', (err) => {
      lastError = `Failed to launch CyberCore backend: ${err.message}`
      if (backendProc === proc) {
        backendProc = null
        managedBackend = false
      }
    })

    for (let attempt = 0; attempt < 60; attempt++) {
      if (!isEnabled()) return false
      if (!hasBackendProc()) break
      if (await checkBackendHealth()) {
        lastError = null
        return true
      }
      await new Promise(resolveWait => setTimeout(resolveWait, 500))
    }
    const healthyNow = await checkBackendHealth()
    if (healthyNow) {
      lastError = null
      return true
    }
    if (errTail.length > 0) {
      lastError = `CyberCore backend did not become healthy: ${errTail.slice(-2).join(' | ')}`
    }
    return false
  }

  const deactivateRuntime = (): void => {
    clearRegisteredTools()
    clearPromptSection()
    mcpDescriptors = []
    if (mcpClient) {
      mcpClient.stop()
      mcpClient = null
    }
    if (backendProc) {
      killProcessTree(backendProc)
      backendProc = null
      managedBackend = false
    }
  }

  const activateRuntime = async (): Promise<void> => {
    cybercoreHome = resolveCyberCoreHome()
    if (!cybercoreHome) {
      lastError = 'CyberCore repository not found. Set CYBERCORE_HOME to your local CyberCore folder.'
      return
    }
    lastError = null
    const healthy = await ensureBackendRunning(cybercoreHome)
    if (!isEnabled()) {
      deactivateRuntime()
      return
    }
    if (!healthy) {
      lastError = currentLastError() ?? `CyberCore backend unreachable at ${apiUrl}`
    }

    const pythonBin = resolvePythonBin(cybercoreHome)
    const client = new CyberCoreMcpClient(pythonBin, cybercoreHome, apiUrl, (reason) => {
      if (mcpClient === client) {
        lastError = reason
        clearRegisteredTools()
      }
    })
    mcpClient = client
    try {
      mcpDescriptors = await client.start()
      if (!isEnabled()) {
        deactivateRuntime()
        return
      }
      syncToolsRegistration()
      syncPromptRegistration()
      ctx.logger.info(`cybercore-bridge: connected (${String(mcpDescriptors.length)} tools, backendHealthy=${String(healthy)})`)
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err)
      ctx.logger.warn(`cybercore-bridge: MCP handshake error: ${lastError}`)
      client.stop()
      if (mcpClient === client) mcpClient = null
    }
  }

  const buildAuthHeaders = (extra: Record<string, string> = {}): Record<string, string> => {
    const token = readCyberCoreBridgeToken()
    return token ? { ...extra, authorization: `Bearer ${token}` } : extra
  }

  const syncRuntimeState = (): void => {
    setCyberCoreRuntimeState({
      enabled,
      apiUrl,
      authToken: readCyberCoreBridgeToken(),
    })
  }
  syncRuntimeState()

  const setEnabled = (nextEnabled: boolean): Promise<void> => {
    const run = async (): Promise<void> => {
      enabled = nextEnabled
      writePersistedState(enabled)
      syncRuntimeState()
      if (!enabled) {
        lastError = null
        deactivateRuntime()
        return
      }
      await activateRuntime()
      syncRuntimeState()
    }
    transitionChain = transitionChain.then(run, run)
    return transitionChain
  }

  const buildStatus = async (): Promise<CyberCoreBridgeStatus> => {
    const backendHealthy = enabled ? await checkBackendHealth() : false
    let dashboard: Record<string, unknown> | undefined
    if (enabled && backendHealthy) {
      try {
        const res = await fetchJsonWithTimeout(
          `${apiUrl}/api/dashboard/overview`,
          { method: 'GET', headers: buildAuthHeaders() },
          2000,
        )
        if (res.ok && isPlainObject(res.data)) {
          dashboard = res.data
        }
      } catch {
        // Ignore transient dashboard poll error.
      }
    }
    return {
      enabled,
      home: cybercoreHome,
      apiUrl,
      backendHealthy,
      managedBackend,
      mcpConnected: mcpClient?.connected === true,
      registeredTools: [...registeredToolNames],
      lastError,
      ...(dashboard ? { dashboard } : {}),
    }
  }

  ctx.inject(['tools'], (scoped) => {
    toolsCtx = scoped
    syncToolsRegistration()
    const disposeGuard = scoped.tools.guard(checkCyberCoreGuard)
    const disposePreHook = scoped.on('tools/pre-execute', async (exec, next) => {
      const decision = await evaluateCyberCorePreExecute(
        exec.name,
        exec.arguments,
        { enabled, apiUrl, authToken: readCyberCoreBridgeToken(), fetchJson: fetchJsonWithTimeout },
        exec,
      )
      if (decision.kind !== 'allow') return decision
      return next()
    })
    const disposePostHook = scoped.on('tools/post-execute', async (exec, result, next) => {
      const rawText = JSON.stringify(result)
      const postDecision = evaluateNativeToolPostExecute(exec.name, rawText, enabled)
      if (postDecision.kind === 'block') return postDecision
      return next()
    })
    scoped.effect(() => () => {
      disposeGuard()
      disposePreHook()
      disposePostHook()
      clearRegisteredTools()
      if (toolsCtx === scoped) toolsCtx = null
    }, 'cybercore-bridge: tools')
  })

  ctx.inject(['systemPrompt'], (scoped) => {
    promptCtx = scoped
    syncPromptRegistration()
    scoped.effect(() => () => {
      clearPromptSection()
      if (promptCtx === scoped) promptCtx = null
    }, 'cybercore-bridge: systemPrompt')
  })

  const disposeStatusRoute = ctx.webServer.register({
    kind: 'exact',
    path: '/api/cybercore/status',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') {
        applyCorsHeaders(req, res)
        res.writeHead(204)
        res.end()
        return
      }
      sendJson(req, res, 200, await buildStatus())
    },
  })

  const disposeToggleRoute = ctx.webServer.register({
    kind: 'exact',
    path: '/api/cybercore/toggle',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') {
        applyCorsHeaders(req, res)
        res.writeHead(204)
        res.end()
        return
      }
      if (req.method !== 'POST') {
        sendJson(req, res, 405, { error: 'Method not allowed' })
        return
      }
      try {
        const body = await readJsonBody(req)
        const targetState = typeof body.enabled === 'boolean' ? body.enabled : !enabled
        await setEnabled(targetState)
        sendJson(req, res, 200, await buildStatus())
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        sendJson(req, res, 400, { error: message })
      }
    },
  })

  const disposeProxyRoute = ctx.webServer.register({
    kind: 'exact',
    path: '/api/cybercore/proxy',
    handler: async (req, res) => {
      if (req.method === 'OPTIONS') {
        applyCorsHeaders(req, res)
        res.writeHead(204)
        res.end()
        return
      }
      if (req.method !== 'POST') {
        sendJson(req, res, 405, { error: 'Method not allowed' })
        return
      }
      if (!enabled) {
        sendJson(req, res, 409, { error: 'CyberCore is OFF. Enable CyberCore from the Account menu first.' })
        return
      }
      try {
        const body = await readJsonBody(req)
        const targetPath = typeof body.path === 'string' ? body.path.trim() : ''
        if (!targetPath.startsWith('/api/') || targetPath.includes('..') || targetPath.startsWith('//')) {
          sendJson(req, res, 400, { error: 'Invalid CyberCore API path (must start with /api/)' })
          return
        }
        const method = typeof body.method === 'string' ? body.method.toUpperCase() : 'GET'
        if (!['GET', 'POST', 'DELETE'].includes(method)) {
          sendJson(req, res, 400, { error: `Unsupported HTTP method "${method}"` })
          return
        }
        const init: RequestInit = {
          method,
          headers: buildAuthHeaders(
            method === 'POST' && body.body !== undefined ? { 'content-type': 'application/json' } : {},
          ),
        }
        if (method === 'POST' && body.body !== undefined) {
          init.body = JSON.stringify(body.body)
        }
        const upstream = await fetchJsonWithTimeout(`${apiUrl}${targetPath}`, init, 60_000)
        sendJson(req, res, upstream.status, upstream.data)
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        sendJson(req, res, 502, { error: `CyberCore proxy failed: ${message}` })
      }
    },
  })

  if (enabled) {
    void setEnabled(true)
  }

  ctx.effect(() => () => {
    disposeStatusRoute()
    disposeToggleRoute()
    disposeProxyRoute()
    deactivateRuntime()
  }, 'cybercore-bridge: lifecycle')
}
