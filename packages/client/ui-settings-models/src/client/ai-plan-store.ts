/**
 * Client store backing the Ai Plan settings section over `ctx.remote.aiPlan`.
 * Handles initial snapshot load, short-interval polling during active OpenCode /
 * plan CLI runtime downloads or OAuth connection attempts, prompt submissions,
 * and clean disposal on panel close or plugin unload.
 */

import type { Context as ClientContext } from '@aethroxis/cordis'
import type {
  AiPlanConnectAttemptView,
  AiPlanFreeRuntimeState,
  AiPlanId,
  AiPlanState,
} from '@aethroxis/api-remotes/client'
import type {} from '@aethroxis/api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@aethroxis/client-store'

/** Active sub-screen within Settings -> Ai Plan. */
export type AiPlanView = 'root' | 'free' | 'plans'

/** Reactive UI state read by `AiPlanSection`. */
export interface AiPlanUiState {
  /** Snapshot load lifecycle. */
  readonly status: 'idle' | 'loading' | 'ready' | 'error'
  /** Current sub-view inside the Ai Plan panel. */
  readonly view: AiPlanView
  /** Last loaded Host state snapshot. */
  readonly data?: AiPlanState | undefined
  /** Active or just-settled OAuth connection attempt displayed in modal. */
  readonly attempt?: AiPlanConnectAttemptView | undefined
  /** Whether the searchable More providers picker dialog is open. */
  readonly moreOpen: boolean
  /** Current search query inside the More providers picker. */
  readonly searchQuery: string
  /** Extra providers pinned onto Connect your plan after user clicks them in More providers. */
  readonly pinnedMorePlanIds: readonly AiPlanId[]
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
    view: 'root',
    moreOpen: false,
    searchQuery: '',
    pinnedMorePlanIds: [],
  })

  private readonly ctx: AiPlanStoreContext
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
      const nextAttempt = this.store.getSnapshot().attempt ?? response.value.activeAttempt
      this.store.set({
        ...this.store.getSnapshot(),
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

  /** Switch back to the 2-card root view (`Use free models` / `Use my AI subscription`). */
  goRoot(): void {
    this.store.set({ ...this.store.getSnapshot(), view: 'root', error: undefined })
  }

  /**
   * Open the Free Models flow; if OpenCode is not installed yet, start downloading
   * it automatically and display live download progress.
   */
  async openFreeModels(): Promise<void> {
    const current = this.store.getSnapshot()
    this.store.set({ ...current, view: 'free', error: undefined })
    const runtimeStatus = current.data?.freeModels.status
    if (runtimeStatus === undefined || runtimeStatus === 'not_installed' || runtimeStatus === 'error') {
      await this.startFreeInstall()
    }
  }

  /** Trigger or retry `@opencode/cli` installation for free models. */
  async startFreeInstall(): Promise<void> {
    try {
      const response = await this.ctx.remote.aiPlan.startFreeModelsInstall()
      if (this.isDisposed()) return
      if (!response.ok) {
        this.store.set({ ...this.store.getSnapshot(), error: response.error.message })
        return
      }
      this.updateFreeModelsState(response.value)
      this.syncPolling()
    } catch (error: unknown) {
      if (!this.isDisposed()) {
        this.store.set({ ...this.store.getSnapshot(), error: extractErrorMessage(error) })
      }
    }
  }

  /** Abort an ongoing OpenCode download/installation. */
  async cancelFreeInstall(): Promise<void> {
    try {
      const response = await this.ctx.remote.aiPlan.cancelFreeModelsInstall()
      if (this.isDisposed() || !response.ok) return
      this.updateFreeModelsState(response.value)
      this.syncPolling()
    } catch (error: unknown) {
      if (!this.isDisposed()) {
        this.store.set({ ...this.store.getSnapshot(), error: extractErrorMessage(error) })
      }
    }
  }

  /** Remove the downloaded OpenCode runtime and refresh state. */
  async uninstallFreeModels(): Promise<void> {
    try {
      const response = await this.ctx.remote.aiPlan.uninstallFreeModels()
      if (this.isDisposed()) return
      if (!response.ok) {
        this.store.set({ ...this.store.getSnapshot(), error: response.error.message })
        return
      }
      this.updateFreeModelsState(response.value)
      this.syncPolling()
    } catch (error: unknown) {
      if (!this.isDisposed()) {
        this.store.set({ ...this.store.getSnapshot(), error: extractErrorMessage(error) })
      }
    }
  }

  /**
   * Persist a model (e.g. a newly installed OpenCode free model) as the default selection.
   * @param provider - provider route identifier.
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

  /** Open the Connect your plan screen listing featured subscription connectors. */
  openSubscriptionPlans(): void {
    this.store.set({ ...this.store.getSnapshot(), view: 'plans', error: undefined })
  }

  /**
   * Open or close the searchable More providers modal.
   * @param open - true to display the modal, false to close it.
   */
  setMoreOpen(open: boolean): void {
    this.store.set({
      ...this.store.getSnapshot(),
      moreOpen: open,
      searchQuery: open ? this.store.getSnapshot().searchQuery : '',
    })
  }

  /**
   * Update filter text in the More providers modal.
   * @param searchQuery - current filter substring entered by the user.
   */
  setSearchQuery(searchQuery: string): void {
    this.store.set({ ...this.store.getSnapshot(), searchQuery })
  }

  /**
   * Pin an additional provider onto Connect your plan and start downloading if not downloaded yet.
   * @param planId - plan platform identifier selected from More providers.
   */
  async chooseMoreProvider(planId: AiPlanId): Promise<void> {
    if (this.isDisposed()) return
    const prev = this.store.getSnapshot()
    const pinned = prev.pinnedMorePlanIds.includes(planId)
      ? prev.pinnedMorePlanIds
      : [...prev.pinnedMorePlanIds, planId]
    this.store.set({
      ...prev,
      moreOpen: false,
      view: 'plans',
      pinnedMorePlanIds: pinned,
      error: undefined,
    })
    const plan = prev.data?.plans.find(item => item.id === planId)
    if (plan !== undefined && plan.runtimeStatus === 'not_downloaded') {
      await this.downloadPlan(planId)
    }
  }

  /**
   * Download and install a plan's local CLI binary from OpenBot's release catalog.
   * @param planId - plan platform identifier to download.
   */
  async downloadPlan(planId: AiPlanId): Promise<void> {
    if (this.isDisposed()) return
    this.store.set({ ...this.store.getSnapshot(), busyPlanId: planId, error: undefined })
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
      moreOpen: false,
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
    this.store.set({ ...this.store.getSnapshot(), attempt: undefined })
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

  private updateFreeModelsState(freeModels: AiPlanFreeRuntimeState): void {
    const data = this.store.getSnapshot().data
    if (data !== undefined) {
      this.store.set({
        ...this.store.getSnapshot(),
        data: { ...data, freeModels },
        error: undefined,
      })
    }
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
