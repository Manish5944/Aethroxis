/**
 * Host CLI/ACP streaming adapters and OAuth/device-code/ACP authentication
 * runners for OpenBot-style downloadable AI subscription plan runtimes.
 *
 * @module @aethroxis/api-settings-controller/src/plan-adapters.ts
 */

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
export function buildPlanAcpSpawn(planId: AiPlanId, env: NodeJS.ProcessEnv = process.env): {
  readonly argv: readonly string[]
  readonly extraEnv: Readonly<Record<string, string>>
} {
  switch (planId) {
    case 'antigravity': {
      const geminiHome = env['GEMINI_HOME']?.trim() || join(homedir(), '.gemini')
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

  const send = (payload: Record<string, unknown>): void => {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...payload })}\n`)
  }

  return new Promise<readonly AiPlanFreeModel[]>((resolve) => {
    const models: AiPlanFreeModel[] = []
    let settled = false
    const done = (result: readonly AiPlanFreeModel[]): void => {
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

    const timer = setTimeout(() => { done(models) }, timeoutMs)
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

function parseNonAcpLine(planId: AiPlanId, line: string): { readonly kind: 'text' | 'reasoning'; readonly text: string } | undefined {
  try {
    const parsed: unknown = JSON.parse(line)
    if (planId === 'codex') {
      const msgType = prop(parsed, 'type')
      if (msgType === 'item.completed' || msgType === 'agent_message') {
        const item = prop(parsed, 'item')
        if (prop(item, 'type') === 'agent_message') {
          const text = prop(item, 'text')
          if (typeof text === 'string') return { kind: 'text', text }
        }
      }
    }
    if (planId === 'claude') {
      if (prop(parsed, 'type') === 'assistant') {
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

  if (planId === 'antigravity' || planId === 'cursor' || planId === 'cline' || planId === 'devin' || planId === 'mistral') {
    return runAcpSignIn(planId, binaryPath, callbacks)
  }

  return runCliSignIn(planId, binaryPath, callbacks)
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
        const email = typeof acctEmail === 'string' && acctEmail.includes('@')
          ? acctEmail.trim()
          : readCodexSignedInEmail()
        finishOk(email === undefined ? {} : { email })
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
): Promise<PlanConnectOutcome> {
  const methodId = planId === 'antigravity'
    ? 'oauth-personal'
    : planId === 'cursor'
      ? 'cursor_login'
      : planId === 'devin'
        ? 'devin-browser'
        : planId === 'mistral'
          ? 'browser-auth'
          : 'cline'

  const { argv, extraEnv } = buildPlanAcpSpawn(planId)
  const useShell = process.platform === 'win32' && /\.(?:cmd|bat)$/iu.test(binaryPath)
  const seenUrls = new Set<string>()
  const emitNoticeUrl = (url: string): void => {
    if (seenUrls.has(url)) return
    seenUrls.add(url)
    callbacks.onNotice({
      message: planId === 'antigravity'
        ? 'Open Google Sign-In to authorize Gemini with your Google AI plan:'
        : 'Open this sign-in link in your browser:',
      url,
    })
    callbacks.openExternal?.(url)
  }

  const browserCapture = createBrowserCapture(emitNoticeUrl)
  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    ...extraEnv,
    ...browserCapture.env,
    ...planId === 'antigravity' ? { WSL_DISTRO_NAME: 'OpenBot' } : {},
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
      if (parsed.url !== undefined && !seenUrls.has(parsed.url)) {
        seenUrls.add(parsed.url)
        callbacks.onNotice({
          message: 'Open this sign-in link in your browser:',
          url: parsed.url,
          ...parsed.code === undefined ? {} : { code: parsed.code },
        })
        callbacks.openExternal?.(parsed.url)
      }
    })

    const rl = createInterface({ input: child.stdout })
    rl.on('line', (line) => {
      let msg: unknown
      try {
        msg = JSON.parse(line)
      } catch {
        const parsed = parseCliAuthNotice(line)
        if (parsed.url !== undefined && !seenUrls.has(parsed.url)) {
          seenUrls.add(parsed.url)
          callbacks.onNotice({
            message: 'Open this sign-in link in your browser:',
            url: parsed.url,
            ...parsed.code === undefined ? {} : { code: parsed.code },
          })
          callbacks.openExternal?.(parsed.url)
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
        send({ id: 2, method: 'authenticate', params: { methodId } })
        return
      }

      if (id === 2) {
        const email = readSavedPlanEmail(planId, childEnv)
        void discoverAcpPlanModels(planId, binaryPath, 10_000).then((discovered) => {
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
        clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
        clientInfo: { name: 'aethroxis', title: 'Aethroxis', version: '0.2.0' },
      },
    })
  })
}

async function runCliSignIn(
  planId: AiPlanId,
  binaryPath: string,
  callbacks: PlanConnectCallbacks,
): Promise<PlanConnectOutcome> {
  const argsByPlan: Partial<Record<AiPlanId, { readonly args: readonly string[]; readonly env?: Readonly<Record<string, string>> }>> = {
    codex: { args: ['login', '--device-auth'] },
    claude: { args: ['auth', 'login', '--claudeai'], env: { DISABLE_AUTOUPDATER: '1' } },
    grok: { args: ['--no-auto-update', 'login', '--device-auth'], env: { GROK_OAUTH2_REFERRER: 'aethroxis' } },
    copilot: { args: ['login', '--device-code'], env: { COPILOT_AUTO_UPDATE: 'false' } },
    kimi: { args: ['login'], env: { KIMI_CLI_NO_AUTO_UPDATE: '1' } },
    muse: { args: ['login'], env: { MUSE_NO_AUTO_UPDATE: '1' } },
    pi: { args: ['login'] },
  }
  const spec = argsByPlan[planId] ?? { args: ['login'] }
  const useShell = process.platform === 'win32' && /\.(?:cmd|bat)$/iu.test(binaryPath)
  const seenKeys = new Set<string>()
  let promptedForCode = false

  const emitUrlNotice = (url: string, code?: string): void => {
    const key = `${url}|${code ?? ''}`
    if (seenKeys.has(key)) return
    seenKeys.add(key)
    callbacks.onNotice({
      message: code !== undefined
        ? 'Open the verification link and enter this one-time code:'
        : 'Open this sign-in link in your browser:',
      url,
      ...code === undefined ? {} : { code },
    })
    callbacks.openExternal?.(url)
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

  callbacks.onNotice({ message: `Starting ${planId} sign-in…` })
  const errTail: string[] = []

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
    if (!promptedForCode && callbacks.onPrompt !== undefined && /\bpaste\b.*\bcode\b|\benter\b.*\bcode\b/iu.test(clean)) {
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

  return new Promise<PlanConnectOutcome>((resolve, reject) => {
    const cleanup = (): void => {
      browserCapture.cleanup()
      callbacks.signal.removeEventListener('abort', onAbort)
    }
    const onAbort = (): void => {
      cleanup()
      try {
        child.kill()
      } catch {
        // Ignore exited child.
      }
      reject(new Error('Sign-in cancelled.'))
    }
    callbacks.signal.addEventListener('abort', onAbort, { once: true })

    child.stdout.setEncoding('utf8')
    child.stdout.on('data', inspectChunk)
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => {
      errTail.push(stripAnsi(chunk))
      inspectChunk(chunk)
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
        resolve(email === undefined ? {} : { email })
        return
      }
      const detail = errTail.join('').trim()
      reject(new Error(detail.length > 0 ? detail.slice(-400) : `${planId} sign-in failed (exit code ${String(code)}).`))
    })
  })
}
