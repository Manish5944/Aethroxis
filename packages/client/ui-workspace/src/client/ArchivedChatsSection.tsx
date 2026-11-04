/**
 * Archived chats settings section: lists archived sessions with search,
 * type filtering, sorting, and project scoping matching user designs.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import {
  IconArchiveOutlineMedium,
  IconCheckOutlineRegular,
  IconChevronDownOutlineRegular,
  IconClockOutlineRegular,
  IconFilterOutlineRegular,
  IconFolderCloseRegular,
  IconNewChatOutlineRegular,
  IconSearchOutlineRegular,
  IconTrashOutlineRegular,
  Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import css from './ArchivedChatsSection.module.css'

export interface ArchivedChatsSectionInjected {
  unarchiveSession?: (sessionId: SessionId) => void
}

export type ArchivedChatsSectionProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'workspace'>
  & ArchivedChatsSectionInjected
  & {
    useWorkspaces?: <T>(selector: (state: any) => T) => T
    useSessions?: <T>(selector: (state: any) => T) => T
  }

type FilterType = 'all' | 'local'
type SortBy = 'updated' | 'created' | 'alphabetical'

function formatSessionDate(timestamp: number): string {
  if (!timestamp) return ''
  try {
    const d = new Date(timestamp)
    return d.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
  } catch {
    return ''
  }
}

function getSessionSnippet(session: { cwd?: string; id?: string }): string {
  if (session.cwd) {
    const parts = session.cwd.split(/[\\/]/).filter(Boolean)
    if (parts.length > 0) return parts[parts.length - 1] ?? ''
  }
  return session.id ? session.id.slice(0, 16) : ''
}

export function ArchivedChatsSection({
  t,
  useWorkspaces,
  useSessions,
  unarchiveSession,
}: ArchivedChatsSectionProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [filterType, setFilterType] = useState<FilterType>('all')
  const [sortBy, setSortBy] = useState<SortBy>('updated')
  const [projectScope, setProjectScope] = useState<string>('chats')

  const [typeSortMenuOpen, setTypeSortMenuOpen] = useState(false)
  const [projectMenuOpen, setProjectMenuOpen] = useState(false)

  // Local state for deleted sessions so they disappear immediately upon delete
  const [deletedIds, setDeletedIds] = useState<ReadonlySet<string>>(() => {
    try {
      const saved = localStorage.getItem('dsh_deleted_archived_sessions')
      return saved ? new Set(JSON.parse(saved)) : new Set()
    } catch {
      return new Set()
    }
  })

  const typeSortRef = useRef<HTMLDivElement>(null)
  const projectRef = useRef<HTMLDivElement>(null)

  // Close menus on outside click
  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (typeSortRef.current && !typeSortRef.current.contains(event.target as Node)) {
        setTypeSortMenuOpen(false)
      }
      if (projectRef.current && !projectRef.current.contains(event.target as Node)) {
        setProjectMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
    }
  }, [])

  const archivedSessionIds: readonly string[] = useWorkspaces
    ? useWorkspaces(state => state?.archivedSessionIds ?? [])
    : []

  const sessionById: Record<string, any> = useSessions
    ? useSessions(state => state?.byId ?? {})
    : {}

  const workspaces: readonly any[] = useWorkspaces
    ? useWorkspaces(state => state?.items ?? [])
    : []

  // Collect and sort archived items, excluding deleted ones
  const filteredSessions = useMemo(() => {
    const items = archivedSessionIds
      .filter(id => !deletedIds.has(id))
      .map(id => sessionById[id] ?? { id, displayTitle: id, updatedAt: 0 })

    return items.filter(session => {
      // Search query filter
      if (searchQuery.trim().length > 0) {
        const q = searchQuery.toLowerCase()
        const titleMatch = (session.displayTitle || session.title || session.id || '').toLowerCase().includes(q)
        const cwdMatch = (session.cwd || '').toLowerCase().includes(q)
        if (!titleMatch && !cwdMatch) return false
      }

      // Project scope filter
      if (projectScope === 'chats') {
        if (session.origin === 'subagent' || session.origin === 'schedule') return false
      } else if (projectScope === 'automation') {
        if (session.origin !== 'schedule') return false
      } else if (projectScope !== 'all-projects') {
        if (session.workspaceId && session.workspaceId !== projectScope) return false
      }

      return true
    }).sort((a, b) => {
      if (sortBy === 'alphabetical') {
        return (a.displayTitle || a.id || '').localeCompare(b.displayTitle || b.id || '')
      }
      if (sortBy === 'created') {
        return (b.createdAt || b.updatedAt || 0) - (a.createdAt || a.updatedAt || 0)
      }
      return (b.updatedAt || 0) - (a.updatedAt || 0)
    })
  }, [archivedSessionIds, deletedIds, sessionById, searchQuery, projectScope, sortBy])

  const handleDelete = (sessionId: string) => {
    setDeletedIds(prev => {
      const next = new Set([...prev, sessionId])
      try { localStorage.setItem('dsh_deleted_archived_sessions', JSON.stringify([...next])) } catch {}
      return next
    })
    unarchiveSession?.(sessionId as SessionId)
  }

  const handleDeleteAll = () => {
    if (filteredSessions.length === 0) return
    const idsToDelete = filteredSessions.map(s => s.id)
    setDeletedIds(prev => {
      const next = new Set([...prev, ...idsToDelete])
      try { localStorage.setItem('dsh_deleted_archived_sessions', JSON.stringify([...next])) } catch {}
      return next
    })
    for (const session of filteredSessions) {
      unarchiveSession?.(session.id as SessionId)
    }
  }

  const projectLabel = useMemo(() => {
    if (projectScope === 'chats') return t('archivedChats.chats')
    if (projectScope === 'automation') return t('archivedChats.automation')
    if (projectScope === 'all-projects') return t('archivedChats.allProjects')
    const found = workspaces.find(w => w.workspaceId === projectScope)
    return found ? (found.title || found.workspaceId) : t('archivedChats.chats')
  }, [projectScope, t, workspaces])

  const typeSortLabel = useMemo(() => {
    if (filterType === 'local') return t('archivedChats.typeLocal')
    return t('archivedChats.typeAll')
  }, [filterType, t])

  return (
    <div className={css.section}>
      {/* Title & Delete All Button */}
      <div className={css.headerRow}>
        <h1 className={css.heading}>{t('archivedChats.title')}</h1>
        <button
          type="button"
          className={css.deleteAllBtn}
          onClick={handleDeleteAll}
          disabled={filteredSessions.length === 0}
          aria-label={t('archivedChats.deleteAll')}
        >
          <IconTrashOutlineRegular size={15} />
          <span>{t('archivedChats.deleteAll')}</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className={css.filterBar}>
        <div className={css.searchWrapper}>
          <span className={css.searchIcon}>
            <IconSearchOutlineRegular size={15} />
          </span>
          <input
            type="text"
            className={css.searchInput}
            placeholder={t('archivedChats.searchPlaceholder')}
            value={searchQuery}
            onChange={e => { setSearchQuery(e.target.value) }}
          />
        </div>

        {/* Dropdown 1: Type & Sort */}
        <div ref={typeSortRef} className={css.dropdownContainer}>
          <button
            type="button"
            className={css.dropdownTrigger}
            onClick={() => { setTypeSortMenuOpen(prev => !prev) }}
            aria-expanded={typeSortMenuOpen}
          >
            <IconFilterOutlineRegular size={15} />
            <span>{typeSortLabel}</span>
            <IconChevronDownOutlineRegular size={12} />
          </button>

          {typeSortMenuOpen && (
            <div className={css.dropdownMenu}>
              <div className={css.menuSectionLabel}>{t('archivedChats.type')}</div>
              <button
                type="button"
                className={css.menuItem}
                onClick={() => { setFilterType('all'); setTypeSortMenuOpen(false) }}
              >
                <span>{t('archivedChats.typeAll')}</span>
                {filterType === 'all' && <span className={css.menuItemCheck}><IconCheckOutlineRegular size={14} /></span>}
              </button>
              <button
                type="button"
                className={css.menuItem}
                onClick={() => { setFilterType('local'); setTypeSortMenuOpen(false) }}
              >
                <span>{t('archivedChats.typeLocal')}</span>
                {filterType === 'local' && <span className={css.menuItemCheck}><IconCheckOutlineRegular size={14} /></span>}
              </button>

              <div className={css.menuDivider} />

              <div className={css.menuSectionLabel}>{t('archivedChats.sortBy')}</div>
              <button
                type="button"
                className={css.menuItem}
                onClick={() => { setSortBy('updated'); setTypeSortMenuOpen(false) }}
              >
                <span>{t('archivedChats.sortUpdated')}</span>
                {sortBy === 'updated' && <span className={css.menuItemCheck}><IconCheckOutlineRegular size={14} /></span>}
              </button>
              <button
                type="button"
                className={css.menuItem}
                onClick={() => { setSortBy('created'); setTypeSortMenuOpen(false) }}
              >
                <span>{t('archivedChats.sortCreated')}</span>
                {sortBy === 'created' && <span className={css.menuItemCheck}><IconCheckOutlineRegular size={14} /></span>}
              </button>
              <button
                type="button"
                className={css.menuItem}
                onClick={() => { setSortBy('alphabetical'); setTypeSortMenuOpen(false) }}
              >
                <span>{t('archivedChats.sortAlphabetical')}</span>
                {sortBy === 'alphabetical' && <span className={css.menuItemCheck}><IconCheckOutlineRegular size={14} /></span>}
              </button>
            </div>
          )}
        </div>

        {/* Dropdown 2: Project / Category */}
        <div ref={projectRef} className={css.dropdownContainer}>
          <button
            type="button"
            className={css.dropdownTrigger}
            onClick={() => { setProjectMenuOpen(prev => !prev) }}
            aria-expanded={projectMenuOpen}
          >
            {projectScope === 'automation' ? (
              <IconClockOutlineRegular size={15} />
            ) : (
              <IconFolderCloseRegular size={15} />
            )}
            <span>{projectLabel}</span>
            <IconChevronDownOutlineRegular size={12} />
          </button>

          {projectMenuOpen && (
            <div className={css.dropdownMenu}>
              <button
                type="button"
                className={css.menuItem}
                onClick={() => { setProjectScope('chats'); setProjectMenuOpen(false) }}
              >
                <div className={css.menuItemLeft}>
                  <IconNewChatOutlineRegular size={16} />
                  <span>{t('archivedChats.chats')}</span>
                </div>
                {projectScope === 'chats' && <span className={css.menuItemCheck}><IconCheckOutlineRegular size={14} /></span>}
              </button>

              <button
                type="button"
                className={css.menuItem}
                onClick={() => { setProjectScope('automation'); setProjectMenuOpen(false) }}
              >
                <div className={css.menuItemLeft}>
                  <IconClockOutlineRegular size={16} />
                  <span>{t('archivedChats.automation')}</span>
                </div>
                {projectScope === 'automation' && <span className={css.menuItemCheck}><IconCheckOutlineRegular size={14} /></span>}
              </button>

              {workspaces.length > 0 && (
                <>
                  <div className={css.menuDivider} />
                  {workspaces.map(w => (
                    <button
                      key={w.workspaceId}
                      type="button"
                      className={css.menuItem}
                      onClick={() => { setProjectScope(w.workspaceId); setProjectMenuOpen(false) }}
                    >
                      <div className={css.menuItemLeft}>
                        <IconFolderCloseRegular size={16} />
                        <span>{w.title || w.workspaceId}</span>
                      </div>
                      {projectScope === w.workspaceId && <span className={css.menuItemCheck}><IconCheckOutlineRegular size={14} /></span>}
                    </button>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* List Container */}
      {filteredSessions.length > 0 ? (
        <div className={css.cardContainer}>
          {filteredSessions.map(session => {
            const formattedDate = formatSessionDate(session.updatedAt)
            const snippet = getSessionSnippet(session)
            return (
              <div key={session.id} className={css.chatRow}>
                <div className={css.chatInfo}>
                  <div className={css.chatTitle}>{session.displayTitle || session.title || session.id}</div>
                  <div className={css.chatMeta}>
                    {formattedDate}
                    {snippet ? ` • ${snippet}` : ''}
                  </div>
                </div>
                <div className={css.chatActions}>
                  <Tooltip label={t('archivedChats.deleteArchivedChat')} side="top">
                    <button
                      type="button"
                      className={css.deleteBtn}
                      onClick={() => { handleDelete(session.id) }}
                      aria-label={t('archivedChats.deleteArchivedChat')}
                    >
                      <IconTrashOutlineRegular size={16} />
                    </button>
                  </Tooltip>
                  <button
                    type="button"
                    className={css.unarchiveBtn}
                    onClick={() => { unarchiveSession?.(session.id as SessionId) }}
                  >
                    {t('archivedChats.unarchive')}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className={css.emptyState}>
          <div className={css.emptyIcon}>
            <IconArchiveOutlineMedium size={40} />
          </div>
          <p className={css.emptyTitle}>{t('archivedChats.empty')}</p>
          <p className={css.emptyDesc}>{t('archivedChats.emptyDesc')}</p>
        </div>
      )}
    </div>
  )
}
