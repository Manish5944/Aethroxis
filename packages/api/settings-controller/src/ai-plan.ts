/**
 * Host owner of the `aiPlan` Remote namespace: manages OpenBot-style
 * downloadable CLI runtimes (`codex`, `claude`, `antigravity`, `grok`,
 * `cursor`, `cline`, `kimi`, `devin`, `copilot`, `mistral`, `pi`, `muse`,
 * `opencode`), live Google/OAuth/device-code/ACP account sign-in, persistent
 * plan state, and dynamic `LlmAdapter` registration on `ctx.llm`.
 *
 * @module @aethroxis/api-settings-controller/src/ai-plan.ts
 */

import type {} from '@aethroxis/agent-default-model'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chmod, mkdir, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { Context } from '@aethroxis/cordis'
import { launchEnvironmentOf } from '@aethroxis/launch-environment'
import type { AdapterRegistrationHandle } from '@aethroxis/llm'
import { Remote, RemoteError, TypertRemoteService } from '@aethroxis/typert-protocol'
import { z } from 'zod'
import { OpenCodeFreeRuntime, type OpenCodeRuntimeInternals } from './opencode-runtime.ts'
import {
  authenticatePlanBinary,
  discoverPlanModelsFor,
  PlanCliAdapter,
  type PlanConnectCallbacks,
  type PlanConnectOutcome,
  type PlanExecutionHooks,
} from './plan-adapters.ts'
import {
  findPlanCatalogEntry,
  findSystemPlanBinary,
  PLAN_CATALOG,
  type PlanCatalogEntry,
  type PlanTargetPlatform,
  resolvePlanDownloadSpec,
  resolvePlanTargetPlatform,
  validatePlanBinarySync,
} from './plan-catalog.ts'
import { extractTarGzTree, extractZipTree, sha256Hex } from './runtime-archive.ts'
import type {
  AiPlanConnectAttemptStatus,
  AiPlanConnectAttemptView,
  AiPlanConnectNotice,
  AiPlanConnectPrompt,
  AiPlanFreeModel,
  AiPlanFreeRuntimeState,
  AiPlanId,
  AiPlanInfo,
  AiPlanRuntimeStatus,
  AiPlanState,
} from './types.ts'

const ALL_PLAN_IDS = [
  'codex',
  'claude',
  'antigravity',
  'grok',
  'cursor',
  'cline',
  'kimi',
  'devin',
  'copilot',
  'mistral',
  'pi',
  'muse',
  'opencode',
] as const satisfies readonly AiPlanId[]

const planIdSchema = z.enum(ALL_PLAN_IDS)
const attemptIdSchema = z.object({ attemptId: z.string().min(1) })
const submitPromptSchema = z.object({
  attemptId: z.string().min(1),
  promptId: z.string().min(1),
  answer: z.string(),
})
const setDefaultModelSchema = z.object({
  provider: z.string().min(1),
  model: z.string().min(1),
})

function parseRequest<T>(method: string, schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value)
  if (!parsed.success) {
    throw new RemoteError('gateway/bad-request', `invalid payload for ${method}`, { issues: parsed.error.issues })
  }
  return parsed.data
}

interface PendingPromptState {
  readonly prompt: AiPlanConnectPrompt
  resolve: (answer: string) => void
  reject: (reason: Error) => void
  cleanup?: () => void
}

interface ActiveAttemptRecord {
  readonly attemptId: string
  readonly planId: AiPlanId
  readonly abortController: AbortController
  status: AiPlanConnectAttemptStatus
  notices: AiPlanConnectNotice[]
  pendingPrompt?: PendingPromptState | undefined
  error?: string
}

interface PersistedPlanRecord {
  readonly binaryPath?: string
  readonly runtimeSource?: 'managed' | 'system'
  readonly version?: string
  readonly connected?: boolean
  readonly email?: string
  readonly models?: readonly AiPlanFreeModel[]
}

interface PlanRuntimeSlot {
  runtimeStatus: AiPlanRuntimeStatus
  runtimeSource?: 'managed' | 'system' | undefined
  binaryPath?: string | undefined
  version?: string | undefined
  downloadPhase?: string | undefined
  progressPercent?: number | undefined
  downloadError?: string | undefined
  connected: boolean
  email?: string | undefined
  models: readonly AiPlanFreeModel[]
  downloadAbort?: AbortController | undefined
  registration?: AdapterRegistrationHandle | undefined
}

/** Injectable hooks used by tests to exercise downloads, auth, and execution without network I/O. */
export interface AiPlanControllerInternals {
  /** Override filesystem/network/subprocess hooks for the OpenCode free-models runtime. */
  readonly opencode?: OpenCodeRuntimeInternals
  /** Override directory storing `plans/<id>` runtimes and `plans-state.json`. */
  readonly plansDir?: string
  /** Override host platform when resolving download targets. */
  readonly platform?: NodeJS.Platform
  /** Override host CPU architecture when resolving download targets. */
  readonly arch?: string
  /** Disable probing system PATH for preinstalled CLIs during tests. */
  readonly disableSystemDetection?: boolean
  /** Override binary downloader for subscription plan runtimes. */
  readonly downloadPlanBytes?: (
    url: string,
    signal: AbortSignal,
    onProgress: (received: number, total?: number) => void,
  ) => Promise<Uint8Array>
  /** Override the expected archive digest when a test supplies a synthesized fixture. */
  readonly expectedPlanSha256?: (planId: AiPlanId, target: PlanTargetPlatform) => string | undefined
  /** Override ACP model discovery after install/connect. */
  readonly discoverPlanModels?: (planId: AiPlanId, binaryPath: string) => Promise<readonly AiPlanFreeModel[]>
  /** Override binary sign-in runner (Google/Codex/Claude/ACP) for tests. */
  readonly authenticatePlan?: (
    planId: AiPlanId,
    binaryPath: string,
    callbacks: PlanConnectCallbacks,
  ) => Promise<PlanConnectOutcome>
  /** Override non-ACP streaming command executor for tests. */
  readonly executionHooks?: PlanExecutionHooks
}

declare module '@aethroxis/cordis' {
  interface Context {
    /** Host owner of the `aiPlan` Remote namespace. */
    aiPlanController: AiPlanController
  }
}

function resolveDefaultPlansDir(ctx: Context): string {
  const envHome = launchEnvironmentOf(ctx).get('AETHROXIS_HOME')?.value.trim()
  const baseHome = envHome !== undefined && envHome.length > 0 ? envHome : join(homedir(), '.aethroxis')
  return join(baseHome, 'runtimes', 'plans')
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

function isAborted(signal: AbortSignal): boolean {
  return signal.aborted
}

function mergePlanModels(
  discovered: readonly AiPlanFreeModel[],
  defaults: readonly AiPlanFreeModel[],
): readonly AiPlanFreeModel[] {
  return discovered.length > 0 ? [...discovered] : [...defaults]
}

/**
 * Host service backing `ctx.remote.aiPlan`.
 *
 * Manages OpenBot-compatible downloadable plan CLIs, browser/device-code/ACP
 * account authentication, persistent runtime metadata, and dynamic LLM adapter
 * routes registered into `ctx.llm`.
 */
export class AiPlanController extends TypertRemoteService {
  /** Local `@opencode/cli` free-models runtime manager owned by this controller. */
  readonly openCode: OpenCodeFreeRuntime

  private readonly plansDir: string
  private readonly platform: NodeJS.Platform
  private readonly arch: string
  private readonly disableSystemDetection: boolean
  private readonly downloadBytesFn: NonNullable<AiPlanControllerInternals['downloadPlanBytes']>
  private readonly expectedPlanSha256Fn: AiPlanControllerInternals['expectedPlanSha256']
  private readonly discoverPlanModelsFn: NonNullable<AiPlanControllerInternals['discoverPlanModels']>
  private readonly authenticatePlanFn: (
    planId: AiPlanId,
    binaryPath: string,
    callbacks: PlanConnectCallbacks,
  ) => Promise<PlanConnectOutcome>
  private readonly executionHooks: PlanExecutionHooks | undefined

  private readonly slots = new Map<AiPlanId, PlanRuntimeSlot>()
  private readonly adapters = new Map<AiPlanId, PlanCliAdapter>()
  private readonly attempts = new Map<string, ActiveAttemptRecord>()
  private latestAttemptId: string | undefined

  /**
   * @param ctx - Host context hosting optional `llm`, `agentDefaultModel`, and launch environment services.
   * @param internals - optional filesystem, network, and CLI overrides for unit tests.
   */
  constructor(ctx: Context, internals: AiPlanControllerInternals = {}) {
    super(ctx, 'aiPlanController', { namespace: 'aiPlan' })
    this.openCode = new OpenCodeFreeRuntime(ctx, internals.opencode)
    this.plansDir = internals.plansDir ?? resolveDefaultPlansDir(ctx)
    this.platform = internals.platform ?? process.platform
    this.arch = internals.arch ?? process.arch
    this.disableSystemDetection = internals.disableSystemDetection ?? false
    this.downloadBytesFn = internals.downloadPlanBytes ?? defaultDownloadBytes
    this.expectedPlanSha256Fn = internals.expectedPlanSha256
    this.discoverPlanModelsFn = internals.discoverPlanModels
      ?? ((planId, binaryPath) => discoverPlanModelsFor(planId, binaryPath))
    this.authenticatePlanFn = internals.authenticatePlan
      ?? ((planId, binaryPath, callbacks) => authenticatePlanBinary(planId, binaryPath, callbacks))
    this.executionHooks = internals.executionHooks

    for (const entry of PLAN_CATALOG) {
      if (entry.id === 'opencode') continue
      const slot: PlanRuntimeSlot = {
        runtimeStatus: 'not_downloaded',
        connected: false,
        models: entry.defaultModels,
      }
      this.slots.set(entry.id, slot)
      this.adapters.set(entry.id, new PlanCliAdapter({
        entry,
        getBinaryPath: () => slot.binaryPath,
        isConnected: () => slot.runtimeStatus === 'ready' && slot.connected,
        getModels: () => slot.models,
        ...this.executionHooks === undefined ? {} : { streamCommand: this.executionHooks.streamCommand },
      }))
    }

    this.restorePlansFromDisk()
    if (internals.discoverPlanModels === undefined) {
      for (const entry of PLAN_CATALOG) {
        if (entry.id === 'opencode') continue
        const slot = this.slots.get(entry.id)
        if (slot !== undefined && slot.runtimeStatus === 'ready' && slot.connected) {
          void this.recheckPlanRuntime(entry.id).catch(() => undefined)
        }
      }
    }
    ctx.inject(['llm'], (llmCtx) => {
      for (const entry of PLAN_CATALOG) {
        if (entry.id === 'opencode') continue
        const slot = this.slots.get(entry.id)
        if (slot !== undefined && slot.runtimeStatus === 'ready' && slot.connected) {
          this.registerPlanOnLlm(entry, slot, llmCtx)
        }
      }
    })

    ctx.effect(() => () => {
      for (const attempt of this.attempts.values()) {
        attempt.abortController.abort()
        attempt.pendingPrompt?.cleanup?.()
      }
      this.attempts.clear()
      for (const slot of this.slots.values()) {
        slot.downloadAbort?.abort()
        slot.registration?.()
        slot.registration = undefined
      }
    }, 'ai-plan: abort active attempts and dispose plan adapters')
  }

  /**
   * Read the full AI Plan configuration state, including all downloadable plan
   * statuses, OpenCode free-models install status, and any active connect attempt.
   * @returns snapshot of plans, free-models runtime, active attempt, and default model.
   */
  @Remote
  getState(): AiPlanState {
    const llm = this.ctx.get('llm')
    const activeProviders = new Set(llm?.listProviders().map(provider => provider.id) ?? [])
    const freeModels = this.openCode.getState()

    const plans: AiPlanInfo[] = PLAN_CATALOG.map((entry) => {
      if (entry.id === 'opencode') {
        const runtimeStatus: AiPlanRuntimeStatus = freeModels.status === 'installed'
          ? 'ready'
          : freeModels.status === 'installing'
            ? 'downloading'
            : freeModels.status === 'error'
              ? 'error'
              : 'not_downloaded'
        const routeActive = activeProviders.has(entry.llmProviderId)
        return {
          id: entry.id,
          name: entry.name,
          description: entry.description,
          signInMessage: entry.signInMessage,
          group: entry.group,
          llmProviderId: entry.llmProviderId,
          runtimeStatus,
          ...freeModels.version === undefined ? {} : { version: freeModels.version },
          ...freeModels.phase === undefined ? {} : { downloadPhase: freeModels.phase },
          ...freeModels.progressPercent === undefined ? {} : { progressPercent: freeModels.progressPercent },
          ...freeModels.error === undefined ? {} : { downloadError: freeModels.error },
          available: freeModels.status === 'installed',
          connected: freeModels.status === 'installed',
          modelsCount: freeModels.models.length,
          models: freeModels.models,
          routeActive,
          inFlight: false,
        }
      }

      const slot = this.slots.get(entry.id)
      const inFlight = [...this.attempts.values()].some(
        candidate => candidate.planId === entry.id && (candidate.status === 'authorizing' || candidate.status === 'prompting'),
      )
      return {
        id: entry.id,
        name: entry.name,
        description: entry.description,
        signInMessage: entry.signInMessage,
        group: entry.group,
        llmProviderId: entry.llmProviderId,
        runtimeStatus: slot?.runtimeStatus ?? 'not_downloaded',
        ...slot?.runtimeSource === undefined ? {} : { runtimeSource: slot.runtimeSource },
        ...slot?.version === undefined ? {} : { version: slot.version },
        ...slot?.downloadPhase === undefined ? {} : { downloadPhase: slot.downloadPhase },
        ...slot?.progressPercent === undefined ? {} : { progressPercent: slot.progressPercent },
        ...slot?.downloadError === undefined ? {} : { downloadError: slot.downloadError },
        available: slot?.runtimeStatus === 'ready',
        connected: Boolean(slot?.connected),
        ...slot?.email === undefined ? {} : { email: slot.email },
        modelsCount: slot?.models.length ?? entry.defaultModels.length,
        models: slot?.models ?? entry.defaultModels,
        routeActive: activeProviders.has(entry.llmProviderId),
        inFlight,
      }
    })

    const defaultSelection = this.ctx.get('agentDefaultModel')?.currentSelection()
    const latest = this.latestAttemptId === undefined ? undefined : this.attempts.get(this.latestAttemptId)
    const activeAttempt = latest !== undefined && (latest.status === 'authorizing' || latest.status === 'prompting')
      ? this.projectAttempt(latest)
      : undefined

    return {
      plans,
      freeModels,
      ...defaultSelection === undefined ? {} : { defaultModel: { provider: defaultSelection.provider, model: defaultSelection.model } },
      ...activeAttempt === undefined ? {} : { activeAttempt },
    }
  }

  /**
   * Download and install one subscription or free plan runtime binary using OpenBot's release catalog.
   * @param planId - plan platform identifier (`codex`, `claude`, `antigravity`, ...).
   * @returns immediate updated {@link AiPlanState} snapshot.
   */
  @Remote
  downloadPlanRuntime(planId: string): AiPlanState {
    const parsed = parseRequest('aiPlan.downloadPlanRuntime', planIdSchema, planId)
    if (parsed === 'opencode') {
      this.openCode.startInstall()
      return this.getState()
    }
    const entry = this.requireCatalogEntry(parsed)
    const slot = this.requireSlot(parsed)
    if (slot.runtimeStatus === 'downloading') {
      return this.getState()
    }
    slot.downloadAbort?.abort()
    const abort = new AbortController()
    slot.downloadAbort = abort
    slot.runtimeStatus = 'downloading'
    slot.downloadPhase = 'downloading'
    slot.progressPercent = 8
    slot.downloadError = undefined
    void this.runPlanDownload(entry, slot, abort)
    return this.getState()
  }

  /**
   * Abort an in-flight download for a plan runtime and reset it cleanly.
   * @param planId - plan platform identifier.
   * @returns updated {@link AiPlanState}.
   */
  @Remote
  cancelPlanDownload(planId: string): AiPlanState {
    const parsed = parseRequest('aiPlan.cancelPlanDownload', planIdSchema, planId)
    if (parsed === 'opencode') {
      this.openCode.cancelInstall()
      return this.getState()
    }
    const slot = this.requireSlot(parsed)
    if (slot.runtimeStatus === 'downloading') {
      slot.downloadAbort?.abort()
      slot.downloadAbort = undefined
      slot.runtimeStatus = slot.binaryPath !== undefined && existsSync(slot.binaryPath) ? 'ready' : 'not_downloaded'
      slot.downloadPhase = undefined
      slot.progressPercent = undefined
      slot.downloadError = undefined
    }
    return this.getState()
  }

  /**
   * Remove a managed plan binary from disk and unregister its route.
   * @param planId - plan platform identifier.
   * @returns refreshed {@link AiPlanState}.
   */
  @Remote
  async removePlanDownload(planId: string): Promise<AiPlanState> {
    const parsed = parseRequest('aiPlan.removePlanDownload', planIdSchema, planId)
    if (parsed === 'opencode') {
      await this.openCode.uninstall()
      return this.getState()
    }
    const entry = this.requireCatalogEntry(parsed)
    const slot = this.requireSlot(parsed)
    for (const attempt of this.attempts.values()) {
      if (attempt.planId === parsed && (attempt.status === 'authorizing' || attempt.status === 'prompting')) {
        this.cancelConnectAttempt(attempt.attemptId)
      }
    }
    slot.downloadAbort?.abort()
    slot.downloadAbort = undefined
    slot.registration?.()
    slot.registration = undefined
    slot.connected = false
    slot.email = undefined
    slot.binaryPath = undefined
    slot.runtimeSource = undefined
    slot.version = undefined
    slot.runtimeStatus = 'not_downloaded'
    slot.downloadPhase = undefined
    slot.progressPercent = undefined
    slot.downloadError = undefined
    slot.models = entry.defaultModels
    await rm(this.planInstallDir(parsed), { recursive: true, force: true })
    this.persistPlansToDisk()
    return this.getState()
  }

  /**
   * Re-probe disk / system PATH for an installed CLI runtime (and discover its live models if ACP).
   * @param planId - plan platform identifier.
   * @returns refreshed {@link AiPlanState}.
   */
  @Remote
  async recheckPlanRuntime(planId: string): Promise<AiPlanState> {
    const parsed = parseRequest('aiPlan.recheckPlanRuntime', planIdSchema, planId)
    if (parsed === 'opencode') {
      await this.openCode.refreshModels()
      return this.getState()
    }
    const entry = this.requireCatalogEntry(parsed)
    const slot = this.requireSlot(parsed)
    if (
      slot.binaryPath !== undefined
      && (!existsSync(slot.binaryPath)
        || (slot.runtimeSource === 'system' && !this.disableSystemDetection && !validatePlanBinarySync(parsed, slot.binaryPath)))
    ) {
      slot.registration?.()
      slot.registration = undefined
      slot.connected = false
      slot.email = undefined
      slot.binaryPath = undefined
      slot.runtimeSource = undefined
      slot.version = undefined
      slot.runtimeStatus = 'not_downloaded'
      slot.models = entry.defaultModels
      this.persistPlansToDisk()
    }
    if (slot.binaryPath !== undefined && existsSync(slot.binaryPath)) {
      slot.runtimeStatus = 'ready'
      if (slot.connected) {
        const discovered = await this.discoverPlanModelsFn(parsed, slot.binaryPath).catch(() => [])
        if (discovered.length > 0) {
          slot.models = mergePlanModels(discovered, entry.defaultModels)
        }
        this.registerPlanOnLlm(entry, slot)
      }
      this.persistPlansToDisk()
      return this.getState()
    }
    if (!this.disableSystemDetection) {
      const systemBin = findSystemPlanBinary(parsed)
      if (systemBin !== undefined) {
        slot.binaryPath = systemBin
        slot.runtimeSource = 'system'
        slot.runtimeStatus = 'ready'
        slot.downloadError = undefined
        this.persistPlansToDisk()
      }
    }
    return this.getState()
  }

  /**
   * Start an account/Google/CLI sign-in flow for one downloaded subscription plan.
   * @param planId - plan identifier (`codex`, `claude`, `antigravity`, ...).
   * @returns initial attempt state polled via {@link getConnectAttempt}.
   */
  @Remote
  startPlanConnect(planId: string): AiPlanConnectAttemptView {
    const parsedPlan = parseRequest('aiPlan.startPlanConnect', planIdSchema, planId)
    const entry = this.requireCatalogEntry(parsedPlan)

    if (parsedPlan === 'opencode') {
      if (this.openCode.getState().status !== 'installed') {
        throw new RemoteError('gateway/bad-request', 'Download OpenCode first before using free models.', {})
      }
      const attemptId = randomUUID()
      const immediate: ActiveAttemptRecord = {
        attemptId,
        planId: 'opencode',
        abortController: new AbortController(),
        status: 'authorized',
        notices: [{ message: entry.signInMessage }],
      }
      this.attempts.set(attemptId, immediate)
      this.latestAttemptId = attemptId
      return this.projectAttempt(immediate)
    }

    const slot = this.requireSlot(parsedPlan)
    if (slot.runtimeStatus !== 'ready' || slot.binaryPath === undefined) {
      throw new RemoteError(
        'gateway/bad-request',
        `${entry.name} is not downloaded yet. Click Download first.`,
        {},
      )
    }

    const existing = [...this.attempts.values()].find(
      candidate => candidate.planId === parsedPlan && (candidate.status === 'authorizing' || candidate.status === 'prompting'),
    )
    if (existing !== undefined) {
      this.latestAttemptId = existing.attemptId
      return this.projectAttempt(existing)
    }

    const attemptId = randomUUID()
    const abortController = new AbortController()
    const record: ActiveAttemptRecord = {
      attemptId,
      planId: parsedPlan,
      abortController,
      status: 'authorizing',
      notices: [],
    }
    this.attempts.set(attemptId, record)
    this.latestAttemptId = attemptId

    void this.drivePlanConnectAttempt(entry, slot, slot.binaryPath, record)
    return this.projectAttempt(record)
  }

  /**
   * Read the current notices, pending prompt, or terminal status for one attempt.
   * @param attemptId - attempt identifier returned by {@link startPlanConnect}.
   * @returns current attempt projection.
   */
  @Remote
  getConnectAttempt(attemptId: string): AiPlanConnectAttemptView {
    const { attemptId: id } = parseRequest('aiPlan.getConnectAttempt', attemptIdSchema, { attemptId })
    return this.projectAttempt(this.requireAttempt(id))
  }

  /**
   * Deliver user input to the active prompt of a running plan connection attempt.
   * @param attemptId - attempt identifier.
   * @param promptId - active prompt identifier.
   * @param answer - user-entered text, secret, or option id.
   * @returns updated attempt state.
   */
  @Remote
  submitConnectPrompt(attemptId: string, promptId: string, answer: string): AiPlanConnectAttemptView {
    const parsed = parseRequest('aiPlan.submitConnectPrompt', submitPromptSchema, { attemptId, promptId, answer })
    const attempt = this.requireAttempt(parsed.attemptId)
    const pending = attempt.pendingPrompt
    if (pending === undefined || pending.prompt.promptId !== parsed.promptId) {
      throw new RemoteError('gateway/bad-request', 'no matching authorization prompt is currently active', {})
    }
    pending.resolve(parsed.answer)
    return this.projectAttempt(attempt)
  }

  /**
   * Abort an in-progress plan connection attempt cleanly.
   * @param attemptId - attempt identifier to cancel.
   * @returns cancelled attempt snapshot.
   */
  @Remote
  cancelConnectAttempt(attemptId: string): AiPlanConnectAttemptView {
    const { attemptId: id } = parseRequest('aiPlan.cancelConnectAttempt', attemptIdSchema, { attemptId })
    const attempt = this.requireAttempt(id)
    if (attempt.status === 'authorizing' || attempt.status === 'prompting') {
      attempt.status = 'cancelled'
      attempt.pendingPrompt?.reject(new Error('Cancelled by user'))
      attempt.abortController.abort()
    }
    return this.projectAttempt(attempt)
  }

  /**
   * Disconnect an account session for one plan and unregister its `LlmAdapter` route.
   * Keeps the downloaded binary installed so reconnecting does not re-download.
   * @param planId - plan identifier to disconnect.
   * @returns refreshed full {@link AiPlanState}.
   */
  @Remote
  disconnectPlan(planId: string): AiPlanState {
    const parsedPlan = parseRequest('aiPlan.disconnectPlan', planIdSchema, planId)
    for (const attempt of this.attempts.values()) {
      if (attempt.planId === parsedPlan && (attempt.status === 'authorizing' || attempt.status === 'prompting')) {
        this.cancelConnectAttempt(attempt.attemptId)
      }
    }
    if (parsedPlan === 'opencode') {
      return this.getState()
    }
    const slot = this.requireSlot(parsedPlan)
    slot.connected = false
    slot.email = undefined
    slot.registration?.()
    slot.registration = undefined
    this.persistPlansToDisk()
    return this.getState()
  }

  /**
   * Start downloading and installing `@opencode/cli` for free models.
   * @returns updated free-models runtime status.
   */
  @Remote
  startFreeModelsInstall(): AiPlanFreeRuntimeState {
    return this.openCode.startInstall()
  }

  /**
   * Cancel an ongoing `@opencode/cli` download or installation.
   * @returns updated free-models runtime status.
   */
  @Remote
  cancelFreeModelsInstall(): AiPlanFreeRuntimeState {
    return this.openCode.cancelInstall()
  }

  /**
   * Uninstall the downloaded `@opencode/cli` runtime and withdraw its models.
   * @returns reset free-models runtime status.
   */
  @Remote
  uninstallFreeModels(): Promise<AiPlanFreeRuntimeState> {
    return this.openCode.uninstall()
  }

  /**
   * Persist one provider/model pair as the active default model for new sessions.
   * @param provider - registered provider id (e.g. `opencode-free`, `gemini-plan`).
   * @param model - model identifier within that provider.
   */
  @Remote
  async setDefaultModel(provider: string, model: string): Promise<void> {
    const parsed = parseRequest('aiPlan.setDefaultModel', setDefaultModelSchema, { provider, model })
    const agentDefaultModel = this.ctx.get('agentDefaultModel')
    if (agentDefaultModel === undefined) {
      throw new RemoteError('gateway/internal', 'agentDefaultModel service is absent', {})
    }
    try {
      await agentDefaultModel.saveSelection({ provider: parsed.provider, model: parsed.model })
    } catch (error: unknown) {
      throw new RemoteError('settings/rejected', error instanceof Error ? error.message : String(error), { ns: 'agent-default-model' }, { cause: error })
    }
  }

  private planInstallDir(planId: AiPlanId): string {
    return join(this.plansDir, planId)
  }

  private plansStateFile(): string {
    return join(this.plansDir, 'state.json')
  }

  private restorePlansFromDisk(): void {
    const statePath = this.plansStateFile()
    let stored: Record<string, PersistedPlanRecord> = {}
    if (existsSync(statePath)) {
      try {
        const parsed = JSON.parse(readFileSync(statePath, 'utf8')) as unknown
        if (typeof parsed === 'object' && parsed !== null) {
          stored = parsed as Record<string, PersistedPlanRecord>
        }
      } catch {
        // Corrupt state file starts fresh without blocking user actions.
      }
    }

    let prunedBrokenSystemRecord = false
    for (const entry of PLAN_CATALOG) {
      if (entry.id === 'opencode') continue
      const slot = this.slots.get(entry.id)
      if (slot === undefined) continue
      const rec = stored[entry.id]
      if (rec !== undefined && typeof rec.binaryPath === 'string' && rec.binaryPath.length > 0 && existsSync(rec.binaryPath)) {
        const source = rec.runtimeSource ?? 'managed'
        if (source === 'system' && !this.disableSystemDetection && !validatePlanBinarySync(entry.id, rec.binaryPath)) {
          prunedBrokenSystemRecord = true
        } else {
          slot.binaryPath = rec.binaryPath
          slot.runtimeSource = source
          slot.version = rec.version
          slot.runtimeStatus = 'ready'
          slot.connected = Boolean(rec.connected)
          slot.email = typeof rec.email === 'string' && rec.email.length > 0 ? rec.email : undefined
          const restoredModels = Array.isArray(rec.models)
            ? rec.models.filter((item: unknown): item is AiPlanFreeModel => {
              if (typeof item !== 'object' || item === null) return false
              return typeof Reflect.get(item, 'id') === 'string' && typeof Reflect.get(item, 'name') === 'string'
            })
            : []
          slot.models = slot.connected ? mergePlanModels(restoredModels, entry.defaultModels) : entry.defaultModels
          continue
        }
      }
      if (!this.disableSystemDetection) {
        const systemBin = findSystemPlanBinary(entry.id)
        if (systemBin !== undefined) {
          slot.binaryPath = systemBin
          slot.runtimeSource = 'system'
          slot.runtimeStatus = 'ready'
        }
      }
    }
    if (prunedBrokenSystemRecord) {
      this.persistPlansToDisk()
    }
  }

  private persistPlansToDisk(): void {
    const payload: Record<string, PersistedPlanRecord> = {}
    for (const [id, slot] of this.slots) {
      if (slot.binaryPath === undefined && !slot.connected) continue
      payload[id] = {
        ...slot.binaryPath === undefined ? {} : { binaryPath: slot.binaryPath },
        ...slot.runtimeSource === undefined ? {} : { runtimeSource: slot.runtimeSource },
        ...slot.version === undefined ? {} : { version: slot.version },
        connected: slot.connected,
        ...slot.email === undefined ? {} : { email: slot.email },
        models: slot.models,
      }
    }
    const file = this.plansStateFile()
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  }

  private registerPlanOnLlm(entry: PlanCatalogEntry, slot: PlanRuntimeSlot, targetCtx: Context = this.ctx): void {
    const llm = targetCtx.get('llm')
    const adapter = this.adapters.get(entry.id)
    if (llm === undefined || adapter === undefined) return
    if (slot.registration !== undefined) {
      slot.registration.replace([entry.llmProviderId])
      return
    }
    try {
      slot.registration = llm.registerAdapter([entry.llmProviderId], adapter)
    } catch (error: unknown) {
      this.ctx.logger.warn('ai-plan: failed to register "%s" LLM adapter', entry.llmProviderId)
      this.ctx.logger.warn(error)
    }
  }

  private async runPlanDownload(
    entry: PlanCatalogEntry,
    slot: PlanRuntimeSlot,
    abort: AbortController,
  ): Promise<void> {
    const { signal } = abort
    try {
      const target: PlanTargetPlatform = resolvePlanTargetPlatform(this.platform, this.arch)
      const spec = resolvePlanDownloadSpec(entry.id, target)
      const expectedSha256 = this.expectedPlanSha256Fn?.(entry.id, target) ?? spec.assetSha256

      if (isAborted(signal)) return
      slot.downloadPhase = 'downloading'
      slot.progressPercent = 15

      const bytes = await this.downloadBytesFn(spec.url, signal, (received, total) => {
        if (isAborted(signal)) return
        const denom = total !== undefined && total > 0 ? total : spec.downloadBytes
        if (denom > 0) {
          slot.progressPercent = Math.min(82, Math.max(15, Math.round(15 + (received / denom) * 67)))
        }
      })

      if (isAborted(signal)) return
      slot.downloadPhase = 'verifying'
      slot.progressPercent = 85
      const actual = sha256Hex(bytes)
      if (actual !== expectedSha256) {
        throw new Error(`Downloaded ${entry.name} archive failed SHA-256 verification.`)
      }

      slot.downloadPhase = 'extracting'
      slot.progressPercent = 90
      const installDir = this.planInstallDir(entry.id)
      await rm(installDir, { recursive: true, force: true })
      await mkdir(installDir, { recursive: true })

      const finalBinaryPath = join(installDir, ...spec.executableRelativePath.split('/'))
      if (spec.format === 'raw') {
        await mkdir(dirname(finalBinaryPath), { recursive: true })
        await writeFile(finalBinaryPath, bytes, { mode: 0o755 })
      } else {
        const extractDir = spec.extractInto === undefined
          ? installDir
          : join(installDir, ...spec.extractInto.split('/'))
        await mkdir(extractDir, { recursive: true })
        const options = spec.stripLeading === undefined ? {} : { stripLeading: spec.stripLeading }
        if (spec.format === 'zip') {
          await extractZipTree(bytes, extractDir, options)
        } else {
          await extractTarGzTree(bytes, extractDir, options)
        }
      }

      if (!existsSync(finalBinaryPath)) {
        throw new Error(`Extracted ${entry.name} runtime did not contain "${spec.executableRelativePath}".`)
      }
      if (this.platform !== 'win32') {
        await chmod(finalBinaryPath, 0o755)
      }

      if (isAborted(signal)) return
      slot.downloadPhase = 'verifying'
      slot.progressPercent = 96
      const discovered = await this.discoverPlanModelsFn(entry.id, finalBinaryPath).catch(() => [])
      if (isAborted(signal)) return

      slot.binaryPath = finalBinaryPath
      slot.runtimeSource = 'managed'
      slot.version = spec.version
      slot.runtimeStatus = 'ready'
      slot.downloadPhase = undefined
      slot.progressPercent = 100
      slot.downloadError = undefined
      slot.downloadAbort = undefined
      slot.models = mergePlanModels(discovered, entry.defaultModels)
      this.persistPlansToDisk()
      if (slot.connected) {
        this.registerPlanOnLlm(entry, slot)
      }
    } catch (error: unknown) {
      if (signal.aborted) return
      slot.downloadAbort = undefined
      slot.runtimeStatus = 'error'
      slot.downloadPhase = undefined
      slot.progressPercent = undefined
      slot.downloadError = error instanceof Error ? error.message : String(error)
    }
  }

  private async drivePlanConnectAttempt(
    entry: PlanCatalogEntry,
    slot: PlanRuntimeSlot,
    binaryPath: string,
    record: ActiveAttemptRecord,
  ): Promise<void> {
    try {
      const outcome = await this.authenticatePlanFn(entry.id, binaryPath, {
        onNotice: (notice) => {
          record.notices.push({ ...notice })
        },
        onPrompt: promptReq => new Promise<string>((resolve, reject) => {
          const promptId = randomUUID()
          record.status = 'prompting'
          record.pendingPrompt = {
            prompt: {
              promptId,
              kind: promptReq.kind,
              message: promptReq.message,
              ...promptReq.placeholder === undefined ? {} : { placeholder: promptReq.placeholder },
              ...promptReq.options === undefined ? {} : { options: promptReq.options },
            },
            resolve: (answer) => {
              record.pendingPrompt = undefined
              record.status = 'authorizing'
              resolve(answer)
            },
            reject: (err) => {
              record.pendingPrompt = undefined
              reject(err)
            },
          }
        }),
        signal: record.abortController.signal,
      })
      if (record.status === 'cancelled') return

      slot.connected = true
      if (outcome.email !== undefined && outcome.email.length > 0) {
        slot.email = outcome.email
      }
      if (outcome.discoveredModels !== undefined && outcome.discoveredModels.length > 0) {
        slot.models = mergePlanModels(outcome.discoveredModels, entry.defaultModels)
      }
      this.persistPlansToDisk()
      this.registerPlanOnLlm(entry, slot)
      record.status = 'authorized'
    } catch (error: unknown) {
      if (record.status === 'cancelled') return
      record.status = 'failed'
      record.error = error instanceof Error ? error.message : String(error)
    } finally {
      record.pendingPrompt?.cleanup?.()
      record.pendingPrompt = undefined
    }
  }

  private projectAttempt(record: ActiveAttemptRecord): AiPlanConnectAttemptView {
    return {
      attemptId: record.attemptId,
      planId: record.planId,
      status: record.status,
      notices: record.notices.map(notice => ({ ...notice })),
      ...record.pendingPrompt === undefined ? {} : { prompt: record.pendingPrompt.prompt },
      ...record.error === undefined ? {} : { error: record.error },
    }
  }

  private requireAttempt(attemptId: string): ActiveAttemptRecord {
    const attempt = this.attempts.get(attemptId)
    if (attempt === undefined) {
      throw new RemoteError('gateway/bad-request', `unknown aiPlan attempt "${attemptId}"`, {})
    }
    return attempt
  }

  private requireCatalogEntry(planId: AiPlanId): PlanCatalogEntry {
    const entry = findPlanCatalogEntry(planId)
    if (entry === undefined) {
      throw new RemoteError('gateway/bad-request', `unknown plan "${planId}"`, {})
    }
    return entry
  }

  private requireSlot(planId: AiPlanId): PlanRuntimeSlot {
    const slot = this.slots.get(planId)
    if (slot === undefined) {
      throw new RemoteError('gateway/bad-request', `unknown plan runtime "${planId}"`, {})
    }
    return slot
  }
}

export default AiPlanController
