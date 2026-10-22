import { useEffect, useMemo, useState } from 'react'
import clsx from 'clsx'
import type { ScheduleCatalogEntry, ScheduleCreateRequest } from '@deepseek-ai/dsh-schedule/client'
import type { ModelCatalog } from '@deepseek-ai/dsh-api-remotes/client'
import {
  IconCheckOutlineRegular,
  IconChevronDownOutlineRegular,
  IconChevronLeftOutlineRegular,
  IconChevronRightOutlineRegular,
  IconFolderCloseRegular,
  IconNewChatOutlineRegular,
  IconSearchOutlineRegular,
  Tag,
} from '@deepseek-ai/dsh-client-ui-primitives'
import css from './ScheduleTaskView.module.css'

export type RepeatMode = 'daily' | 'weekdays' | 'weekly' | 'custom' | 'interval'
export type CustomUnit = 'day' | 'week' | 'month'

export interface ScheduleTaskViewProps {
  readonly onClose: () => void
  readonly onCreate: (request: ScheduleCreateRequest & { workspaceId?: string; model?: string; provider?: string; effort?: string }) => Promise<{ ok: boolean; error?: string }>
  readonly workspaces?: readonly { workspaceId: string; title: string; path?: string }[] | undefined
  readonly fetchModelCatalog?: (() => Promise<ModelCatalog | null>) | undefined
  readonly editingRecord?: ScheduleCatalogEntry | undefined
}

const REPEAT_OPTIONS: { id: RepeatMode; label: string }[] = [
  { id: 'interval', label: 'Interval' },
  { id: 'daily', label: 'Daily' },
  { id: 'weekdays', label: 'Weekdays' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'custom', label: 'Custom' },
]

const WEEKDAY_OPTIONS: { id: number; label: string }[] = [
  { id: 1, label: 'Monday' },
  { id: 2, label: 'Tuesday' },
  { id: 3, label: 'Wednesday' },
  { id: 4, label: 'Thursday' },
  { id: 5, label: 'Friday' },
  { id: 6, label: 'Saturday' },
  { id: 7, label: 'Sunday' },
]

const CUSTOM_UNIT_OPTIONS: { id: CustomUnit; label: string }[] = [
  { id: 'day', label: 'Daily' },
  { id: 'week', label: 'Weekly' },
  { id: 'month', label: 'Monthly' },
]

const INTERVAL_OPTIONS: { seconds: number; label: string }[] = [
  { seconds: 300, label: '5 minutes' },
  { seconds: 900, label: '15 minutes' },
  { seconds: 1800, label: '30 minutes' },
  { seconds: 3600, label: '1 hour' },
  { seconds: 7200, label: '2 hours' },
  { seconds: 21600, label: '6 hours' },
  { seconds: 43200, label: '12 hours' },
  { seconds: 86400, label: '24 hours' },
]

function getFriendlyZoneName(tz: string): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'long' })
    const parts = formatter.formatToParts(new Date())
    const part = parts.find(p => p.type === 'timeZoneName')
    if (part?.value) {
      return part.value.replace(' Standard Time', ' Time').replace(' Daylight Time', ' Time')
    }
  } catch {
    // fallback
  }
  return tz
}

function cleanModelDisplayName(name: string): string {
  const cleaned = name.replace(/^[^:]+:\s*/, '')
  return cleaned.trim() || name
}

function isFlashModel(id: string, name: string): boolean {
  return id === 'deepseek-flash' || name.toLowerCase().includes('flash')
}

export function ScheduleTaskView({ onClose, onCreate, workspaces, fetchModelCatalog, editingRecord }: ScheduleTaskViewProps) {
  const [instructions, setInstructions] = useState(() => editingRecord?.prompt ?? '')
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(() => {
    if (!editingRecord) return 'daily'
    if (editingRecord.kind === 'every') return 'interval'
    if (editingRecord.kind === 'daily') return 'daily'
    if (editingRecord.kind === 'weekly') return 'weekly'
    if (editingRecord.kind === 'cron') return 'custom'
    return 'daily'
  })
  const [repeatDropdownOpen, setRepeatDropdownOpen] = useState(false)

  // Timing
  const [hour, setHour] = useState(9)
  const [minute, setMinute] = useState(0)
  const [period, setPeriod] = useState<'AM' | 'PM'>('AM')
  const [timeDropdownOpen, setTimeDropdownOpen] = useState(false)

  // Weekday selection
  const [weeklyDay, setWeeklyDay] = useState(() => (editingRecord?.kind === 'weekly' ? editingRecord.weekdays[0] ?? 1 : 1))
  const [dayDropdownOpen, setDayDropdownOpen] = useState(false)

  // Custom options
  const [customUnit, setCustomUnit] = useState<CustomUnit>('week')
  const [customUnitDropdownOpen, setCustomUnitDropdownOpen] = useState(false)
  const [customEvery, setCustomEvery] = useState(1)
  const [customDay, setCustomDay] = useState(1) // Monday
  const [customDayDropdownOpen, setCustomDayDropdownOpen] = useState(false)

  // Interval options
  const [intervalSeconds, setIntervalSeconds] = useState(() => (editingRecord?.kind === 'every' ? editingRecord.everySeconds : 3600))
  const [intervalDropdownOpen, setIntervalDropdownOpen] = useState(false)

  // Advanced section
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string | null>(null)
  const [selectedModel, setSelectedModel] = useState('deepseek-flash')
  const [selectedModelName, setSelectedModelName] = useState('DeepSeek-V4.1-Flash')
  const [selectedProvider, setSelectedProvider] = useState('deepseek')
  const [selectedEffort, setSelectedEffort] = useState('high')
  const [selectedEffortLabel, setSelectedEffortLabel] = useState('High')

  // Dropdown open states
  const [projectDropdownOpen, setProjectDropdownOpen] = useState(false)
  const [modelMenuOpen, setModelMenuOpen] = useState(false)
  const [modelMenuPane, setModelMenuPane] = useState<'root' | 'model' | 'effort'>('root')
  const [modelSearchQuery, setModelSearchQuery] = useState('')

  // Backend model catalog
  const [modelCatalog, setModelCatalog] = useState<ModelCatalog | null>(null)

  const timeZone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata'
    } catch {
      return 'UTC'
    }
  }, [])

  // Load model catalog from backend, prioritizing DeepSeek models
  useEffect(() => {
    let active = true
    if (fetchModelCatalog) {
      fetchModelCatalog().then((catalog) => {
        if (!active || !catalog || catalog.groups.length === 0) return
        const filteredGroups = catalog.groups
          .filter(g => !g.id.toLowerCase().includes('openai') && !g.name.toLowerCase().includes('openai'))
          .map(g => ({
            ...g,
            models: g.models.filter(m => !m.id.toLowerCase().includes('openai') && !m.id.toLowerCase().startsWith('gpt')),
          }))
          .filter(g => g.models.length > 0)
        setModelCatalog({ ...catalog, groups: filteredGroups })
        const sortedGroups = filteredGroups.slice().sort((a, b) => {
          const aDs = a.id.startsWith('deepseek') ? 0 : 1
          const bDs = b.id.startsWith('deepseek') ? 0 : 1
          return aDs - bDs
        })
        const allModels = sortedGroups.flatMap(g => g.models.map(m => ({ ...m, provider: g.id })))
        const dsFlash = allModels.find(m => m.id === 'deepseek-flash' || m.id.includes('flash'))
        const dsChat = allModels.find(m => m.id === 'deepseek-chat' || m.id.includes('deepseek-chat'))
        const dsAny = allModels.find(m => m.provider.startsWith('deepseek') || m.id.toLowerCase().includes('deepseek'))
        const chosen = dsFlash || dsChat || dsAny || allModels[0]
        if (chosen) {
          setSelectedModel(chosen.id)
          setSelectedModelName(cleanModelDisplayName(chosen.name))
          setSelectedProvider(chosen.provider)
          if (chosen.reasoning?.defaultEffort) {
            const def = chosen.reasoning.defaultEffort
            setSelectedEffort(def.toLowerCase())
            setSelectedEffortLabel(def.charAt(0).toUpperCase() + def.slice(1))
          } else if (chosen.id === 'deepseek-flash' || chosen.name.includes('Flash')) {
            setSelectedEffort('high')
            setSelectedEffortLabel('High')
          } else {
            setSelectedEffort('default')
            setSelectedEffortLabel('Default')
          }
        }
      }).catch(() => {})
    }
    return () => { active = false }
  }, [fetchModelCatalog])

  const selectedModelReasoning = useMemo(() => {
    if (modelCatalog) {
      for (const group of modelCatalog.groups) {
        const found = group.models.find(m => m.id === selectedModel)
        if (found) return found.reasoning ?? null
      }
    }
    return {
      defaultEffort: 'medium',
      efforts: [
        { id: 'off', name: 'Off' },
        { id: 'low', name: 'Low' },
        { id: 'medium', name: 'Medium' },
        { id: 'high', name: 'High' },
      ],
    }
  }, [modelCatalog, selectedModel])

  const effortChoices = useMemo(() => {
    const list: { id: string; label: string }[] = [
      { id: 'default', label: 'Default' },
    ]
    if (selectedModelReasoning?.efforts && selectedModelReasoning.efforts.length > 0) {
      for (const e of selectedModelReasoning.efforts) {
        const label = e.name || (e.id.charAt(0).toUpperCase() + e.id.slice(1))
        list.push({ id: e.id, label })
      }
    } else {
      list.push(
        { id: 'off', label: 'Off' },
        { id: 'low', label: 'Low' },
        { id: 'medium', label: 'Medium' },
        { id: 'high', label: 'High' },
      )
    }
    return list
  }, [selectedModelReasoning])

  const projectItems = useMemo(() => {
    if (workspaces && workspaces.length > 0) {
      return workspaces.map(w => ({
        id: w.workspaceId,
        title: w.title || w.path?.split(/[\\/]/).filter(Boolean).pop() || w.workspaceId,
      }))
    }
    return [
      { id: '.claude', title: '.claude' },
      { id: 'codexy', title: 'codexy' },
      { id: 'deepseek-harness-master', title: 'deepseek-harness-master' },
    ]
  }, [workspaces])

  const selectedProjectTitle = selectedWorkspaceId === null
    ? 'None'
    : (projectItems.find(p => p.id === selectedWorkspaceId)?.title ?? 'None')

  const modelGroups = useMemo(() => {
    const q = modelSearchQuery.trim().toLowerCase()
    if (modelCatalog && modelCatalog.groups.length > 0) {
      const filtered = modelCatalog.groups
        .filter(g => !g.id.toLowerCase().includes('openai') && !g.name.toLowerCase().includes('openai'))
        .map(g => ({
          ...g,
          models: g.models.filter(m => !m.id.toLowerCase().includes('openai') && !m.id.toLowerCase().startsWith('gpt')),
        }))
        .filter(g => g.models.length > 0)

      const sorted = filtered.slice().sort((a, b) => {
        const aDs = a.id.startsWith('deepseek') ? 0 : 1
        const bDs = b.id.startsWith('deepseek') ? 0 : 1
        return aDs - bDs
      })
      return sorted.map(g => ({
        provider: g.id,
        providerName: g.name,
        models: g.models.filter(m => !q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q)),
      })).filter(g => g.models.length > 0)
    }
    const fallbackGroups = [
      {
        provider: 'deepseek',
        providerName: 'DeepSeek',
        models: [
          {
            id: 'deepseek-flash',
            name: 'DeepSeek-V4.1-Flash',
            reasoning: {
              defaultEffort: 'high',
              efforts: [
                { id: 'off', name: 'Off' },
                { id: 'low', name: 'Low' },
                { id: 'medium', name: 'Medium' },
                { id: 'high', name: 'High' },
              ],
            },
          },
          { id: 'deepseek-chat', name: 'DeepSeek-V3' },
          {
            id: 'deepseek-reasoner',
            name: 'DeepSeek-R1',
            reasoning: {
              defaultEffort: 'medium',
              efforts: [
                { id: 'low', name: 'Low' },
                { id: 'medium', name: 'Medium' },
                { id: 'high', name: 'High' },
              ],
            },
          },
        ],
      },
    ]
    return fallbackGroups.map(g => ({
      ...g,
      models: g.models.filter(m => !q || m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q)),
    })).filter(g => g.models.length > 0)
  }, [modelCatalog, modelSearchQuery])

  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  const zoneDisplayName = getFriendlyZoneName(timeZone)
  const formattedTimeLabel = `${hour}:${String(minute).padStart(2, '0')} ${period} ${zoneDisplayName}`

  // Close any popover when clicking outside
  useEffect(() => {
    function handleClickOutside() {
      setRepeatDropdownOpen(false)
      setTimeDropdownOpen(false)
      setDayDropdownOpen(false)
      setCustomUnitDropdownOpen(false)
      setCustomDayDropdownOpen(false)
      setIntervalDropdownOpen(false)
      setProjectDropdownOpen(false)
      setModelMenuOpen(false)
    }
    window.addEventListener('click', handleClickOutside)
    return () => { window.removeEventListener('click', handleClickOutside) }
  }, [])

  // Escape key handler to return to list or close open model menu
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (modelMenuOpen) {
          if (modelMenuPane !== 'root') {
            setModelMenuPane('root')
          } else {
            setModelMenuOpen(false)
          }
          return
        }
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => { window.removeEventListener('keydown', handleKeyDown) }
  }, [modelMenuOpen, modelMenuPane, onClose])

  const handleCreate = async () => {
    const trimmed = instructions.trim()
    if (!trimmed) return

    setSubmitting(true)
    setErrorMessage(null)

    const hour24 = period === 'PM' ? (hour === 12 ? 12 : hour + 12) : (hour === 12 ? 0 : hour)
    const timeStr = `${String(hour24).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`
    const firstLine = trimmed.split('\n')[0] ?? ''
    const title = (editingRecord?.title && editingRecord.title.trim()) || firstLine.slice(0, 60) || 'Untitled Task'

    const extraFields = {
      ...(selectedWorkspaceId ? { workspaceId: selectedWorkspaceId } : {}),
      ...(selectedModel ? {
        model: selectedModel,
        provider: selectedProvider,
        ...(selectedEffort && selectedEffort.toLowerCase() !== 'default' ? { effort: selectedEffort.toLowerCase() } : {}),
      } : {}),
    }

    let request: ScheduleCreateRequest & { workspaceId?: string; model?: string; provider?: string; effort?: string }

    if (repeatMode === 'daily') {
      request = {
        prompt: trimmed,
        title,
        daily: { time: timeStr, time_zone: timeZone },
        ...extraFields,
      }
    } else if (repeatMode === 'weekdays') {
      request = {
        prompt: trimmed,
        title,
        weekly: { time: timeStr, time_zone: timeZone, weekdays: [1, 2, 3, 4, 5] },
        ...extraFields,
      }
    } else if (repeatMode === 'weekly') {
      request = {
        prompt: trimmed,
        title,
        weekly: { time: timeStr, time_zone: timeZone, weekdays: [weeklyDay] },
        ...extraFields,
      }
    } else if (repeatMode === 'interval') {
      request = {
        prompt: trimmed,
        title,
        every_seconds: intervalSeconds,
        ...extraFields,
      }
    } else {
      // Custom mode
      if (customUnit === 'week' && customEvery === 1) {
        request = {
          prompt: trimmed,
          title,
          weekly: { time: timeStr, time_zone: timeZone, weekdays: [customDay] },
          ...extraFields,
        }
      } else if (customUnit === 'day' && customEvery === 1) {
        request = {
          prompt: trimmed,
          title,
          daily: { time: timeStr, time_zone: timeZone },
          ...extraFields,
        }
      } else {
        // Build cron rule
        const cronWeekday = customDay === 7 ? 0 : customDay
        let expr: string
        if (customUnit === 'week') {
          expr = `${minute} ${hour24} * * ${cronWeekday}`
        } else if (customUnit === 'day') {
          expr = `${minute} ${hour24} */${customEvery} * *`
        } else {
          expr = `${minute} ${hour24} 1 */${customEvery} *`
        }
        request = {
          prompt: trimmed,
          title,
          cron: { expression: expr, time_zone: timeZone },
          ...extraFields,
        }
      }
    }

    try {
      const result = await onCreate(request)
      if (result.ok) {
        onClose()
      } else {
        setErrorMessage(result.error ?? 'Failed to schedule task.')
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }

  const selectedRepeatLabel = REPEAT_OPTIONS.find(o => o.id === repeatMode)?.label ?? 'Daily'
  const selectedWeeklyDayLabel = WEEKDAY_OPTIONS.find(o => o.id === weeklyDay)?.label ?? 'Monday'
  const selectedCustomUnitLabel = CUSTOM_UNIT_OPTIONS.find(o => o.id === customUnit)?.label ?? 'Weekly'
  const selectedCustomDayLabel = WEEKDAY_OPTIONS.find(o => o.id === customDay)?.label ?? 'Monday'
  const selectedIntervalLabel = INTERVAL_OPTIONS.find(o => o.seconds === intervalSeconds)?.label ?? '1 hour'

  return (
    <div className={css.pageContainer} role="region" aria-label={editingRecord ? 'Edit automation task' : 'Schedule a task'}>
      <div className={css.contentWrapper}>
        {/* Header */}
        <div className={css.header}>
          <div className={css.headerTop}>
            <button
              type="button"
              className={css.backButton}
              onClick={onClose}
              aria-label="Back to automation tasks"
              title="Back to automation tasks"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>
            <h1 className={css.title}>{editingRecord ? 'Edit automation task' : 'Schedule a task'}</h1>
          </div>
          <p className={css.subtitle}>Configure automated prompts and recurring tasks to run seamlessly on your schedule.</p>
        </div>

        {/* Instructions Card */}
        <div className={css.instructionsCard}>
          <textarea
            className={css.textarea}
            placeholder="Instructions..."
            value={instructions}
            onChange={e => setInstructions(e.target.value)}
            rows={3}
            autoFocus
          />
          <div className={css.promptBottomBar}>
            <div className={css.modelSelectWrapper}>
              <button
                type="button"
                className={clsx(css.modelSelectTrigger, modelMenuOpen && css.modelSelectTriggerOpen)}
                onClick={(e) => {
                  e.stopPropagation()
                  setModelMenuOpen(!modelMenuOpen)
                  setModelMenuPane('root')
                  setProjectDropdownOpen(false)
                }}
                title={`${cleanModelDisplayName(selectedModelName)} · ${selectedEffortLabel}`}
              >
                <span className={css.triggerModelName}>
                  <span>{cleanModelDisplayName(selectedModelName)}</span>
                  {isFlashModel(selectedModel, selectedModelName) && (
                    <Tag tone="info" className={css.modelTag}>1017</Tag>
                  )}
                </span>
                <span className={css.triggerEffort}>{selectedEffortLabel}</span>
                <IconChevronDownOutlineRegular className={clsx(css.triggerChevron, modelMenuOpen && css.chevronRotated)} />
              </button>

              {modelMenuOpen && (
                <div className={css.modelMenuCard} onClick={e => e.stopPropagation()}>
                  {modelMenuPane === 'root' && (
                    <div className={css.menuRootPane}>
                      <button
                        type="button"
                        className={css.menuCell}
                        onClick={() => setModelMenuPane('model')}
                      >
                        <span className={css.menuCellLabel}>Model</span>
                        <span className={css.menuCellValue}>
                          <span>{cleanModelDisplayName(selectedModelName)}</span>
                          {isFlashModel(selectedModel, selectedModelName) && (
                            <Tag tone="info" className={css.modelTag}>1017</Tag>
                          )}
                        </span>
                        <IconChevronRightOutlineRegular className={css.menuCellChevron} />
                      </button>
                      <button
                        type="button"
                        className={css.menuCell}
                        onClick={() => setModelMenuPane('effort')}
                      >
                        <span className={css.menuCellLabel}>Effort</span>
                        <span className={css.menuCellValue}>{selectedEffortLabel}</span>
                        <IconChevronRightOutlineRegular className={css.menuCellChevron} />
                      </button>
                    </div>
                  )}

                  {modelMenuPane === 'model' && (
                    <div className={css.menuDrilledPane}>
                      <button
                        type="button"
                        className={css.menuBackRow}
                        onClick={() => setModelMenuPane('root')}
                      >
                        <IconChevronLeftOutlineRegular className={css.menuBackIcon} />
                        <span className={css.menuBackText}>Model</span>
                      </button>
                      <div className={css.searchBox}>
                        <IconSearchOutlineRegular className={css.searchIcon} />
                        <input
                          type="text"
                          className={css.searchInput}
                          placeholder="Search models..."
                          value={modelSearchQuery}
                          onChange={e => setModelSearchQuery(e.target.value)}
                          autoFocus
                        />
                      </div>
                      <div className={css.menuListScrollable}>
                        {modelGroups.map(group => (
                          <div key={group.provider} className={css.menuGroupSection}>
                            <div className={css.menuGroupHeading}>{group.providerName}</div>
                            {group.models.map(m => {
                              const displayName = cleanModelDisplayName(m.name)
                              const isSelected = selectedModel === m.id
                              const isFlash = isFlashModel(m.id, m.name)
                              return (
                                <button
                                  key={`${group.provider}:${m.id}`}
                                  type="button"
                                  className={clsx(css.menuOption, isSelected && css.menuOptionSelected)}
                                  onClick={() => {
                                    setSelectedModel(m.id)
                                    setSelectedModelName(cleanModelDisplayName(m.name))
                                    setSelectedProvider(group.provider)
                                    if (m.reasoning?.defaultEffort) {
                                      const def = m.reasoning.defaultEffort
                                      setSelectedEffort(def.toLowerCase())
                                      setSelectedEffortLabel(def.charAt(0).toUpperCase() + def.slice(1))
                                    } else if (isFlash) {
                                      setSelectedEffort('high')
                                      setSelectedEffortLabel('High')
                                    } else {
                                      setSelectedEffort('default')
                                      setSelectedEffortLabel('Default')
                                    }
                                    setModelMenuPane('root')
                                  }}
                                >
                                  <span className={css.menuOptionName}>
                                    <span>{displayName}</span>
                                    {isFlash && <Tag tone="info" className={css.modelTag}>1017</Tag>}
                                  </span>
                                  {isSelected && (
                                    <IconCheckOutlineRegular className={css.menuOptionCheck} />
                                  )}
                                </button>
                              )
                            })}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {modelMenuPane === 'effort' && (
                    <div className={css.menuDrilledPane}>
                      <button
                        type="button"
                        className={css.menuBackRow}
                        onClick={() => setModelMenuPane('root')}
                      >
                        <IconChevronLeftOutlineRegular className={css.menuBackIcon} />
                        <span className={css.menuBackText}>Effort</span>
                      </button>
                      <div className={css.menuListScrollable}>
                        {effortChoices.map(c => {
                          const isSelected = selectedEffort.toLowerCase() === c.id.toLowerCase()
                          return (
                            <button
                              key={c.id}
                              type="button"
                              className={clsx(css.menuOption, isSelected && css.menuOptionSelected)}
                              onClick={() => {
                                setSelectedEffort(c.id)
                                setSelectedEffortLabel(c.label)
                                setModelMenuPane('root')
                              }}
                            >
                              <span className={css.menuOptionName}>{c.label}</span>
                              {isSelected && (
                                <IconCheckOutlineRegular className={css.menuOptionCheck} />
                              )}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Schedule Configuration Card */}
        <div className={css.settingsCard}>
          {/* Row 1: Repeat selector */}
          <div className={css.settingRow}>
            <span className={css.settingLabel}>Repeat</span>
            <div className={css.settingControl}>
              <button
                type="button"
                className={clsx(css.selectTrigger, repeatDropdownOpen && css.selectTriggerActive)}
                onClick={(e) => {
                  e.stopPropagation()
                  setRepeatDropdownOpen(!repeatDropdownOpen)
                  setTimeDropdownOpen(false)
                  setDayDropdownOpen(false)
                }}
              >
                <span>{selectedRepeatLabel}</span>
                <svg className={clsx(css.chevron, repeatDropdownOpen && css.chevronRotated)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </button>

              {/* Repeat Dropdown Menu (Screenshot 5) */}
              {repeatDropdownOpen && (
                <div className={css.menuDropdown} onClick={e => e.stopPropagation()}>
                  {REPEAT_OPTIONS.map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      className={css.menuItem}
                      onClick={() => {
                        setRepeatMode(opt.id)
                        setRepeatDropdownOpen(false)
                      }}
                    >
                      <span>{opt.label}</span>
                      {repeatMode === opt.id && (
                        <svg className={css.checkIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Conditional Rows based on repeatMode */}

          {/* Interval Mode */}
          {repeatMode === 'interval' && (
            <div className={css.settingRow}>
              <span className={css.settingLabel}>Every</span>
              <div className={css.settingControl}>
                <button
                  type="button"
                  className={clsx(css.selectTrigger, intervalDropdownOpen && css.selectTriggerActive)}
                  onClick={(e) => {
                    e.stopPropagation()
                    setIntervalDropdownOpen(!intervalDropdownOpen)
                  }}
                >
                  <span>{selectedIntervalLabel}</span>
                  <svg className={clsx(css.chevron, intervalDropdownOpen && css.chevronRotated)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
                {intervalDropdownOpen && (
                  <div className={css.menuDropdown} onClick={e => e.stopPropagation()}>
                    {INTERVAL_OPTIONS.map(opt => (
                      <button
                        key={opt.seconds}
                        type="button"
                        className={css.menuItem}
                        onClick={() => {
                          setIntervalSeconds(opt.seconds)
                          setIntervalDropdownOpen(false)
                        }}
                      >
                        <span>{opt.label}</span>
                        {intervalSeconds === opt.seconds && (
                          <svg className={css.checkIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Custom Mode Rows */}
          {repeatMode === 'custom' && (
            <>
              {/* Repeats row */}
              <div className={css.settingRow}>
                <span className={css.settingLabel}>Repeats</span>
                <div className={css.settingControl}>
                  <button
                    type="button"
                    className={clsx(css.selectTrigger, customUnitDropdownOpen && css.selectTriggerActive)}
                    onClick={(e) => {
                      e.stopPropagation()
                      setCustomUnitDropdownOpen(!customUnitDropdownOpen)
                    }}
                  >
                    <span>{selectedCustomUnitLabel}</span>
                    <svg className={clsx(css.chevron, customUnitDropdownOpen && css.chevronRotated)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                  </button>
                  {customUnitDropdownOpen && (
                    <div className={css.menuDropdown} onClick={e => e.stopPropagation()}>
                      {CUSTOM_UNIT_OPTIONS.map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          className={css.menuItem}
                          onClick={() => {
                            setCustomUnit(opt.id)
                            setCustomUnitDropdownOpen(false)
                          }}
                        >
                          <span>{opt.label}</span>
                          {customUnit === opt.id && (
                            <svg className={css.checkIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                              <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Every row (stepper / text) */}
              <div className={css.settingRow}>
                <span className={css.settingLabel}>Every</span>
                <div className={css.settingControl}>
                  <div className={css.stepperRow}>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      className={css.stepperInput}
                      value={customEvery}
                      onChange={e => setCustomEvery(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    />
                    <span>{customUnit}{customEvery > 1 ? 's' : ''}</span>
                  </div>
                </div>
              </div>

              {/* On row (if unit is week) */}
              {customUnit === 'week' && (
                <div className={css.settingRow}>
                  <span className={css.settingLabel}>On</span>
                  <div className={css.settingControl}>
                    <button
                      type="button"
                      className={clsx(css.selectTrigger, customDayDropdownOpen && css.selectTriggerActive)}
                      onClick={(e) => {
                        e.stopPropagation()
                        setCustomDayDropdownOpen(!customDayDropdownOpen)
                      }}
                    >
                      <span>{selectedCustomDayLabel}</span>
                      <svg className={clsx(css.chevron, customDayDropdownOpen && css.chevronRotated)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M6 9l6 6 6-6" />
                      </svg>
                    </button>
                    {customDayDropdownOpen && (
                      <div className={css.menuDropdown} onClick={e => e.stopPropagation()}>
                        {WEEKDAY_OPTIONS.map(opt => (
                          <button
                            key={opt.id}
                            type="button"
                            className={css.menuItem}
                            onClick={() => {
                              setCustomDay(opt.id)
                              setCustomDayDropdownOpen(false)
                            }}
                          >
                            <span>{opt.label}</span>
                            {customDay === opt.id && (
                              <svg className={css.checkIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                              </svg>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {/* Weekly Mode On row */}
          {repeatMode === 'weekly' && (
            <div className={css.settingRow}>
              <span className={css.settingLabel}>On</span>
              <div className={css.settingControl}>
                <button
                  type="button"
                  className={clsx(css.selectTrigger, dayDropdownOpen && css.selectTriggerActive)}
                  onClick={(e) => {
                    e.stopPropagation()
                    setDayDropdownOpen(!dayDropdownOpen)
                  }}
                >
                  <span>{selectedWeeklyDayLabel}</span>
                  <svg className={clsx(css.chevron, dayDropdownOpen && css.chevronRotated)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
                {dayDropdownOpen && (
                  <div className={css.menuDropdown} onClick={e => e.stopPropagation()}>
                    {WEEKDAY_OPTIONS.map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        className={css.menuItem}
                        onClick={() => {
                          setWeeklyDay(opt.id)
                          setDayDropdownOpen(false)
                        }}
                      >
                        <span>{opt.label}</span>
                        {weeklyDay === opt.id && (
                          <svg className={css.checkIcon} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Time / Start time row (for Daily, Weekdays, Weekly, Custom) */}
          {repeatMode !== 'interval' && (
            <div className={css.settingRow}>
              <span className={css.settingLabel}>
                {repeatMode === 'custom' ? 'Start time' : 'Time'}
              </span>
              <div className={css.settingControl}>
                <button
                  type="button"
                  className={clsx(css.selectTrigger, timeDropdownOpen && css.selectTriggerActive)}
                  onClick={(e) => {
                    e.stopPropagation()
                    setTimeDropdownOpen(!timeDropdownOpen)
                  }}
                >
                  <span>{formattedTimeLabel}</span>
                  <svg className={clsx(css.chevron, timeDropdownOpen && css.chevronRotated)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>

                {/* Time Picker Popover */}
                {timeDropdownOpen && (
                  <div className={css.timePickerDropdown} onClick={e => e.stopPropagation()}>
                    <div className={css.timePickerInputs}>
                      <input
                        type="number"
                        min={1}
                        max={12}
                        className={css.timeInput}
                        value={hour}
                        onChange={e => setHour(Math.min(12, Math.max(1, parseInt(e.target.value, 10) || 1)))}
                        aria-label="Hour"
                      />
                      <span className={css.timeColon}>:</span>
                      <input
                        type="number"
                        min={0}
                        max={59}
                        className={css.timeInput}
                        value={String(minute).padStart(2, '0')}
                        onChange={e => setMinute(Math.min(59, Math.max(0, parseInt(e.target.value, 10) || 0)))}
                        aria-label="Minute"
                      />
                      <div className={css.periodToggle}>
                        <button
                          type="button"
                          className={clsx(css.periodButton, period === 'AM' && css.periodButtonActive)}
                          onClick={() => setPeriod('AM')}
                        >
                          AM
                        </button>
                        <button
                          type="button"
                          className={clsx(css.periodButton, period === 'PM' && css.periodButtonActive)}
                          onClick={() => setPeriod('PM')}
                        >
                          PM
                        </button>
                      </div>
                    </div>
                    <div className={css.timeZoneNotice}>
                      {zoneDisplayName}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Advanced Accordion Toggle */}
        <div className={css.advancedSection}>
          <button
            type="button"
            className={css.advancedToggle}
            onClick={() => setAdvancedOpen(!advancedOpen)}
          >
            <span>Advanced</span>
            <svg
              className={clsx(css.chevron, advancedOpen && css.chevronRotated)}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>

          {advancedOpen && (
            <div className={css.advancedPillContainer}>
              {/* Project Row */}
              <div className={css.pillWrapper}>
                <button
                  type="button"
                  className={clsx(css.pillButton, projectDropdownOpen && css.pillButtonActive)}
                  onClick={(e) => {
                    e.stopPropagation()
                    setProjectDropdownOpen(!projectDropdownOpen)
                    setModelMenuOpen(false)
                  }}
                >
                  <span className={css.pillLabel}>Project</span>
                  <span className={css.pillValue}>
                    <span>{selectedProjectTitle}</span>
                    <IconChevronDownOutlineRegular className={clsx(css.pillChevron, projectDropdownOpen && css.pillChevronRotated)} />
                  </span>
                </button>
                {projectDropdownOpen && (
                  <div className={css.popoverCard} onClick={e => e.stopPropagation()}>
                    <div className={css.popoverTitle}>Project</div>
                    <div className={css.popoverList}>
                      {projectItems.map(project => (
                        <button
                          key={project.id}
                          type="button"
                          className={clsx(css.popoverItem, selectedWorkspaceId === project.id && css.popoverItemSelected)}
                          onClick={() => {
                            setSelectedWorkspaceId(project.id)
                            setProjectDropdownOpen(false)
                          }}
                        >
                          <IconFolderCloseRegular className={css.popoverItemIcon} />
                          <span className={css.popoverItemText}>{project.title}</span>
                          {selectedWorkspaceId === project.id && (
                            <IconCheckOutlineRegular className={css.popoverItemCheck} />
                          )}
                        </button>
                      ))}
                      <button
                        type="button"
                        className={clsx(css.popoverItem, selectedWorkspaceId === null && css.popoverItemSelected)}
                        onClick={() => {
                          setSelectedWorkspaceId(null)
                          setProjectDropdownOpen(false)
                        }}
                      >
                        <IconNewChatOutlineRegular className={css.popoverItemIcon} />
                        <span className={css.popoverItemText}>None</span>
                        {selectedWorkspaceId === null && (
                          <IconCheckOutlineRegular className={css.popoverItemCheck} />
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Model & Effort Row */}
              <div className={css.pillWrapper}>
                <button
                  type="button"
                  className={clsx(css.pillButton, modelMenuOpen && css.pillButtonActive)}
                  onClick={(e) => {
                    e.stopPropagation()
                    setModelMenuOpen(!modelMenuOpen)
                    setModelMenuPane('root')
                    setProjectDropdownOpen(false)
                  }}
                >
                  <span className={css.pillLabel}>Model</span>
                  <span className={css.pillValue}>
                    <span>{cleanModelDisplayName(selectedModelName)}</span>
                    {isFlashModel(selectedModel, selectedModelName) && (
                      <Tag tone="info" className={css.modelTag}>1017</Tag>
                    )}
                    <span className={css.triggerEffort}>{selectedEffortLabel}</span>
                    <IconChevronDownOutlineRegular className={clsx(css.pillChevron, modelMenuOpen && css.pillChevronRotated)} />
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Error notice */}
        {errorMessage && (
          <div className={css.errorBanner}>
            {errorMessage}
          </div>
        )}

        {/* Footer */}
        <div className={css.footer}>
          <button type="button" className={css.cancelButton} onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button
            type="button"
            className={css.createButton}
            onClick={handleCreate}
            disabled={!instructions.trim() || submitting}
          >
            {submitting ? (editingRecord ? 'Saving...' : 'Creating...') : (editingRecord ? 'Save' : 'Create')}
          </button>
        </div>
      </div>
    </div>
  )
}
