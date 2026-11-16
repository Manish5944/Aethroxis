/** Cross-session retained reminders with local search and selection. */
import { useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import {
  Button, IconClockOutlineRegular, IconCloseOutlineRegular, IconEditOutlineRegular, IconEllipsisOutlineRegular,
  IconLinkOutlineRegular, IconNewChatOutlineRegular, IconPauseOutlineRegular, IconPlayOutlineRegular, IconPlusOutlineRegular,
  IconSearchOutlineRegular, IconTrashOutlineRegular, Input, Toast, writeClipboard,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { HostObservable, InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { ScheduleCatalogEntry, ScheduleId } from '@deepseek-ai/dsh-schedule/client'
import type { CatalogSnapshot } from './catalog-source.ts'
import { CatalogFeedback } from './CatalogFeedback.tsx'
import { TaskDetail, useTaskDetail, type TaskDetailInjected } from './TaskDetail.tsx'
import { useRelativeClock } from './relative-clock.ts'
import { formatScheduleFrequency, nextRunParts, taskName, zoneLabel } from './schedule-format.ts'
import type { FrequencyZone } from './schedule-format.ts'
import { resolveClientTimeZone } from './task-timing.ts'
import type { ModelCatalog } from '@deepseek-ai/dsh-api-remotes/client'
import type { ScheduleCreateRequest } from '@deepseek-ai/dsh-schedule/client'
import { ScheduleTaskView } from './ScheduleTaskView.tsx'
import { TaskMenu, type TaskMenuEntry } from './TaskMenu.tsx'
import css from './TaskManagerPage.module.css'

const IconRunNow = ({ size = 16, className }: { size?: number; className?: string }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    stroke="currentColor"
    strokeWidth={1.3}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M2.5 8a5.5 5.5 0 1 0 1.2-3.4" />
    <path d="M2.5 3.5v2.8h2.8" />
  </svg>
)

const IconChevronDown = ({ size = 12, className }: { size?: number; className?: string }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M4 6l4 4 4-4" />
  </svg>
)

/** Injected catalog and task actions for the management page. */
export interface TaskManagerInjected extends TaskDetailInjected {
  /** Host task catalog with its query and deletion state. */
  readonly hooks: { readonly catalog: HostObservable<CatalogSnapshot<ScheduleCatalogEntry>> }
  /** Start a new Session or open the task creator with optional initial prompt. */
  readonly onNewTask?: (prompt?: string) => void
  /** Create a new schedule task directly from the UI. */
  readonly onCreateTask?: (
    request: ScheduleCreateRequest & { workspaceId?: string; model?: string; provider?: string; effort?: string },
  ) => Promise<{ ok: boolean; error?: string }>
  /** Read available workspaces snapshot. */
  readonly getWorkspaces?: () => readonly { workspaceId: string; title: string; path?: string }[]
  /** Load model catalog for task model picker. */
  readonly fetchModelCatalog?: () => Promise<ModelCatalog | null>
  /** Trigger immediate execution of a scheduled task. */
  readonly onRunTask?: (record: ScheduleCatalogEntry) => Promise<{ ok: boolean; error?: string }>
  /** Toggle task status between active and inactive. */
  readonly onToggleStatus?: (record: ScheduleCatalogEntry) => Promise<boolean>
}

/** Root-scoped task catalog props derived from the framework and injected actions. */
export type TaskManagerPageProps = PropsRuntime<'main'>
  & InjectFace<TaskManagerInjected>
  & PropsLocale<'schedule.manager'>

type StatusFilter = 'all' | ScheduleCatalogEntry['status']

/**
 * Render retained tasks with authoritative deletion and timing-only edits.
 * @param props - framework catalog snapshot, localized copy, and action callbacks.
 * @returns the searchable task list beside the selected task's detail.
 */
export function TaskManagerPage(props: TaskManagerPageProps) {
  const { useCatalog, onRetry, t } = props
  const catalog = useCatalog(snapshot => snapshot)
  const { records, status } = catalog
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [selectedId, setSelectedId] = useState<ScheduleId | null>(null)
  const [viewMode, setViewMode] = useState<'list' | 'create'>('list')
  const [editingTask, setEditingTask] = useState<ScheduleCatalogEntry | null>(null)
  const [menuOpenId, setMenuOpenId] = useState<ScheduleId | null>(null)
  const [toastNotice, setToastNotice] = useState<{ text: string; tone?: 'success' } | null>(null)
  const [createMenuOpen, setCreateMenuOpen] = useState(false)
  const createMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!createMenuOpen) return
    const handlePointerDown = (event: PointerEvent) => {
      if (createMenuRef.current && !createMenuRef.current.contains(event.target as Node)) {
        setCreateMenuOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCreateMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [createMenuOpen])

  // The rows state how long remains, so they read the shared ticking clock
  // rather than a value sampled at mount: a catalog refresh can move the target
  // this text describes.
  const now = useRelativeClock()
  const detail = useTaskDetail(props, catalog, selectedId ?? undefined)
  const { record: catalogRecord, task: selected, confirmId, setConfirmId, setTab } = detail
  const rowRef = useRef<HTMLButtonElement | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const confirming = records.find(record => record.id === confirmId)
  const rows = useMemo(() => {
    const query = search.trim().toLowerCase()
    return records.filter(record => (
      (statusFilter === 'all' || record.status === statusFilter)
      && (record.prompt.toLowerCase().includes(query)
        || record.sessionId.toLowerCase().includes(query)
        || taskName(record).toLowerCase().includes(query))
    )).toSorted((left, right) =>
      Date.parse(left.scheduledAt) - Date.parse(right.scheduledAt))
  }, [records, search, statusFilter])

  // An inactive-only filter is its own empty state: no task is inactive, rather than no task matched.
  const emptyTitle = statusFilter === 'inactive' && search.trim() === ''
    ? 'list.emptyInactive'
    : records.length === 0 ? 'list.empty' : 'list.noMatches'
  // The list's frequency line omits a rule zone equal to the host's and otherwise
  // names it, the same way the detail's Repeat row does.
  const systemZone = resolveClientTimeZone()
  const frequencyZone: FrequencyZone = { system: systemZone, label: zone => zoneLabel(zone, t) }
  const frequency = (record: ScheduleCatalogEntry): string => formatScheduleFrequency(record, t, frequencyZone)

  useEffect(() => {
    // The detail focuses its own panel; with nothing selected, focus returns
    // to the row that opened it, or to the page heading once that row is gone.
    if (selectedId !== null) return
    if (rowRef.current !== null) {
      const target = rowRef.current.isConnected ? rowRef.current : headingRef.current
      target?.focus()
      rowRef.current = null
    }
  }, [selectedId])

  useEffect(() => {
    if (status !== 'ready') return
    if (selectedId !== null && selected === undefined) setSelectedId(null)
    if (confirmId !== null && confirming === undefined) setConfirmId(null)
  }, [status, selectedId, selected, confirmId, confirming])

  const closeDetails = (): void => {
    setSelectedId(null)
  }

  if (viewMode === 'create' || editingTask !== null) {
    const rawWorkspaces = props.getWorkspaces ? props.getWorkspaces() : undefined
    return (
      <section className={css.page} aria-label={editingTask ? 'Edit automation task' : 'Schedule a task'} data-testid="schedule-create-page">
        <ScheduleTaskView
          editingRecord={editingTask ?? undefined}
          t={t}
          onClose={() => {
            setViewMode('list')
            setEditingTask(null)
          }}
          onCreate={async (request) => {
            if (editingTask && props.onDelete) {
              await props.onDelete(editingTask.id)
            }
            if (props.onCreateTask) {
              const res = await props.onCreateTask(request)
              if (res.ok) {
                setViewMode('list')
                setEditingTask(null)
              }
              return res
            }
            return { ok: false, error: 'Task creation service is unavailable' }
          }}
          workspaces={rawWorkspaces}
          fetchModelCatalog={props.fetchModelCatalog}
        />
      </section>
    )
  }

  const getRowMenuItems = (record: ScheduleCatalogEntry): TaskMenuEntry[] => [
    {
      id: 'toggle',
      label: record.status === 'active' ? 'Pause' : 'Resume',
      icon: record.status === 'active' ? <IconPauseOutlineRegular size={16} /> : <IconPlayOutlineRegular size={16} />,
    },
    {
      id: 'run',
      label: 'Run now',
      icon: <IconRunNow size={16} />,
    },
    {
      id: 'edit',
      label: 'Edit',
      icon: <IconEditOutlineRegular size={16} />,
    },
    {
      id: 'share',
      label: 'Share',
      icon: <IconLinkOutlineRegular size={16} />,
    },
    {
      id: 'delete',
      label: 'Delete',
      icon: <IconTrashOutlineRegular size={16} />,
      danger: true,
    },
  ]

  const handleRowAction = async (actionId: string, record: ScheduleCatalogEntry) => {
    setMenuOpenId(null)
    switch (actionId) {
      case 'toggle': {
        if (props.onToggleStatus) {
          await props.onToggleStatus(record)
          await onRetry()
        } else {
          const newStatus = record.status === 'active' ? 'inactive' : 'active'
          await props.onUpdateTiming({
            id: record.id,
            sessionId: record.sessionId,
            expected: record,
            status: newStatus,
          })
          await onRetry()
        }
        break
      }
      case 'run': {
        if (props.onRunTask) {
          await props.onRunTask(record)
        } else {
          props.onOpenSession(record.sessionId)
        }
        break
      }
      case 'edit': {
        setEditingTask(record)
        setSelectedId(null)
        break
      }
      case 'share': {
        const shareText = `${taskName(record)}\n${record.prompt}`
        let shared = false
        if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          try {
            await navigator.share({
              title: taskName(record),
              text: record.prompt,
            })
            shared = true
            setToastNotice({ text: t('toast.copied'), tone: 'success' })
          } catch (err: unknown) {
            if ((err as Error)?.name === 'AbortError') break
          }
        }
        if (!shared) {
          const copied = await writeClipboard(shareText)
          setToastNotice(copied
            ? { text: t('toast.copied'), tone: 'success' }
            : { text: t('toast.copyFailed') })
        }
        break
      }
      case 'delete': {
        await props.onDelete(record.id)
        await onRetry()
        break
      }
    }
  }

  return (
    <section
      className={clsx(css.page, selected !== undefined && css.hasDetails)}
      aria-label={t('title')}
      data-testid="task-manager-page"
      onKeyDown={(event) => {
        // A dropdown that closed on this Escape has already consumed the key: the
        // Menu primitive closes from the document capture phase and calls
        // preventDefault there, before React dispatches this handler.
        if (event.key !== 'Escape' || event.defaultPrevented || confirmId !== null || selectedId === null) return
        event.preventDefault()
        event.stopPropagation()
        closeDetails()
      }}
    >
      <div className={css.listPane}>
        <div className={css.pageScroll}>
          <div className={css.pageContent}>
            <div className={css.pageHeading}>
              <div className={css.headingColumn}>
                <h1 ref={headingRef} tabIndex={-1}>{t('title')}</h1>
                <div className={css.pageIntro}>
                  <span>{t('intro')}</span>
                </div>
              </div>
              <div className={css.creationActions}>
                <div className={css.splitButton} ref={createMenuRef}>
                  <Button
                    variant="primary"
                    size="sm"
                    className={css.newButton}
                    icon={<IconPlusOutlineRegular size={13} />}
                    onClick={() => {
                      if (props.onCreateTask) {
                        setSelectedId(null)
                        setViewMode('create')
                      } else {
                        props.onNewTask?.()
                      }
                    }}
                  >{t('new.action')}</Button>
                  <button
                    type="button"
                    className={css.dropdownTrigger}
                    aria-label={t('create.dropdown')}
                    aria-expanded={createMenuOpen}
                    onClick={(e) => {
                      e.stopPropagation()
                      setCreateMenuOpen(prev => !prev)
                    }}
                  >
                    <IconChevronDown size={11} />
                  </button>
                  {createMenuOpen && (
                    <div className={css.dropdownMenu} role="menu">
                      <button
                        type="button"
                        role="menuitem"
                        className={css.dropdownItem}
                        onClick={() => {
                          setCreateMenuOpen(false)
                          props.onNewTask?.(
                            "Let's set up a scheduled task together. First, explain how scheduled tasks work in Aethroxis. Then interview me to figure out what I need scheduled and when it should run.",
                          )
                        }}
                      >
                        <span className={css.dropdownItemIcon}>
                          <IconNewChatOutlineRegular size={16} />
                        </span>
                        <span className={css.dropdownItemLabel}>{t('create.withCodex')}</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className={css.dropdownItem}
                        onClick={() => {
                          setCreateMenuOpen(false)
                          if (props.onCreateTask) {
                            setSelectedId(null)
                            setViewMode('create')
                          } else {
                            props.onNewTask?.()
                          }
                        }}
                      >
                        <span className={css.dropdownItemIcon}>
                          <IconEditOutlineRegular size={15} />
                        </span>
                        <span className={css.dropdownItemLabel}>{t('create.manually')}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className={css.searchField}>
              <Input
                type="search"
                icon={<IconSearchOutlineRegular />}
                aria-label={t('search.label')}
                placeholder={t('search.placeholder')}
                value={search}
                onChange={(event) => { setSearch(event.target.value) }}
              />
              {search !== '' && <Button size="sm" className={css.searchClear} aria-label={t('search.clear')} onClick={() => { setSearch('') }}>
                <IconCloseOutlineRegular />
              </Button>}
            </div>
            <div className={css.filters}>
              <div className={css.filterTabs} role="group" aria-label={t('statusFilter.label')}>
                {(['all', 'active', 'inactive'] as const).map(value => (
                  <button
                    key={value}
                    type="button"
                    className={clsx(css.filterTab, statusFilter === value && css.filterTabActive)}
                    aria-pressed={statusFilter === value}
                    onClick={() => { setStatusFilter(value) }}
                  >
                    {t(value === 'all' ? 'statusFilter.all' : `status.${value}`)}
                  </button>
                ))}
              </div>
            </div>
            <div className={css.list}>
              {selected === undefined && <CatalogFeedback status={status} populated={rows.length > 0} onRetry={onRetry} t={t} />}
              {status === 'ready' && rows.length === 0 && <div className={css.empty} role="status">
                <IconClockOutlineRegular size={24} className={css.emptyGlyph} />
                <h2>{t(emptyTitle)}</h2>
                <Button
                  variant="outline"
                  className={css.emptyAction}
                  onClick={() => {
                    if (props.onCreateTask) {
                      setSelectedId(null)
                      setViewMode('create')
                    } else {
                      props.onNewTask?.()
                    }
                  }}
                >
                  {t('empty.action')}
                </Button>
              </div>}
              <ul className={css.listRows} aria-label={t('list.label')} aria-busy={status === 'loading'}>
                {rows.map((record) => {
                  const nextRun = nextRunParts(record.scheduledAt, t('time.locale'), now, t)
                  const isMenuOpen = menuOpenId === record.id
                  return (
                    <li key={record.id} className={clsx(css.rowItem, isMenuOpen && css.rowItemActive)}>
                      <button
                        type="button"
                        className={clsx(css.rowButton, selectedId === record.id && css.selectedRow, record.status === 'inactive' && css.endedRow)}
                        aria-label={taskName(record)}
                        onClick={(event) => {
                          if (props.onCreateTask) {
                            setEditingTask(record)
                            setSelectedId(null)
                          } else {
                            rowRef.current = event.currentTarget as unknown as HTMLButtonElement
                            setSelectedId(record.id)
                            setTab('rule')
                          }
                        }}
                      >
                        <span className={css.rowTitle}>{taskName(record)}</span>
                        <span className={css.rowSummary}>
                          {record.status === 'inactive' ? t('status.inactive') : (nextRun.relative || nextRun.absolute)}
                          {' • '}
                          {frequency(record)}
                        </span>
                      </button>
                      <TaskMenu
                        open={isMenuOpen}
                        onClose={() => { setMenuOpenId(null) }}
                        items={getRowMenuItems(record)}
                        onSelect={(actionId) => { void handleRowAction(actionId, record) }}
                        align="end"
                        portal
                        anchor={
                          <button
                            type="button"
                            className={clsx(css.rowMoreButton, isMenuOpen && css.rowMoreButtonVisible)}
                            aria-label={t('detail.more')}
                            title={t('detail.more')}
                            onClick={(e) => {
                              e.stopPropagation()
                              setMenuOpenId(current => current === record.id ? null : record.id)
                            }}
                          >
                            <IconEllipsisOutlineRegular size={16} />
                          </button>
                        }
                      />
                    </li>
                  )
                })}
              </ul>
            </div>
          </div>
        </div>
      </div>
      {selected !== undefined && <TaskDetail
        {...detail.props}
        task={selected}
        authoritative={catalogRecord !== undefined}
        onDeleted={closeDetails}
        onClose={closeDetails}
      />}
      {toastNotice && (
        <Toast
          text={toastNotice.text}
          {...(toastNotice.tone ? { tone: toastNotice.tone } : {})}
          onDone={() => { setToastNotice(null) }}
        />
      )}
    </section>
  )
}
