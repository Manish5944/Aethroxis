import { useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import type { ScheduleCatalogEntry, ScheduleCreateRequest, ScheduleId } from '@deepseek-ai/dsh-schedule/client'
import type { ModelCatalog } from '@deepseek-ai/dsh-api-remotes/client'
import {
  IconCheckOutlineRegular,
  IconChevronDownOutlineRegular,
  IconChevronLeftOutlineRegular,
  IconChevronRightOutlineRegular,
  IconClockOutlineRegular,
  IconFolderCloseRegular,
  IconNewChatOutlineRegular,
  IconSearchOutlineRegular,
  Tag,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { ClockPicker } from './ClockPicker.tsx'
import { resolveClientTimeZone, secondPrecision } from './task-timing.ts'
import { en } from './task-manager-locales.ts'
import css from './ScheduleTaskView.module.css'

export type RepeatMode = 'daily' | 'weekdays' | 'weekly' | 'custom' | 'interval'
export type CustomUnit = 'minute' | 'hour' | 'day' | 'week' | 'month' | 'year'

type Translate = PropsLocale<'schedule.manager'>['t']

export interface ScheduleTaskViewProps {
  readonly onClose: () => void
  readonly onCreate: (
    request: ScheduleCreateRequest & { workspaceId?: string; model?: string; provider?: string; effort?: string },
  ) => Promise<{ ok: boolean; error?: string }>
  readonly onDelete?: ((id: ScheduleId) => Promise<unknown>) | undefined
  readonly workspaces?: readonly { workspaceId: string; title: string; path?: string }[] | undefined
  readonly fetchModelCatalog?: (() => Promise<ModelCatalog | null>) | undefined
  readonly editingRecord?: ScheduleCatalogEntry | undefined
  readonly t?: Translate | undefined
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
  { id: 'minute', label: 'Minutes' },
  { id: 'hour', label: 'Hourly' },
  { id: 'day', label: 'Daily' },
  { id: 'week', label: 'Weekly' },
  { id: 'month', label: 'Monthly' },
  { id: 'year', label: 'Yearly' },
]

const MONTH_OPTIONS: { id: number; label: string }[] = [
  { id: 1, label: 'January' },
  { id: 2, label: 'February' },
  { id: 3, label: 'March' },
  { id: 4, label: 'April' },
  { id: 5, label: 'May' },
  { id: 6, label: 'June' },
  { id: 7, label: 'July' },
  { id: 8, label: 'August' },
  { id: 9, label: 'September' },
  { id: 10, label: 'October' },
  { id: 11, label: 'November' },
  { id: 12, label: 'December' },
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

function cleanModelDisplayName(name: string): string {
  const cleaned = name.replace(/^[^:]+:\s*/, '')
  return cleaned.trim() || name
}

function isFlashModel(id: string, name: string): boolean {
  const lowerId = id.toLowerCase()
  const lowerName = name.toLowerCase()
  const isDeepSeek = lowerId.includes('deepseek') || lowerName.includes('deepseek')
  const isFlash = lowerId.includes('flash') || lowerName.includes('flash')
  return isDeepSeek && isFlash
}

function parseRecordTime(record?: ScheduleCatalogEntry): string {
  if (!record) return '09:00:00'
  if (record.kind === 'daily' || record.kind === 'weekly') {
    return secondPrecision(record.time)
  }
  if (record.scheduledAt) {
    try {
      const d = new Date(record.scheduledAt)
      if (!isNaN(d.getTime())) {
        const h24 = String(d.getHours()).padStart(2, '0')
        const m = String(d.getMinutes()).padStart(2, '0')
        const s = String(d.getSeconds()).padStart(2, '0')
        return `${h24}:${m}:${s}`
      }
    } catch {
      // fallback
    }
  }
  return '09:00:00'
}

export function ScheduleTaskView(
  { onClose, onCreate, onDelete, workspaces, fetchModelCatalog, editingRecord, t: propT }: ScheduleTaskViewProps,
) {
  const t: Translate = propT ?? ((key: string) => (en as Record<string, string>)[key] ?? key)
  const [taskTitle, setTaskTitle] = useState(() => editingRecord?.title ?? '')
  const [instructions, setInstructions] = useState(() => editingRecord?.prompt ?? '')
  const [repeatMode, setRepeatMode] = useState<RepeatMode>(() => {
    if (!editingRecord) return 'daily'
    if (editingRecord.kind === 'every') return 'interval'
    if (editingRecord.kind === 'daily') return 'daily'
    if (editingRecord.kind === 'weekly') {
      if (editingRecord.weekdays.length === 5 && [1, 2, 3, 4, 5].every((d, i) => editingRecord.weekdays[i] === d)) {
        return 'weekdays'
      }
      return 'weekly'
    }
    if (editingRecord.kind === 'cron') return 'custom'
    return 'daily'
  })
  const [repeatDropdownOpen, setRepeatDropdownOpen] = useState(false)

  // Timing
  const [time, setTime] = useState<string>(() => parseRecordTime(editingRecord))
  const [timeOpen, setTimeOpen] = useState(false)
  const timeRef = useRef<HTMLButtonElement | null>(null)

  // Weekday selection
  const [weeklyDay, setWeeklyDay] = useState(() => (editingRecord?.kind === 'weekly' ? editingRecord.weekdays[0] ?? 1 : 1))
  const [dayDropdownOpen, setDayDropdownOpen] = useState(false)

  // Custom options
  const [customUnit, setCustomUnit] = useState<CustomUnit>('hour')
  const [customUnitDropdownOpen, setCustomUnitDropdownOpen] = useState(false)
  const [customEvery, setCustomEvery] = useState(1)
  const [everyStr, setEveryStr] = useState<string>('1')
  const [customMinute, setCustomMinute] = useState(0)
  const [minuteStr, setMinuteStr] = useState<string>('0')
  const [customSecond, setCustomSecond] = useState(0)
  const [secondStr, setSecondStr] = useState<string>('0')
  const [customDay, setCustomDay] = useState(1) // Monday
  const [customDayDropdownOpen, setCustomDayDropdownOpen] = useState(false)
  const [customMonthDay, setCustomMonthDay] = useState(1)
  const [monthDayStr, setMonthDayStr] = useState<string>('1')
  const [customYearMonth, setCustomYearMonth] = useState(1)
  const [customYearMonthDropdownOpen, setCustomYearMonthDropdownOpen] = useState(false)
  const [customYearDay, setCustomYearDay] = useState(1)
  const [yearDayStr, setYearDayStr] = useState<string>('1')

  // Interval options
  const [intervalSeconds, setIntervalSeconds] = useState(() => (editingRecord?.kind === 'every' ? editingRecord.everySeconds : 3600))
  const [intervalDropdownOpen, setIntervalDropdownOpen] = useState(false)

  useEffect(() => {
    if (editingRecord) {
      setTaskTitle(editingRecord.title)
      setInstructions(editingRecord.prompt)
      let mode: RepeatMode = 'daily'
      if (editingRecord.kind === 'every') mode = 'interval'
      else if (editingRecord.kind === 'daily') mode = 'daily'
      else if (editingRecord.kind === 'weekly') {
        const isWk = editingRecord.weekdays.length === 5 && [1, 2, 3, 4, 5].every((d, i) => editingRecord.weekdays[i] === d)
        mode = isWk ? 'weekdays' : 'weekly'
      } else if (editingRecord.kind === 'cron') mode = 'custom'
      setRepeatMode(mode)

      setTime(parseRecordTime(editingRecord))

      if (editingRecord.kind === 'weekly') {
        setWeeklyDay(editingRecord.weekdays[0] ?? 1)
      } else if (editingRecord.kind === 'every') {
        setIntervalSeconds(editingRecord.everySeconds)
      } else if (editingRecord.kind === 'cron') {
        const parts = editingRecord.expression.trim().split(/\s+/)
        const m = parts[0]
        const h = parts[1]
        const dom = parts[2]
        const mon = parts[3]
        const dow = parts[4]
        if (m !== undefined && h !== undefined && dom !== undefined && mon !== undefined && dow !== undefined) {
          if (h === '*' && dom === '*' && mon === '*' && dow === '*') {
            setCustomUnit('minute')
            const ev = m.startsWith('*/') ? parseInt(m.slice(2), 10) || 1 : 1
            setCustomEvery(ev)
            setEveryStr(String(ev))
            setCustomSecond(0)
            setSecondStr('0')
          } else if (dom === '*' && mon === '*' && dow === '*' && !isNaN(parseInt(m, 10))) {
            setCustomUnit('hour')
            const minVal = parseInt(m, 10) || 0
            setCustomMinute(minVal)
            setMinuteStr(String(minVal))
            const ev = h.startsWith('*/') ? parseInt(h.slice(2), 10) || 1 : 1
            setCustomEvery(ev)
            setEveryStr(String(ev))
          } else if (dow !== '*') {
            setCustomUnit('week')
            const parsedDow = parseInt(dow, 10)
            setCustomDay(parsedDow === 0 ? 7 : (parsedDow || 1))
          } else if (mon !== '*') {
            setCustomUnit('year')
            setCustomYearMonth(parseInt(mon, 10) || 1)
            const dVal = parseInt(dom, 10) || 1
            setCustomYearDay(dVal)
            setYearDayStr(String(dVal))
          } else if (dom !== '*') {
            setCustomUnit('month')
            const dVal = parseInt(dom, 10) || 1
            setCustomMonthDay(dVal)
            setMonthDayStr(String(dVal))
            const ev = mon.startsWith('*/') ? parseInt(mon.slice(2), 10) || 1 : 1
            setCustomEvery(ev)
            setEveryStr(String(ev))
          } else {
            setCustomUnit('day')
            const ev = dom.startsWith('*/') ? parseInt(dom.slice(2), 10) || 1 : 1
            setCustomEvery(ev)
            setEveryStr(String(ev))
          }
        }
      }
    }
  }, [editingRecord])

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
    return resolveClientTimeZone()
  }, [])

  const handleSelectModel = (m: { id: string; name: string; reasoning?: { defaultEffort?: string } | null }, provider: string) => {
    setSelectedModel(m.id)
    setSelectedModelName(cleanModelDisplayName(m.name))
    setSelectedProvider(provider)
    const isFlash = isFlashModel(m.id, m.name)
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
  }

  // Load model catalog from backend, prioritizing DeepSeek models
  useEffect(() => {
    let active = true
    if (fetchModelCatalog) {
      fetchModelCatalog().then((catalog) => {
        if (!active || !catalog || catalog.groups.length === 0) return
        setModelCatalog(catalog)
        const sortedGroups = catalog.groups.slice().sort((a, b) => {
          const aDs = a.id.toLowerCase().includes('deepseek') ? 0 : 1
          const bDs = b.id.toLowerCase().includes('deepseek') ? 0 : 1
          return aDs - bDs
        })
        const allModels = sortedGroups.flatMap(g => g.models.map(m => ({ ...m, provider: g.id })))
        const dsFlash = allModels.find(m => m.id === 'deepseek-flash' || m.id.includes('flash'))
        const dsChat = allModels.find(m => m.id === 'deepseek-chat' || m.id.includes('deepseek-chat'))
        const dsAny = allModels.find(m => m.provider.toLowerCase().includes('deepseek') || m.id.toLowerCase().includes('deepseek'))
        const chosen = dsFlash || dsChat || dsAny || allModels[0]
        if (chosen) {
          handleSelectModel(chosen, chosen.provider)
        }
      }).catch(() => { })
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
      { id: 'aethroxis', title: 'aethroxis' },
      { id: 'aethroxis-workspace', title: 'aethroxis-workspace' },
    ]
  }, [workspaces])

  const selectedProjectTitle = selectedWorkspaceId === null
    ? 'None'
    : (projectItems.find(p => p.id === selectedWorkspaceId)?.title ?? 'None')

  const modelGroups = useMemo(() => {
    const q = modelSearchQuery.trim().toLowerCase()
    if (modelCatalog && modelCatalog.groups.length > 0) {
      const sorted = modelCatalog.groups.slice().sort((a, b) => {
        const aDs = a.id.toLowerCase().includes('deepseek') ? 0 : 1
        const bDs = b.id.toLowerCase().includes('deepseek') ? 0 : 1
        if (aDs !== bDs) return aDs - bDs
        return a.name.localeCompare(b.name)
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

  // Close any popover when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as HTMLElement | null
      if (target?.closest('[role="dialog"]') || target?.closest('[role="listbox"]')) {
        return
      }
      setRepeatDropdownOpen(false)
      setDayDropdownOpen(false)
      setCustomUnitDropdownOpen(false)
      setCustomDayDropdownOpen(false)
      setCustomYearMonthDropdownOpen(false)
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

    const timeStr = secondPrecision(time)
    const hour24 = parseInt(timeStr.slice(0, 2), 10) || 0
    const minute = parseInt(timeStr.slice(3, 5), 10) || 0
    const firstLine = trimmed.split('\n')[0] ?? ''
    const title = taskTitle.trim() || (editingRecord?.title && editingRecord.title.trim()) || firstLine.slice(0, 60) || 'Untitled Task'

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
      if (customUnit === 'minute') {
        if (customSecond > 0) {
          request = {
            prompt: trimmed,
            title,
            every_seconds: Math.max(60, customEvery * 60 + customSecond),
            ...extraFields,
          }
        } else {
          const expr = customEvery === 1 ? '* * * * *' : `*/${customEvery} * * * *`
          request = {
            prompt: trimmed,
            title,
            cron: { expression: expr, time_zone: timeZone },
            ...extraFields,
          }
        }
      } else if (customUnit === 'hour') {
        const expr = customEvery === 1
          ? `${customMinute} * * * *`
          : `${customMinute} */${customEvery} * * *`
        request = {
          prompt: trimmed,
          title,
          cron: { expression: expr, time_zone: timeZone },
          ...extraFields,
        }
      } else if (customUnit === 'day' && customEvery === 1) {
        request = {
          prompt: trimmed,
          title,
          daily: { time: timeStr, time_zone: timeZone },
          ...extraFields,
        }
      } else if (customUnit === 'week' && customEvery === 1) {
        request = {
          prompt: trimmed,
          title,
          weekly: { time: timeStr, time_zone: timeZone, weekdays: [customDay] },
          ...extraFields,
        }
      } else {
        // Build cron rule for day (every > 1), week (every > 1), month, year
        let expr: string
        if (customUnit === 'week') {
          const cronWeekday = customDay === 7 ? 0 : customDay
          expr = `${minute} ${hour24} * * ${cronWeekday}`
        } else if (customUnit === 'day') {
          expr = `${minute} ${hour24} */${customEvery} * *`
        } else if (customUnit === 'month') {
          expr = `${minute} ${hour24} ${customMonthDay} */${customEvery} *`
        } else {
          // year
          expr = `${minute} ${hour24} ${customYearDay} ${customYearMonth} *`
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

  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const handleDelete = async () => {
    if (!editingRecord || !onDelete) return
    if (!confirmDelete) {
      setConfirmDelete(true)
      return
    }
    setDeleting(true)
    setErrorMessage(null)
    try {
      await onDelete(editingRecord.id)
      onClose()
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : String(err))
      setConfirmDelete(false)
    } finally {
      setDeleting(false)
    }
  }

  const selectedRepeatLabel = REPEAT_OPTIONS.find(o => o.id === repeatMode)?.label ?? 'Daily'
  const selectedWeeklyDayLabel = WEEKDAY_OPTIONS.find(o => o.id === weeklyDay)?.label ?? 'Monday'
  const selectedCustomUnitLabel = CUSTOM_UNIT_OPTIONS.find(o => o.id === customUnit)?.label ?? 'Hourly'
  const selectedCustomDayLabel = WEEKDAY_OPTIONS.find(o => o.id === customDay)?.label ?? 'Monday'
  const selectedCustomYearMonthLabel = MONTH_OPTIONS.find(o => o.id === customYearMonth)?.label ?? 'January'
  const selectedIntervalLabel = INTERVAL_OPTIONS.find(o => o.seconds === intervalSeconds)?.label ?? '1 hour'

  const customUnitSingularPlural = useMemo(() => {
    switch (customUnit) {
      case 'minute': return customEvery > 1 ? 'minutes' : 'minute'
      case 'hour': return customEvery > 1 ? 'hours' : 'hour'
      case 'day': return customEvery > 1 ? 'days' : 'day'
      case 'week': return customEvery > 1 ? 'weeks' : 'week'
      case 'month': return customEvery > 1 ? 'months' : 'month'
      case 'year': return customEvery > 1 ? 'years' : 'year'
    }
  }, [customUnit, customEvery])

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
              aria-label="Back to automation"
              title="Back to automation"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </button>
            <h1 className={css.title}>{editingRecord ? t('detail.label') : t('empty.action')}</h1>
          </div>
          <p className={css.subtitle}>{t('intro')}</p>
        </div>

        {/* Task Name Card */}
        <div className={css.taskNameCard}>
          <input
            type="text"
            className={css.taskNameInput}
            aria-label={t('detail.name')}
            placeholder={t('detail.name')}
            value={taskTitle}
            onChange={(e) => { setTaskTitle(e.target.value) }}
          />
        </div>

        {/* Instructions Card */}
        <div className={css.instructionsCard}>
          <textarea
            className={css.textarea}
            aria-label={t('detail.instruction')}
            placeholder={t('detail.instruction')}
            value={instructions}
            onChange={(e) => { setInstructions(e.target.value) }}
            rows={3}
          />
        </div>

        {/* Schedule Configuration Card */}
        <div className={css.settingsCard}>
          {/* Row 1: Repeat selector */}
          <div className={css.settingRow}>
            <span className={css.settingLabel}>{t('rule.repeat')}</span>
            <div className={css.settingControl}>
              <button
                type="button"
                className={clsx(css.selectTrigger, repeatDropdownOpen && css.selectTriggerActive)}
                onClick={(e) => {
                  e.stopPropagation()
                  setRepeatDropdownOpen(!repeatDropdownOpen)
                  setTimeOpen(false)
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
                <div className={css.menuDropdown} onClick={(e) => { e.stopPropagation() }}>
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
              <span className={css.settingLabel}>{t('timing.interval')}</span>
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
                  <div className={css.menuDropdown} onClick={(e) => { e.stopPropagation() }}>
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
                    <div className={css.menuDropdown} onClick={(e) => { e.stopPropagation() }}>
                      {CUSTOM_UNIT_OPTIONS.map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          className={css.menuItem}
                          onClick={() => {
                            setCustomUnit(opt.id)
                            setCustomUnitDropdownOpen(false)
                            if (opt.id === 'minute' && customEvery > 59) {
                              setCustomEvery(59)
                              setEveryStr('59')
                            } else if (opt.id === 'hour' && customEvery > 24) {
                              setCustomEvery(24)
                              setEveryStr('24')
                            }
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

              {/* Every row (plain text inline input) */}
              <div className={css.settingRow}>
                <span className={css.settingLabel}>{t('timing.interval')}</span>
                <div className={css.settingControl}>
                  <div className={css.stepperRow}>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      className={css.inlineNumberInput}
                      style={{ width: `${Math.max(1, (everyStr || '1').length)}ch` }}
                      value={everyStr}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/\D/g, '')
                        setEveryStr(raw)
                        if (raw !== '') {
                          const max = customUnit === 'minute' ? 59 : (customUnit === 'hour' ? 24 : 99)
                          const n = Math.max(1, Math.min(max, parseInt(raw, 10) || 1))
                          setCustomEvery(n)
                        }
                      }}
                      onBlur={() => {
                        const max = customUnit === 'minute' ? 59 : (customUnit === 'hour' ? 24 : 99)
                        const n = parseInt(everyStr, 10)
                        const clamped = isNaN(n) || n < 1 ? 1 : Math.min(max, n)
                        setCustomEvery(clamped)
                        setEveryStr(String(clamped))
                      }}
                    />
                    <span className={css.inlineUnit}>{customUnitSingularPlural}</span>
                  </div>
                </div>
              </div>

              {/* At second row (if unit is minute) */}
              {customUnit === 'minute' && (
                <div className={css.settingRow}>
                  <span className={css.settingLabel}>At second</span>
                  <div className={css.settingControl}>
                    <div className={css.stepperRow}>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        className={css.inlineNumberInput}
                        style={{ width: `${Math.max(1, (secondStr || '0').length)}ch` }}
                        value={secondStr}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D/g, '')
                          setSecondStr(raw)
                          if (raw !== '') {
                            const n = Math.max(0, Math.min(59, parseInt(raw, 10) || 0))
                            setCustomSecond(n)
                          }
                        }}
                        onBlur={() => {
                          const n = parseInt(secondStr, 10)
                          const clamped = isNaN(n) ? 0 : Math.max(0, Math.min(59, n))
                          setCustomSecond(clamped)
                          setSecondStr(String(clamped))
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* At minute row (if unit is hour) */}
              {customUnit === 'hour' && (
                <div className={css.settingRow}>
                  <span className={css.settingLabel}>At minute</span>
                  <div className={css.settingControl}>
                    <div className={css.stepperRow}>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        className={css.inlineNumberInput}
                        style={{ width: `${Math.max(1, (minuteStr || '0').length)}ch` }}
                        value={minuteStr}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D/g, '')
                          setMinuteStr(raw)
                          if (raw !== '') {
                            const n = Math.max(0, Math.min(59, parseInt(raw, 10) || 0))
                            setCustomMinute(n)
                          }
                        }}
                        onBlur={() => {
                          const n = parseInt(minuteStr, 10)
                          const clamped = isNaN(n) ? 0 : Math.max(0, Math.min(59, n))
                          setCustomMinute(clamped)
                          setMinuteStr(String(clamped))
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}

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
                      <div className={css.menuDropdown} onClick={(e) => { e.stopPropagation() }}>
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

              {/* On day row (if unit is month) */}
              {customUnit === 'month' && (
                <div className={css.settingRow}>
                  <span className={css.settingLabel}>On day</span>
                  <div className={css.settingControl}>
                    <div className={css.stepperRow}>
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        className={css.inlineNumberInput}
                        style={{ width: `${Math.max(1, (monthDayStr || '1').length)}ch` }}
                        value={monthDayStr}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D/g, '')
                          setMonthDayStr(raw)
                          if (raw !== '') {
                            const n = Math.max(1, Math.min(31, parseInt(raw, 10) || 1))
                            setCustomMonthDay(n)
                          }
                        }}
                        onBlur={() => {
                          const n = parseInt(monthDayStr, 10)
                          const clamped = isNaN(n) || n < 1 ? 1 : Math.min(31, n)
                          setCustomMonthDay(clamped)
                          setMonthDayStr(String(clamped))
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* In month and On day rows (if unit is year) */}
              {customUnit === 'year' && (
                <>
                  <div className={css.settingRow}>
                    <span className={css.settingLabel}>In month</span>
                    <div className={css.settingControl}>
                      <button
                        type="button"
                        className={clsx(css.selectTrigger, customYearMonthDropdownOpen && css.selectTriggerActive)}
                        onClick={(e) => {
                          e.stopPropagation()
                          setCustomYearMonthDropdownOpen(!customYearMonthDropdownOpen)
                        }}
                      >
                        <span>{selectedCustomYearMonthLabel}</span>
                        <svg className={clsx(css.chevron, customYearMonthDropdownOpen && css.chevronRotated)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M6 9l6 6 6-6" />
                        </svg>
                      </button>
                      {customYearMonthDropdownOpen && (
                        <div className={css.menuDropdown} onClick={(e) => { e.stopPropagation() }} style={{ maxHeight: '200px', overflowY: 'auto' }}>
                          {MONTH_OPTIONS.map(opt => (
                            <button
                              key={opt.id}
                              type="button"
                              className={css.menuItem}
                              onClick={() => {
                                setCustomYearMonth(opt.id)
                                setCustomYearMonthDropdownOpen(false)
                              }}
                            >
                              <span>{opt.label}</span>
                              {customYearMonth === opt.id && (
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
                  <div className={css.settingRow}>
                    <span className={css.settingLabel}>On day</span>
                    <div className={css.settingControl}>
                      <div className={css.stepperRow}>
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9]*"
                          className={css.inlineNumberInput}
                          style={{ width: `${Math.max(1, (yearDayStr || '1').length)}ch` }}
                          value={yearDayStr}
                          onChange={(e) => {
                            const raw = e.target.value.replace(/\D/g, '')
                            setYearDayStr(raw)
                            if (raw !== '') {
                              const n = Math.max(1, Math.min(31, parseInt(raw, 10) || 1))
                              setCustomYearDay(n)
                            }
                          }}
                          onBlur={() => {
                            const n = parseInt(yearDayStr, 10)
                            const clamped = isNaN(n) || n < 1 ? 1 : Math.min(31, n)
                            setCustomYearDay(clamped)
                            setYearDayStr(String(clamped))
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </>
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
                  <div className={css.menuDropdown} onClick={(e) => { e.stopPropagation() }}>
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

          {/* Time / Start time row (for Daily, Weekdays, Weekly, Custom (day/week/month/year)) */}
          {repeatMode !== 'interval' && (repeatMode !== 'custom' || (customUnit !== 'hour' && customUnit !== 'minute')) && (
            <div className={css.settingRow}>
              <span className={css.settingLabel}>
                {repeatMode === 'custom' ? 'Start time' : 'Time'}
              </span>
              <div className={css.settingControl}>
                <button
                  ref={timeRef}
                  type="button"
                  className={clsx(css.selectTrigger, timeOpen && css.selectTriggerActive, css.timePickerTrigger)}
                  onClick={(e) => {
                    e.stopPropagation()
                    setTimeOpen(!timeOpen)
                  }}
                  aria-label="Time"
                  aria-haspopup="dialog"
                  aria-expanded={timeOpen}
                >
                  <span className={css.timeValue}>{secondPrecision(time)}</span>
                  <IconClockOutlineRegular className={css.pickerIcon} />
                </button>

                <ClockPicker
                  open={timeOpen}
                  anchorRef={timeRef}
                  value={secondPrecision(time)}
                  onPick={(pickedTime) => {
                    setTime(pickedTime)
                  }}
                  onClose={() => {
                    setTimeOpen(false)
                  }}
                  t={t}
                />
              </div>
            </div>
          )}
        </div>

        {/* Advanced Accordion Toggle */}
        <div className={css.advancedSection}>
          <button
            type="button"
            className={css.advancedToggle}
            onClick={() => { setAdvancedOpen(!advancedOpen) }}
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
                  <div className={css.popoverCard} onClick={(e) => { e.stopPropagation() }}>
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

                {modelMenuOpen && (
                  <div className={css.modelMenuCard} onClick={(e) => { e.stopPropagation() }}>
                    {modelMenuPane === 'root' && (
                      <div className={css.menuRootPane}>
                        <button
                          type="button"
                          className={css.menuCell}
                          onClick={() => { setModelMenuPane('model') }}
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
                          onClick={() => { setModelMenuPane('effort') }}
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
                          onClick={() => { setModelMenuPane('root') }}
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
                            onChange={(e) => { setModelSearchQuery(e.target.value) }}
                            autoFocus
                          />
                        </div>
                        <div className={css.menuListScrollable}>
                          {modelGroups.map(group => (
                            <div key={group.provider} className={css.menuGroupSection}>
                              <div className={css.menuGroupHeading}>{group.providerName}</div>
                              {group.models.map((m) => {
                                const displayName = cleanModelDisplayName(m.name)
                                const isSelected = selectedModel === m.id
                                const isFlash = isFlashModel(m.id, m.name)
                                return (
                                  <button
                                    key={`${group.provider}:${m.id}`}
                                    type="button"
                                    className={clsx(css.menuOption, isSelected && css.menuOptionSelected)}
                                    onClick={() => {
                                      handleSelectModel(m, group.provider)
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
                          onClick={() => { setModelMenuPane('root') }}
                        >
                          <IconChevronLeftOutlineRegular className={css.menuBackIcon} />
                          <span className={css.menuBackText}>Effort</span>
                        </button>
                        <div className={css.menuListScrollable}>
                          {effortChoices.map((c) => {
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
          {editingRecord && onDelete && (
            <button
              type="button"
              className={clsx(css.deleteButton, confirmDelete && css.deleteButtonConfirm)}
              onClick={() => { void handleDelete() }}
              disabled={submitting || deleting}
            >
              {deleting ? 'Deleting...' : (confirmDelete ? 'Confirm delete' : 'Delete')}
            </button>
          )}
          <div className={css.footerRight}>
            <button type="button" className={css.cancelButton} onClick={onClose} disabled={submitting || deleting}>
              Cancel
            </button>
            <button
              type="button"
              className={css.createButton}
              onClick={() => { void handleCreate() }}
              disabled={!instructions.trim() || submitting || deleting}
            >
              {submitting ? (editingRecord ? 'Saving...' : 'Creating...') : (editingRecord ? 'Save' : 'Create')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
