/**
 * Host CLI/ACP streaming adapters and OAuth/device-code/ACP authentication
 * runners for OpenBot-style downloadable AI subscription plan runtimes.
 *
 * @module @aethroxis/api-settings-controller/src/plan-adapters.ts
 */

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { createInterface } from 'node:readline'
import {
  LlmAdapter,
  LlmError,
  ReasoningEffortId,
  ToolCallId,
} from '@aethroxis/llm'
import type {
  ContentBlock,
  GenerateOptions,
  LlmModelInfo,
  LlmProviderInfo,
  LlmResolvedModelInfo,
  RequestMessage,
  StreamChunk,
  ToolSchema,
} from '@aethroxis/llm'
import type { PlanCatalogEntry } from './plan-catalog.ts'
import type {
  AiPlanConnectNotice,
  AiPlanConnectPrompt,
  AiPlanFreeModel,
  AiPlanId,
} from './types.ts'

const DEFAULT_CONTEXT_WINDOW = 200_000
const DEFAULT_MAX_TOKENS = 16_384

const OFF_REASONING_EFFORT = ReasoningEffortId('off')
const LOW_REASONING_EFFORT = ReasoningEffortId('low')
const MEDIUM_REASONING_EFFORT = ReasoningEffortId('medium')
const HIGH_REASONING_EFFORT = ReasoningEffortId('high')
const MAX_REASONING_EFFORT = ReasoningEffortId('max')

/** Selectable reasoning efforts exposed by OpenCode & AI Plan models in the composer Model/Effort menu. */
export const DEFAULT_PLAN_REASONING = {
  defaultEffort: HIGH_REASONING_EFFORT,
  efforts: [
    { id: OFF_REASONING_EFFORT, name: 'Off', description: 'Use for simple tasks that do not need reasoning.' },
    { id: LOW_REASONING_EFFORT, name: 'Low', description: 'Prefer for routine or latency-sensitive tasks.' },
    { id: MEDIUM_REASONING_EFFORT, name: 'Medium', description: 'Balance speed and reasoning depth.' },
    { id: HIGH_REASONING_EFFORT, name: 'High', description: 'The default balance for most tasks.' },
    { id: MAX_REASONING_EFFORT, name: 'Max', description: 'Reserve for the hardest quality-first tasks.' },
  ],
} as const

const ANSI_ESCAPE_PATTERN = /\u001B\[[0-9;?]*[ -/]*[@-~]/gu

function prop(target: unknown, key: string): unknown {
  if (typeof target !== 'object' || target === null) return undefined
  return (target as Record<string, unknown>)[key]
}

/**
 * Strip ANSI escape sequences from interactive CLI output.
 * @param text - raw CLI output string containing optional terminal escape codes.
 * @returns plain cleaned string without ANSI sequences.
 */
export function stripAnsi(text: string): string {
  return text.replace(ANSI_ESCAPE_PATTERN, '')
}

/** Parsed verification notice extracted from CLI stdout/stderr during sign-in. */
export interface ParsedCliAuthEvent {
  /** Authorization / verification HTTPS URL when printed by the CLI. */
  readonly url?: string
  /** One-time device or verification code when printed by the CLI. */
  readonly code?: string
}

/**
 * Extract verification URL and optional device code from stripped CLI login text.
 * Matches OpenAI Codex (`ABCD-12345`), GitHub Copilot (`XXXX-XXXX`), Grok, Kimi,
 * Claude, and Google Antigravity sign-in outputs.
 * @param text - plain CLI output chunk.
 * @returns parsed URL and/or code if found.
 */
export function parseCliAuthNotice(text: string): ParsedCliAuthEvent {
  const clean = stripAnsi(text)
  const urlMatch = /https:\/\/[^\s<>"'`)\]}\\]+/u.exec(clean)
  const url = urlMatch?.[0].replace(/[.,;:]+$/u, '')
  const codeMatch =
    /\b(?:code|one-time code|enter code)\s*[:\-]?\s*([A-Z0-9]{4,6}-[A-Z0-9]{4,6}|[A-Z0-9]{6,12})\b/iu.exec(clean)
    ?? /\b([A-Z0-9]{4,5}-[A-Z0-9]{4,5})\b/u.exec(clean)
  return {
    ...url === undefined ? {} : { url },
    ...codeMatch?.[1] === undefined ? {} : { code: codeMatch[1] },
  }
}

interface ParsedToolTextSegment {
  readonly kind: 'text' | 'tool-call'
  readonly text?: string
  readonly name?: string
  readonly arguments?: string
}

/**
 * Project Aethroxis request messages and optional tools into a single text prompt for ACP/CLI runtimes.
 * @param options - assembled model request payload.
 * @returns XML-delimited prompt text forwarded over stdin or ACP JSON-RPC.
 */
export function buildOpenCodePrompt(options: GenerateOptions): string {
  const parts: string[] = []
  if (options.system !== undefined && options.system.trim().length > 0) {
    parts.push(`<system_instructions>\n${options.system.trim()}\n</system_instructions>`)
  }
  if (options.tools !== undefined && options.tools.length > 0) {
    parts.push(formatToolInstructions(options.tools))
  }
  for (const message of options.messages) {
    parts.push(formatRequestMessage(message))
  }
  return parts.join('\n\n')
}

function formatToolInstructions(tools: readonly ToolSchema[]): string {
  const specs = tools.map(tool => JSON.stringify({
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters,
  })).join('\n')
  return [
    '<available_tools>',
    'To call a tool, respond with one or more <aethroxis_tool_call name="TOOL_NAME">JSON_ARGUMENTS</aethroxis_tool_call> blocks and wait for <tool_result> replies.',
    specs,
    '</available_tools>',
  ].join('\n')
}

function contentBlocksToText(blocks: readonly ContentBlock[]): string {
  return blocks.map((block: ContentBlock) => {
    switch (block.type) {
      case 'text': return block.text
      case 'reasoning': return `<thinking>${block.text}</thinking>`
      case 'tool-call': return `<aethroxis_tool_call name="${block.name}">${block.arguments}</aethroxis_tool_call>`
      case 'image': return `[image:${block.attachment.mediaType}]`
      case 'file': return `[file:${block.attachment.name}]`
      case 'tool-addition': return `[tool-added:${block.toolName}]`
      case 'tool-removal': return `[tool-removed:${block.toolName}]`
      default: return `[${(block as { readonly type: string }).type}]`
    }
  }).join('\n')
}

function formatRequestMessage(message: RequestMessage): string {
  const rendered = contentBlocksToText(message.content)
  if (message.role === 'system') {
    return `<system_instructions>\n${rendered.trim()}\n</system_instructions>`
  }
  if (message.role === 'developer') {
    return `<developer_context>\n${rendered}\n</developer_context>`
  }
  if (message.role === 'tool') {
    return `<tool_result id="${message.toolCallId}" is_error="${String(Boolean(message.isError))}">\n${rendered}\n</tool_result>`
  }
  const roleTag = message.role === 'assistant' ? 'assistant' : 'user'
  return `<${roleTag}>\n${rendered}\n</${roleTag}>`
}

/**
 * Extract `<aethroxis_tool_call name="...">...</aethroxis_tool_call>` blocks when tools are offered.
 * @param text - accumulated assistant output text.
 * @returns ordered text and parsed tool-call segments.
 */
export function parseToolCallSegments(text: string): ParsedToolTextSegment[] {
  const regex = /<aethroxis_tool_call\s+name="([^"]+)">([\s\S]*?)<\/aethroxis_tool_call>/g
  const segments: ParsedToolTextSegment[] = []
  let lastIndex = 0
  while (true) {
    const match = regex.exec(text)
    if (match === null) break
    if (match.index > lastIndex) {
      const leading = text.slice(lastIndex, match.index)
      if (leading.trim().length > 0) segments.push({ kind: 'text', text: leading })
    }
    const name = match[1]?.trim() ?? ''
    const rawArgs = match[2]?.trim() ?? '{}'
    if (name.length > 0) {
      segments.push({ kind: 'tool-call', name, arguments: rawArgs.length > 0 ? rawArgs : '{}' })
    }
    lastIndex = match.index + match[0].length
  }
  if (lastIndex < text.length) {
    const trailing = text.slice(lastIndex)
    if (trailing.trim().length > 0) segments.push({ kind: 'text', text: trailing })
  }
  return segments
}

/** Injectable streaming / command hooks for deterministic testing. */
export interface PlanExecutionHooks {
  /** Stream stdout lines from a non-interactive CLI invocation. */
  readonly streamCommand?: (
    binaryPath: string,
    args: readonly string[],
    env: NodeJS.ProcessEnv,
    stdinText?: string,
    signal?: AbortSignal,
  ) => AsyncIterable<string>
}

async function* spawnLineStream(
  binaryPath: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  stdinText?: string,
  signal?: AbortSignal,
): AsyncIterable<string> {
  const useShell = process.platform === 'win32' && /\.(?:cmd|bat)$/iu.test(binaryPath)
  const child = spawn(binaryPath, [...args], {
    stdio: [stdinText === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    env,
    shell: useShell,
    windowsHide: true,
  })
  if (stdinText !== undefined && child.stdin !== null) {
    child.stdin.write(stdinText)
    child.stdin.end()
  }

  const stderrChunks: string[] = []
  child.stderr?.setEncoding('utf8')
  child.stderr?.on('data', (chunk: string) => { stderrChunks.push(chunk) })

  const lineQueue: string[] = []
  let wake: (() => void) | undefined
  const state: { ended: boolean; error: Error | undefined; exitCode: number | null } = {
    ended: false,
    error: undefined,
    exitCode: null,
  }

  let remainder = ''
  child.stdout?.setEncoding('utf8')
  child.stdout?.on('data', (chunk: string) => {
    remainder += chunk
    while (true) {
      const nl = remainder.indexOf('\n')
      if (nl === -1) break
      const line = remainder.slice(0, nl).trim()
      remainder = remainder.slice(nl + 1)
      if (line.length > 0) lineQueue.push(line)
    }
    if (lineQueue.length > 0) {
      const fn = wake
      wake = undefined
      fn?.()
    }
  })

  child.on('error', (error: Error) => {
    state.error = error
    state.ended = true
    const fn = wake
    wake = undefined
    fn?.()
  })

  child.on('close', (code: number | null) => {
    state.exitCode = code
    const tail = remainder.trim()
    remainder = ''
    if (tail.length > 0) lineQueue.push(tail)
    state.ended = true
    const fn = wake
    wake = undefined
    fn?.()
  })

  const onAbort = (): void => { child.kill() }
  signal?.addEventListener('abort', onAbort, { once: true })

  try {
    while (true) {
      if (lineQueue.length > 0) {
        const next = lineQueue.shift()
        if (next !== undefined) yield next
        continue
      }
      if (state.ended || signal?.aborted) break
      await new Promise<void>((resolve) => { wake = resolve })
    }
    if (state.error !== undefined) throw state.error
    if (!(signal?.aborted ?? false) && state.exitCode !== null && state.exitCode !== 0) {
      const err = stderrChunks.join('').trim()
      throw new LlmError(err.length > 0 ? err : `CLI exited with code ${String(state.exitCode)}`, 'PROVIDER_ERROR')
    }
  } finally {
    signal?.removeEventListener('abort', onAbort)
    if (!state.ended) child.kill()
  }
}

/**
 * Return ACP command-line args and environment tailored to a plan provider.
 * @param planId - plan platform identifier.
 * @param env - process environment snapshot used to locate `$GEMINI_HOME`.
 * @returns CLI argument list and extra environment variables for ACP spawn.
 */
const GOOGLE_ACCOUNTS_HOST = 'accounts.google.com'

function ensureAntigravityAppData(geminiHome: string): string {
  const appDataDir = join(geminiHome, 'antigravity-acp')
  try {
    mkdirSync(appDataDir, { recursive: true })
    const marker = join(appDataDir, 'openbot-token-imported')
    const target = join(appDataDir, 'antigravity-oauth-token')
    if (!existsSync(marker) && !existsSync(target)) {
      const tokenPath = join(appDataDir, 'acp_token.json')
      if (existsSync(tokenPath)) {
        const parsed: unknown = JSON.parse(readFileSync(tokenPath, 'utf8'))
        const refreshToken = prop(parsed, 'refresh_token')
        if (typeof refreshToken === 'string' && refreshToken.length > 0) {
          const fd = openSync(target, 'wx', 0o600)
          try {
            writeFileSync(fd, JSON.stringify({
              token: {
                access_token: '',
                token_type: 'Bearer',
                refresh_token: refreshToken,
                expiry: '2000-01-01T00:00:00Z',
              },
              auth_method: 'consumer',
              id_token_email: '',
            }))
          } finally {
            closeSync(fd)
          }
          const cacheDir = join(appDataDir, 'cache')
          mkdirSync(cacheDir, { recursive: true, mode: 0o700 })
          const authState = join(cacheDir, 'acp-auth-state.json')
          if (!existsSync(authState)) {
            writeFileSync(authState, JSON.stringify({ methodId: 'oauth-personal' }), { mode: 0o600 })
          }
        }
      }
      writeFileSync(marker, '', { mode: 0o600 })
    }
  } catch {
    // Best-effort token migration; ACP sign-in remains authoritative.
  }
  return appDataDir
}

function normalizePlanAuthUrl(rawUrl: string, planId: AiPlanId): string {
  if (planId !== 'antigravity') return rawUrl
  try {
    const parsed = new URL(rawUrl)
    if (
      parsed.hostname === GOOGLE_ACCOUNTS_HOST
      && (parsed.pathname === '/o/oauth2/auth' || parsed.pathname === '/o/oauth2/v2/auth')
      && !parsed.searchParams.has('prompt')
    ) {
      parsed.searchParams.set('prompt', 'select_account')
      return parsed.toString()
    }
  } catch {
    // Preserve raw URL if parsing fails.
  }
  return rawUrl
}

function resolveGrokAcpAuthMethod(initResult: unknown, env: NodeJS.ProcessEnv): string | undefined {
  const methods = prop(initResult, 'authMethods')
  if (!Array.isArray(methods)) return undefined
  const preferred = env['XAI_API_KEY']?.trim() ? 'xai.api_key' : 'cached_token'
  const ids = methods
    .map(item => prop(item, 'id'))
    .filter((id): id is string => typeof id === 'string' && id.length > 0)
  if (ids.includes(preferred)) return preferred
  if (ids.includes('cached_token')) return 'cached_token'
  return undefined
}

export function buildPlanAcpSpawn(planId: AiPlanId, env: NodeJS.ProcessEnv = process.env): {
  readonly argv: readonly string[]
  readonly extraEnv: Readonly<Record<string, string>>
} {
  switch (planId) {
    case 'antigravity': {
      const geminiHome = env['GEMINI_HOME']?.trim() || join(homedir(), '.gemini')
      ensureAntigravityAppData(geminiHome)
      return {
        argv: ['acp', `--gemini-dir=${geminiHome}`, '--app-data-dir=antigravity-acp'],
        extraEnv: { AGY_CLI_DISABLE_AUTO_UPDATE: 'true' },
      }
    }
    case 'opencode':
      return { argv: ['acp'], extraEnv: { OPENCODE_DISABLE_AUTOUPDATE: '1' } }
    case 'grok':
      return {
        argv: ['--no-auto-update', '--permission-mode', 'default', 'agent', 'stdio'],
        extraEnv: { GROK_OAUTH2_REFERRER: 'aethroxis' },
      }
    case 'cursor':
      return { argv: ['acp'], extraEnv: {} }
    case 'cline':
      return { argv: ['--acp'], extraEnv: { CLINE_SESSION_BACKEND_MODE: 'local', CLINE_NO_AUTO_UPDATE: '1' } }
    case 'kimi':
      return { argv: ['acp'], extraEnv: { KIMI_CLI_NO_AUTO_UPDATE: '1' } }
    case 'devin':
      return { argv: ['acp'], extraEnv: {} }
    case 'copilot':
      return { argv: ['--acp', '--no-auto-update'], extraEnv: { COPILOT_AUTO_UPDATE: 'false' } }
    case 'mistral':
      return { argv: [], extraEnv: { VIBE_ENABLE_TELEMETRY: 'false', VIBE_EXPERIMENTAL_ENABLE_MODEL_CATALOG: 'true' } }
    default:
      return { argv: ['acp'], extraEnv: {} }
  }
}

function usesAcpProtocol(planId: AiPlanId): boolean {
  return planId === 'antigravity'
    || planId === 'opencode'
    || planId === 'grok'
    || planId === 'cursor'
    || planId === 'cline'
    || planId === 'kimi'
    || planId === 'devin'
    || planId === 'copilot'
    || planId === 'mistral'
}

/**
 * Read signed-in Google account email stored by Google Antigravity CLI when present.
 * Checks both `google_accounts.json` and `antigravity-oauth-token`.
 * @param env - process environment snapshot used to locate `$GEMINI_HOME`.
 * @returns active Google account email, or `undefined` when unavailable.
 */
export function readAntigravitySignedInEmail(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const geminiHome = env['GEMINI_HOME']?.trim() || join(homedir(), '.gemini')
  const candidates = [
    join(geminiHome, 'antigravity-acp', 'google_accounts.json'),
    join(geminiHome, 'google_accounts.json'),
  ]
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue
    try {
      const parsed: unknown = JSON.parse(readFileSync(candidate, 'utf8'))
      const active = prop(parsed, 'active')
      if (typeof active === 'string' && active.includes('@')) return active.trim()
    } catch {
      // Ignore malformed Google account cache; email remains optional metadata.
    }
  }
  const tokenFile = join(geminiHome, 'antigravity-acp', 'antigravity-oauth-token')
  if (existsSync(tokenFile)) {
    try {
      const parsed: unknown = JSON.parse(readFileSync(tokenFile, 'utf8'))
      const tokenEmail = prop(parsed, 'id_token_email')
      if (typeof tokenEmail === 'string' && tokenEmail.includes('@')) return tokenEmail.trim()
    } catch {
      // Ignore malformed Antigravity token file.
    }
  }
  return undefined
}

function parseAcpModelsFromSessionResult(result: unknown): AiPlanFreeModel[] {
  const models: AiPlanFreeModel[] = []
  const seen = new Set<string>()
  const pushModel = (rawId: unknown, rawName: unknown): void => {
    if (typeof rawId !== 'string' || rawId.length === 0 || seen.has(rawId)) return
    seen.add(rawId)
    models.push({
      id: rawId,
      name: typeof rawName === 'string' && rawName.length > 0 ? rawName : rawId,
    })
  }

  const modelsMeta = prop(result, 'models')
  const available = prop(modelsMeta, 'availableModels')
  if (Array.isArray(available)) {
    for (const entry of available) {
      pushModel(prop(entry, 'modelId') ?? prop(entry, 'id'), prop(entry, 'name') ?? prop(entry, 'displayName'))
    }
  }

  const configOptions = prop(result, 'configOptions')
  if (Array.isArray(configOptions)) {
    for (const opt of configOptions) {
      if (prop(opt, 'type') !== 'select' || prop(opt, 'category') !== 'model') continue
      const entries = prop(opt, 'options')
      if (!Array.isArray(entries)) continue
      for (const entry of entries) {
        const nested = prop(entry, 'options')
        if (Array.isArray(nested)) {
          for (const sub of nested) {
            pushModel(prop(sub, 'value'), prop(sub, 'name'))
          }
        } else {
          pushModel(prop(entry, 'value'), prop(entry, 'name'))
        }
      }
    }
  }
  return models
}

function createModelDiscoverySettler(
  child: ReturnType<typeof spawn>,
  timeoutMs: number,
  emptyFallback: readonly AiPlanFreeModel[],
  resolve: (models: readonly AiPlanFreeModel[]) => void,
): (result: readonly AiPlanFreeModel[]) => void {
  let settled = false
  const finish = (result: readonly AiPlanFreeModel[]): void => {
    if (settled) return
    settled = true
    clearTimeout(timer)
    try {
      child.kill()
    } catch {
      // Ignore already exited child during cleanup.
    }
    resolve(result)
  }
  const timer = setTimeout(() => { finish(emptyFallback) }, timeoutMs)
  return finish
}

/**
 * Discover live models from an ACP-compatible CLI (`initialize` -> `session/new`).
 * @param planId - plan platform identifier.
 * @param binaryPath - resolved executable path on disk.
 * @param timeoutMs - discovery timeout in milliseconds.
 * @returns discovered models list (empty on handshake failure or timeout).
 */
export async function discoverAcpPlanModels(
  planId: AiPlanId,
  binaryPath: string,
  timeoutMs = 15_000,
): Promise<readonly AiPlanFreeModel[]> {
  if (!usesAcpProtocol(planId)) return []
  const { argv, extraEnv } = buildPlanAcpSpawn(planId)
  const useShell = process.platform === 'win32' && /\.(?:cmd|bat)$/iu.test(binaryPath)
  const child = spawn(binaryPath, [...argv], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, ...extraEnv },
    shell: useShell,
    windowsHide: true,
  })
  child.stdin.on('error', () => undefined)
  const send = createJsonRpcSender(child.stdin)

  return new Promise<readonly AiPlanFreeModel[]>((resolve) => {
    const models: AiPlanFreeModel[] = []
    const done = createModelDiscoverySettler(child, timeoutMs, models, resolve)
    const rl = createInterface({ input: child.stdout })
    rl.on('line', (line) => {
      let msg: unknown
      try {
        msg = JSON.parse(line)
      } catch {
        return
      }
      const id = prop(msg, 'id')
      const result = prop(msg, 'result')
      if (id === 1 && typeof result === 'object' && result !== null) {
        if (planId === 'grok') {
          const grokAuth = resolveGrokAcpAuthMethod(result, process.env)
          if (grokAuth !== undefined) {
            send({ id: 15, method: 'authenticate', params: { methodId: grokAuth } })
            return
          }
        }
        send({ id: 2, method: 'session/new', params: { cwd: process.cwd(), mcpServers: [] } })
        return
      }
      if (id === 15) {
        send({ id: 2, method: 'session/new', params: { cwd: process.cwd(), mcpServers: [] } })
        return
      }
      if (id === 2 && typeof result === 'object' && result !== null) {
        done(parseAcpModelsFromSessionResult(result))
        return
      }
      if (prop(msg, 'error') !== undefined) {
        done(models)
      }
    })

    child.on('error', () => { done([]) })
    child.on('exit', () => { done(models) })
    send({
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: 1,
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
        clientInfo: { name: 'aethroxis', title: 'Aethroxis', version: '0.2.0' },
      },
    })
  })
}

const CLINE_RECOMMENDED_MODELS_URL = 'https://api.cline.bot/api/v1/ai/cline/recommended-models'

/**
 * Fetch live recommended & free model entries published by Cline.
 * @param timeoutMs - request timeout in milliseconds.
 * @returns normalized Cline model list (empty on network or parse error).
 */
export async function fetchClineRecommendedModels(timeoutMs = 3_000): Promise<readonly AiPlanFreeModel[]> {
  try {
    const response = await fetch(CLINE_RECOMMENDED_MODELS_URL, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!response.ok) return []
    const payload: unknown = await response.json()
    const models: AiPlanFreeModel[] = []
    const seen = new Set<string>()
    const appendGroup = (items: unknown, tier: string): void => {
      if (!Array.isArray(items)) return
      for (const item of items) {
        const id = prop(item, 'id')
        if (typeof id !== 'string' || id.length === 0 || seen.has(id)) continue
        seen.add(id)
        const rawName = prop(item, 'name')
        const baseName = typeof rawName === 'string' && rawName.trim().length > 0 && rawName.trim() !== id
          ? rawName.trim()
          : id.slice(id.indexOf('/') + 1)
        const displayName = baseName.toLowerCase().endsWith(`(${tier.toLowerCase()})`) ? baseName : `${baseName} (${tier})`
        models.push({ id, name: displayName })
      }
    }
    appendGroup(prop(payload, 'clinePass'), 'ClinePass')
    appendGroup(prop(payload, 'free'), 'free')
    return models
  } catch {
    return []
  }
}

function parseCodexModelListResult(result: unknown): readonly AiPlanFreeModel[] {
  const entries = prop(result, 'data') ?? prop(result, 'models')
  if (!Array.isArray(entries)) return []
  const models: AiPlanFreeModel[] = []
  const seen = new Set<string>()
  for (const entry of entries) {
    const id = prop(entry, 'id') ?? prop(entry, 'model')
    if (typeof id !== 'string' || id.length === 0 || seen.has(id)) continue
    seen.add(id)
    const name = prop(entry, 'displayName') ?? prop(entry, 'name')
    models.push({
      id,
      name: typeof name === 'string' && name.trim().length > 0 ? name.trim() : id,
    })
  }
  return models
}

/**
 * Discover available models from the installed Codex CLI (`app-server` `model/list`).
 * @param binaryPath - resolved Codex binary path on disk.
 * @param timeoutMs - discovery timeout in milliseconds.
 * @returns discovered Codex model list (empty on failure or timeout).
 */
export async function discoverCodexPlanModels(
  binaryPath: string,
  timeoutMs = 10_000,
): Promise<readonly AiPlanFreeModel[]> {
  const useShell = process.platform === 'win32' && /\.(?:cmd|bat)$/iu.test(binaryPath)
  const child = spawn(binaryPath, ['app-server', '--listen', 'stdio://'], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env },
    shell: useShell,
    windowsHide: true,
  })
  child.stdin.on('error', () => undefined)
  const send = createJsonRpcSender(child.stdin)

  return new Promise<readonly AiPlanFreeModel[]>((resolve) => {
    const done = createModelDiscoverySettler(child, timeoutMs, [], resolve)
    const rl = createInterface({ input: child.stdout })
    rl.on('line', (line) => {
      let msg: unknown
      try {
        msg = JSON.parse(line)
      } catch {
        return
      }
      const id = prop(msg, 'id')
      const result = prop(msg, 'result')
      if (id === 1 && result !== undefined) {
        send({ id: 2, method: 'model/list', params: {} })
        return
      }
      if (id === 2) {
        done(parseCodexModelListResult(result))
        return
      }
      if (prop(msg, 'error') !== undefined) {
        done([])
      }
    })
    child.on('error', () => { done([]) })
    child.on('exit', () => { done([]) })
    send({
      id: 1,
      method: 'initialize',
      params: {
        clientInfo: { name: 'aethroxis', title: 'Aethroxis', version: '0.2.0' },
        capabilities: { experimentalApi: true },
      },
    })
  })
}

/**
 * Discover live models for any downloadable AI plan binary (`codex`, `cline`, or ACP providers).
 * @param planId - plan platform identifier.
 * @param binaryPath - resolved binary path on disk.
 * @param timeoutMs - discovery timeout in milliseconds.
 * @returns live model entries discovered from the runtime or remote catalog.
 */
export async function discoverPlanModelsFor(
  planId: AiPlanId,
  binaryPath: string,
  timeoutMs = 15_000,
): Promise<readonly AiPlanFreeModel[]> {
  if (planId === 'codex') {
    return discoverCodexPlanModels(binaryPath, timeoutMs)
  }
  if (planId === 'cline') {
    const [recommended, acpModels] = await Promise.all([
      fetchClineRecommendedModels(Math.min(timeoutMs, 5_000)),
      discoverAcpPlanModels('cline', binaryPath, timeoutMs),
    ])
    const seen = new Set<string>()
    const merged: AiPlanFreeModel[] = []
    for (const model of [...acpModels, ...recommended]) {
      if (!seen.has(model.id)) {
        seen.add(model.id)
        merged.push(model)
      }
    }
    return merged
  }
  return discoverAcpPlanModels(planId, binaryPath, timeoutMs)
}

function resolveAcpConfigTargets(result: unknown): {
  readonly modelConfigId: string | undefined
  readonly effortConfig: { readonly configId: string; readonly values: ReadonlyMap<string, string> } | undefined
} {
  const configOptions = prop(result, 'configOptions')
  if (!Array.isArray(configOptions)) {
    return { modelConfigId: undefined, effortConfig: undefined }
  }
  let modelConfigId: string | undefined
  let effortConfig: { readonly configId: string; readonly values: ReadonlyMap<string, string> } | undefined
  for (const opt of configOptions) {
    if (prop(opt, 'type') !== 'select') continue
    const optId = prop(opt, 'id')
    if (typeof optId !== 'string' || optId.length === 0) continue
    const category = prop(opt, 'category')
    if (modelConfigId === undefined && category === 'model') {
      modelConfigId = optId
      continue
    }
    if (effortConfig === undefined && (category === 'thought_level' || optId === 'thought_level' || optId === 'reasoning_effort')) {
      const entries = prop(opt, 'options')
      if (!Array.isArray(entries)) continue
      const values = new Map<string, string>()
      for (const entry of entries) {
        const val = prop(entry, 'value')
        if (typeof val === 'string' && val.length > 0) {
          values.set(val.toLowerCase(), val)
          const label = prop(entry, 'name')
          if (typeof label === 'string' && label.length > 0) {
            values.set(label.toLowerCase(), val)
          }
        }
      }
      if (values.size > 0) effortConfig = { configId: optId, values }
    }
  }
  return { modelConfigId, effortConfig }
}

function classifyAcpErrorCode(message: string): 'RATE_LIMIT' | 'PROVIDER_ERROR' {
  return /\b(?:usage limit|rate[ _-]?limit|too many requests|429)\b/iu.test(message)
    ? 'RATE_LIMIT'
    : 'PROVIDER_ERROR'
}

/**
 * Stream a single turn from an ACP-compatible CLI over stdin/stdout JSON-RPC.
 * Forwards prompts through stdin JSON-RPC so Windows never hits `ENAMETOOLONG`.
 * @param planId - plan platform identifier.
 * @param binaryPath - resolved executable path on disk.
 * @param options - assembled Aethroxis generation request.
 * @param extraEnvOverride - optional environment overrides (e.g. `OPENCODE_CONFIG`).
 * @returns async iterable yielding serialized `{ kind, text }` stream chunks.
 */
export async function* streamAcpPrompt(
  planId: AiPlanId,
  binaryPath: string,
  options: GenerateOptions,
  extraEnvOverride?: Readonly<Record<string, string>>,
): AsyncIterable<string> {
  const { argv, extraEnv } = buildPlanAcpSpawn(planId)
  const useShell = process.platform === 'win32' && /\.(?:cmd|bat)$/iu.test(binaryPath)
  const child = spawn(binaryPath, [...argv], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, ...extraEnv, ...extraEnvOverride },
    shell: useShell,
    windowsHide: true,
  })
  child.stdin.on('error', () => undefined)
  const send = createJsonRpcSender(child.stdin)

  const chunks: string[] = []
  const stderrChunks: string[] = []
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk: string) => { stderrChunks.push(chunk) })

  let wake: (() => void) | undefined
  const loopState: {
    ended: boolean
    failure: Error | undefined
    sessionId: string | undefined
    completed: boolean
    modelConfigId: string | undefined
    triedConfigFallback: boolean
    effortConfig: { readonly configId: string; readonly values: ReadonlyMap<string, string> } | undefined
    effortSent: boolean
  } = {
    ended: false,
    failure: undefined,
    sessionId: undefined,
    completed: false,
    modelConfigId: undefined,
    triedConfigFallback: false,
    effortConfig: undefined,
    effortSent: false,
  }

  const signalWake = (): void => {
    const fn = wake
    wake = undefined
    fn?.()
  }

  const promptText = buildOpenCodePrompt(options)
  const sendPrompt = (): void => {
    if (loopState.sessionId === undefined) return
    send({
      id: 4,
      method: 'session/prompt',
      params: {
        sessionId: loopState.sessionId,
        prompt: [{ type: 'text', text: promptText }],
      },
    })
  }
  const sendEffortOrPrompt = (): void => {
    const effortConfig = loopState.effortConfig
    if (
      !loopState.effortSent
      && loopState.sessionId !== undefined
      && effortConfig !== undefined
      && options.reasoningEffort !== undefined
    ) {
      const key = String(options.reasoningEffort).toLowerCase()
      const candidates = key === 'off' ? ['off', 'none'] : key === 'max' ? ['max', 'xhigh'] : [key]
      const matched = candidates
        .map(candidate => effortConfig.values.get(candidate))
        .find((val): val is string => val !== undefined)
      if (matched !== undefined) {
        loopState.effortSent = true
        send({
          id: 35,
          method: 'session/set_config_option',
          params: {
            sessionId: loopState.sessionId,
            configId: effortConfig.configId,
            value: matched,
          },
        })
        return
      }
    }
    sendPrompt()
  }

  const rl = createInterface({ input: child.stdout })
  rl.on('line', (line) => {
    let msg: unknown
    try {
      msg = JSON.parse(line)
    } catch {
      return
    }
    const id = prop(msg, 'id')
    const method = prop(msg, 'method')
    const result = prop(msg, 'result')
    const err = prop(msg, 'error')

    if (typeof method === 'string' && id !== undefined) {
      if (method === 'session/request_permission') {
        send({ id, result: { outcome: { outcome: 'cancelled' } } })
      } else {
        send({ id, error: { code: -32601, message: 'Method not found' } })
      }
      return
    }

    if (err !== undefined && typeof id === 'number') {
      const errCode = prop(err, 'code')
      if (id === 3 && errCode === -32601 && loopState.sessionId !== undefined) {
        if (loopState.modelConfigId === undefined && !loopState.triedConfigFallback) {
          loopState.triedConfigFallback = true
          send({
            id: 31,
            method: 'session/set_config_option',
            params: { sessionId: loopState.sessionId, configId: 'model', value: options.model },
          })
          return
        }
        sendEffortOrPrompt()
        return
      }
      if (id === 31 && errCode === -32601 && loopState.sessionId !== undefined) {
        sendEffortOrPrompt()
        return
      }
      if (id === 35 && loopState.sessionId !== undefined) {
        sendPrompt()
        return
      }
      const msgText = prop(err, 'message')
      const errData = prop(err, 'data')
      const details = prop(errData, 'details')
      const fullMsg = typeof details === 'string' && details.length > 0
        ? details
        : (typeof msgText === 'string' ? msgText : 'ACP request failed')
      loopState.failure = new LlmError(fullMsg, classifyAcpErrorCode(fullMsg))
      loopState.ended = true
      signalWake()
      return
    }

    if (id === 1 && result !== undefined) {
      if (planId === 'grok') {
        const grokAuth = resolveGrokAcpAuthMethod(result, { ...process.env, ...extraEnv, ...extraEnvOverride })
        if (grokAuth !== undefined) {
          send({ id: 15, method: 'authenticate', params: { methodId: grokAuth } })
          return
        }
      }
      send({ id: 2, method: 'session/new', params: { cwd: process.cwd(), mcpServers: [] } })
      return
    }

    if (id === 15) {
      send({ id: 2, method: 'session/new', params: { cwd: process.cwd(), mcpServers: [] } })
      return
    }

    if (id === 2 && typeof result === 'object' && result !== null) {
      const sid = prop(result, 'sessionId')
      loopState.sessionId = typeof sid === 'string' ? sid : undefined
      if (loopState.sessionId === undefined) {
        loopState.failure = new LlmError('ACP runtime did not return a sessionId.', 'PROVIDER_ERROR')
        loopState.ended = true
        signalWake()
        return
      }
      const targets = resolveAcpConfigTargets(result)
      loopState.modelConfigId = targets.modelConfigId
      loopState.effortConfig = targets.effortConfig
      if (targets.modelConfigId !== undefined) {
        send({
          id: 3,
          method: 'session/set_config_option',
          params: { sessionId: loopState.sessionId, configId: targets.modelConfigId, value: options.model },
        })
      } else {
        send({ id: 3, method: 'session/set_model', params: { sessionId: loopState.sessionId, modelId: options.model } })
      }
      return
    }

    if ((id === 3 || id === 31) && loopState.sessionId !== undefined) {
      if (typeof result === 'object' && result !== null && Array.isArray(prop(result, 'configOptions'))) {
        loopState.effortConfig = resolveAcpConfigTargets(result).effortConfig
      }
      sendEffortOrPrompt()
      return
    }

    if (id === 35 && loopState.sessionId !== undefined) {
      sendPrompt()
      return
    }

    if (id === 4) {
      loopState.completed = true
      loopState.ended = true
      signalWake()
      return
    }

    if (method === 'session/update') {
      const params = prop(msg, 'params')
      const update = prop(params, 'update')
      const updateType = prop(update, 'sessionUpdate')
      const content = prop(update, 'content')
      const text = prop(content, 'text')
      if (typeof text !== 'string' || text.length === 0) return
      if (updateType === 'agent_thought_chunk') {
        chunks.push(JSON.stringify({ kind: 'reasoning', text }))
        signalWake()
      } else if (updateType === 'agent_message_chunk') {
        chunks.push(JSON.stringify({ kind: 'text', text }))
        signalWake()
      }
    }
  })

  child.on('error', (error: Error) => {
    loopState.failure = error
    loopState.ended = true
    signalWake()
  })
  child.on('exit', (code: number | null) => {
    if (!loopState.ended) {
      if (!loopState.completed && (code === null || code !== 0)) {
        const stderrTail = stderrChunks.join('').trim()
        loopState.failure = new LlmError(
          stderrTail.length > 0 ? stderrTail.slice(-400) : `${planId} ACP process exited (code ${String(code)}).`,
          'PROVIDER_ERROR',
        )
      }
      loopState.ended = true
      signalWake()
    }
  })

  const onAbort = (): void => {
    if (loopState.sessionId !== undefined) {
      send({ method: 'session/cancel', params: { sessionId: loopState.sessionId } })
    }
    child.kill()
  }
  options.signal?.addEventListener('abort', onAbort, { once: true })

  send({
    id: 1,
    method: 'initialize',
    params: {
      protocolVersion: 1,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
      clientInfo: { name: 'aethroxis', title: 'Aethroxis', version: '0.2.0' },
    },
  })

  try {
    while (true) {
      if (chunks.length > 0) {
        const line = chunks.shift()
        if (line !== undefined) yield line
        continue
      }
      if (loopState.ended || (options.signal?.aborted ?? false)) break
      await new Promise<void>((resolve) => { wake = resolve })
    }
    if (loopState.failure !== undefined) throw loopState.failure
  } finally {
    options.signal?.removeEventListener('abort', onAbort)
    try {
      child.kill()
    } catch {
      // Ignore already exited ACP child.
    }
  }
}

/**
 * Host `LlmAdapter` streaming chat/agent completions through a downloaded and
 * connected OpenBot plan runtime binary (via ACP or native CLI JSON streaming).
 */
export class PlanCliAdapter extends LlmAdapter {
  private readonly entry: PlanCatalogEntry
  private readonly getBinaryPath: () => string | undefined
  private readonly isConnected: () => boolean
  private readonly getModels: () => readonly AiPlanFreeModel[]
  private readonly streamCommandFn: NonNullable<PlanExecutionHooks['streamCommand']>

  /**
   * @param options - metadata and live runtime accessors for this plan adapter.
   */
  constructor(options: {
    readonly entry: PlanCatalogEntry
    readonly getBinaryPath: () => string | undefined
    readonly isConnected: () => boolean
    readonly getModels: () => readonly AiPlanFreeModel[]
    readonly streamCommand?: NonNullable<PlanExecutionHooks['streamCommand']>
  }) {
    super()
    this.entry = options.entry
    this.getBinaryPath = options.getBinaryPath
    this.isConnected = options.isConnected
    this.getModels = options.getModels
    this.streamCommandFn = options.streamCommand ?? spawnLineStream
  }

  /** @inheritdoc */
  override providerInfo(provider: string): LlmProviderInfo {
    return { id: provider, name: `${this.entry.name} Plan` }
  }

  /** @inheritdoc */
  override listModels(provider: string): Promise<readonly LlmModelInfo[]> {
    return Promise.resolve(this.getModels().map(model => ({
      provider,
      id: model.id,
      name: model.name,
      inputModalities: ['text'],
    })))
  }

  /** @inheritdoc */
  override resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    const known = this.getModels().find(item => item.id === model)
    return Promise.resolve({
      provider,
      id: model,
      name: known?.name ?? model,
      inputModalities: ['text'],
      context: { contextWindow: DEFAULT_CONTEXT_WINDOW },
      defaultMaxTokens: DEFAULT_MAX_TOKENS,
      reasoning: DEFAULT_PLAN_REASONING,
    })
  }

  /** @inheritdoc */
  override async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    const binaryPath = this.getBinaryPath()
    if (binaryPath === undefined || !this.isConnected()) {
      throw new LlmError(
        `${this.entry.name} plan is not downloaded and connected. Open Settings -> AI Plan first.`,
        'NO_ADAPTER',
      )
    }

    const hasTools = (options.tools?.length ?? 0) > 0
    let nextBlockIndex = 0
    let activeTextIndex: number | undefined
    let accumulatedText = ''
    let activeReasoningIndex: number | undefined
    let accumulatedReasoning = ''
    let emittedToolCall = false

    const flushReasoning = function* (): Iterable<StreamChunk> {
      if (activeReasoningIndex === undefined) return
      yield {
        type: 'block-end',
        index: activeReasoningIndex,
        block: { type: 'reasoning', text: accumulatedReasoning },
      }
      activeReasoningIndex = undefined
      accumulatedReasoning = ''
    }

    const flushText = function* (): Iterable<StreamChunk> {
      if (activeTextIndex === undefined) return
      yield {
        type: 'block-end',
        index: activeTextIndex,
        block: { type: 'text', text: accumulatedText },
      }
      activeTextIndex = undefined
      accumulatedText = ''
    }

    const pushDelta = function* (kind: 'text' | 'reasoning', text: string): Iterable<StreamChunk> {
      if (text.length === 0) return
      if (kind === 'reasoning') {
        yield* flushText()
        if (activeReasoningIndex === undefined) {
          activeReasoningIndex = nextBlockIndex++
          yield { type: 'block-start', index: activeReasoningIndex, blockType: 'reasoning' }
        }
        accumulatedReasoning += text
        yield { type: 'reasoning-delta', index: activeReasoningIndex, text }
        return
      }
      yield* flushReasoning()
      if (hasTools && (text.includes('<aethroxis_tool_call') || accumulatedText.includes('<aethroxis_tool_call'))) {
        accumulatedText += text
        return
      }
      if (activeTextIndex === undefined) {
        activeTextIndex = nextBlockIndex++
        yield { type: 'block-start', index: activeTextIndex, blockType: 'text' }
      }
      accumulatedText += text
      yield { type: 'text-delta', index: activeTextIndex, text }
    }

    if (usesAcpProtocol(this.entry.id)) {
      for await (const line of streamAcpPrompt(this.entry.id, binaryPath, options)) {
        if (options.signal?.aborted) break
        try {
          const parsed = JSON.parse(line) as { kind?: string; text?: string }
          if (parsed.kind === 'reasoning' && typeof parsed.text === 'string') {
            yield* pushDelta('reasoning', parsed.text)
          } else if (parsed.kind === 'text' && typeof parsed.text === 'string') {
            yield* pushDelta('text', parsed.text)
          }
        } catch {
          // Ignore malformed intermediate JSON lines.
        }
      }
    } else {
      const prompt = buildOpenCodePrompt(options)
      const { args, stdinText, extraEnv } = buildNonAcpCommand(this.entry.id, options.model, prompt)
      for await (const line of this.streamCommandFn(
        binaryPath,
        args,
        { ...process.env, ...extraEnv },
        stdinText,
        options.signal,
      )) {
        if (options.signal?.aborted) break
        const piece = parseNonAcpLine(this.entry.id, line)
        if (piece?.kind === 'error') {
          throw new LlmError(piece.text, classifyAcpErrorCode(piece.text))
        }
        if (piece !== undefined) {
          yield* pushDelta(piece.kind, piece.text)
        }
      }
    }

    if (options.signal?.aborted) {
      yield { type: 'finish', reason: { kind: 'aborted', failure: { message: 'Request aborted', code: 'ABORTED' } } }
      return
    }

    yield* flushReasoning()
    if (hasTools && accumulatedText.includes('<aethroxis_tool_call')) {
      const segments = parseToolCallSegments(accumulatedText)
      accumulatedText = ''
      for (const segment of segments) {
        if (segment.kind === 'text' && segment.text !== undefined) {
          const idx = nextBlockIndex++
          yield { type: 'block-start', index: idx, blockType: 'text' }
          yield { type: 'text-delta', index: idx, text: segment.text }
          yield { type: 'block-end', index: idx, block: { type: 'text', text: segment.text } }
        } else if (segment.kind === 'tool-call' && segment.name !== undefined) {
          emittedToolCall = true
          const idx = nextBlockIndex++
          const callId = ToolCallId(`call_${randomUUID().slice(0, 12)}`)
          const argsText = segment.arguments ?? '{}'
          yield { type: 'block-start', index: idx, blockType: 'tool-call' }
          yield { type: 'tool-call-delta', index: idx, id: callId, name: segment.name, argumentsDelta: argsText }
          yield { type: 'block-end', index: idx, block: { type: 'tool-call', id: callId, name: segment.name, arguments: argsText } }
        }
      }
    } else {
      yield* flushText()
    }

    yield { type: 'finish', reason: { kind: emittedToolCall ? 'tool-calls' : 'stop' } }
  }
}

function buildNonAcpCommand(planId: AiPlanId, model: string, prompt: string): {
  readonly args: readonly string[]
  readonly stdinText: string
  readonly extraEnv: Readonly<Record<string, string>>
} {
  // Always forward prompts over stdin so large instruction/tool payloads never hit Windows ENAMETOOLONG.
  switch (planId) {
    case 'codex':
      return {
        args: ['exec', '--json', '--skip-git-repo-check', '-m', model, '-'],
        stdinText: prompt,
        extraEnv: {},
      }
    case 'claude':
      return {
        args: ['-p', '--output-format', 'stream-json', '--verbose', '--model', model, '--tools', ''],
        stdinText: prompt,
        extraEnv: { DISABLE_AUTOUPDATER: '1' },
      }
    case 'muse':
      return {
        args: ['-p'],
        stdinText: prompt,
        extraEnv: { MUSE_NO_AUTO_UPDATE: '1' },
      }
    case 'pi':
    default:
      return {
        args: ['-p', '--mode', 'json', '--model', model],
        stdinText: prompt,
        extraEnv: {},
      }
  }
}

function parseNonAcpLine(
  planId: AiPlanId,
  line: string,
): { readonly kind: 'text' | 'reasoning' | 'error'; readonly text: string } | undefined {
  try {
    const parsed: unknown = JSON.parse(line)
    if (planId === 'codex') {
      const msgType = prop(parsed, 'type')
      if (msgType === 'turn.failed' || msgType === 'error') {
        const msgText = prop(parsed, 'message') ?? prop(prop(parsed, 'error'), 'message')
        if (typeof msgText === 'string' && msgText.length > 0) return { kind: 'error', text: msgText }
      }
      if (msgType === 'item.completed' || msgType === 'agent_message') {
        const item = prop(parsed, 'item')
        if (prop(item, 'type') === 'agent_message') {
          const text = prop(item, 'text')
          if (typeof text === 'string') return { kind: 'text', text }
        }
      }
      if (msgType === 'agent_message_delta' || msgType === 'item.delta') {
        const delta = prop(parsed, 'delta')
        const deltaText = typeof delta === 'string' ? delta : prop(delta, 'text')
        if (typeof deltaText === 'string' && deltaText.length > 0) return { kind: 'text', text: deltaText }
      }
    }
    if (planId === 'claude') {
      const msgType = prop(parsed, 'type')
      if (msgType === 'error') {
        const err = prop(parsed, 'error')
        const errMsg = typeof err === 'string' ? err : prop(err, 'message') ?? prop(parsed, 'message')
        if (typeof errMsg === 'string' && errMsg.length > 0) return { kind: 'error', text: errMsg }
      }
      if (msgType === 'result' && prop(parsed, 'is_error') === true) {
        const errMsg = prop(parsed, 'result') ?? prop(parsed, 'error')
        if (typeof errMsg === 'string' && errMsg.length > 0) return { kind: 'error', text: errMsg }
      }
      if (msgType === 'stream_event') {
        const event = prop(parsed, 'event')
        const delta = prop(event, 'delta')
        const deltaText = prop(delta, 'text')
        if (typeof deltaText === 'string' && deltaText.length > 0) return { kind: 'text', text: deltaText }
        const thinkingText = prop(delta, 'thinking')
        if (typeof thinkingText === 'string' && thinkingText.length > 0) return { kind: 'reasoning', text: thinkingText }
      }
      if (msgType === 'assistant') {
        const msg = prop(parsed, 'message')
        const content = prop(msg, 'content')
        if (Array.isArray(content)) {
          const textParts = content
            .filter((part): part is { readonly text: string } =>
              prop(part, 'type') === 'text' && typeof prop(part, 'text') === 'string')
            .map(part => part.text)
            .join('')
          if (textParts.length > 0) return { kind: 'text', text: textParts }
        }
      }
    }
    const text = prop(parsed, 'text') ?? prop(parsed, 'delta') ?? prop(parsed, 'content')
    if (typeof text === 'string' && text.length > 0) return { kind: 'text', text }
    return undefined
  } catch {
    return line.length > 0 ? { kind: 'text', text: `${line}\n` } : undefined
  }
}

/** Callback hooks invoked during live plan authentication. */
export interface PlanConnectCallbacks {
  /** Emit a browser URL and/or verification code notice onto the active attempt. */
  readonly onNotice: (notice: AiPlanConnectNotice) => void
  /** Request an interactive code/response from the modal when the CLI asks on stdin. */
  readonly onPrompt?: (prompt: Omit<AiPlanConnectPrompt, 'promptId'>) => Promise<string>
  /** Signal cancellation/timeout. */
  readonly signal: AbortSignal
  /** Open the verification URL on Host desktop/browser when appropriate. */
  readonly openExternal?: (url: string) => void
}

/** Result returned upon successful authentication against a downloaded plan binary. */
export interface PlanConnectOutcome {
  /** Account email reported by the provider when available. */
  readonly email?: string
  /** Initial models discovered immediately after sign-in. */
  readonly discoveredModels?: readonly AiPlanFreeModel[]
}

function readClaudeSignedInEmail(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const baseDir = env['CLAUDE_CONFIG_DIR']?.trim() || homedir()
  const candidates = [join(baseDir, '.claude.json'), join(homedir(), '.claude.json')]
  for (const file of candidates) {
    if (!existsSync(file)) continue
    try {
      const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'))
      const acct = prop(parsed, 'oauthAccount')
      const email = prop(acct, 'emailAddress')
      if (typeof email === 'string' && email.includes('@')) return email.trim()
    } catch {
      // Ignore malformed Claude config cache.
    }
  }
  return undefined
}

function createJsonRpcSender(
  stdin: NodeJS.WritableStream & { destroyed?: boolean; writableEnded?: boolean },
): (payload: Record<string, unknown>) => void {
  return (payload) => {
    if (stdin.destroyed !== true && stdin.writableEnded !== true) {
      stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...payload })}\n`)
    }
  }
}

function createConnectSettler(
  cleanup: () => void,
  resolve: (outcome: PlanConnectOutcome) => void,
  reject: (error: Error) => void,
): {
  readonly finishOk: (outcome: PlanConnectOutcome) => void
  readonly finishErr: (error: Error) => void
} {
  let settled = false
  return {
    finishOk: (outcome) => {
      if (settled) return
      settled = true
      cleanup()
      resolve(outcome)
    },
    finishErr: (error) => {
      if (settled) return
      settled = true
      cleanup()
      reject(error)
    },
  }
}

function decodeJwtEmail(token: unknown): string | undefined {
  if (typeof token !== 'string') return undefined
  const parts = token.split('.')
  const payloadPart = parts[1]
  if (parts.length < 2 || payloadPart === undefined) return undefined
  try {
    const payload: unknown = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'))
    const email = prop(payload, 'email')
    return typeof email === 'string' && email.includes('@') ? email.trim() : undefined
  } catch {
    return undefined
  }
}

function readCodexSignedInEmail(env: NodeJS.ProcessEnv = process.env): string | undefined {
  const codexHome = env['CODEX_HOME']?.trim() || join(homedir(), '.codex')
  const authFile = join(codexHome, 'auth.json')
  if (!existsSync(authFile)) return undefined
  try {
    const parsed: unknown = JSON.parse(readFileSync(authFile, 'utf8'))
    const direct = prop(parsed, 'email')
    if (typeof direct === 'string' && direct.includes('@')) return direct.trim()
    const tokens = prop(parsed, 'tokens')
    return decodeJwtEmail(prop(tokens, 'id_token'))
  } catch {
    return undefined
  }
}

function readSavedPlanEmail(planId: AiPlanId, env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (planId === 'antigravity') return readAntigravitySignedInEmail(env)
  if (planId === 'claude') return readClaudeSignedInEmail(env)
  if (planId === 'codex') return readCodexSignedInEmail(env)
  return undefined
}

interface BrowserCaptureHandle {
  readonly env: Readonly<Record<string, string>>
  readonly cleanup: () => void
}

function createBrowserCapture(onUrl: (url: string) => void): BrowserCaptureHandle {
  const dir = join(tmpdir(), `aethroxis-oauth-${randomUUID()}`)
  mkdirSync(dir, { recursive: true })
  const pageFile = join(dir, 'page')
  let browserCommand: string
  if (process.platform === 'win32') {
    browserCommand = join(dir, 'browser.cmd')
    writeFileSync(
      browserCommand,
      '@echo off\r\nsetlocal EnableDelayedExpansion\r\nset "address=%~1"\r\n>>"%~dp0page" echo(!address!\r\n',
      'utf8',
    )
  } else {
    browserCommand = join(dir, 'browser.sh')
    const escaped = pageFile.replaceAll('\'', '\'\\\'\'')
    const script = `#!/bin/sh\nprintf '%s\\n' "$1" >> '${escaped}'\n`
    for (const cmd of ['browser.sh', 'open', 'xdg-open']) {
      writeFileSync(join(dir, cmd), script, { mode: 0o700 })
    }
  }

  const seenUrls = new Set<string>()
  const pollTimer = setInterval(() => {
    if (!existsSync(pageFile)) return
    try {
      const lines = readFileSync(pageFile, 'utf8').split(/\r?\n/u).map(item => item.trim()).filter(Boolean)
      for (const raw of lines) {
        if (seenUrls.has(raw)) continue
        try {
          const parsed = new URL(raw)
          if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1')) {
            seenUrls.add(raw)
            onUrl(raw)
          }
        } catch {
          // Skip non-URL lines.
        }
      }
    } catch {
      // Retry on next tick if writer is mid-flush.
    }
  }, 250)

  const env: Record<string, string> = {
    BROWSER: browserCommand,
    ...process.platform === 'win32'
      ? {}
      : { PATH: [dir, process.env['PATH'] ?? ''].filter(Boolean).join(delimiter) },
  }

  return {
    env,
    cleanup: () => {
      clearInterval(pollTimer)
      try {
        rmSync(dir, { recursive: true, force: true })
      } catch {
        // Best-effort cleanup for disposable OAuth opener folder.
      }
    },
  }
}

/**
 * Execute OpenBot-faithful account/OAuth sign-in against a downloaded plan binary.
 * Supports ACP `authenticate` (`antigravity` Google `oauth-personal`, `cursor`,
 * `cline`, `devin`, `mistral`), Codex `app-server` ChatGPT login (`account/login/start`),
 * and CLI login/device-code flows (`claude`, `grok`, `copilot`, `kimi`, `muse`, `pi`).
 * @param planId - plan platform identifier.
 * @param binaryPath - resolved binary executable on disk.
 * @param callbacks - progress notice, interactive prompt, and cancellation handlers.
 * @returns resolved account email and discovered models.
 */
export async function authenticatePlanBinary(
  planId: AiPlanId,
  binaryPath: string,
  callbacks: PlanConnectCallbacks,
): Promise<PlanConnectOutcome> {
  if (planId === 'opencode') {
    return {}
  }

  if (planId === 'codex') {
    try {
      return await runCodexAppServerSignIn(binaryPath, callbacks)
    } catch (error: unknown) {
      if (callbacks.signal.aborted) throw error
      return runCliSignIn('codex', binaryPath, callbacks)
    }
  }

  if (planId === 'antigravity') {
    try {
      return await runAcpSignIn('antigravity', binaryPath, callbacks)
    } catch (error: unknown) {
      if (callbacks.signal.aborted) throw error
      return runAntigravityCodeSignIn(binaryPath, callbacks)
    }
  }

  if (planId === 'cursor' || planId === 'cline' || planId === 'mistral') {
    try {
      return await runAcpSignIn(planId, binaryPath, callbacks)
    } catch (error: unknown) {
      if (callbacks.signal.aborted) throw error
      if (planId === 'mistral') {
        return runAcpSignIn(planId, binaryPath, callbacks, 'browser-auth')
      }
      return runCliSignIn(planId, binaryPath, callbacks)
    }
  }

  if (planId === 'devin') {
    return runAcpSignIn(planId, binaryPath, callbacks)
  }

  if (planId === 'grok') {
    try {
      return await runCliSignIn('grok', binaryPath, callbacks, {
        args: ['--no-auto-update', 'login'],
        env: { GROK_OAUTH2_REFERRER: 'aethroxis' },
      })
    } catch (error: unknown) {
      if (callbacks.signal.aborted) throw error
      return runCliSignIn('grok', binaryPath, callbacks)
    }
  }

  return runCliSignIn(planId, binaryPath, callbacks)
}

function wireSignInChildLifecycle(options: {
  readonly planId: AiPlanId
  readonly binaryPath: string
  readonly child: ReturnType<typeof spawn>
  readonly childEnv: NodeJS.ProcessEnv
  readonly onOutputChunk: (chunk: string) => void
  readonly callbacks: PlanConnectCallbacks
  readonly extraCleanup?: () => void
}): Promise<PlanConnectOutcome> {
  const { planId, binaryPath, child, childEnv, onOutputChunk, callbacks, extraCleanup } = options
  const errTail: string[] = []
  return new Promise<PlanConnectOutcome>((resolve, reject) => {
    const cleanup = (): void => {
      extraCleanup?.()
      callbacks.signal.removeEventListener('abort', onAbort)
    }
    const onAbort = (): void => {
      cleanup()
      try {
        child.kill()
      } catch {
        // Ignore terminated child.
      }
      reject(new Error('Sign-in cancelled.'))
    }
    callbacks.signal.addEventListener('abort', onAbort, { once: true })

    child.stdout?.setEncoding('utf8')
    child.stdout?.on('data', onOutputChunk)
    child.stderr?.setEncoding('utf8')
    child.stderr?.on('data', (chunk: string) => {
      errTail.push(stripAnsi(chunk))
      onOutputChunk(chunk)
    })

    child.on('error', (error: Error) => {
      cleanup()
      reject(error)
    })

    child.on('close', (code: number | null) => {
      cleanup()
      if (callbacks.signal.aborted) return
      if (code === 0) {
        const email = readSavedPlanEmail(planId, childEnv)
        void discoverPlanModelsFor(planId, binaryPath, 10_000).then((discovered) => {
          resolve({
            ...email === undefined ? {} : { email },
            ...discovered.length > 0 ? { discoveredModels: discovered } : {},
          })
        })
        return
      }
      const detail = errTail.join('').trim()
      reject(new Error(detail.length > 0 ? detail.slice(-400) : `${planId} sign-in failed (exit code ${String(code)}).`))
    })
  })
}

async function runAntigravityCodeSignIn(
  binaryPath: string,
  callbacks: PlanConnectCallbacks,
): Promise<PlanConnectOutcome> {
  const { argv, extraEnv } = buildPlanAcpSpawn('antigravity')
  const useShell = process.platform === 'win32' && /\.(?:cmd|bat)$/iu.test(binaryPath)
  const seenUrls = new Set<string>()
  let prompted = false

  const emitAuthUrl = (rawUrl: string): void => {
    const url = normalizePlanAuthUrl(rawUrl, 'antigravity')
    if (seenUrls.has(url)) return
    seenUrls.add(url)
    callbacks.onNotice({
      message: 'Open Google Sign-In, approve access, and paste the verification code below:',
      url,
    })
    callbacks.openExternal?.(url)
  }

  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    ...extraEnv,
    WSL_DISTRO_NAME: 'OpenBot',
    SSH_CONNECTION: '127.0.0.1 0 127.0.0.1 0',
  }
  const child = spawn(binaryPath, [...argv, '--login'], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: childEnv,
    shell: useShell,
    windowsHide: true,
  })
  child.stdin.on('error', () => undefined)
  callbacks.onNotice({ message: 'Starting Google authorization-code sign-in for Gemini…' })

  const inspectText = (chunk: string): void => {
    const clean = stripAnsi(chunk)
    const parsed = parseCliAuthNotice(clean)
    if (parsed.url !== undefined) {
      emitAuthUrl(parsed.url)
    }
    if (
      !prompted
      && callbacks.onPrompt !== undefined
      && /(?:paste|enter).*(?:code|token)|authorization\s+code/iu.test(clean)
    ) {
      prompted = true
      void callbacks.onPrompt({
        kind: 'text',
        message: 'Paste the Google authorization code from your browser:',
        placeholder: 'Authorization code',
      }).then((answer) => {
        if (!child.stdin.destroyed && !child.stdin.writableEnded) {
          child.stdin.write(`${answer.trim()}\n`)
        }
      }).catch(() => undefined)
    }
  }

  return wireSignInChildLifecycle({
    planId: 'antigravity',
    binaryPath,
    child,
    childEnv,
    onOutputChunk: inspectText,
    callbacks,
  })
}

async function runCodexAppServerSignIn(
  binaryPath: string,
  callbacks: PlanConnectCallbacks,
): Promise<PlanConnectOutcome> {
  const useShell = process.platform === 'win32' && /\.(?:cmd|bat)$/iu.test(binaryPath)
  const child = spawn(binaryPath, ['app-server', '--listen', 'stdio://'], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env },
    shell: useShell,
    windowsHide: true,
  })
  child.stdin.on('error', () => undefined)
  const send = createJsonRpcSender(child.stdin)

  callbacks.onNotice({ message: 'Starting ChatGPT sign-in…' })

  return new Promise<PlanConnectOutcome>((resolve, reject) => {
    let loginId: string | undefined
    const cleanup = (): void => {
      callbacks.signal.removeEventListener('abort', onAbort)
      try {
        child.kill()
      } catch {
        // Ignore already terminated child.
      }
    }
    const { finishOk, finishErr } = createConnectSettler(cleanup, resolve, reject)
    const onAbort = (): void => { finishErr(new Error('Sign-in cancelled.')) }
    callbacks.signal.addEventListener('abort', onAbort, { once: true })

    let resolvedEmail: string | undefined
    const rl = createInterface({ input: child.stdout })
    rl.on('line', (line) => {
      let msg: unknown
      try {
        msg = JSON.parse(line)
      } catch {
        return
      }
      const id = prop(msg, 'id')
      const method = prop(msg, 'method')
      const result = prop(msg, 'result')
      const params = prop(msg, 'params')
      const err = prop(msg, 'error')

      if (err !== undefined && typeof id === 'number') {
        if (id === 4) {
          finishOk(resolvedEmail === undefined ? {} : { email: resolvedEmail })
          return
        }
        const msgText = prop(err, 'message')
        finishErr(new Error(typeof msgText === 'string' ? msgText : 'ChatGPT sign-in failed.'))
        return
      }

      if (id === 1 && result !== undefined) {
        send({ id: 2, method: 'account/login/start', params: { type: 'chatgpt' } })
        return
      }

      if (id === 2 && typeof result === 'object' && result !== null) {
        const lid = prop(result, 'loginId')
        const authUrl = prop(result, 'authUrl')
        loginId = typeof lid === 'string' ? lid : undefined
        if (typeof authUrl === 'string' && authUrl.startsWith('https://')) {
          callbacks.onNotice({ message: 'Open ChatGPT sign-in in your browser:', url: authUrl })
          callbacks.openExternal?.(authUrl)
        }
        return
      }

      if (method === 'account/login/completed' && typeof params === 'object' && params !== null) {
        const completedId = prop(params, 'loginId')
        if (loginId !== undefined && typeof completedId === 'string' && completedId !== loginId) return
        if (prop(params, 'success') === true) {
          send({ id: 3, method: 'account/read', params: { refreshToken: false } })
        } else {
          const reason = prop(params, 'error')
          finishErr(new Error(typeof reason === 'string' && reason.length > 0 ? reason : 'ChatGPT sign-in failed.'))
        }
        return
      }

      if (id === 3) {
        const acct = prop(result, 'account')
        const acctEmail = prop(acct, 'email')
        resolvedEmail = typeof acctEmail === 'string' && acctEmail.includes('@')
          ? acctEmail.trim()
          : readCodexSignedInEmail()
        send({ id: 4, method: 'model/list', params: {} })
        return
      }

      if (id === 4) {
        const discoveredModels = parseCodexModelListResult(result)
        finishOk({
          ...resolvedEmail === undefined ? {} : { email: resolvedEmail },
          ...discoveredModels.length > 0 ? { discoveredModels } : {},
        })
      }
    })

    child.on('error', (error: Error) => { finishErr(error) })
    child.on('exit', (code: number | null) => {
      finishErr(new Error(`Codex app-server exited before login completed (code ${String(code)}).`))
    })

    send({
      id: 1,
      method: 'initialize',
      params: {
        clientInfo: { name: 'aethroxis', title: 'Aethroxis', version: '0.2.0' },
        capabilities: { experimentalApi: true },
      },
    })
  })
}

async function runAcpSignIn(
  planId: AiPlanId,
  binaryPath: string,
  callbacks: PlanConnectCallbacks,
  methodOverride?: string,
): Promise<PlanConnectOutcome> {
  const methodId = methodOverride ?? (planId === 'antigravity'
    ? 'oauth-personal'
    : planId === 'cursor'
      ? 'cursor_login'
      : planId === 'devin'
        ? 'devin-browser'
        : planId === 'mistral'
          ? 'browser-auth-delegated'
          : 'cline')

  const { argv, extraEnv } = buildPlanAcpSpawn(planId)
  const useShell = process.platform === 'win32' && /\.(?:cmd|bat)$/iu.test(binaryPath)
  const seenUrls = new Set<string>()
  const emitNoticeUrl = (rawUrl: string, code?: string): void => {
    const url = normalizePlanAuthUrl(rawUrl, planId)
    if (seenUrls.has(url)) return
    seenUrls.add(url)
    callbacks.onNotice({
      message: planId === 'antigravity'
        ? 'Open Google Sign-In to authorize Gemini with your Google AI plan:'
        : 'Open this sign-in link in your browser:',
      url,
      ...code === undefined ? {} : { code },
    })
    callbacks.openExternal?.(url)
  }

  const browserCapture = createBrowserCapture((url) => { emitNoticeUrl(url) })
  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    ...extraEnv,
    ...browserCapture.env,
  }

  const child = spawn(binaryPath, [...argv], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: childEnv,
    shell: useShell,
    windowsHide: true,
  })
  child.stdin.on('error', () => undefined)
  const send = createJsonRpcSender(child.stdin)

  callbacks.onNotice({
    message: planId === 'antigravity'
      ? 'Sign in with your Google account in the browser window that opens.'
      : `Complete ${planId} account sign-in in your browser…`,
  })

  return new Promise<PlanConnectOutcome>((resolve, reject) => {
    const cleanup = (): void => {
      browserCapture.cleanup()
      callbacks.signal.removeEventListener('abort', onAbort)
      try {
        child.kill()
      } catch {
        // Ignore terminated child.
      }
    }
    const { finishOk, finishErr } = createConnectSettler(cleanup, resolve, reject)
    const onAbort = (): void => { finishErr(new Error('Sign-in cancelled.')) }
    callbacks.signal.addEventListener('abort', onAbort, { once: true })

    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => {
      const parsed = parseCliAuthNotice(chunk)
      if (parsed.url !== undefined) {
        emitNoticeUrl(parsed.url, parsed.code)
      }
    })

    const rl = createInterface({ input: child.stdout })
    rl.on('line', (line) => {
      let msg: unknown
      try {
        msg = JSON.parse(line)
      } catch {
        const parsed = parseCliAuthNotice(line)
        if (parsed.url !== undefined) {
          emitNoticeUrl(parsed.url, parsed.code)
        }
        return
      }
      const id = prop(msg, 'id')
      const err = prop(msg, 'error')
      const result = prop(msg, 'result')

      if (err !== undefined && typeof id === 'number') {
        const msgText = prop(err, 'message')
        finishErr(new Error(typeof msgText === 'string' ? msgText : `${planId} authentication failed.`))
        return
      }

      if (id === 1 && result !== undefined) {
        send({
          id: 2,
          method: 'authenticate',
          params: {
            methodId,
            ...methodId === 'browser-auth-delegated' ? { _meta: { action: 'start' } } : {},
          },
        })
        return
      }

      if (id === 2 && methodId === 'browser-auth-delegated') {
        const meta = prop(result, '_meta')
        const attempt = prop(meta, methodId)
        const signInUrl = prop(attempt, 'signInUrl')
        const attemptId = prop(attempt, 'attemptId')
        if (typeof signInUrl === 'string' && signInUrl.startsWith('https://') && typeof attemptId === 'string') {
          emitNoticeUrl(signInUrl)
          send({ id: 4, method: 'authenticate', params: { methodId, _meta: { action: 'complete', attemptId } } })
          return
        }
      }

      if (id === 2 || id === 4) {
        const email = readSavedPlanEmail(planId, childEnv)
        void discoverPlanModelsFor(planId, binaryPath, 10_000).then((discovered) => {
          finishOk({
            ...email === undefined ? {} : { email },
            ...discovered.length > 0 ? { discoveredModels: discovered } : {},
          })
        })
      }
    })

    child.on('error', (error: Error) => { finishErr(error) })
    child.on('exit', (code: number | null) => {
      finishErr(new Error(`${planId} sign-in process exited early (code ${String(code)}).`))
    })

    send({
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: 1,
        clientCapabilities: {
          fs: { readTextFile: false, writeTextFile: false },
          terminal: false,
          ...methodId === 'browser-auth-delegated' ? { _meta: { [methodId]: true } } : {},
        },
        clientInfo: { name: 'aethroxis', title: 'Aethroxis', version: '0.2.0' },
      },
    })
  })
}

async function runCliSignIn(
  planId: AiPlanId,
  binaryPath: string,
  callbacks: PlanConnectCallbacks,
  specOverride?: {
    readonly args: readonly string[]
    readonly env?: Readonly<Record<string, string>>
    readonly closeInput?: boolean
  },
): Promise<PlanConnectOutcome> {
  const argsByPlan: Partial<Record<AiPlanId, {
    readonly args: readonly string[]
    readonly env?: Readonly<Record<string, string>>
    readonly closeInput?: boolean
  }>> = {
    codex: { args: ['login', '--device-auth'] },
    claude: { args: ['auth', 'login', '--claudeai'], env: { DISABLE_AUTOUPDATER: '1' } },
    grok: { args: ['--no-auto-update', 'login', '--device-auth'], env: { GROK_OAUTH2_REFERRER: 'aethroxis' } },
    cursor: { args: ['login'], env: { NO_OPEN_BROWSER: '1' } },
    cline: { args: ['auth', '-p', 'cline'], env: { CLINE_NO_AUTO_UPDATE: '1' } },
    copilot: { args: ['login', '--device-code'], env: { COPILOT_AUTO_UPDATE: 'false' }, closeInput: true },
    kimi: { args: ['login'], env: { KIMI_CLI_NO_AUTO_UPDATE: '1' } },
    muse: { args: ['login'], env: { MUSE_NO_AUTO_UPDATE: '1' } },
    pi: { args: ['login'] },
  }
  const spec = specOverride ?? argsByPlan[planId] ?? { args: ['login'] }
  const useShell = process.platform === 'win32' && /\.(?:cmd|bat)$/iu.test(binaryPath)
  const seenKeys = new Set<string>()
  let promptedForCode = false

  const emitUrlNotice = (url: string, code?: string): void => {
    const normalizedUrl = normalizePlanAuthUrl(url, planId)
    const key = `${normalizedUrl}|${code ?? ''}`
    if (seenKeys.has(key)) return
    seenKeys.add(key)
    callbacks.onNotice({
      message: code !== undefined
        ? 'Open the verification link and enter this one-time code:'
        : 'Open this sign-in link in your browser:',
      url: normalizedUrl,
      ...code === undefined ? {} : { code },
    })
    callbacks.openExternal?.(normalizedUrl)
  }

  const browserCapture = createBrowserCapture((url) => { emitUrlNotice(url) })
  const childEnv: NodeJS.ProcessEnv = { ...process.env, ...spec.env, ...browserCapture.env }
  const child = spawn(binaryPath, [...spec.args], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: childEnv,
    shell: useShell,
    windowsHide: true,
  })
  child.stdin.on('error', () => undefined)
  if (spec.closeInput) {
    child.stdin.end()
  }

  callbacks.onNotice({ message: `Starting ${planId} sign-in…` })

  const inspectChunk = (chunk: string): void => {
    const clean = stripAnsi(chunk)
    const parsed = parseCliAuthNotice(clean)
    if (parsed.url !== undefined || parsed.code !== undefined) {
      if (parsed.url !== undefined) {
        emitUrlNotice(parsed.url, parsed.code)
      } else {
        const key = `|${parsed.code ?? ''}`
        if (!seenKeys.has(key)) {
          seenKeys.add(key)
          callbacks.onNotice({
            message: 'Enter this verification code on the sign-in page:',
            ...parsed.code === undefined ? {} : { code: parsed.code },
          })
        }
      }
    }
    if (
      !promptedForCode
      && callbacks.onPrompt !== undefined
      && /(?:paste|enter).*(?:code|token)|(?:authentication|authorization|verification)\s+code/iu.test(clean)
    ) {
      promptedForCode = true
      void callbacks.onPrompt({
        kind: 'text',
        message: 'Paste the verification code from your browser:',
        placeholder: 'Authorization code',
      }).then((answer) => {
        if (!child.stdin.destroyed && !child.stdin.writableEnded) {
          child.stdin.write(`${answer.trim()}\n`)
        }
      }).catch(() => undefined)
    }
  }

  return wireSignInChildLifecycle({
    planId,
    binaryPath,
    child,
    childEnv,
    onOutputChunk: inspectChunk,
    callbacks,
    extraCleanup: () => { browserCapture.cleanup() },
  })
}
