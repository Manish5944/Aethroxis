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
  ToolCallId,
} from '@aethroxis/llm'
import type {
  GenerateOptions,
  LlmModelInfo,
  LlmProviderInfo,
  LlmResolvedModelInfo,
  StreamChunk,
} from '@aethroxis/llm'
import type { PlanCatalogEntry } from './plan-catalog.ts'
import { buildOpenCodePrompt, parseToolCallSegments } from './opencode-runtime.ts'
import type { AiPlanConnectNotice, AiPlanFreeModel, AiPlanId } from './types.ts'

const DEFAULT_CONTEXT_WINDOW = 200_000
const DEFAULT_MAX_TOKENS = 16_384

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
    || planId === 'cursor'
    || planId === 'cline'
    || planId === 'kimi'
    || planId === 'devin'
    || planId === 'copilot'
    || planId === 'mistral'
}

/**
 * Read signed-in Google account email stored by Google Antigravity CLI when present.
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
      if (typeof active === 'string' && active.includes('@')) return active
    } catch {
      // Ignore malformed Google account cache; email remains optional metadata.
    }
  }
  return undefined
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
        const modelsMeta = prop(result, 'models')
        const available = prop(modelsMeta, 'availableModels')
        if (Array.isArray(available)) {
          for (const entry of available) {
            const modelId = prop(entry, 'modelId')
            const name = prop(entry, 'name')
            if (typeof modelId === 'string' && modelId.length > 0) {
              models.push({
                id: modelId,
                name: typeof name === 'string' && name.length > 0 ? name : modelId,
              })
            }
          }
        }
        done(models)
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

async function* streamAcpPrompt(
  planId: AiPlanId,
  binaryPath: string,
  options: GenerateOptions,
): AsyncIterable<string> {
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

  const chunks: string[] = []
  let wake: (() => void) | undefined
  const loopState: { ended: boolean; failure: Error | undefined; sessionId: string | undefined } = {
    ended: false,
    failure: undefined,
    sessionId: undefined,
  }

  const signalWake = (): void => {
    const fn = wake
    wake = undefined
    fn?.()
  }

  const promptText = buildOpenCodePrompt(options)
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
      send({ id, error: { code: -32601, message: 'Method not found' } })
      return
    }

    if (err !== undefined && typeof id === 'number') {
      const msgText = prop(err, 'message')
      loopState.failure = new LlmError(typeof msgText === 'string' ? msgText : 'ACP request failed', 'PROVIDER_ERROR')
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
      send({ id: 3, method: 'session/set_model', params: { sessionId: loopState.sessionId, modelId: options.model } })
      return
    }

    if (id === 3 && loopState.sessionId !== undefined) {
      send({
        id: 4,
        method: 'session/prompt',
        params: {
          sessionId: loopState.sessionId,
          prompt: [{ type: 'text', text: promptText }],
        },
      })
      return
    }

    if (id === 4) {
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
  child.on('exit', () => {
    if (!loopState.ended) {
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
  readonly stdinText?: string
  readonly extraEnv: Readonly<Record<string, string>>
} {
  switch (planId) {
    case 'codex':
      return {
        args: ['exec', '--json', '--skip-git-repo-check', '-m', model, '-'],
        stdinText: prompt,
        extraEnv: {},
      }
    case 'claude':
      return {
        args: ['-p', '--output-format', 'stream-json', '--verbose', '--model', model, '--tools', '', prompt],
        extraEnv: { DISABLE_AUTOUPDATER: '1' },
      }
    case 'grok':
      return {
        args: ['--no-auto-update', '-p', prompt],
        extraEnv: {},
      }
    case 'muse':
      return {
        args: ['-p', prompt],
        extraEnv: { MUSE_NO_AUTO_UPDATE: '1' },
      }
    case 'pi':
    default:
      return {
        args: ['-p', '--mode', 'json', '--model', model, prompt],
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

/**
 * Execute OpenBot-faithful account/OAuth sign-in against a downloaded plan binary.
 * Supports ACP `authenticate` (`antigravity` Google `oauth-personal`, `cursor`,
 * `cline`, `devin`, `mistral`) and CLI login/device-code flows (`codex`, `claude`,
 * `grok`, `copilot`, `kimi`, `muse`, `pi`).
 * @param planId - plan platform identifier.
 * @param binaryPath - resolved binary executable on disk.
 * @param callbacks - progress notice and cancellation handlers.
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

  if (planId === 'antigravity' || planId === 'cursor' || planId === 'cline' || planId === 'devin' || planId === 'mistral') {
    return runAcpSignIn(planId, binaryPath, callbacks)
  }

  return runCliSignIn(planId, binaryPath, callbacks)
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

  // Capture POSIX opener redirects so headless/web setups can click the Google/Devin link directly.
  let openerDir: string | undefined
  let pagePath: string | undefined
  let pollTimer: ReturnType<typeof setInterval> | undefined
  const seenUrls = new Set<string>()
  if (process.platform !== 'win32') {
    openerDir = join(tmpdir(), `aethroxis-opener-${randomUUID()}`)
    mkdirSync(openerDir, { recursive: true })
    pagePath = join(openerDir, 'page')
    const escapedPath = pagePath.replaceAll('\'', '\'\\\'\'')
    const script = `#!/bin/sh\nprintf '%s\\n' "$1" >> '${escapedPath}'\n`
    for (const cmd of ['open', 'xdg-open']) {
      writeFileSync(join(openerDir, cmd), script, { mode: 0o700 })
    }
  }

  const childEnv: NodeJS.ProcessEnv = {
    ...process.env,
    ...extraEnv,
    ...openerDir === undefined ? {} : { PATH: [openerDir, process.env['PATH'] ?? ''].filter(Boolean).join(delimiter) },
  }

  const child = spawn(binaryPath, [...argv], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: childEnv,
    shell: useShell,
    windowsHide: true,
  })

  const send = (payload: Record<string, unknown>): void => {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...payload })}\n`)
  }

  callbacks.onNotice({
    message: planId === 'antigravity'
      ? 'Sign in with your Google account in the browser window that opens.'
      : `Complete ${planId} account sign-in in your browser…`,
  })

  return new Promise<PlanConnectOutcome>((resolve, reject) => {
    let settled = false
    const cleanup = (): void => {
      if (pollTimer !== undefined) clearInterval(pollTimer)
      callbacks.signal.removeEventListener('abort', onAbort)
      try {
        child.kill()
      } catch {
        // Ignore terminated child.
      }
      if (openerDir !== undefined) {
        try {
          rmSync(openerDir, { recursive: true, force: true })
        } catch {
          // Best-effort temp cleanup.
        }
      }
    }
    const finishOk = (outcome: PlanConnectOutcome): void => {
      if (settled) return
      settled = true
      cleanup()
      resolve(outcome)
    }
    const finishErr = (error: Error): void => {
      if (settled) return
      settled = true
      cleanup()
      reject(error)
    }
    const onAbort = (): void => { finishErr(new Error('Sign-in cancelled.')) }
    callbacks.signal.addEventListener('abort', onAbort, { once: true })

    if (pagePath !== undefined) {
      const targetPage = pagePath
      pollTimer = setInterval(() => {
        if (!existsSync(targetPage)) return
        try {
          const lines = readFileSync(targetPage, 'utf8').split(/\r?\n/).map(item => item.trim()).filter(Boolean)
          for (const url of lines) {
            if (seenUrls.has(url)) continue
            seenUrls.add(url)
            callbacks.onNotice({
              message: planId === 'antigravity'
                ? 'Open Google Sign-In to authorize Gemini with your Google AI plan:'
                : 'Open the verification link below to complete sign-in:',
              url,
            })
            callbacks.openExternal?.(url)
          }
        } catch {
          // Retry on next tick if writer is mid-flush.
        }
      }, 250)
    }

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
        const email = planId === 'antigravity' ? readAntigravitySignedInEmail(childEnv) : undefined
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
      if (!settled) {
        finishErr(new Error(`${planId} sign-in process exited early (code ${String(code)}).`))
      }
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
    grok: { args: ['--no-auto-update', 'login', '--device-auth'] },
    copilot: { args: ['login', '--device-code'], env: { COPILOT_AUTO_UPDATE: 'false' } },
    kimi: { args: ['login'], env: { KIMI_CLI_NO_AUTO_UPDATE: '1' } },
    muse: { args: ['login'], env: { MUSE_NO_AUTO_UPDATE: '1' } },
    pi: { args: ['login'] },
  }
  const spec = argsByPlan[planId] ?? { args: ['login'] }
  const useShell = process.platform === 'win32' && /\.(?:cmd|bat)$/iu.test(binaryPath)
  const child = spawn(binaryPath, [...spec.args], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...spec.env },
    shell: useShell,
    windowsHide: true,
  })

  callbacks.onNotice({ message: `Starting ${planId} sign-in…` })
  const seenKeys = new Set<string>()
  const errTail: string[] = []

  const inspectChunk = (chunk: string): void => {
    const parsed = parseCliAuthNotice(chunk)
    const key = `${parsed.url ?? ''}|${parsed.code ?? ''}`
    if ((parsed.url !== undefined || parsed.code !== undefined) && !seenKeys.has(key)) {
      seenKeys.add(key)
      callbacks.onNotice({
        message: parsed.code !== undefined
          ? 'Open the verification link and enter this one-time code:'
          : 'Open this sign-in link in your browser:',
        ...parsed.url === undefined ? {} : { url: parsed.url },
        ...parsed.code === undefined ? {} : { code: parsed.code },
      })
      if (parsed.url !== undefined) callbacks.openExternal?.(parsed.url)
    }
  }

  return new Promise<PlanConnectOutcome>((resolve, reject) => {
    const onAbort = (): void => {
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
      callbacks.signal.removeEventListener('abort', onAbort)
      reject(error)
    })

    child.on('close', (code: number | null) => {
      callbacks.signal.removeEventListener('abort', onAbort)
      if (callbacks.signal.aborted) return
      if (code === 0) {
        resolve({})
        return
      }
      const detail = errTail.join('').trim()
      reject(new Error(detail.length > 0 ? detail.slice(-400) : `${planId} sign-in failed (exit code ${String(code)}).`))
    })
  })
}
