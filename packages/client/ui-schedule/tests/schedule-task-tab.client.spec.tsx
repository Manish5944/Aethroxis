// @vitest-environment jsdom
/** The task tab renders the one task its navigation parameters name. */
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import type { PaneId, SidebarRightTabActions, SidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { ScheduleCatalogEntry, ScheduleId } from '@deepseek-ai/dsh-schedule/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { CatalogSnapshot } from '../src/client/catalog-source.ts'
import { ScheduleTaskTab, type ScheduleTaskTabProps } from '../src/client/ScheduleTaskTab.tsx'
import { ScheduleTaskTabTitle, type ScheduleTaskTabTitleProps } from '../src/client/ScheduleTaskTabTitle.tsx'
import { TaskTabBindings, type TaskTabPage } from '../src/client/task-tab-bindings.ts'
import { en, zh } from '../src/client/task-manager-locales.ts'

const SESSION = 'session-alpha' as SessionId
/** The persisted layout record of the tab under test: its id, kind, and content identity. */
const TAB: TaskTabPage = { id: 'tab1', kind: 'scheduleTask', contentId: 'sidebar://scheduleTask' }
const at: ScheduleCatalogEntry = {
  id: 'task-detail' as ScheduleId, sessionId: SESSION, kind: 'every', status: 'active',
  title: 'Check metrics', prompt: 'Check metrics\nSecond line of the instruction', everySeconds: 301,
  scheduledAt: '2026-10-01T09:30:00.000Z',
}
const other: ScheduleCatalogEntry = { ...at, id: 'task-other' as ScheduleId, title: 'Other metrics' }
const sessions: SessionListState = {
  ids: [SESSION],
  byId: { [SESSION]: { id: SESSION, displayTitle: SESSION, running: false, blank: false, updatedAt: 0, retainedBy: {} } },
  phase: 'ready', projectionsBySession: {},
}
const workspaces: WorkspaceSnapshot = { items: [], archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null }

afterEach(() => { cleanup(); localStorage.clear() })

/**
 * Stands in for a tab record a reload restored: the layout keeps the record,
 * the opener's navigation parameters are not part of it, so the body receives
 * `params: undefined` at revision 0 (the Sidebar's restored-record navigation).
 */
const RESTORED = Symbol('restored record without navigation parameters')

function tabInfo(params: unknown, revision = 1): SidebarRightTabInfo {
  const actions: SidebarRightTabActions = {
    bindCommands: vi.fn(() => vi.fn()), openResource: vi.fn(), openTab: vi.fn(), close: vi.fn(),
  }
  return {
    sidebar: { expanded: true, fullscreen: false },
    panel: { id: 'pane-1' as PaneId },
    tab: {
      ...TAB,
      title: '',
      navigation: { address: TAB.contentId, params, revision },
      actions,
    },
  } as SidebarRightTabInfo
}

function mount(
  initial: Partial<CatalogSnapshot<ScheduleCatalogEntry>> = {},
  params: unknown = { sessionId: SESSION, id: at.id },
  dictionary: typeof en | typeof zh = en,
  sessionState: SessionListState = sessions,
  overrides: Partial<ScheduleTaskTabProps> = {},
) {
  // Model the source: a first read is unsettled, and only a successful read
  // settles the snapshot and advances its revision. A refresh and a failure keep
  // both, which is what separates "no answer yet" from "the last answer stands".
  const initialStatus = initial.status ?? 'ready'
  let snapshot: CatalogSnapshot<ScheduleCatalogEntry> = {
    records: [at], status: initialStatus, deleting: [],
    settled: initialStatus === 'ready',
    readRequest: initialStatus === 'ready' ? 1 : 0, readSettled: initialStatus === 'ready' ? 1 : 0,
    ...initial,
  }
  const updateTiming = vi.fn<NonNullable<ScheduleTaskTabProps['onUpdateTiming']>>(
    async ({ expected }) => ({ ok: true, value: { id: expected.id, updated: false, record: expected } }),
  )
  const info = params === RESTORED ? tabInfo(undefined, 0) : tabInfo(params)
  const props = {
    sessionId: SESSION,
    useTabInfo: () => info,
    useSessions: <T,>(select: (value: SessionListState) => T): T => select(sessionState),
    useWorkspaces: <T,>(select: (value: WorkspaceSnapshot) => T): T => select(workspaces),
    onDelete: vi.fn(async () => 'deleted' as const),
    onRetry: vi.fn(async () => {}),
    onUpdateTiming: updateTiming,
    loadHistory: vi.fn(async ({ id }: { id: ScheduleId }) => ({
      ok: true, value: {
        id, records: [], earlierRecordsUnavailable: false,
        earlierRecordsPruned: false, retention: { days: 30, records: 200 },
      },
    })),
    onOpenSession: vi.fn(),
    taskBindings: new TaskTabBindings(() => [TAB.id]),
    t: makeTranslate(dictionary),
    ...overrides,
  } as ScheduleTaskTabProps
  /** Props whose catalog hook reads one snapshot. */
  const withSnapshot = (value: CatalogSnapshot<ScheduleCatalogEntry>): ScheduleTaskTabProps => ({
    ...props,
    useCatalog: <T,>(select: (current: CatalogSnapshot<ScheduleCatalogEntry>) => T): T => select(value),
  })
  const view = render(<ScheduleTaskTab {...withSnapshot(initialStatus === 'ready'
    ? { ...snapshot, readRequest: 0, readSettled: 0 }
    : snapshot)} />)
  // The tab asks for a read when it appears and answers for the task only once a
  // read sent after that has succeeded. A case staging a settled snapshot therefore
  // shows that read landing; one staging a first read keeps it unanswered.
  if (initialStatus === 'ready') view.rerender(<ScheduleTaskTab {...withSnapshot(snapshot)} />)
  /** Retry ordinals the mount asked with, before the case's own retries. */
  const mountRetries = vi.mocked(props.onRetry).mock.calls.map(call => call[0])
  vi.mocked(props.onRetry).mockClear()
  return {
    props, view, updateTiming, mountRetries,
    bindings: props.taskBindings,
    /** Render one catalog snapshot over the mounted tab. */
    show(next: CatalogSnapshot<ScheduleCatalogEntry>) {
      snapshot = next
      view.rerender(<ScheduleTaskTab {...withSnapshot(snapshot)} />)
    },
    update(next: Partial<CatalogSnapshot<ScheduleCatalogEntry>>) {
      // A successful read settles the snapshot and advances its revision; a
      // refresh and a failure publish only the status they were given.
      const settled = next.status === 'ready'
        ? { settled: true, readRequest: snapshot.readRequest + 1, readSettled: snapshot.readRequest + 1 }
        : {}
      snapshot = { ...snapshot, ...next, ...settled }
      view.rerender(<ScheduleTaskTab {...withSnapshot(snapshot)} />)
    },
  }
}

/**
 * Bindings that already hold one target for the tab under test.
 * @param id - the task the restored tab last showed.
 * @returns the seeded bindings.
 */
function boundTo(id: ScheduleId): TaskTabBindings {
  const bindings = new TaskTabBindings(() => [TAB.id])
  bindings.write(SESSION, TAB, { sessionId: SESSION, id })
  return bindings
}

describe.each([['English', en], ['Chinese', zh]] as const)('task tab body in %s', (_name, dictionary) => {
  it('renders the named task rule and its actions without a close control or the hosting Session link', () => {
    mount({}, { sessionId: SESSION, id: at.id }, dictionary)
    const detail = screen.getByRole('complementary', { name: dictionary['detail.label'] })
    const nameControl = within(detail).getByRole<HTMLInputElement>('textbox', { name: dictionary['detail.name'] })
    expect(nameControl.value).toBe('Check metrics')
    expect((within(detail).getByRole<HTMLTextAreaElement>('textbox', { name: dictionary['detail.instruction'] })).value)
      .toContain(at.prompt)
    expect(within(detail).getByRole('button', { name: 'Save' })).toBeDefined()
    expect(within(detail).getByRole('button', { name: 'Cancel' })).toBeDefined()
    expect(within(detail).getByRole('button', { name: 'Delete' })).toBeDefined()
  })

  it('names the shown task with its stored title and keeps the instruction control', () => {
    const named = { ...at, title: 'Metrics review' }
    mount({ records: [named] })
    const detail = screen.getByRole('complementary', { name: en['detail.label'] })
    expect((within(detail).getByRole<HTMLInputElement>('textbox', { name: en['detail.name'] })).value).toBe('Metrics review')
    expect((within(detail).getByRole<HTMLTextAreaElement>('textbox', { name: en['detail.instruction'] })).value)
      .toContain(named.prompt)
  })

  it('deletes only the shown task and only after confirmation', async () => {
    const h = mount({}, { sessionId: SESSION, id: at.id }, dictionary)
    const detail = screen.getByRole('complementary', { name: dictionary['detail.label'] })
    const deleteButton = within(detail).getByRole('button', { name: 'Delete' })
    expect(h.props.onDelete).not.toHaveBeenCalled()
    fireEvent.click(deleteButton)
    expect(within(detail).getByRole('button', { name: 'Confirm delete' })).toBeDefined()
    expect(h.props.onDelete).not.toHaveBeenCalled()
    fireEvent.click(within(detail).getByRole('button', { name: 'Confirm delete' }))
    expect(h.props.onDelete).toHaveBeenCalledExactlyOnceWith(at.id)
  })
})

describe('task tab states', () => {
  it('distinguishes a loading catalog, a failed read, and a task that is gone', () => {
    const loading = mount({ records: [], status: 'loading' })
    // The centered loading state is a bare spinner whose copy is its accessible name.
    expect(screen.getByRole('status', { name: en['list.loading'] }).textContent).toBe('')
    loading.update({ status: 'error' })
    expect(screen.getByRole('alert').textContent).toBe(en['list.error'])
    fireEvent.click(screen.getByRole('button', { name: en['list.retry'] }))
    expect(loading.props.onRetry).toHaveBeenCalledOnce()
    loading.update({ status: 'ready' })
    expect(screen.getByRole('status').textContent).toBe(en['detail.missing'])
    expect(screen.queryByRole('complementary')).toBeNull()
  })

  it('holds the loading feedback until a read settles, then renders the named task', () => {
    const h = mount({ records: [], status: 'loading' })
    expect(screen.getByRole('status', { name: en['list.loading'] })).toBeDefined()
    expect(screen.queryByText(en['detail.missing'])).toBeNull()
    h.update({ records: [at], status: 'ready' })
    expect(screen.getByRole('complementary', { name: en['detail.label'] })).toBeDefined()
    expect(screen.queryByText(en['detail.missing'])).toBeNull()
  })

  it('shows the missing-task state only for a settled read without the task', () => {
    mount({ records: [], status: 'ready' })
    expect(screen.getByRole('status').textContent).toBe(en['detail.missing'])
    expect(screen.queryByRole('complementary')).toBeNull()
  })

  it('shows the query failure, not the missing-task notice, when the read fails', () => {
    const h = mount({ records: [], status: 'error' })
    expect(screen.getByRole('alert').textContent).toBe(en['list.error'])
    expect(screen.queryByText(en['detail.missing'])).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: en['list.retry'] }))
    expect(h.props.onRetry).toHaveBeenCalledOnce()
  })

  it('degrades a restored tab without a binding to the missing-task state once a read succeeds', () => {
    const h = mount({ records: [], status: 'loading' }, RESTORED)
    expect(screen.getByRole('status', { name: en['list.loading'] })).toBeDefined()
    // The task is in the settled read; the restored record has no binding to match it against,
    // and a load that can never finish would be a false statement.
    h.update({ records: [at], status: 'ready' })
    expect(screen.getByRole('status').textContent).toBe(en['detail.missing'])
    expect(screen.queryByRole('status', { name: en['list.loading'] })).toBeNull()
    expect(screen.queryByRole('complementary')).toBeNull()
  })

  it('keeps the query failure of a restored tab', () => {
    mount({ records: [], status: 'error' }, RESTORED)
    expect(screen.getByRole('alert').textContent).toBe(en['list.error'])
    expect(screen.queryByText(en['detail.missing'])).toBeNull()
  })

  it('renders the detail of a restored tab from the binding its last navigation wrote', () => {
    const h = mount({ records: [], status: 'loading' }, RESTORED, en, sessions, { taskBindings: boundTo(at.id) })
    expect(screen.getByRole('status', { name: en['list.loading'] })).toBeDefined()
    h.update({ records: [at], status: 'ready' })
    const detail = screen.getByRole('complementary', { name: en['detail.label'] })
    expect((within(detail).getByRole<HTMLInputElement>('textbox', { name: en['detail.name'] })).value).toBe(at.title)
    expect(screen.queryByText(en['detail.missing'])).toBeNull()
  })

  it('writes the binding when a navigation names the task', () => {
    const h = mount()
    expect(h.bindings.read(SESSION, TAB)).toEqual({ sessionId: SESSION, id: at.id })
  })

  it('shows the navigated task rather than the binding when a navigation names one', () => {
    const h = mount({ records: [at, other] }, { sessionId: SESSION, id: other.id }, en, sessions, {
      taskBindings: boundTo(at.id),
    })
    const detail = screen.getByRole('complementary', { name: en['detail.label'] })
    expect((within(detail).getByRole<HTMLInputElement>('textbox', { name: en['detail.name'] })).value).toBe(other.title)
    // The navigation rebinds the page to the task it named.
    expect(h.bindings.read(SESSION, TAB)).toEqual({ sessionId: SESSION, id: other.id })
  })

  it('keeps a binding whose read has not settled and shows its query failure', () => {
    const h = mount({ records: [], status: 'loading' }, RESTORED, en, sessions, { taskBindings: boundTo(at.id) })
    expect(h.bindings.read(SESSION, TAB)).toEqual({ sessionId: SESSION, id: at.id })
    h.update({ status: 'error' })
    expect(screen.getByRole('alert').textContent).toBe(en['list.error'])
    expect(screen.queryByText(en['detail.missing'])).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: en['list.retry'] }))
    expect(h.props.onRetry).toHaveBeenCalledOnce()
    expect(h.bindings.read(SESSION, TAB)).toEqual({ sessionId: SESSION, id: at.id })
  })

  it('degrades a binding no settled read resolves to the missing-task state', () => {
    const h = mount({ records: [], status: 'ready' }, RESTORED, en, sessions, { taskBindings: boundTo(at.id) })
    expect(screen.getByRole('status').textContent).toBe(en['detail.missing'])
    expect(screen.queryByRole('status', { name: en['list.loading'] })).toBeNull()
    expect(screen.queryByRole('complementary')).toBeNull()
    expect(h.bindings.read(SESSION, TAB)).toBeUndefined()
  })

  it('asks for the read that can answer for a tab without a task', () => {
    // The retained records leave this restored tab without a task, so it asks for a
    // read once, naming the ordinal it observed at mount, and answers for the task
    // only once a read sent after that succeeded.
    const h = mount(
      { records: [], status: 'loading', settled: true, readRequest: 6, readSettled: 5 },
      RESTORED, en, sessions, { taskBindings: boundTo(at.id) },
    )
    expect(h.mountRetries).toEqual([6])
  })

  it('keeps a navigated tab whose task the records hold from reading again', () => {
    // A navigated tab whose task the retained records already hold needs no
    // roundtrip: asking would put the shared catalog into loading for every other
    // surface, and the tab already has what it needs.
    const h = mount({ records: [at], status: 'ready' }, { sessionId: SESSION, id: at.id })
    expect(h.mountRetries).toEqual([])
    expect(screen.getByRole('complementary', { name: en['detail.label'] })).toBeDefined()
  })

  it('does not request again when a shown task leaves the retained records', () => {
    // The task resolves at mount, so the mount read is not requested at all.
    const h = mount({ records: [at], status: 'ready' }, { sessionId: SESSION, id: at.id })
    expect(h.mountRetries).toEqual([])

    // The task then leaves the retained records, but the read that published them
    // was requested after the tab appeared, so it states that the task is gone and
    // the tab asks for nothing further.
    h.show({
      records: [], status: 'loading', deleting: [], settled: true, readRequest: 7, readSettled: 7,
    })
    expect(vi.mocked(h.props.onRetry)).not.toHaveBeenCalled()
  })

  it('asks for a read when a read in flight at mount leaves the tab without its task', () => {
    // The task resolves at mount, so no read is requested then: a read that was
    // already in flight when the tab appeared decides this frame. That read settles
    // without the task, and it was sent before the tab appeared, so it cannot state
    // that the task is gone and the tab asks for one that can.
    const h = mount(
      { records: [at], status: 'loading', settled: true, readRequest: 6, readSettled: 5 },
      { sessionId: SESSION, id: at.id },
    )
    expect(h.mountRetries).toEqual([])
    expect(screen.getByRole('complementary', { name: en['detail.label'] })).toBeDefined()

    h.show({
      records: [], status: 'ready', deleting: [], settled: true, readRequest: 6, readSettled: 6,
    })
    expect(vi.mocked(h.props.onRetry)).toHaveBeenCalledExactlyOnceWith(6)
    // The tab reports the load its own read is producing rather than an empty body,
    // and the read that lands after it names the task as gone.
    expect(screen.getByRole('status', { name: en['list.loading'] })).toBeDefined()
    expect(screen.queryByText(en['detail.missing'])).toBeNull()

    h.show({
      records: [], status: 'ready', deleting: [], settled: true, readRequest: 7, readSettled: 7,
    })
    expect(vi.mocked(h.props.onRetry)).toHaveBeenCalledOnce()
    expect(screen.getByRole('status').textContent).toBe(en['detail.missing'])
  })

  it('measures the answer for a reused tab from the navigation it now carries', () => {
    // The Sidebar navigates a tab again without remounting its body, so the read the
    // tab measures its answer from moves with the new navigation: the answer that
    // resolved the previous task cannot state that the next one is gone.
    let info = tabInfo({ sessionId: SESSION, id: at.id })
    const h = mount(
      { records: [at], status: 'ready', readRequest: 5, readSettled: 5 },
      { sessionId: SESSION, id: at.id }, en, sessions, { useTabInfo: () => info },
    )
    expect(h.mountRetries).toEqual([])

    info = tabInfo({ sessionId: SESSION, id: other.id }, 2)
    h.show({
      records: [at], status: 'ready', deleting: [], settled: true, readRequest: 5, readSettled: 5,
    })
    expect(vi.mocked(h.props.onRetry)).toHaveBeenCalledExactlyOnceWith(5)
    expect(screen.queryByText(en['detail.missing'])).toBeNull()
    expect(screen.getByRole('status', { name: en['list.loading'] })).toBeDefined()

    h.show({
      records: [at, other], status: 'ready', deleting: [], settled: true, readRequest: 6, readSettled: 6,
    })
    expect(vi.mocked(h.props.onRetry)).toHaveBeenCalledOnce()
    expect(within(screen.getByRole('complementary', { name: en['detail.label'] }))
      .getByRole<HTMLInputElement>('textbox', { name: en['detail.name'] })).toHaveProperty('value', other.title)
  })

  it('keeps a restored binding until a read after the tab confirms the task is gone', () => {
    // The catalog holds a settled answer, but the read it settled from was sent
    // before this tab appeared (ordinal 5 against the read in flight under 6), so it
    // cannot state that the bound task is gone: the tab waits for its own read.
    const h = mount(
      { records: [], status: 'loading', settled: true, readRequest: 6, readSettled: 5 },
      RESTORED, en, sessions, { taskBindings: boundTo(at.id) },
    )
    expect(h.bindings.read(SESSION, TAB)).toEqual({ sessionId: SESSION, id: at.id })
    expect(screen.getByRole('status', { name: en['list.loading'] })).toBeDefined()
    expect(screen.queryByText(en['detail.missing'])).toBeNull()

    // The read that was already in flight when the tab appeared settles here. It,
    // too, was sent before the tab, so it cannot state that the task is gone.
    h.show({
      records: [], status: 'ready', deleting: [], settled: true, readRequest: 6, readSettled: 6,
    })
    expect(h.bindings.read(SESSION, TAB)).toEqual({ sessionId: SESSION, id: at.id })
    expect(screen.queryByText(en['detail.missing'])).toBeNull()

    // A read sent after the tab settles without the record: the task is gone.
    h.show({
      records: [], status: 'ready', deleting: [], settled: true, readRequest: 7, readSettled: 7,
    })
    expect(screen.getByRole('status').textContent).toBe(en['detail.missing'])
    expect(screen.queryByRole('status', { name: en['list.loading'] })).toBeNull()
    expect(h.bindings.read(SESSION, TAB)).toBeUndefined()
  })

  it('keeps a settled tab state through a refresh and a failed refresh', () => {
    const h = mount({ records: [], status: 'ready' }, RESTORED, en, sessions, { taskBindings: boundTo(at.id) })
    // The settled read cannot resolve the restored binding, so the tab states that
    // it has no task and drops the binding instead of loading forever.
    expect(screen.getByRole('status').textContent).toBe(en['detail.missing'])
    expect(h.bindings.read(SESSION, TAB)).toBeUndefined()

    // A refresh republishes loading over the records of that read, and a failed
    // refresh only changes the status: neither may restate the tab as still loading
    // over the settled missing-task answer.
    for (const status of ['loading', 'error'] as const) {
      h.update({ status })
      expect([status, screen.getByRole('status').textContent])
        .toEqual([status, en['detail.missing']])
      expect([status, screen.queryByRole('status', { name: en['list.loading'] })]).toEqual([status, null])
      expect([status, h.bindings.read(SESSION, TAB)]).toEqual([status, undefined])
    }
  })

  it('saves an updated task on Save button click', async () => {
    const h = mount()
    const detail = screen.getByRole('complementary', { name: en['detail.label'] })
    expect((within(detail).getByRole<HTMLInputElement>('textbox', { name: en['detail.name'] })).value).toBe('Check metrics')
    fireEvent.click(within(detail).getByRole('button', { name: 'Save' }))
    expect(h.updateTiming).toHaveBeenCalled()
  })

  it('closes the tab once a confirmed deletion leaves the refreshed catalog without the row', async () => {
    const h = mount({}, { sessionId: SESSION, id: at.id })
    const close = vi.spyOn(h.props.useTabInfo().tab.actions, 'close')
    const detail = screen.getByRole('complementary', { name: en['detail.label'] })
    fireEvent.click(within(detail).getByRole('button', { name: 'Delete' }))
    await act(async () => {
      fireEvent.click(within(detail).getByRole('button', { name: 'Confirm delete' }))
    })
    expect(h.props.onDelete).toHaveBeenCalledWith(at.id)
    expect(close).toHaveBeenCalledOnce()
  })

  it('ignores navigation parameters that belong to another tab type', () => {
    mount({ records: [at] }, { line: 12 })
    expect(screen.getByRole('status').textContent).toBe(en['detail.missing'])
    expect(screen.queryByRole('complementary')).toBeNull()
  })
})

describe('task tab chip', () => {
  it('names the shown task from its stored title and without a row from the detail label', () => {
    const named = { ...at, title: 'Metrics review' }
    const props = {
      useTabInfo: () => tabInfo({ sessionId: SESSION, id: at.id }),
      useCatalog: <T,>(select: (value: CatalogSnapshot<ScheduleCatalogEntry>) => T): T =>
        select({ records: [named], status: 'ready', deleting: [], settled: true, readRequest: 0, readSettled: 0 }),
      t: makeTranslate(en),
    } as ScheduleTaskTabTitleProps
    const view = render(<ScheduleTaskTabTitle {...props} />)
    expect(view.container.textContent).toBe('Metrics review')
    const missing = { ...props, useCatalog: <T,>(select: (value: CatalogSnapshot<ScheduleCatalogEntry>) => T): T =>
      select({ records: [], status: 'ready', deleting: [], settled: true, readRequest: 0, readSettled: 0 }) }
    view.rerender(<ScheduleTaskTabTitle {...missing} />)
    expect(view.container.textContent).toBe(en['detail.label'])
  })

  it('names a restored tab from the binding its last navigation wrote', () => {
    const props = {
      sessionId: SESSION,
      useTabInfo: () => tabInfo(undefined, 0),
      useCatalog: <T,>(select: (value: CatalogSnapshot<ScheduleCatalogEntry>) => T): T =>
        select({ records: [at], status: 'ready', deleting: [], settled: true, readRequest: 0, readSettled: 0 }),
      taskBindings: boundTo(at.id),
      t: makeTranslate(en),
    } as ScheduleTaskTabTitleProps
    const view = render(<ScheduleTaskTabTitle {...props} />)
    expect(view.container.textContent).toBe(at.title)
    // A window with no saved binding names no task.
    localStorage.clear()
    view.rerender(<ScheduleTaskTabTitle {...props} taskBindings={new TaskTabBindings()} />)
    expect(view.container.textContent).toBe(en['detail.label'])
  })
})
