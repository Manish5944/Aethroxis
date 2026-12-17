/**
 * Client store backing the OpenBot-style Settings -> AI Plan (`Providers`) section
 * over `ctx.remote.aiPlan`. Manages list/detail navigation, provider & model
 * search filtering, live binary download polling, default provider selection,
 * OAuth/Google/CLI sign-in attempts, and clean disposal.
 */

import type { Context as ClientContext } from '@aethroxis/cordis'
import type {
  AiPlanConnectAttemptView,
  AiPlanId,
  AiPlanState,
} from '@aethroxis/api-remotes/client'
import type {} from '@aethroxis/api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@aethroxis/client-store'

/** Active view inside Settings -> AI Plan (`Providers` list vs. single-provider detail). */
export type AiPlanView = 'list' | 'detail'

/** Reactive UI state read by `AiPlanSection`. */
export interface AiPlanUiState {
  /** Snapshot load lifecycle. */
  readonly status: 'idle' | 'loading' | 'ready' | 'error'
  /** Current navigation level inside the section. */
  readonly view: AiPlanView
  /** Provider opened inside the detail view when `view === 'detail'`. */
  readonly selectedPlanId?: AiPlanId | undefined
  /** Provider filter string on the list screen. */
  readonly searchQuery: string
  /** Model filter string on the provider detail screen. */
  readonly modelQuery: string
  /** Last loaded Host state snapshot. */
  readonly data?: AiPlanState | undefined
  /** Active or recently settled OAuth connection attempt displayed in modal. */
  readonly attempt?: AiPlanConnectAttemptView | undefined
  /** Plan currently starting a download/connect/disconnect call. */
  readonly busyPlanId?: AiPlanId | undefined
  /** Error message when initial state fetch or an action fails. */
  readonly error?: string | undefined
}

const POLL_INTERVAL_MS = 450

function extractErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function isAttemptActive(attempt: AiPlanConnectAttemptView | undefined): boolean {
  return attempt?.status === 'authorizing' || attempt?.status === 'prompting'
}

function anyPlanDownloading(state: AiPlanState | undefined): boolean {
  if (state === undefined) return false
  if (state.freeModels.status === 'installing') return true
  return state.plans.some(plan => plan.runtimeStatus === 'downloading')
}

/** Narrow ClientContext slice consumed by {@link AiPlanStore}. */
export interface AiPlanStoreContext {
  /** Minimal client remote slice needed by AiPlanStore. */
  readonly remote: {
    /** Typed `aiPlan` RPC namespace. */
    readonly aiPlan: ClientContext['remote']['aiPlan']
  }
}

/** Reactive controller mediating between `AiPlanSection` and `ctx.remote.aiPlan`. */
export class AiPlanStore {
  /** Reactive snapshot store observed by `AiPlanSection`. */
  readonly store: SnapshotStore<AiPlanUiState> = createSnapshotStore<AiPlanUiState>({
    status: 'idle',
    view: 'list',
    searchQuery: '',
    modelQuery: '',
  })

  private readonly ctx: AiPlanStoreContext
  private readonly dismissedAttemptIds = new Set<string>()
  private pollTimer: ReturnType<typeof setInterval> | undefined
  private disposed = false

  /** @param ctx - client context owning `remote.aiPlan`. */
  constructor(ctx: AiPlanStoreContext) {
    this.ctx = ctx
  }

  /** Fetch the full `AiPlanState` from Host and synchronize background polling. */
  async load(): Promise<void> {
    if (this.isDisposed()) return
    const prev = this.store.getSnapshot()
    if (prev.status === 'idle') {
      this.store.set({ ...prev, status: 'loading', error: undefined })
    }
    try {
      const response = await this.ctx.remote.aiPlan.getState()
      if (this.isDisposed()) return
      if (!response.ok) {
        this.store.set({ ...this.store.getSnapshot(), status: 'error', error: response.error.message })
        return
      }
      const snapshot = this.store.getSnapshot()
      const serverActive = response.value.activeAttempt
      const adoptedServerAttempt = serverActive !== undefined
        && isAttemptActive(serverActive)
        && !this.dismissedAttemptIds.has(serverActive.attemptId)
        ? serverActive
        : undefined
      const nextAttempt = snapshot.attempt ?? adoptedServerAttempt
      this.store.set({
        ...snapshot,
        status: 'ready',
        data: response.value,
        attempt: nextAttempt,
        error: undefined,
      })
      this.syncPolling()
    } catch (error: unknown) {
      if (this.isDisposed()) return
      this.store.set({
        ...this.store.getSnapshot(),
        status: 'error',
        error: extractErrorMessage(error),
      })
    }
  }

  /**
   * Open the detail screen for one provider (`OpenCode`, `ChatGPT`, `Claude`, `Gemini`, etc.).
   * @param planId - plan platform identifier to inspect or configure.
   */
  openProvider(planId: AiPlanId): void {
    const current = this.store.getSnapshot()
    let nextAttempt = current.attempt
    if (nextAttempt !== undefined && !isAttemptActive(nextAttempt) && nextAttempt.planId !== planId) {
      this.dismissedAttemptIds.add(nextAttempt.attemptId)
      nextAttempt = undefined
    }
    this.store.set({
      ...current,
      view: 'detail',
      selectedPlanId: planId,
      modelQuery: '',
      attempt: nextAttempt,
      error: undefined,
    })
  }

  /** Return to the Connected / Other providers overview list. */
  goList(): void {
    this.store.set({
      ...this.store.getSnapshot(),
      view: 'list',
      selectedPlanId: undefined,
      modelQuery: '',
      error: undefined,
    })
  }

  /**
   * Update provider list search query.
   * @param searchQuery - substring matched against provider names and statuses.
   */
  setSearchQuery(searchQuery: string): void {
    this.store.set({ ...this.store.getSnapshot(), searchQuery })
  }

  /**
   * Update model filter string inside a provider detail screen.
   * @param modelQuery - substring matched against model names and IDs.
   */
  setModelQuery(modelQuery: string): void {
    this.store.set({ ...this.store.getSnapshot(), modelQuery })
  }

  /**
   * Persist one provider/model pair as the active default model for new sessions.
   * @param provider - registered provider route id (e.g. `opencode-free`, `gemini-plan`).
   * @param model - model identifier within that provider.
   */
  async selectDefaultModel(provider: string, model: string): Promise<void> {
    try {
      const response = await this.ctx.remote.aiPlan.setDefaultModel(provider, model)
      if (this.isDisposed()) return
      if (!response.ok) {
        this.store.set({ ...this.store.getSnapshot(), error: response.error.message })
        return
      }
      const data = this.store.getSnapshot().data
      if (data !== undefined) {
        this.store.set({
          ...this.store.getSnapshot(),
          data: { ...data, defaultModel: { provider, model } },
          error: undefined,
        })
      }
    } catch (error: unknown) {
      if (!this.isDisposed()) {
        this.store.set({ ...this.store.getSnapshot(), error: extractErrorMessage(error) })
      }
    }
  }

  /**
   * Set the default provider for new chats by choosing its preferred or first available model.
   * @param planId - plan platform identifier selected from Default provider or detail page.
   * @param preferredModelId - optional model identifier to pair when known.
   */
  async selectDefaultProvider(planId: AiPlanId, preferredModelId?: string): Promise<void> {
    const plan = this.store.getSnapshot().data?.plans.find(item => item.id === planId)
    if (plan === undefined) return
    const targetModelId = preferredModelId ?? plan.models[0]?.id
    if (targetModelId === undefined || targetModelId.length === 0) return
    await this.selectDefaultModel(plan.llmProviderId, targetModelId)
  }

  /**
   * Download and install a plan's local CLI binary from OpenBot's release catalog.
   * @param planId - plan platform identifier to download (`opencode`, `codex`, `claude`, `antigravity`, ...).
   */
  async downloadPlan(planId: AiPlanId): Promise<void> {
    if (this.isDisposed()) return
    const current = this.store.getSnapshot()
    let nextAttempt = current.attempt
    if (nextAttempt !== undefined && !isAttemptActive(nextAttempt)) {
      this.dismissedAttemptIds.add(nextAttempt.attemptId)
      nextAttempt = undefined
    }
    this.store.set({ ...current, busyPlanId: planId, attempt: nextAttempt, error: undefined })
    try {
      const response = await this.ctx.remote.aiPlan.downloadPlanRuntime(planId)
      if (this.isDisposed()) return
      if (!response.ok) {
        this.store.set({ ...this.store.getSnapshot(), busyPlanId: undefined, error: response.error.message })
        return
      }
      this.store.set({ ...this.store.getSnapshot(), busyPlanId: undefined, data: response.value })
      this.syncPolling()
    } catch (error: unknown) {
      if (!this.isDisposed()) {
        this.store.set({ ...this.store.getSnapshot(), busyPlanId: undefined, error: extractErrorMessage(error) })
      }
    }
  }

  /**
   * Abort an ongoing plan binary download.
   * @param planId - plan platform identifier whose download is cancelled.
   */
  async cancelPlanDownload(planId: AiPlanId): Promise<void> {
    if (this.isDisposed()) return
    try {
      const response = await this.ctx.remote.aiPlan.cancelPlanDownload(planId)
      if (!this.isDisposed() && response.ok) {
        this.store.set({ ...this.store.getSnapshot(), data: response.value })
        this.syncPolling()
      }
    } catch (error: unknown) {
      if (!this.isDisposed()) {
        this.store.set({ ...this.store.getSnapshot(), error: extractErrorMessage(error) })
      }
    }
  }

  /**
   * Delete a downloaded plan binary and refresh state.
   * @param planId - plan platform identifier whose managed download is removed.
   */
  async removePlanDownload(planId: AiPlanId): Promise<void> {
    if (this.isDisposed()) return
    this.store.set({ ...this.store.getSnapshot(), busyPlanId: planId, error: undefined })
    try {
      const response = await this.ctx.remote.aiPlan.removePlanDownload(planId)
      if (this.isDisposed()) return
      if (!response.ok) {
        this.store.set({ ...this.store.getSnapshot(), busyPlanId: undefined, error: response.error.message })
        return
      }
      this.store.set({ ...this.store.getSnapshot(), busyPlanId: undefined, data: response.value })
    } catch (error: unknown) {
      if (!this.isDisposed()) {
        this.store.set({ ...this.store.getSnapshot(), busyPlanId: undefined, error: extractErrorMessage(error) })
      }
    }
  }

  /**
   * Re-check system PATH and live model discovery for one plan runtime.
   * @param planId - plan platform identifier to probe.
   */
  async recheckPlan(planId: AiPlanId): Promise<void> {
    if (this.isDisposed()) return
    try {
      const response = await this.ctx.remote.aiPlan.recheckPlanRuntime(planId)
      if (!this.isDisposed() && response.ok) {
        this.store.set({ ...this.store.getSnapshot(), data: response.value })
      }
    } catch (error: unknown) {
      if (!this.isDisposed()) {
        this.store.set({ ...this.store.getSnapshot(), error: extractErrorMessage(error) })
      }
    }
  }

  /**
   * Begin account/OAuth/Google authorization for a downloaded plan and open its sign-in modal.
   * @param planId - plan identifier to connect.
   */
  async connectPlan(planId: AiPlanId): Promise<void> {
    if (this.isDisposed()) return
    this.store.set({
      ...this.store.getSnapshot(),
      busyPlanId: planId,
      error: undefined,
    })
    try {
      const response = await this.ctx.remote.aiPlan.startPlanConnect(planId)
      if (this.isDisposed()) return
      if (!response.ok) {
        this.store.set({
          ...this.store.getSnapshot(),
          busyPlanId: undefined,
          error: response.error.message,
        })
        return
      }
      this.store.set({
        ...this.store.getSnapshot(),
        busyPlanId: undefined,
        attempt: response.value,
      })
      if (response.value.status === 'authorized') {
        await this.load()
        return
      }
      this.syncPolling()
    } catch (error: unknown) {
      if (!this.isDisposed()) {
        this.store.set({
          ...this.store.getSnapshot(),
          busyPlanId: undefined,
          error: extractErrorMessage(error),
        })
      }
    }
  }

  /**
   * Submit user input for an active OAuth prompt.
   * @param answer - typed text/secret code or chosen option identifier.
   */
  async submitPrompt(answer: string): Promise<void> {
    const attempt = this.store.getSnapshot().attempt
    if (attempt?.prompt === undefined || this.isDisposed()) return
    try {
      const response = await this.ctx.remote.aiPlan.submitConnectPrompt(
        attempt.attemptId,
        attempt.prompt.promptId,
        answer,
      )
      if (this.isDisposed()) return
      if (!response.ok) {
        this.store.set({ ...this.store.getSnapshot(), error: response.error.message })
        return
      }
      this.store.set({ ...this.store.getSnapshot(), attempt: response.value, error: undefined })
      if (response.value.status === 'authorized') {
        await this.load()
        return
      }
      this.syncPolling()
    } catch (error: unknown) {
      if (!this.isDisposed()) {
        this.store.set({ ...this.store.getSnapshot(), error: extractErrorMessage(error) })
      }
    }
  }

  /** Cancel an active OAuth connect attempt and dismiss its modal. */
  async cancelAttempt(): Promise<void> {
    const attempt = this.store.getSnapshot().attempt
    if (attempt === undefined || this.isDisposed()) return
    this.dismissedAttemptIds.add(attempt.attemptId)
    try {
      const response = await this.ctx.remote.aiPlan.cancelConnectAttempt(attempt.attemptId)
      if (this.isDisposed()) return
      if (response.ok) {
        this.store.set({ ...this.store.getSnapshot(), attempt: undefined, error: undefined })
      } else {
        this.store.set({ ...this.store.getSnapshot(), attempt: undefined, error: response.error.message })
      }
      await this.load()
    } catch {
      if (!this.isDisposed()) {
        this.store.set({ ...this.store.getSnapshot(), attempt: undefined })
      }
    }
  }

  /** Dismiss a settled (`authorized` / `failed` / `cancelled`) OAuth modal. */
  dismissAttempt(): void {
    const current = this.store.getSnapshot()
    if (current.attempt !== undefined) {
      this.dismissedAttemptIds.add(current.attempt.attemptId)
    }
    this.store.set({ ...current, attempt: undefined })
    this.syncPolling()
  }

  /**
   * Disconnect an account session for one plan.
   * @param planId - subscription plan identifier to disconnect.
   */
  async disconnectPlan(planId: AiPlanId): Promise<void> {
    if (this.isDisposed()) return
    this.store.set({ ...this.store.getSnapshot(), busyPlanId: planId, error: undefined })
    try {
      const response = await this.ctx.remote.aiPlan.disconnectPlan(planId)
      if (this.isDisposed()) return
      if (!response.ok) {
        this.store.set({ ...this.store.getSnapshot(), busyPlanId: undefined, error: response.error.message })
        return
      }
      this.store.set({
        ...this.store.getSnapshot(),
        busyPlanId: undefined,
        data: response.value,
      })
    } catch (error: unknown) {
      if (!this.isDisposed()) {
        this.store.set({ ...this.store.getSnapshot(), busyPlanId: undefined, error: extractErrorMessage(error) })
      }
    }
  }

  /** Stop polling timers when the section/plugin disposes. */
  dispose(): void {
    this.disposed = true
    if (this.pollTimer !== undefined) {
      clearInterval(this.pollTimer)
      this.pollTimer = undefined
    }
  }

  private isDisposed(): boolean {
    return this.disposed
  }

  private syncPolling(): void {
    const current = this.store.getSnapshot()
    const needsPoll = anyPlanDownloading(current.data) || isAttemptActive(current.attempt)
    if (!needsPoll) {
      if (this.pollTimer !== undefined) {
        clearInterval(this.pollTimer)
        this.pollTimer = undefined
      }
      return
    }
    if (this.pollTimer === undefined) {
      this.pollTimer = setInterval(() => {
        void this.pollTick()
      }, POLL_INTERVAL_MS)
    }
  }

  private async pollTick(): Promise<void> {
    if (this.isDisposed()) return
    const current = this.store.getSnapshot()
    const activeAttempt = current.attempt
    if (isAttemptActive(activeAttempt) && activeAttempt !== undefined) {
      try {
        const res = await this.ctx.remote.aiPlan.getConnectAttempt(activeAttempt.attemptId)
        if (!this.isDisposed() && res.ok) {
          this.store.set({ ...this.store.getSnapshot(), attempt: res.value })
          if (res.value.status === 'authorized') {
            await this.load()
            return
          }
        }
      } catch {
        // Ignore transient poll error; next tick will recover.
      }
    }
    if (anyPlanDownloading(this.store.getSnapshot().data)) {
      await this.load()
    } else {
      this.syncPolling()
    }
  }
}
