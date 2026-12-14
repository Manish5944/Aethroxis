/**
 * Browser-safe failure vocabulary of the configuration surfaces this package
 * serves. The redacted views themselves live with their seam in
 * `@aethroxis/settings/types`, whose Cordis event declarations already
 * register that file for the Client compilation face.
 *
 * @module @aethroxis/api-settings-controller/types
 */

declare module '@aethroxis/typert-protocol' {
  interface RemoteErrorDetailsMap {
    /**
     * Every seam refusal that is not a stale write: an unregistered or malformed
     * namespace, a read-only provider, schema validation, storage.
     */
    'settings/rejected': { readonly ns: string }
    /**
     * The stored revision moved after the caller read it. Its own outcome rather
     * than an invalid request: the caller must re-read and re-apply.
     */
    'settings/conflict': { readonly ns: string; readonly expected: number; readonly actual: number }
    /**
     * The provider refused a valid credential write, for example because the
     * stored document no longer parses. The details name only the reference,
     * never the value.
     */
    'credential/rejected': { readonly ref: string }
  }
}

/** Confirmation that the settings document was handed to the native editor. */
export interface SettingsDocumentOpenValue {
  readonly opened: true
}

/** Supported subscription plan connectors backed by `@aethroxis/llm-pi-ai` OAuth flows. */
export type AiPlanId =
  | 'openai-codex'
  | 'anthropic'
  | 'xai'
  | 'github-copilot'
  | 'kimi-coding'
  | 'meta'
  | 'openrouter'

/** Section placement of a subscription plan on the Connect Your Plan screen. */
export type AiPlanGroup = 'featured' | 'more'

/** Wire projection of one AI subscription plan connector. */
export interface AiPlanInfo {
  /** Provider route and pi-ai authorization record id (`llm-pi-ai/<id>`). */
  readonly id: AiPlanId
  /** User-facing plan title (e.g. ChatGPT, Claude, Grok). */
  readonly name: string
  /** Concise subtitle shown under the plan title. */
  readonly description: string
  /** Primary card list vs. More plans picker. */
  readonly group: AiPlanGroup
  /** Whether an OAuth authorization flow is registered for this plan. */
  readonly available: boolean
  /** Whether a durable credential record exists for this plan. */
  readonly connected: boolean
  /** Whether the provider route is currently active in `ctx.llm`. */
  readonly routeActive: boolean
  /** Whether an authorization attempt is currently running for this plan. */
  readonly inFlight: boolean
}

/** Install lifecycle state for the free OpenCode runtime (`@opencode/cli`). */
export type AiPlanFreeRuntimeStatus = 'not_installed' | 'installing' | 'installed' | 'error'

/** One free model advertised by the local OpenCode CLI runtime. */
export interface AiPlanFreeModel {
  /** Model identifier registered on the `opencode-free` provider route. */
  readonly id: string
  /** Human-readable display label shown in selectors and the Ai Plan card. */
  readonly name: string
}

/** Live status of the local free-model OpenCode CLI runtime. */
export interface AiPlanFreeRuntimeState {
  /** Provider route id registered in `ctx.llm` once installed. */
  readonly provider: string
  /** Current installation state. */
  readonly status: AiPlanFreeRuntimeStatus
  /** Coarse installation stage (`fetching_metadata`, `downloading`, `extracting`, `verifying`). */
  readonly phase?: string
  /** Bounded percentage (0..100) while installation is in flight. */
  readonly progressPercent?: number
  /** Installed `@opencode/cli` version string when known. */
  readonly version?: string
  /** Resolved binary path on disk when installed. */
  readonly binaryPath?: string
  /** Actionable failure message when the last install attempt failed. */
  readonly error?: string
  /** Discovered free models currently served by the `opencode-free` adapter. */
  readonly models: readonly AiPlanFreeModel[]
}

/** One user-facing notice emitted during an authorization attempt. */
export interface AiPlanConnectNotice {
  /** Human-readable instruction or progress message. */
  readonly message: string
  /** Optional browser URL to open to authorize the plan. */
  readonly url?: string
  /** Optional device or one-time verification code to enter on the page. */
  readonly code?: string
}

/** One choice option for an interactive select prompt. */
export interface AiPlanConnectPromptOption {
  /** Machine-submitted answer id. */
  readonly id: string
  /** Human-readable option label. */
  readonly label: string
}

/** Active prompt awaiting user input during an OAuth connection attempt. */
export interface AiPlanConnectPrompt {
  /** Opaque per-prompt correlation id. */
  readonly promptId: string
  /** Input presentation style. */
  readonly kind: 'text' | 'secret' | 'select'
  /** Question or instruction shown above the input. */
  readonly message: string
  /** Optional input placeholder hint. */
  readonly placeholder?: string
  /** Options offered when `kind === 'select'`. */
  readonly options?: readonly AiPlanConnectPromptOption[]
}

/** Settlement or active state of one plan connection attempt. */
export type AiPlanConnectAttemptStatus = 'authorizing' | 'prompting' | 'authorized' | 'cancelled' | 'failed'

/** Wire snapshot of one OAuth plan connection attempt. */
export interface AiPlanConnectAttemptView {
  /** Opaque attempt correlation id. */
  readonly attemptId: string
  /** Subscription plan id being connected. */
  readonly planId: AiPlanId
  /** Current state of the attempt. */
  readonly status: AiPlanConnectAttemptStatus
  /** Ordered notices emitted by the authorization flow. */
  readonly notices: readonly AiPlanConnectNotice[]
  /** Active prompt waiting for human input, if `status === 'prompting'`. */
  readonly prompt?: AiPlanConnectPrompt
  /** Failure reason if `status === 'failed'`. */
  readonly error?: string
}

/** Active default provider/model selection reported to the Ai Plan UI. */
export interface AiPlanDefaultModelSelection {
  /** Selected provider route id. */
  readonly provider: string
  /** Selected model id within that provider. */
  readonly model: string
}

/** Complete Ai Plan settings page state snapshot. */
export interface AiPlanState {
  /** Available AI subscription plan connectors and their live statuses. */
  readonly plans: readonly AiPlanInfo[]
  /** OpenCode free-models runtime status and discovered free models. */
  readonly freeModels: AiPlanFreeRuntimeState
  /** Current deployment default model selection, when available. */
  readonly defaultModel?: AiPlanDefaultModelSelection
  /** Most recent or active authorization attempt, if any. */
  readonly activeAttempt?: AiPlanConnectAttemptView
}
