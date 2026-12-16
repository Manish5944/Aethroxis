/**
 * Free-models runtime backed by `@opencode/cli` (`opencode --standalone`).
 *
 * Downloads the pinned, SHA-256-verified platform tarball from npm, extracts
 * only the `opencode` binary into `$AETHROXIS_HOME/runtimes/opencode/bin/`,
 * discovers free `opencode/*` models, persists metadata to `state.json`, and
 * registers an `opencode-free` {@link LlmAdapter} with `ctx.llm`.
 *
 * @module @aethroxis/api-settings-controller/src/opencode-runtime.ts
 */

import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { chmod, mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import type { Context } from '@aethroxis/cordis'
import { launchEnvironmentOf } from '@aethroxis/launch-environment'
import {
  LlmAdapter,
  LlmError,
  ProviderRequestId,
  ToolCallId,
} from '@aethroxis/llm'
import type {
  AdapterRegistrationHandle,
  GenerateOptions,
  LlmModelInfo,
  LlmProviderInfo,
  LlmResolvedModelInfo,
  StreamChunk,
} from '@aethroxis/llm'
import {
  buildOpenCodePrompt,
  DEFAULT_PLAN_REASONING,
  discoverAcpPlanModels,
  parseToolCallSegments,
  streamAcpPrompt,
} from './plan-adapters.ts'
import { cliSpawnTarget, OPENCODE_FREE_MODEL_FALLBACKS } from './plan-catalog.ts'
import { sha256Hex } from './runtime-archive.ts'
import type { AiPlanFreeModel, AiPlanFreeRuntimeState, AiPlanFreeRuntimeStatus } from './types.ts'

export { buildOpenCodePrompt, parseToolCallSegments }

/** LLM provider route id registered when OpenCode CLI models are enabled. */
export const OPENCODE_FREE_PROVIDER_ID = 'opencode-free'

/** Human-facing display name for the local OpenCode provider. */
export const OPENCODE_FREE_PROVIDER_NAME = 'OpenCode'
/** Pinned `@opencode/cli` release matching OpenBot's native runtime lock. */
const OPENCODE_CLI_VERSION = '2.4.5'
const DEFAULT_CONTEXT_WINDOW = 128_000
const DEFAULT_MAX_TOKENS = 16_384

interface PlatformTarballTarget {
  readonly version: string
  readonly pkgName: string
  readonly tarballPrefix: string
  readonly entryPath: string
  readonly binaryName: string
  readonly assetSha256: string
  readonly downloadBytes: number
}

interface PersistedOpenCodeState {
  readonly version: string
  readonly binaryPath: string
  readonly models: readonly AiPlanFreeModel[]
  readonly installedAt: string
}

/** Injectable I/O hooks used by unit tests to exercise install and streaming deterministically. */
export interface OpenCodeRuntimeInternals {
  /** Override root directory where `bin/` and `state.json` live. */
  readonly runtimeDir?: string
  /** Override host platform/arch detection when selecting a platform tarball. */
  readonly platform?: NodeJS.Platform
  /** Override CPU architecture detection when selecting a platform tarball. */
  readonly arch?: string
  /** Override the pinned tarball digest when a test supplies a synthesized archive. */
  readonly expectedSha256?: string
  /** Download binary tarball bytes, reporting bounded byte progress when known. */
  readonly downloadBytes?: (
    url: string,
    signal: AbortSignal,
    onProgress: (received: number, total?: number) => void,
  ) => Promise<Uint8Array>
  /** Execute a short non-streaming CLI command (e.g. `--version` or `models`). */
  readonly runCommand?: (binaryPath: string, args: readonly string[], signal: AbortSignal) => Promise<string>
  /** Optional ACP model discovery hook injected in tests. */
  readonly discoverAcpModels?: (binaryPath: string) => Promise<readonly AiPlanFreeModel[]>
  /** Spawn a streaming JSON turn against the installed CLI binary. */
  readonly streamCommand?: (
    binaryPath: string,
    args: readonly string[],
    env: NodeJS.ProcessEnv,
    signal?: AbortSignal,
  ) => AsyncIterable<string>
}

/**
 * Resolve the `@opencode/cli-*` npm package naming and binary archive path for this OS/arch.
 * @param platform - host operating system identifier.
 * @param arch - host CPU architecture string.
 * @returns package metadata and extracted binary paths for the target platform.
 */
export function resolveOpenCodeTarget(platform: NodeJS.Platform, arch: string): PlatformTarballTarget {
  if (platform === 'win32' && arch === 'x64') {
    return {
      version: OPENCODE_CLI_VERSION,
      pkgName: '@opencode/cli-windows-x64',
      tarballPrefix: 'cli-windows-x64',
      entryPath: 'package/bin/opencode.exe',
      binaryName: 'opencode.exe',
      assetSha256: 'ff0db34450e5f956b02398b6715d7a5ee64ec7a82fa5b8e0242426d9df7fd026',
      downloadBytes: 134901455,
    }
  }
  if (platform === 'darwin' && arch === 'arm64') {
    return {
      version: OPENCODE_CLI_VERSION,
      pkgName: '@opencode/cli-darwin-arm64',
      tarballPrefix: 'cli-darwin-arm64',
      entryPath: 'package/bin/opencode',
      binaryName: 'opencode',
      assetSha256: '6d3574347b05616daca69153ea3b0e571893466582be60c29f50e7a651bc079a',
      downloadBytes: 117366346,
    }
  }
  if (platform === 'darwin' && arch === 'x64') {
    return {
      version: OPENCODE_CLI_VERSION,
      pkgName: '@opencode/cli-darwin-x64',
      tarballPrefix: 'cli-darwin-x64',
      entryPath: 'package/bin/opencode',
      binaryName: 'opencode',
      assetSha256: '1d6a1adbefb1f7840a8fd97d0a33053c98ce17f8022b7d48c2a3bfbd9a328cfe',
      downloadBytes: 117617645,
    }
  }
  if (platform === 'linux' && arch === 'x64') {
    return {
      version: OPENCODE_CLI_VERSION,
      pkgName: '@opencode/cli-linux-x64',
      tarballPrefix: 'cli-linux-x64',
      entryPath: 'package/bin/opencode',
      binaryName: 'opencode',
      assetSha256: 'b8267b620dc96ff1b093c25a601226e315c346b9eb9a5ab0a8be5849ac871c7e',
      downloadBytes: 132779833,
    }
  }
  if (platform === 'linux' && arch === 'arm64') {
    return {
      version: OPENCODE_CLI_VERSION,
      pkgName: '@opencode/cli-linux-arm64',
      tarballPrefix: 'cli-linux-arm64',
      entryPath: 'package/bin/opencode',
      binaryName: 'opencode',
      assetSha256: '057ac6274a93efb63f6356d4f3f32b3c76873a787abcdbd913a540c841939bfa',
      downloadBytes: 130547971,
    }
  }
  throw new Error(`OpenCode CLI does not publish a prebuilt binary for ${platform}/${arch}.`)
}

const RECOMMENDED_FREE_ORDER = new Map<string, number>(
  OPENCODE_FREE_MODEL_FALLBACKS.map((model, index) => [model.id.toLowerCase(), index]),
)

function openCodeModelRank(model: AiPlanFreeModel): number {
  const idLower = model.id.toLowerCase()
  const rec = RECOMMENDED_FREE_ORDER.get(idLower)
  if (rec !== undefined) return rec
  if (idLower.startsWith('opencode/') && (idLower.endsWith('-free') || model.name.toLowerCase().includes('free'))) {
    return RECOMMENDED_FREE_ORDER.size
  }
  if (idLower.startsWith('opencode/') || idLower.startsWith('opencode-go/')) {
    return RECOMMENDED_FREE_ORDER.size + 1
  }
  return RECOMMENDED_FREE_ORDER.size + 2
}

/**
 * Merge live `opencode models` + ACP discovered models (both free and non-free)
 * with curated OpenBot recommended free models, sorted with recommended free
 * models first followed by paid `opencode/*`, `opencode-go/*`, and provider models.
 * @param primaryModels - models parsed from `opencode models` / ACP `session/new`.
 * @param extraModels - optional additional discovered model entries.
 * @returns merged, deduplicated, ranked OpenCode models list.
 */
export function mergeOpenCodeModels(
  primaryModels: readonly AiPlanFreeModel[],
  extraModels: readonly AiPlanFreeModel[] = [],
): AiPlanFreeModel[] {
  const byId = new Map<string, AiPlanFreeModel>()
  const combined = [...primaryModels, ...extraModels]
  const source = combined.length > 0 ? combined : OPENCODE_FREE_MODEL_FALLBACKS
  for (const model of source) {
    if (!byId.has(model.id)) {
      byId.set(model.id, model)
    }
  }
  return [...byId.values()].sort((a, b) => openCodeModelRank(a) - openCodeModelRank(b))
}

/**
 * Merge live `opencode models` output with curated OpenBot free models so OpenCode
 * exposes both free and non-free catalog models immediately after install or restart.
 * @param stdout - raw stdout from `opencode models` / `opencode models --standalone`.
 * @returns merged deduplicated models list.
 */
export function mergeOpenCodeFreeModels(stdout: string): AiPlanFreeModel[] {
  return mergeOpenCodeModels(parseOpenCodeModelsOutput(stdout))
}

/**
 * Extract one named regular-file entry from a `.tar.gz` buffer using only
 * Node's built-in `zlib`, handling USTAR `name`/`prefix` fields and PAX `path`
 * extensions cleanly without spawning external tools.
 * @param tarball - compressed `.tgz` payload.
 * @param targetEntry - normalized archive entry path (e.g. `package/bin/opencode`).
 * @returns exact uncompressed file bytes for `targetEntry`.
 */
export function extractTarGzEntry(tarball: Uint8Array, targetEntry: string): Uint8Array {
  const tar = gunzipSync(tarball)
  const expected = targetEntry.replaceAll('\\', '/').replace(/^\.\//, '')
  let offset = 0
  let paxPath: string | undefined

  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512)
    let allZero = true
    for (let i = 0; i < 512; i++) {
      if (header[i] !== 0) {
        allZero = false
        break
      }
    }
    if (allZero) break

    const rawName = decodeTarString(header.subarray(0, 100))
    const rawSize = decodeTarString(header.subarray(124, 136))
    const typeFlag = String.fromCharCode(header[156] ?? 0)
    const rawPrefix = decodeTarString(header.subarray(345, 500))
    const size = rawSize.length === 0 ? 0 : Number.parseInt(rawSize, 8)
    if (!Number.isFinite(size) || size < 0) {
      throw new Error(`Invalid tar entry size "${rawSize}" while extracting OpenCode CLI.`)
    }

    const dataStart = offset + 512
    const dataEnd = dataStart + size
    if (dataEnd > tar.length) {
      throw new Error('Truncated tar archive while extracting OpenCode CLI.')
    }

    const paddedBlocks = Math.ceil(size / 512) * 512
    offset = dataStart + paddedBlocks

    if (typeFlag === 'x') {
      paxPath = parsePaxPath(tar.subarray(dataStart, dataEnd).toString('utf8'))
      continue
    }

    const entryPath = (paxPath ?? (rawPrefix.length > 0 ? `${rawPrefix}/${rawName}` : rawName))
      .replaceAll('\\', '/')
      .replace(/^\.\//, '')
    paxPath = undefined

    if (entryPath === expected && (typeFlag === '0' || typeFlag === '\0' || typeFlag === '')) {
      return tar.subarray(dataStart, dataEnd)
    }
  }

  throw new Error(`OpenCode CLI archive did not contain "${targetEntry}".`)
}

function decodeTarString(slice: Uint8Array): string {
  const zero = slice.indexOf(0)
  const used = zero === -1 ? slice : slice.subarray(0, zero)
  return Buffer.from(used).toString('utf8').trim()
}

function parsePaxPath(paxText: string): string | undefined {
  for (const line of paxText.split('\n')) {
    const eq = line.indexOf('=')
    if (eq === -1) continue
    const space = line.indexOf(' ')
    if (space === -1 || space >= eq) continue
    const key = line.slice(space + 1, eq)
    if (key === 'path') return line.slice(eq + 1)
  }
  return undefined
}

const OPENCODE_MODEL_ID_LINE = /^[a-z0-9][a-z0-9._-]*\/[A-Za-z0-9._:@/-]+$/u

const PROVIDER_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  'opencode-go': 'OpenCode Go',
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  google: 'Google',
  xai: 'xAI',
  deepseek: 'DeepSeek',
  mistral: 'Mistral',
}

/**
 * Parse `opencode models` / `opencode models --standalone` stdout into structured model entries.
 * Preserves both free `opencode/*` models and non-free / connected provider models (`<provider>/<model>`).
 * @param stdout - raw stdout text printed by `opencode models`.
 * @returns deduplicated list of discovered `<provider>/<model>` entries.
 */
export function parseOpenCodeModelsOutput(stdout: string): AiPlanFreeModel[] {
  const seen = new Set<string>()
  const models: AiPlanFreeModel[] = []
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!OPENCODE_MODEL_ID_LINE.test(line)) continue
    if (seen.has(line)) continue
    seen.add(line)
    models.push({ id: line, name: formatOpenCodeModelName(line) })
  }
  return models
}

/**
 * Format `opencode/big-pickle`, `opencode/glm-4-free`, or `anthropic/claude-sonnet-4-6`
 * for human pickers.
 * @param modelId - raw model identifier returned by OpenCode CLI.
 * @returns normalized display title.
 */
export function formatOpenCodeModelName(modelId: string): string {
  const slash = modelId.indexOf('/')
  const prefix = slash > 0 ? modelId.slice(0, slash) : ''
  const slug = slash > 0 ? modelId.slice(slash + 1) : modelId
  if (slug.length === 0) return modelId
  const formattedSlug = slug
    .split(/[-_]+/)
    .filter(part => part.length > 0)
    .map((part) => {
      if (part === 'deepseek') return 'DeepSeek'
      if (part === 'glm') return 'GLM'
      if (part === 'gpt') return 'GPT'
      if (/^v\d/i.test(part)) return part.toUpperCase()
      const first = part.charAt(0)
      return first.toUpperCase() + part.slice(1)
    })
    .join(' ')
  if (prefix === '' || prefix === 'opencode') return formattedSlug
  const prefixLabel = PROVIDER_DISPLAY_NAMES[prefix.toLowerCase()] ?? prefix
  return `${prefixLabel} · ${formattedSlug}`
}

function resolveDefaultRuntimeDir(ctx: Context): string {
  const envHome = launchEnvironmentOf(ctx).get('AETHROXIS_HOME')?.value.trim()
  const baseHome = envHome !== undefined && envHome.length > 0 ? envHome : join(homedir(), '.aethroxis')
  return join(baseHome, 'runtimes', 'opencode')
}

function isAborted(signal: AbortSignal): boolean {
  return signal.aborted
}

async function defaultDownloadBytes(
  url: string,
  signal: AbortSignal,
  onProgress: (received: number, total?: number) => void,
): Promise<Uint8Array> {
  const response = await fetch(url, { signal })
  if (!response.ok || response.body === null) {
    throw new Error(`HTTP ${String(response.status)} downloading ${url}`)
  }
  const lengthHeader = response.headers.get('content-length')
  const total = lengthHeader !== null && /^\d+$/.test(lengthHeader) ? Number(lengthHeader) : undefined
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let received = 0
  try {
    while (true) {
      const next = await reader.read()
      if (next.done) break
      chunks.push(next.value)
      received += next.value.byteLength
      onProgress(received, total)
    }
  } finally {
    reader.releaseLock()
  }
  const buffer = new Uint8Array(received)
  let cursor = 0
  for (const chunk of chunks) {
    buffer.set(chunk, cursor)
    cursor += chunk.byteLength
  }
  return buffer
}

async function defaultRunCommand(binaryPath: string, args: readonly string[], signal: AbortSignal): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const target = cliSpawnTarget(binaryPath, args)
    const child = spawn(target.command, target.args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
      windowsHide: true,
      windowsVerbatimArguments: target.windowsVerbatimArguments,
    })
    const stdout: Buffer[] = []
    const stderr: Buffer[] = []
    let settled = false
    const finish = (cb: () => void): void => {
      if (settled) return
      settled = true
      signal.removeEventListener('abort', onAbort)
      cb()
    }
    const onAbort = (): void => {
      child.kill()
      finish(() => { reject(new Error('OpenCode command aborted')) })
    }
    if (signal.aborted) {
      onAbort()
      return
    }
    signal.addEventListener('abort', onAbort, { once: true })
    child.stdout.on('data', (chunk: Buffer) => { stdout.push(chunk) })
    child.stderr.on('data', (chunk: Buffer) => { stderr.push(chunk) })
    child.on('error', (error: Error) => {
      finish(() => { reject(error) })
    })
    child.on('close', (code: number | null) => {
      const out = Buffer.concat(stdout).toString('utf8')
      const err = Buffer.concat(stderr).toString('utf8').trim()
      if (code === 0) {
        finish(() => { resolve(out) })
      } else {
        finish(() => { reject(new Error(err.length > 0 ? err : `opencode exited with code ${String(code)}`)) })
      }
    })
  })
}

interface OpenCodeJsonEvent {
  readonly type?: string
  readonly part?: {
    readonly id?: string
    readonly type?: string
    readonly text?: string
    readonly tokens?: {
      readonly input?: number
      readonly output?: number
      readonly reasoning?: number
      readonly cache?: { readonly read?: number; readonly write?: number }
    }
  }
  readonly error?: {
    readonly name?: string
    readonly data?: {
      readonly message?: string
      readonly statusCode?: number
      readonly responseHeaders?: Record<string, string>
    }
  }
}

/** Host `LlmAdapter` streaming models through the downloaded local OpenCode binary (`opencode acp`). */
export class OpenCodeFreeAdapter extends LlmAdapter {
  private readonly getBinaryPath: () => string | undefined
  private readonly getModels: () => readonly AiPlanFreeModel[]
  private readonly customStreamCommand: OpenCodeRuntimeInternals['streamCommand']

  /** @param options - accessors for the currently installed OpenCode binary, discovered models, and optional test spawner. */
  constructor(options: {
    readonly getBinaryPath: () => string | undefined
    readonly getModels: () => readonly AiPlanFreeModel[]
    readonly streamCommand?: OpenCodeRuntimeInternals['streamCommand']
  }) {
    super()
    this.getBinaryPath = options.getBinaryPath
    this.getModels = options.getModels
    this.customStreamCommand = options.streamCommand
  }

  /** @inheritdoc */
  override providerInfo(provider: string): LlmProviderInfo {
    return { id: provider, name: OPENCODE_FREE_PROVIDER_NAME }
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
    const known = this.getModels().find(candidate => candidate.id === model)
    return Promise.resolve({
      provider,
      id: model,
      name: known?.name ?? formatOpenCodeModelName(model),
      inputModalities: ['text'],
      context: { contextWindow: DEFAULT_CONTEXT_WINDOW },
      defaultMaxTokens: DEFAULT_MAX_TOKENS,
      reasoning: DEFAULT_PLAN_REASONING,
    })
  }

  /** @inheritdoc */
  override async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    const binaryPath = this.getBinaryPath()
    if (binaryPath === undefined) {
      throw new LlmError('OpenCode CLI is not installed. Install it from Settings -> AI Plan first.', 'NO_ADAPTER')
    }

    const tempConfigPath = join(tmpdir(), `aethroxis-opencode-${randomUUID()}.json`)
    writeFileSync(
      tempConfigPath,
      JSON.stringify({
        $schema: 'https://opencode.ai/config.json',
        agent: { title: { disable: true } },
        permission: { '*': 'deny' },
      }),
      'utf8',
    )

    const fullModel = options.model.includes('/') ? options.model : `opencode/${options.model}`
    const env: NodeJS.ProcessEnv = { ...process.env, OPENCODE_CONFIG: tempConfigPath }

    const hasTools = (options.tools?.length ?? 0) > 0
    const seenByPartId = new Map<string, string>()
    let nextBlockIndex = 0
    let activeTextBlockIndex: number | undefined
    let accumulatedText = ''
    let activeReasoningBlockIndex: number | undefined
    let accumulatedReasoning = ''
    let inputTokens = 0
    let outputTokens = 0
    let cacheReadTokens = 0
    let emittedToolCall = false

    const flushReasoning = function* (): Iterable<StreamChunk> {
      if (activeReasoningBlockIndex === undefined) return
      yield {
        type: 'block-end',
        index: activeReasoningBlockIndex,
        block: { type: 'reasoning', text: accumulatedReasoning },
      }
      activeReasoningBlockIndex = undefined
      accumulatedReasoning = ''
    }

    const flushText = function* (): Iterable<StreamChunk> {
      if (activeTextBlockIndex === undefined) return
      yield {
        type: 'block-end',
        index: activeTextBlockIndex,
        block: { type: 'text', text: accumulatedText },
      }
      activeTextBlockIndex = undefined
      accumulatedText = ''
    }

    try {
      if (this.customStreamCommand === undefined) {
        // Run `opencode acp` over stdin/stdout JSON-RPC so prompts of any length never hit Windows ENAMETOOLONG.
        const acpOptions: GenerateOptions = { ...options, model: fullModel }
        for await (const line of streamAcpPrompt('opencode', binaryPath, acpOptions, {
          OPENCODE_CONFIG: tempConfigPath,
          OPENCODE_DISABLE_AUTOUPDATE: '1',
        })) {
          if (options.signal?.aborted) break
          let parsed: { kind?: string; text?: string }
          try {
            parsed = JSON.parse(line) as { kind?: string; text?: string }
          } catch {
            continue
          }
          if (parsed.kind === 'reasoning' && typeof parsed.text === 'string' && parsed.text.length > 0) {
            yield* flushText()
            if (activeReasoningBlockIndex === undefined) {
              activeReasoningBlockIndex = nextBlockIndex++
              yield { type: 'block-start', index: activeReasoningBlockIndex, blockType: 'reasoning' }
            }
            accumulatedReasoning += parsed.text
            yield { type: 'reasoning-delta', index: activeReasoningBlockIndex, text: parsed.text }
          } else if (parsed.kind === 'text' && typeof parsed.text === 'string' && parsed.text.length > 0) {
            yield* flushReasoning()
            if (hasTools && (parsed.text.includes('<aethroxis_tool_call') || accumulatedText.includes('<aethroxis_tool_call'))) {
              accumulatedText += parsed.text
              continue
            }
            if (activeTextBlockIndex === undefined) {
              activeTextBlockIndex = nextBlockIndex++
              yield { type: 'block-start', index: activeTextBlockIndex, blockType: 'text' }
            }
            accumulatedText += parsed.text
            yield { type: 'text-delta', index: activeTextBlockIndex, text: parsed.text }
          }
        }
      } else {
        const prompt = buildOpenCodePrompt(options)
        const args = ['run', '--standalone', '--format', 'json', '--auto', '--archived', '-m', fullModel, '--', prompt]
        for await (const line of this.customStreamCommand(binaryPath, args, env, options.signal)) {
          if (options.signal?.aborted) break
          let parsed: OpenCodeJsonEvent
          try {
            parsed = JSON.parse(line) as OpenCodeJsonEvent
          } catch {
            continue
          }

          if (parsed.type === 'error') {
            const message = parsed.error?.data?.message ?? parsed.error?.name ?? 'OpenCode model request failed'
            const status = parsed.error?.data?.statusCode
            const code = status === 429 ? 'RATE_LIMIT' : 'PROVIDER_ERROR'
            const requestIdHeader = parsed.error?.data?.responseHeaders?.['x-request-id']
            throw new LlmError(message, code, {
              ...status === undefined ? {} : { status },
              ...requestIdHeader === undefined || requestIdHeader.length === 0
                ? {}
                : { requestId: ProviderRequestId(requestIdHeader) },
            })
          }

          if (parsed.type === 'step_finish') {
            const tokens = parsed.part?.tokens
            if (tokens !== undefined) {
              inputTokens += tokens.input ?? 0
              outputTokens += (tokens.output ?? 0) + (tokens.reasoning ?? 0)
              cacheReadTokens += tokens.cache?.read ?? 0
            }
            continue
          }

          const partType = parsed.part?.type ?? parsed.type
          const partText = parsed.part?.text
          if (partText === undefined || partText.length === 0) continue

          const partKey = parsed.part?.id ?? `anon-${String(partType)}`
          const previous = seenByPartId.get(partKey) ?? ''
          const delta = partText.startsWith(previous) ? partText.slice(previous.length) : partText
          seenByPartId.set(partKey, partText)
          if (delta.length === 0) continue

          if (partType === 'reasoning' || partType === 'thinking') {
            yield* flushText()
            if (activeReasoningBlockIndex === undefined) {
              activeReasoningBlockIndex = nextBlockIndex++
              yield { type: 'block-start', index: activeReasoningBlockIndex, blockType: 'reasoning' }
            }
            accumulatedReasoning += delta
            yield { type: 'reasoning-delta', index: activeReasoningBlockIndex, text: delta }
            continue
          }

          if (partType === 'text') {
            yield* flushReasoning()
            if (hasTools && (delta.includes('<aethroxis_tool_call') || accumulatedText.includes('<aethroxis_tool_call'))) {
              accumulatedText += delta
              continue
            }
            if (activeTextBlockIndex === undefined) {
              activeTextBlockIndex = nextBlockIndex++
              yield { type: 'block-start', index: activeTextBlockIndex, blockType: 'text' }
            }
            accumulatedText += delta
            yield { type: 'text-delta', index: activeTextBlockIndex, text: delta }
          }
        }
      }

      if (options.signal?.aborted) {
        yield { type: 'finish', reason: { kind: 'aborted', failure: { message: 'OpenCode request aborted', code: 'ABORTED' } } }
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

      if (inputTokens > 0 || outputTokens > 0 || cacheReadTokens > 0) {
        yield {
          type: 'usage',
          usage: {
            inputTokens,
            outputTokens,
            ...cacheReadTokens > 0 ? { cacheReadTokens } : {},
          },
        }
      }
      yield { type: 'finish', reason: { kind: emittedToolCall ? 'tool-calls' : 'stop' } }
    } finally {
      try {
        rmSync(tempConfigPath, { force: true })
      } catch {
        // Best-effort cleanup for disposable temporary config file.
      }
    }
  }
}

/** Owns installation state and dynamic `LlmAdapter` registration for `@opencode/cli` free models. */
export class OpenCodeFreeRuntime {
  private readonly ctx: Context
  private readonly runtimeDir: string
  private readonly platform: NodeJS.Platform
  private readonly arch: string
  private readonly expectedSha256: string | undefined
  private readonly downloadBytesFn: NonNullable<OpenCodeRuntimeInternals['downloadBytes']>
  private readonly runCommandFn: NonNullable<OpenCodeRuntimeInternals['runCommand']>
  private readonly discoverAcpModelsFn: ((binaryPath: string) => Promise<readonly AiPlanFreeModel[]>) | undefined
  private readonly adapter: OpenCodeFreeAdapter

  private status: AiPlanFreeRuntimeStatus = 'not_installed'
  private phase: string | undefined
  private progressPercent: number | undefined
  private version: string | undefined
  private binaryPath: string | undefined
  private error: string | undefined
  private models: readonly AiPlanFreeModel[] = []
  private installAbort: AbortController | undefined
  private readonly lifecycleAbort = new AbortController()
  private registration: AdapterRegistrationHandle | undefined

  /**
   * Initialize runtime state from persisted disk metadata and attach to `ctx.llm`
   * whenever the LLM service mounts on this Context.
   * @param ctx - Host context owning plugin lifetime.
   * @param internals - optional filesystem/network overrides for tests.
   */
  constructor(ctx: Context, internals: OpenCodeRuntimeInternals = {}) {
    this.ctx = ctx
    this.runtimeDir = internals.runtimeDir ?? resolveDefaultRuntimeDir(ctx)
    this.platform = internals.platform ?? process.platform
    this.arch = internals.arch ?? process.arch
    this.expectedSha256 = internals.expectedSha256
    this.downloadBytesFn = internals.downloadBytes ?? defaultDownloadBytes
    this.runCommandFn = internals.runCommand ?? defaultRunCommand
    this.discoverAcpModelsFn = internals.discoverAcpModels
      ?? (internals.runCommand === undefined
        ? (binaryPath => discoverAcpPlanModels('opencode', binaryPath, 12_000))
        : undefined)
    this.adapter = new OpenCodeFreeAdapter({
      getBinaryPath: () => this.status === 'installed' ? this.binaryPath : undefined,
      getModels: () => this.models,
      ...internals.streamCommand === undefined ? {} : { streamCommand: internals.streamCommand },
    })

    ctx.effect(() => () => {
      this.lifecycleAbort.abort()
      this.installAbort?.abort()
    })

    this.restoreFromDisk()
    ctx.inject(['llm'], (llmCtx) => {
      if (this.status === 'installed') {
        this.registerOnLlm(llmCtx)
      }
    })
    if (this.status === 'installed' && internals.runCommand === undefined) {
      void this.refreshModels(this.lifecycleAbort.signal).catch(() => {})
    }
  }

  /**
   * Return a clean, immutable view of the free-models runtime state.
   * @returns current OpenCode runtime installation status and discovered models.
   */
  getState(): AiPlanFreeRuntimeState {
    return {
      provider: OPENCODE_FREE_PROVIDER_ID,
      status: this.status,
      ...this.phase === undefined ? {} : { phase: this.phase },
      ...this.progressPercent === undefined ? {} : { progressPercent: this.progressPercent },
      ...this.version === undefined ? {} : { version: this.version },
      ...this.binaryPath === undefined ? {} : { binaryPath: this.binaryPath },
      ...this.error === undefined ? {} : { error: this.error },
      models: [...this.models],
    }
  }

  /**
   * Begin downloading and configuring `@opencode/cli` if not already installing or installed.
   * @returns immediate runtime status snapshot.
   */
  startInstall(): AiPlanFreeRuntimeState {
    if (this.status === 'installing' || this.status === 'installed') {
      return this.getState()
    }
    this.installAbort?.abort()
    const abort = new AbortController()
    this.installAbort = abort
    this.status = 'installing'
    this.phase = 'preparing'
    this.progressPercent = 8
    this.error = undefined
    void this.runInstall(abort)
    return this.getState()
  }

  /**
   * Abort an in-flight download/installation and return to `not_installed`.
   * @returns updated runtime status snapshot.
   */
  cancelInstall(): AiPlanFreeRuntimeState {
    if (this.status === 'installing') {
      this.installAbort?.abort()
      this.installAbort = undefined
      this.status = 'not_installed'
      this.phase = undefined
      this.progressPercent = undefined
      this.error = undefined
    }
    return this.getState()
  }

  /**
   * Dispose the registered `opencode-free` adapter and delete the downloaded binary/state.
   * @returns reset free-models runtime status after disk cleanup.
   */
  async uninstall(): Promise<AiPlanFreeRuntimeState> {
    this.installAbort?.abort()
    this.installAbort = undefined
    this.registration?.()
    this.registration = undefined
    this.status = 'not_installed'
    this.phase = undefined
    this.progressPercent = undefined
    this.version = undefined
    this.binaryPath = undefined
    this.error = undefined
    this.models = []
    await rm(this.runtimeDir, { recursive: true, force: true })
    return this.getState()
  }

  /**
   * Re-query the installed OpenCode binary (`opencode acp` and `opencode models`)
   * to refresh both free and non-free models, then update persisted state.json and `ctx.llm`.
   * @param signal - optional abort signal cancelling refresh if host shuts down.
   * @returns refreshed OpenCode runtime state.
   */
  async refreshModels(signal: AbortSignal = this.lifecycleAbort.signal): Promise<AiPlanFreeRuntimeState> {
    const binaryPath = this.binaryPath
    if (this.status !== 'installed' || binaryPath === undefined || !existsSync(binaryPath)) {
      return this.getState()
    }
    const discovered = await this.discoverAllModels(binaryPath, signal)
    if (signal.aborted) {
      return this.getState()
    }
    this.models = discovered
    if (this.version !== undefined) {
      const persisted: PersistedOpenCodeState = {
        version: this.version,
        binaryPath,
        models: discovered,
        installedAt: new Date().toISOString(),
      }
      mkdirSync(dirname(this.stateFilePath()), { recursive: true })
      await writeFile(this.stateFilePath(), `${JSON.stringify(persisted, null, 2)}\n`, 'utf8')
    }
    this.registerOnLlm()
    return this.getState()
  }

  private async discoverAllModels(binaryPath: string, signal: AbortSignal): Promise<readonly AiPlanFreeModel[]> {
    const cliOutputs: AiPlanFreeModel[] = []
    for (const modelArgs of [['models'], ['models', '--standalone']] as const) {
      try {
        const out = await this.runCommandFn(binaryPath, [...modelArgs], signal)
        cliOutputs.push(...parseOpenCodeModelsOutput(out))
      } catch (err: unknown) {
        if (isAborted(signal)) throw err
      }
    }
    let acpModels: readonly AiPlanFreeModel[] = []
    if (this.discoverAcpModelsFn !== undefined) {
      try {
        acpModels = await this.discoverAcpModelsFn(binaryPath)
      } catch {
        // Offline or headless ACP handshake errors fall back cleanly to CLI + fallback catalog.
      }
    }
    return mergeOpenCodeModels(cliOutputs, acpModels)
  }

  private stateFilePath(): string {
    return join(this.runtimeDir, 'state.json')
  }

  private restoreFromDisk(): void {
    const statePath = this.stateFilePath()
    if (!existsSync(statePath)) return
    try {
      const parsed = JSON.parse(readFileSync(statePath, 'utf8')) as Partial<PersistedOpenCodeState>
      if (typeof parsed.binaryPath === 'string' && parsed.binaryPath.length > 0 && existsSync(parsed.binaryPath)) {
        this.binaryPath = parsed.binaryPath
        this.version = typeof parsed.version === 'string' ? parsed.version : undefined
        const restored = Array.isArray(parsed.models)
          ? parsed.models.filter((item: unknown): item is AiPlanFreeModel => {
            if (typeof item !== 'object' || item === null) return false
            return typeof Reflect.get(item, 'id') === 'string' && typeof Reflect.get(item, 'name') === 'string'
          })
          : []
        this.models = restored.length > 0 ? restored : [...OPENCODE_FREE_MODEL_FALLBACKS]
        this.status = 'installed'
      }
    } catch {
      // Corrupt state file leaves runtime unconfigured so user can reinstall cleanly.
    }
  }

  private registerOnLlm(targetCtx: Context = this.ctx): void {
    const llm = targetCtx.get('llm')
    if (llm === undefined) return
    if (this.registration !== undefined) {
      this.registration.replace([OPENCODE_FREE_PROVIDER_ID])
      return
    }
    try {
      this.registration = llm.registerAdapter([OPENCODE_FREE_PROVIDER_ID], this.adapter)
    } catch (error: unknown) {
      this.ctx.logger.warn('ai-plan: failed to register opencode-free LLM adapter')
      this.ctx.logger.warn(error)
    }
  }

  private async runInstall(abort: AbortController): Promise<void> {
    const { signal } = abort
    try {
      const target = resolveOpenCodeTarget(this.platform, this.arch)

      if (isAborted(signal)) return
      this.phase = 'downloading'
      this.progressPercent = 15
      const tarballUrl = `https://registry.npmjs.org/${target.pkgName}/-/${target.tarballPrefix}-${target.version}.tgz`
      const tarball = await this.downloadBytesFn(tarballUrl, signal, (received, total) => {
        if (isAborted(signal)) return
        const denom = total !== undefined && total > 0 ? total : target.downloadBytes
        if (denom > 0) {
          this.progressPercent = Math.min(78, Math.max(15, Math.round(15 + (received / denom) * 63)))
        }
      })

      if (isAborted(signal)) return
      this.phase = 'verifying'
      this.progressPercent = 80
      if (sha256Hex(tarball) !== (this.expectedSha256 ?? target.assetSha256)) {
        throw new Error(`Downloaded @opencode/cli ${target.version} tarball failed SHA-256 verification.`)
      }

      this.phase = 'extracting'
      this.progressPercent = 82
      const binaryBytes = extractTarGzEntry(tarball, target.entryPath)

      const binDir = join(this.runtimeDir, 'bin')
      await mkdir(binDir, { recursive: true })
      const finalBinaryPath = join(binDir, target.binaryName)
      const tempBinaryPath = `${finalBinaryPath}.tmp-${randomUUID()}`
      await writeFile(tempBinaryPath, binaryBytes)
      if (this.platform !== 'win32') {
        await chmod(tempBinaryPath, 0o755)
      }
      await rename(tempBinaryPath, finalBinaryPath)

      if (isAborted(signal)) return
      this.phase = 'verifying'
      this.progressPercent = 92
      await this.runCommandFn(finalBinaryPath, ['--version'], signal)
      const models = await this.discoverAllModels(finalBinaryPath, signal)

      if (isAborted(signal)) return
      const persisted: PersistedOpenCodeState = {
        version: target.version,
        binaryPath: finalBinaryPath,
        models,
        installedAt: new Date().toISOString(),
      }
      mkdirSync(dirname(this.stateFilePath()), { recursive: true })
      await writeFile(this.stateFilePath(), `${JSON.stringify(persisted, null, 2)}\n`, 'utf8')

      this.binaryPath = finalBinaryPath
      this.version = target.version
      this.models = models
      this.status = 'installed'
      this.phase = undefined
      this.progressPercent = 100
      this.error = undefined
      this.installAbort = undefined
      this.registerOnLlm()
    } catch (error: unknown) {
      if (signal.aborted) return
      this.installAbort = undefined
      this.status = 'error'
      this.phase = undefined
      this.progressPercent = undefined
      this.error = error instanceof Error ? error.message : String(error)
    }
  }
}
