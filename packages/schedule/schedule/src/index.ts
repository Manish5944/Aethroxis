/** Host-wide durable reminders and shared human/model management. */
import { randomUUID } from 'node:crypto'
import z from '@deepseek-ai/schemastery'
import { Context, Service } from '@deepseek-ai/cordis'
import { TypertRemoteService, Remote } from '@deepseek-ai/dsh-typert-protocol'
import type { Domain } from '@deepseek-ai/dsh-storage-domain'
import { delegationDepthOf } from '@deepseek-ai/dsh-subagent'
import { SessionId } from '@deepseek-ai/dsh-session'
import type { SessionActivity } from '@deepseek-ai/dsh-workspace'
import { ScheduleRuntime } from './runtime.ts'
import { scheduleDomain } from './storage.ts'
import { appendDelivery, deliveryHistoryPage } from './delivery-history.ts'
import { resolveScheduleUpdate } from './update.ts'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import {
  foldScheduleEvents, ScheduleInputError, ScheduleLogError, ScheduleId, createAfterScheduleRecord, createAtScheduleRecord,
  createEveryScheduleRecord, createDailyScheduleRecord, createWeeklyScheduleRecord, createCronScheduleRecord,
  isRecurringScheduleRecord, resolveRecurringOccurrence, scheduleTitle,
} from './domain.ts'
import type {
  DeliveryRetentionBounds, ScheduleCatalogEntry, ScheduleCreateRequest, ScheduleDeleteRequest, ScheduleDeleteResult,
  ScheduleDeliveryHistoryRequest, ScheduleDeliveryHistoryResult, ScheduleListRequest, ScheduleRecord,
  ScheduleRunRequest, ScheduleUpdateRequest, ScheduleUpdateResult, SubagentSessionError,
} from './types.ts'

export type * from './types.ts'
export { scheduleDomain } from './storage.ts'
export type { ScheduleTask } from './storage.ts'
export type { RecurringOccurrence } from './domain.ts'
export {
  SCHEDULE_CHANGE_VERSION,
  MIN_EVERY_INTERVAL_SECONDS,
  MAX_TITLE_LENGTH,
  REQUIRED_TITLE_MESSAGE,
  ScheduleId,
  ScheduleInputError,
  ScheduleLogError,
  canonicalizeCronExpression,
  createAfterScheduleRecord,
  createAtScheduleRecord,
  createEveryScheduleRecord,
  createDailyScheduleRecord,
  createWeeklyScheduleRecord,
  createCronScheduleRecord,
  decodeScheduleChange,
  decodeScheduleRecord,
  foldScheduleEvents,
  isRecurringScheduleRecord,
  normalizeWeekdays,
  parseCronInput,
  parseWeeklyInput,
  renderReminderFraming,
  renderRecurringReminderBatchFraming,
  resolveEveryOccurrence,
  resolveDailyOccurrence,
  resolveWeeklyOccurrence,
  resolveCronOccurrence,
  resolveRecurringOccurrence,
  scheduleTitle,
  scheduleView,
  weeklyTime,
} from './domain.ts'


declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Durable Host-wide reminder management. */
    schedule: ScheduleService
  }
}

/** Configuration for the Host Schedule domain. */
export interface Config {
  /**
   * Delivery-history window retained per task, in days; omission defaults to 30.
   * Pruning happens when an acknowledgment is appended, and `lastDelivery` is always retained.
   */
  deliveryHistoryDays?: number
  /**
   * Retained delivery records per task; omission defaults to 200. The older of this
   * cap and the window wins, and the newest records survive.
   */
  deliveryHistoryRecords?: number
}

/** Retained delivery-history window applied when the deployment states none. */
const DEFAULT_DELIVERY_HISTORY_DAYS = 30

/** Retained delivery-history record cap applied when the deployment states none. */
const DEFAULT_DELIVERY_HISTORY_RECORDS = 200

/**
 * Shared management service; reads, deletion, and timing edits never activate a Session.
 *
 * `sessionPersistence` is a load-order requirement rather than a directly called
 * service: a delivery commits only when `ctx.sessions.flush()` reports that a
 * `session/flush` listener participated, and the persistence backend providing this
 * service is the plugin that registers that listener.
 */
export class ScheduleService extends TypertRemoteService {
  static inject = ['agents', 'sessions', 'storageDomain', 'sessionController', 'sessionPersistence', 'workspaceRegistry']

  static Config: z<Config> = z.object({
    deliveryHistoryDays: z.number().step(1).min(1).max(3650).default(DEFAULT_DELIVERY_HISTORY_DAYS),
    deliveryHistoryRecords: z.number().step(1).min(1).max(10_000).default(DEFAULT_DELIVERY_HISTORY_RECORDS),
  })

  /** Resolved retention bounds shared with the runtime that appends acknowledgments. */
  private readonly retention: DeliveryRetentionBounds
  private readonly ready: Promise<Domain<typeof scheduleDomain>>
  private readonly initialized: PromiseLike<unknown>
  private chain: Promise<unknown> = Promise.resolve()
  private runtime: ScheduleRuntime | undefined
  private stopping = false

  /**
   * @param ctx - Host services owning storage, dispatch, and Session restoration.
   * @param config - Validated retention configuration for delivery history.
   */
  constructor(ctx: Context, config: Config) {
    super(ctx, 'schedule')
    this.retention = {
      days: config.deliveryHistoryDays ?? DEFAULT_DELIVERY_HISTORY_DAYS,
      records: config.deliveryHistoryRecords ?? DEFAULT_DELIVERY_HISTORY_RECORDS,
    }
    this.ready = ctx.storageDomain.open(scheduleDomain).then(async (domain) => {
      for (const [key, task] of domain.table('tasks').entries()) {
        if (key !== task.record.id) {
          // The mismatch is the actionable failure; a rejecting close must not replace it.
          try {
            await domain.close()
          } catch (error: unknown) {
            ctx.logger.warn(`schedule: closing the domain after a key mismatch failed: ${String(error)}`)
          }
          throw new Error(`schedule: stored task key "${key}" differs from record id "${task.record.id}"`)
        }
      }
      return domain
    })
    this.initialized = ctx.effect(async () => {
      const domain = await this.ready
      let cleanup: () => Promise<void>
      try {
        cleanup = ctx.effect(() => async () => {
          this.stopping = true
          await this.runtime?.dispose()
          await this.chain // The chain contains failures after returning them to their callers.
          await domain.close()
        })
      } catch (error) {
        this.stopping = true
        await domain.close()
        throw error
      }
      const tasks = domain.table('tasks')
      this.runtime = new ScheduleRuntime(ctx,
        () => [...tasks.entries()].map(([, task]) => task),
        work => this.serialize(work),
        async (task) => {
          await tasks.put(task.record.id, task)
          this.emitChanged()
        },
        this.retention)
      this.runtime.requestDrive()
      return cleanup
    })
    ctx.on('session/created', (session) => {
      // Historical Schedule events remain readable but do not populate Host tasks.
      // A throwing `session/created` listener rolls the attach back, so an unreadable
      // legacy stream must warn here instead of blocking Session creation.
      let activeLegacy = 0
      try {
        // oxlint-disable-next-line typescript/no-deprecated -- Explicit warning for legacy Schedule history.
        activeLegacy = foldScheduleEvents(session.ownEvents()).active.length
      } catch (error: unknown) {
        /* v8 ignore next -- foldScheduleEvents normalizes every rejected stream to ScheduleLogError. */
        if (!(error instanceof ScheduleLogError)) throw error
        ctx.logger.warn(`schedule: Session "${session.id}" historical events could not be read (${error.message}); the legacy reminder is ignored.`)
        return
      }
      if (activeLegacy > 0) {
        ctx.logger.warn(`schedule: Session "${session.id}" contains legacy reminders; recreate active reminders with schedule_create.`)
      }
    }, { global: true })
    // Host tasks outlive their Session's Agent, so archive admission reads the
    // stored rows rather than a live runtime: an idle Session whose reminders
    // are still armed refuses the archive, and an archiving stop deletes those
    // rows instead of letting them deliver into a closed Session.
    ctx.effect(() => {
      const activity = ctx.on('workspace/session-activity', async ({ sessionId }, next) => {
        const active = await this.list({ sessionId })
        const rest = await next()
        if (active.length === 0) return rest
        const own: SessionActivity = {
          kind: 'schedule',
          items: active.map(record => ({ id: record.id, label: record.title })),
        }
        return [own, ...rest]
      })
      const stop = ctx.on('workspace/session-stop', async ({ sessionId }) => {
        await this.stopSessionTasks(sessionId)
      })
      return () => {
        stop()
        activity()
      }
    }, 'schedule.archiveAdmission()')
  }

  async [Service.init](): Promise<void> {
    await this.initialized
  }

  /**
   * Create a reminder from the Client/browser without needing a pre-selected Session.
   * If request.sessionId is not supplied, binds to the first active Session or creates a new one.
   * @param request - Creation selector, prompt, optional title, and optional target sessionId.
   * @param signal - Optional cancellation.
   * @returns Persisted ScheduleRecord.
   */
  @Remote('create')
  async remoteCreate(request: ScheduleCreateRequest & { sessionId?: SessionId; workspaceId?: string; model?: string; provider?: string; effort?: string }, signal?: AbortSignal): Promise<ScheduleRecord> {
    let targetSessionId = request.sessionId
    if (!targetSessionId) {
      let cwd = process.cwd()
      if (request.workspaceId) {
        const workspaceRegistry = this.ctx.get('workspaceRegistry') as { get?: (id: unknown) => { path?: string } | undefined } | undefined
        const ws = workspaceRegistry?.get?.(request.workspaceId)
        if (ws?.path) {
          cwd = ws.path
        }
      } else {
        const workspaceRegistry = this.ctx.get('workspaceRegistry') as { list?: () => readonly { path?: string }[] } | undefined
        const firstWs = workspaceRegistry?.list?.()?.[0]
        if (firstWs?.path) {
          cwd = firstWs.path
        }
      }

      const sc = this.ctx.get('sessionController') as {
        create?: (req: { cwd?: string; workspaceId?: string }) => Promise<{ sessionId: SessionId }>
        createSession?: (req: { cwd: string }) => Promise<{ agent: { id: SessionId; session: unknown } }>
      } | undefined
      if (sc?.create) {
        try {
          const created = await sc.create({ cwd, ...(request.workspaceId ? { workspaceId: request.workspaceId } : {}) })
          targetSessionId = created.sessionId
        } catch {
          // fallback
        }
      } else if (sc?.createSession) {
        try {
          const created = await sc.createSession({ cwd })
          targetSessionId = created.agent.id
          await this.ctx.sessions.flush(created.agent.session as never)
        } catch {
          // fallback
        }
      }
      if (!targetSessionId) {
        const newId = SessionId(`session-${randomUUID()}`)
        try {
          const handle = await this.ctx.agents.create({
            sessionId: newId,
            meta: { cwd },
          })
          targetSessionId = handle.agent.id
          await this.ctx.sessions.flush(handle.agent.session as never)
        } catch {
          const created = this.ctx.sessions.create(newId, { meta: { cwd } })
          targetSessionId = created.id
          await this.ctx.sessions.flush(created)
        }
      }
    }
    if (targetSessionId && request.model && request.provider) {
      try {
        const sc = this.ctx.get('sessionController') as { selectModel?: (req: unknown) => Promise<unknown> } | undefined
        if (sc?.selectModel) {
          await sc.selectModel({
            sessionId: targetSessionId,
            provider: request.provider,
            model: request.model,
            reasoningEffort: request.effort || undefined,
          })
        }
      } catch {
        // model selection is best-effort
      }
    }
    const firstLine = request.prompt.trim().split('\n')[0] ?? 'Scheduled Task'
    const title = (request.title && request.title.trim().length > 0)
      ? request.title.trim()
      : (firstLine.slice(0, 60) || 'Scheduled Task')
    if (targetSessionId) {
      try {
        const session = this.ctx.sessions.get(targetSessionId)
        const sessionTitle = this.ctx.get('sessionTitle') as {
          get?: (session: unknown) => { title?: string } | undefined
          rename?: (session: unknown, title: string) => unknown
        } | undefined
        const currentTitle = session && sessionTitle?.get ? sessionTitle.get(session)?.title : undefined
        if (!request.sessionId || !currentTitle) {
          const sc = this.ctx.get('sessionController') as {
            rename?: (req: { sessionId: SessionId; title: string }) => Promise<unknown>
          } | undefined
          if (sc?.rename) {
            await sc.rename({ sessionId: targetSessionId, title })
          } else if (session && sessionTitle?.rename) {
            sessionTitle.rename(session, title)
          }
          if (session) {
            await this.ctx.sessions.flush(session)
          }
        }
      } catch {
        // session renaming is best-effort
      }
    }
    return this.create(targetSessionId, { ...request, title }, signal)
  }

  /**
   * Create a reminder bound to the caller-selected Session without activating it.
   *
   * The request must supply a title; a missing, blank-after-trim, or over-long
   * title rejects with `invalid_prompt` instead of deriving one from the prompt.
   * A Session a delegated child owns rejects with `subagent_session`, because delivery
   * can never reach it: the child is one whose delegation depth is above zero.
   * The record is built from the clock reading taken before the request joins the
   * serialized queue, so a create that waits behind a longer operation keeps its
   * request-time anchor and may already be due when the queue reaches it.
   * @param sessionId - Original Session receiving the reminder.
   * @param request - Validated tool selector, required title, and reminder content.
   * @param signal - Optional cancellation checked before persistence begins, including after FIFO waits.
   * @returns The durably stored schedule. Cancellation does not roll back an in-flight write.
   */
  async create(sessionId: SessionId, request: ScheduleCreateRequest, signal?: AbortSignal): Promise<ScheduleRecord> {
    if (Number(request.at !== undefined) + Number(request.after_seconds !== undefined)
      + Number(request.every_seconds !== undefined) + Number(request.daily !== undefined)
      + Number(request.weekly !== undefined) + Number(request.cron !== undefined) > 1) {
      throw new ScheduleInputError('invalid_selector', 'Exactly one reminder selector is required.')
    }
    const title = scheduleTitle(request.title)
    const id = ScheduleId(`schedule-${randomUUID()}`)
    const now = Date.now()
    let record: ScheduleRecord
    if (request.at !== undefined) {
      record = createAtScheduleRecord(id, request.prompt, request.at, now, title)
    }
    else if (request.after_seconds !== undefined) {
      record = createAfterScheduleRecord(id, request.prompt, request.after_seconds, now, title)
    }
    else if (request.every_seconds !== undefined) {
      record = createEveryScheduleRecord(id, request.prompt, request.every_seconds, now, title)
    }
    else if (request.daily !== undefined) record = createDailyScheduleRecord(id, request.prompt, request.daily, now, title)
    else if (request.weekly !== undefined) record = createWeeklyScheduleRecord(id, request.prompt, request.weekly, now, title)
    else if (request.cron !== undefined) record = createCronScheduleRecord(id, request.prompt, request.cron, now, title)
    else throw new ScheduleInputError('invalid_selector', 'Exactly one reminder selector is required.')
    return this.serialize(async () => {
      const refusal = this.reminderTargetRefusal(sessionId)
      if (refusal !== undefined) throw new ScheduleInputError('subagent_session', refusal.message)
      const domain = await this.getDomain()
      signal?.throwIfAborted()
      await domain.table('tasks').put(id, {
        sessionId, record, status: 'active', deliveryHistory: { records: [], earlierRecordsUnavailable: false },
      })
      this.emitChanged()
      this.runtime?.requestDrive()
      return record
    })
  }

  /**
   * Read the selected Session's active tasks without resuming its Agent.
   * @param request - Session whose task list is requested.
   * @returns Persisted reminders in storage order.
   */
  @Remote('list')
  async list(request: ScheduleListRequest): Promise<ScheduleRecord[]> {
    const domain = await this.getDomain()
    return [...domain.table('tasks').entries()]
      .filter(([, task]) => task.sessionId === request.sessionId && task.status === 'active')
      .map(([, task]) => task.record)
  }

  /**
   * Read all active and inactive Host reminders with their original Session bindings.
   * A deleted reminder has no row, so it is absent here.
   * Does not activate Sessions or read Session history.
   * @returns Reminders ordered by scheduledAt ascending, then lexicographically by id.
   */
  @Remote('catalog')
  async catalog(): Promise<ScheduleCatalogEntry[]> {
    const domain = await this.getDomain()
    return [...domain.table('tasks').entries()]
      .map(([, task]) => ({
        ...task.record, sessionId: task.sessionId, status: task.status,
        ...(task.lastDelivery === undefined ? {} : { lastDelivery: task.lastDelivery }),
      }))
      .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt) || a.id.localeCompare(b.id))
  }

  /**
   * Read saved inbox deliveries without activating or reading the original Session.
   * The task's own row supplies its binding, so its records stay readable through this lookup.
   * @param request - Session binding, task identity, explicit limit, and optional exclusive message cursor.
   * @returns Newest-first deliveries in append order, or a task/cursor lookup failure.
   * @throws ScheduleInputError when limit is not a safe integer from 1 through 100.
   */
  @Remote('history')
  async history(request: ScheduleDeliveryHistoryRequest): Promise<ScheduleDeliveryHistoryResult> {
    if (!Number.isSafeInteger(request.limit) || request.limit < 1 || request.limit > 100) {
      throw new ScheduleInputError('invalid_rule', 'Delivery history limit must be a safe integer from 1 through 100.')
    }
    const task = (await this.getDomain()).table('tasks').get(request.id)
    if (task === undefined || task.sessionId !== request.sessionId) {
      return { id: request.id, code: 'schedule_not_found' }
    }
    return deliveryHistoryPage(task, request, this.retention)
  }

  /**
   * Delete one task belonging to the selected Session, leaving queued messages intact.
   *
   * The row is removed: the task no longer schedules, leaves `list` and `catalog`, and its
   * saved delivery records go with it. A task bound to a Session a delegated child owns
   * stays deletable even though creation and timing edits refuse that binding, so a task
   * stored before that rule existed remains removable.
   * @param request - Session and exact task identity.
   * @param signal - Optional cancellation checked before persistence begins, including after FIFO waits.
   * @returns Whether that Session owned a deleted task. Cancellation does not roll back an in-flight write.
   */
  @Remote('delete')
  async delete(request: ScheduleDeleteRequest, signal?: AbortSignal): Promise<ScheduleDeleteResult> {
    return this.serialize<ScheduleDeleteResult>(async () => {
      const tasks = (await this.getDomain()).table('tasks')
      signal?.throwIfAborted()
      const current = tasks.get(request.id)
      if (current === undefined || current.sessionId !== request.sessionId) {
        return { id: request.id, deleted: false, code: 'schedule_not_found' }
      }
      await tasks.delete(request.id)
      this.emitChanged()
      this.runtime?.requestDrive()
      return { id: request.id, deleted: true }
    })
  }

  /**
   * Update the name, instruction, and timing of an active task within the original Session
   * binding without activating the Session or changing saved deliveries.
   *
   * Each supplied field replaces its stored value; an omitted field keeps it. A name or
   * instruction change alone does not reset the committed target. A Session a delegated
   * child owns returns the non-mutating `subagent_session` result, so an edit cannot
   * re-arm a task bound to a Session delivery can never reach, and the Web editor can
   * explain the refusal through the ordinary result it already renders.
   * @param request - Task binding, complete observed record, and any combination of timing, name, and instruction.
   * @param signal - Cancellation checked after domain readiness and FIFO waits, before persistence begins.
   * @returns The committed record, unchanged record for a no-op, or a non-mutating input/lookup/conflict/refusal result.
   * Storage and lifecycle failures reject; cancellation after a write starts does not roll it back.
   */
  @Remote('update')
  async update(request: ScheduleUpdateRequest, signal?: AbortSignal): Promise<ScheduleUpdateResult> {
    return this.serialize<ScheduleUpdateResult>(async () => {
      const refusal = this.reminderTargetRefusal(request.sessionId)
      if (refusal !== undefined) return refusal
      const tasks = (await this.getDomain()).table('tasks')
      signal?.throwIfAborted()
      const current = tasks.get(request.id)
      if (current === undefined || current.sessionId !== request.sessionId) {
        return { id: request.id, updated: false, code: 'schedule_not_found' }
      }
      if (request.status !== undefined && request.status !== current.status) {
        await tasks.put(request.id, { ...current, status: request.status })
        this.emitChanged()
        this.runtime?.requestDrive()
        return { id: request.id, updated: true, record: current.record }
      }
      if (current.status === 'inactive') return { id: request.id, updated: false, code: 'schedule_ended' }
      const result = resolveScheduleUpdate(current.record, request.expected, request.change, Date.now(), request)
      if (!('record' in result) || !result.updated) return result
      await tasks.put(request.id, { ...current, record: result.record })
      if (result.record.title !== current.record.title) {
        try {
          const newTitle = result.record.title
          const sc = this.ctx.get('sessionController') as {
            rename?: (req: { sessionId: SessionId; title: string }) => Promise<unknown>
          } | undefined
          if (sc?.rename) {
            await sc.rename({ sessionId: current.sessionId, title: newTitle })
          } else {
            const sessionTitle = this.ctx.get('sessionTitle') as {
              rename?: (session: unknown, title: string) => unknown
            } | undefined
            const session = this.ctx.sessions.get(current.sessionId)
            if (session && sessionTitle?.rename) {
              sessionTitle.rename(session, newTitle)
            }
          }
          const session = this.ctx.sessions.get(current.sessionId)
          if (session) {
            await this.ctx.sessions.flush(session)
          }
        } catch {
          // session renaming is best-effort
        }
      }
      this.emitChanged()
      this.runtime?.requestDrive()
      return result
    })
  }

  /**
   * Immediately trigger one scheduled task's prompt into its target Session.
   * @param request - Schedule identity and target Session.
   * @param signal - Optional cancellation.
   * @returns Outcome of the run trigger.
   */
  @Remote('run')
  async remoteRun(request: ScheduleRunRequest, signal?: AbortSignal): Promise<{ ok: boolean; error?: string }> {
    return this.serialize<{ ok: boolean; error?: string }>(async () => {
      const tasks = (await this.getDomain()).table('tasks')
      signal?.throwIfAborted()
      const current = tasks.get(request.id)
      if (current === undefined || current.sessionId !== request.sessionId) {
        return { ok: false, error: 'Schedule not found' }
      }
      try {
        const sessionController = this.ctx.get('sessionController') as {
          resolveAgent?: (id: SessionId) => Promise<{ agent?: { followup: (msg: unknown) => void; session: unknown } } | { error?: Error }>
          create?: (req: { cwd?: string; workspaceId?: string }) => Promise<{ sessionId: SessionId }>
          createSession?: (req: { cwd: string }) => Promise<{ agent: { followup: (msg: unknown) => void; session: unknown; id: SessionId } }>
        } | undefined
        if (sessionController) {
          let resolved = sessionController.resolveAgent ? await sessionController.resolveAgent(current.sessionId) : { error: new Error('sessionController unavailable') }
          if ('error' in resolved) {
            try {
              if (sessionController.create && sessionController.resolveAgent) {
                const fresh = await sessionController.create({ cwd: process.cwd() })
                const freshResolved = await sessionController.resolveAgent(fresh.sessionId)
                if ('agent' in freshResolved) {
                  resolved = freshResolved
                  await tasks.put(current.record.id, { ...current, sessionId: fresh.sessionId })
                }
              } else if (sessionController.createSession) {
                const fresh = await sessionController.createSession({ cwd: process.cwd() })
                resolved = { agent: fresh.agent }
                await tasks.put(current.record.id, { ...current, sessionId: fresh.agent.id })
              }
            } catch {
              // fallback
            }
          }
          if ('agent' in resolved && resolved.agent) {
            const sessionTitle = this.ctx.get('sessionTitle') as {
              get?: (session: unknown) => { title?: string } | undefined
              rename?: (session: unknown, title: string) => unknown
            } | undefined
            if (sessionTitle?.rename && (!sessionTitle.get || !sessionTitle.get(resolved.agent.session)?.title)) {
              try {
                sessionTitle.rename(resolved.agent.session, current.record.title)
              } catch {
                // session renaming is best-effort
              }
            }
            const text = current.record.prompt
            const message = createUserMessage({
              content: [{ type: 'text', text }],
              source: { kind: 'schedule' },
            })
            resolved.agent.followup(message)
            await this.ctx.sessions.flush(resolved.agent.session as never)

            if (isRecurringScheduleRecord(current.record)) {
              const occurrence = resolveRecurringOccurrence(current.record, Date.now())
              const deliveredAt = new Date(Date.now()).toISOString()
              await tasks.put(current.record.id, {
                ...current,
                record: { ...current.record, scheduledAt: occurrence.nextScheduledAt ?? occurrence.occurrenceAt },
                status: occurrence.nextScheduledAt === undefined ? 'inactive' : 'active',
                ...appendDelivery(current, { scheduledAt: occurrence.occurrenceAt, deliveredAt, messageId: message.id }, this.retention),
              })
              this.emitChanged()
              this.runtime?.requestDrive()
            }
            return { ok: true }
          }
          if ('error' in resolved && resolved.error) {
            return { ok: false, error: resolved.error.message }
          }
        }
        return { ok: false, error: 'Session agent not available' }
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : String(err) }
      }
    })
  }

  /**
   * Dispatch one post-commit `schedule/changed` notification, containing
   * synchronous listener failures: every call site emits only after its durable
   * task write landed, so a throwing listener must not reject the caller or
   * skip the following `requestDrive()`.
   */
  private emitChanged(): void {
    try {
      this.ctx.emit('schedule/changed')
    } catch (error: unknown) {
      // Swallows synchronous observer exceptions only: emit dispatches
      // listeners inline and nothing else runs in the try. The event is a
      // notification, not a transaction participant.
      this.ctx.logger.warn(`schedule: schedule/changed listener failed: ${String(error)}`)
    }
  }

  private async getDomain(): Promise<Domain<typeof scheduleDomain>> {
    await this.initialized
    return this.ready
  }

  /**
   * Refuse a Session no delivery can reach because a delegated child owns it.
   *
   * Delivery resolves the bound Session through `ctx.sessionController.resolveAgent`,
   * which rejects the live Agent of a delegated child; a stored task for such a Session
   * would stay permanently overdue and retry on every drive. Both operations that can
   * arm a delivery read that same fact here instead of restating it: a delegated child
   * is one whose {@link delegationDepthOf} is above zero, the accounting the delegation
   * cap itself enforces, which survives a cold resume through the persisted header.
   * @param sessionId - Session the task would be bound to.
   * @returns The stable refusal for a delegated child's Session, or undefined when the Session is eligible.
   */
  private reminderTargetRefusal(sessionId: SessionId): SubagentSessionError | undefined {
    const agent = this.ctx.agents.get(sessionId)
    if (agent === undefined || delegationDepthOf(agent) === 0) return undefined
    return {
      code: 'subagent_session',
      message: 'This Session belongs to subagent routing, which never receives reminder delivery.',
    }
  }

  /**
   * Remove every active task stored for one Session, inside the queue the tools
   * use.
   *
   * Enumerating and deleting in one queue slot is what makes an archive stop
   * ordered behind a create whose write is still in flight: a stop that read the
   * table outside the queue could miss a row the create was about to commit and
   * leave an armed reminder behind. Re-entering the public `delete()` from here
   * would deadlock on this queue, so the rows are removed directly.
   * @param sessionId - Session whose active Host tasks must stop.
   */
  private async stopSessionTasks(sessionId: SessionId): Promise<void> {
    await this.serialize(async () => {
      const tasks = (await this.getDomain()).table('tasks')
      const active = [...tasks.entries()]
        .filter(([, task]) => task.sessionId === sessionId && task.status === 'active')
        .map(([, task]) => task.record.id)
      if (active.length === 0) return
      // One row per write: the domain table has no batch delete, and each row is
      // durable on its own, so a failure partway through leaves the rows already
      // removed committed. Observers hear about that change before the failure
      // reaches the caller, which still receives it.
      let removed = false
      let failure: Error | undefined
      for (const id of active) {
        try {
          await tasks.delete(id)
          removed = true
        } catch (error: unknown) {
          // Every row is attempted: the archive has already landed, so a row this
          // stop skipped would stay armed in a Session whose runtime then refuses
          // its model steps. A rejection reason that carries no Error still has to
          // report a failure, so it is wrapped before the first one is kept.
          failure ??= error instanceof Error ? error : new Error(`schedule stop failed: ${String(error)}`)
        }
      }
      if (removed) {
        this.emitChanged()
        this.runtime?.requestDrive()
      }
      if (failure !== undefined) throw failure
    })
  }

  private serialize<T>(work: () => Promise<T>): Promise<T> {
    if (this.stopping) return Promise.reject(new Error('Schedule service is stopping'))
    const pending = this.chain.then(work)
    this.chain = pending.catch(() => undefined) // Preserve FIFO progress after the caller receives the failure.
    return pending
  }
}

export default ScheduleService
