/**
 * Host owner of the `aiPlan` Remote namespace: bridges subscription plan OAuth
 * authorization flows (`@aethroxis/authorization` + `llm-pi-ai`) and local free
 * model execution (`@opencode/cli` via {@link OpenCodeFreeRuntime}) onto typed
 * Remote operations for the `Ai Plan` settings section.
 *
 * @module @aethroxis/api-settings-controller/src/ai-plan.ts
 */

import type {} from '@aethroxis/agent-default-model'
import { randomUUID } from 'node:crypto'
import type {
  AuthorizationInteraction,
  AuthorizationNotice,
  AuthorizationPrompt,
  AuthorizationService,
} from '@aethroxis/authorization'
import { AuthorizationDeclinedError } from '@aethroxis/authorization'
import type { Context } from '@aethroxis/cordis'
import { credentialKey } from '@aethroxis/credentials'
import type { CredentialProvider } from '@aethroxis/credentials'
import type { SettingsForms } from '@aethroxis/settings'
import { Remote, RemoteError, TypertRemoteService } from '@aethroxis/typert-protocol'
import { z } from 'zod'
import { OpenCodeFreeRuntime, type OpenCodeRuntimeInternals } from './opencode-runtime.ts'
import type {
  AiPlanConnectAttemptStatus,
  AiPlanConnectAttemptView,
  AiPlanConnectNotice,
  AiPlanConnectPrompt,
  AiPlanFreeRuntimeState,
  AiPlanGroup,
  AiPlanId,
  AiPlanInfo,
  AiPlanState,
} from './types.ts'

const PI_AI_NS = 'llm-pi-ai'

interface PlanCatalogEntry {
  readonly id: AiPlanId
  readonly name: string
  readonly description: string
  readonly group: AiPlanGroup
}

/**
 * Curated subscription plan connectors offered on `Settings -> Ai Plan`.
 * Every entry maps directly to an OAuth flow registered by `@aethroxis/llm-pi-ai`.
 */
export const AI_PLANS: readonly PlanCatalogEntry[] = [
  {
    id: 'openai-codex',
    name: 'ChatGPT',
    description: 'Use your ChatGPT Plus or Pro plan',
    group: 'featured',
  },
  {
    id: 'anthropic',
    name: 'Claude',
    description: 'Use your Claude Pro or Max plan',
    group: 'featured',
  },
  {
    id: 'xai',
    name: 'Grok',
    description: 'Use your SuperGrok or X Premium plan',
    group: 'featured',
  },
  {
    id: 'github-copilot',
    name: 'GitHub Copilot',
    description: 'Use your GitHub Copilot subscription',
    group: 'more',
  },
  {
    id: 'kimi-coding',
    name: 'Kimi Code',
    description: 'Use your Kimi Code membership',
    group: 'more',
  },
  {
    id: 'meta',
    name: 'Meta',
    description: 'Use your Meta AI account',
    group: 'more',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    description: 'Use your OpenRouter OAuth account',
    group: 'more',
  },
] as const

const planIdSchema = z.enum([
  'openai-codex',
  'anthropic',
  'xai',
  'github-copilot',
  'kimi-coding',
  'meta',
  'openrouter',
])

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

/** Host internals replaceable by direct unit tests. */
export interface AiPlanControllerInternals {
  /** Override filesystem/network/subprocess hooks for the OpenCode free-models runtime. */
  readonly opencode?: OpenCodeRuntimeInternals
}

declare module '@aethroxis/cordis' {
  interface Context {
    /** Host owner of the `aiPlan` Remote namespace. */
    aiPlanController: AiPlanController
  }
}

/**
 * Host service backing `ctx.remote.aiPlan`.
 *
 * Manages subscription OAuth connections through `ctx.authorization`, activates
 * connected `llm-pi-ai` provider routes in `ctx.settings`, and owns installation
 * and runtime registration of `@opencode/cli` free models.
 */
export class AiPlanController extends TypertRemoteService {
  /** Local `@opencode/cli` free-models runtime manager owned by this controller. */
  readonly openCode: OpenCodeFreeRuntime
  private readonly attempts = new Map<string, ActiveAttemptRecord>()
  private latestAttemptId: string | undefined

  /**
   * @param ctx - Host context hosting optional authorization, credentials, settings, and llm seams.
   * @param internals - optional runtime overrides for unit tests.
   */
  constructor(ctx: Context, internals: AiPlanControllerInternals = {}) {
    super(ctx, 'aiPlanController', { namespace: 'aiPlan' })
    this.openCode = new OpenCodeFreeRuntime(ctx, internals.opencode)
    ctx.effect(() => () => {
      for (const attempt of this.attempts.values()) {
        attempt.abortController.abort()
        attempt.pendingPrompt?.cleanup?.()
      }
      this.attempts.clear()
    }, 'ai-plan: abort active authorization attempts')
  }

  /**
   * Read the full Ai Plan configuration state, including all subscription plan
   * statuses, OpenCode free-models install status, and any active connect attempt.
   * @returns snapshot of plans, free-models runtime, active attempt, and default model.
   */
  @Remote
  async getState(): Promise<AiPlanState> {
    const auth = this.ctx.get('authorization')
    const credentials = this.ctx.get('credentials')
    const llm = this.ctx.get('llm')
    const activeProviders = new Set(llm?.listProviders().map(provider => provider.id) ?? [])
    const registeredFlows = new Map(auth?.list().map(entry => [entry.key, entry]) ?? [])

    const plans: AiPlanInfo[] = await Promise.all(AI_PLANS.map(async (plan) => {
      const key = credentialKey(PI_AI_NS, plan.id)
      const flow = registeredFlows.get(key)
      let connected = false
      if (credentials !== undefined) {
        try {
          connected = (await credentials.describeRecord(key)).configured
        } catch {
          connected = false
        }
      }
      return {
        id: plan.id,
        name: plan.name,
        description: plan.description,
        group: plan.group,
        available: flow?.methods.some(method => method.id === 'oauth') ?? false,
        connected,
        routeActive: activeProviders.has(plan.id),
        inFlight: flow?.inFlight ?? false,
      }
    }))

    const defaultSelection = this.ctx.get('agentDefaultModel')?.currentSelection()
    const latest = this.latestAttemptId === undefined ? undefined : this.attempts.get(this.latestAttemptId)

    return {
      plans,
      freeModels: this.openCode.getState(),
      ...defaultSelection === undefined ? {} : { defaultModel: { provider: defaultSelection.provider, model: defaultSelection.model } },
      ...latest === undefined ? {} : { activeAttempt: this.projectAttempt(latest) },
    }
  }

  /**
   * Start an OAuth sign-in flow for one curated subscription plan.
   * @param planId - one supported `AiPlanId`.
   * @returns initial attempt state polled via {@link getConnectAttempt}.
   * @throws RemoteError if `planId` is invalid or `ctx.authorization` lacks an OAuth flow.
   */
  @Remote
  startPlanConnect(planId: string): AiPlanConnectAttemptView {
    const parsedPlan = parseRequest('aiPlan.startPlanConnect', planIdSchema, planId)
    const auth = this.authorizationProvider()
    const key = credentialKey(PI_AI_NS, parsedPlan)
    const entry = auth.describe(key)
    if (entry === undefined || !entry.methods.some(method => method.id === 'oauth')) {
      throw new RemoteError(
        'gateway/internal',
        `OAuth sign-in flow is unavailable for subscription plan "${parsedPlan}".`,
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

    const interaction: AuthorizationInteraction = {
      notify: (notice: AuthorizationNotice) => {
        record.notices.push({
          message: notice.message,
          ...notice.url === undefined ? {} : { url: notice.url },
          ...notice.code === undefined ? {} : { code: notice.code },
        })
      },
      prompt: (prompt: AuthorizationPrompt) => new Promise<string>((resolve, reject) => {
        const promptId = randomUUID()
        const view: AiPlanConnectPrompt = {
          promptId,
          kind: prompt.kind,
          message: prompt.message,
          ...prompt.kind !== 'select' && prompt.placeholder !== undefined
            ? { placeholder: prompt.placeholder }
            : {},
          ...prompt.kind === 'select'
            ? { options: prompt.options.map(option => ({ id: option.id, label: option.label })) }
            : {},
        }
        const clearPrompt = (): void => {
          if (record.pendingPrompt?.prompt.promptId === promptId) {
            record.pendingPrompt.cleanup?.()
            record.pendingPrompt = undefined
            if (record.status === 'prompting') record.status = 'authorizing'
          }
        }
        const onPromptSignalAbort = (): void => {
          clearPrompt()
          // Reject with a neutral Error rather than AuthorizationDeclinedError so
          // a raced browser callback retiring this prompt is never misread as human decline.
          reject(new Error('Prompt superseded by concurrent sign-in completion'))
        }
        const cleanup = (): void => {
          prompt.signal?.removeEventListener('abort', onPromptSignalAbort)
        }
        if (prompt.signal?.aborted) {
          reject(new Error('Prompt already cancelled'))
          return
        }
        prompt.signal?.addEventListener('abort', onPromptSignalAbort, { once: true })
        record.pendingPrompt?.cleanup?.()
        record.pendingPrompt = {
          prompt: view,
          resolve: (answer: string) => {
            clearPrompt()
            resolve(answer)
          },
          reject: (reason: Error) => {
            clearPrompt()
            reject(reason)
          },
          cleanup,
        }
        record.status = 'prompting'
      }),
    }

    void this.driveConnectAttempt(auth, record, key, interaction)
    return this.projectAttempt(record)
  }

  /**
   * Read the current notices, pending prompt, or terminal status for one attempt.
   * @param attemptId - attempt identifier returned by {@link startPlanConnect}.
   * @returns current attempt projection.
   * @throws RemoteError when `attemptId` is unknown.
   */
  @Remote
  getConnectAttempt(attemptId: string): AiPlanConnectAttemptView {
    const { attemptId: id } = parseRequest('aiPlan.getConnectAttempt', attemptIdSchema, { attemptId })
    return this.projectAttempt(this.requireAttempt(id))
  }

  /**
   * Deliver user input to the active prompt of a running OAuth attempt.
   * @param attemptId - attempt identifier.
   * @param promptId - prompt identifier currently displayed on the client.
   * @param answer - user-entered text, secret, or chosen option id.
   * @returns updated attempt state after handing off the answer.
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
   * Abort an in-progress subscription OAuth attempt cleanly.
   * @param attemptId - attempt identifier to cancel.
   * @returns cancelled attempt snapshot.
   */
  @Remote
  cancelConnectAttempt(attemptId: string): AiPlanConnectAttemptView {
    const { attemptId: id } = parseRequest('aiPlan.cancelConnectAttempt', attemptIdSchema, { attemptId })
    const attempt = this.requireAttempt(id)
    if (attempt.status === 'authorizing' || attempt.status === 'prompting') {
      attempt.status = 'cancelled'
      attempt.pendingPrompt?.reject(new AuthorizationDeclinedError('Cancelled by user'))
      attempt.abortController.abort()
      const key = credentialKey(PI_AI_NS, attempt.planId)
      this.ctx.get('authorization')?.cancel(key)
    }
    return this.projectAttempt(attempt)
  }

  /**
   * Remove the stored OAuth credential for a plan and clean any empty auto-added
   * `llm-pi-ai` provider profile so disconnected plans leave no stale state.
   * @param planId - subscription plan id to disconnect.
   * @returns refreshed full {@link AiPlanState}.
   */
  @Remote
  async disconnectPlan(planId: string): Promise<AiPlanState> {
    const parsedPlan = parseRequest('aiPlan.disconnectPlan', planIdSchema, planId)
    for (const attempt of this.attempts.values()) {
      if (attempt.planId === parsedPlan && (attempt.status === 'authorizing' || attempt.status === 'prompting')) {
        this.cancelConnectAttempt(attempt.attemptId)
      }
    }
    const key = credentialKey(PI_AI_NS, parsedPlan)
    await this.credentialsProvider().deleteRecord(key)
    await this.cleanupEmptyPiAiProfile(parsedPlan)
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
   * @param provider - registered provider id (e.g. `opencode-free`, `openai-codex`).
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

  private async driveConnectAttempt(
    auth: AuthorizationService,
    record: ActiveAttemptRecord,
    key: ReturnType<typeof credentialKey>,
    interaction: AuthorizationInteraction,
  ): Promise<void> {
    try {
      const outcome = await auth.begin({
        key,
        method: 'oauth',
        interaction,
        signal: record.abortController.signal,
      })
      if (record.status === 'cancelled') return
      if (outcome.status === 'authorized') {
        await this.ensurePiAiRouteConfigured(record.planId)
        record.status = 'authorized'
      } else {
        record.status = 'cancelled'
      }
    } catch (error: unknown) {
      if (record.status === 'cancelled') return
      record.status = 'failed'
      record.error = error instanceof Error ? error.message : String(error)
    } finally {
      record.pendingPrompt?.cleanup?.()
      record.pendingPrompt = undefined
    }
  }

  private async ensurePiAiRouteConfigured(planId: AiPlanId): Promise<void> {
    const settings = this.ctx.get('settings')
    if (settings === undefined || !settings.writable) return
    const descriptor = settings.describe({ redactSecrets: true }).find(candidate => candidate.ns === PI_AI_NS)
    if (descriptor === undefined) return
    const value = descriptor.value as { readonly providers?: Readonly<Record<string, unknown>> } | undefined
    if (value?.providers?.[planId] !== undefined) return
    try {
      await settings.mutate(PI_AI_NS, [{ op: 'set', path: ['providers', planId], value: {} }])
    } catch (error: unknown) {
      this.ctx.logger.warn('ai-plan: failed to activate llm-pi-ai route "%s"', planId)
      this.ctx.logger.warn(error)
    }
  }

  private async cleanupEmptyPiAiProfile(planId: AiPlanId): Promise<void> {
    const settings: SettingsForms | undefined = this.ctx.get('settings')
    if (settings === undefined || !settings.writable) return
    const descriptor = settings.describe({ redactSecrets: true }).find(candidate => candidate.ns === PI_AI_NS)
    if (descriptor === undefined) return
    const userSection = descriptor.user as { readonly providers?: Readonly<Record<string, unknown>> } | undefined
    const profile = userSection?.providers?.[planId]
    if (typeof profile !== 'object' || profile === null || Object.keys(profile).length > 0) return
    try {
      await settings.mutate(PI_AI_NS, [{ op: 'unset', path: ['providers', planId] }])
    } catch (error: unknown) {
      this.ctx.logger.warn('ai-plan: failed to clean empty llm-pi-ai profile "%s"', planId)
      this.ctx.logger.warn(error)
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

  private authorizationProvider(): AuthorizationService {
    const auth = this.ctx.get('authorization')
    if (auth === undefined) {
      throw new RemoteError('gateway/internal', 'authorization service is absent', {})
    }
    return auth
  }

  private credentialsProvider(): CredentialProvider {
    const credentials = this.ctx.get('credentials')
    if (credentials === undefined) {
      throw new RemoteError('gateway/internal', 'credentials service is absent', {})
    }
    return credentials
  }
}

export default AiPlanController
