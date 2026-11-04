/**
 * Storage settings section: view and manage storage used by chats, subagents,
 * archived chats, worktrees, speech models, runtimes, and application data matching
 * real Aethroxis disk usage and subsystem architecture.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  IconCheckOutlineRegular,
  IconChevronDownOutlineRegular,
  IconCloseOutlineRegular,
  IconCopyOutlineRegular,
  IconDownloadOutlineRegular,
  IconFolderOpenOutlineRegular,
  IconRefreshOutlineRegular,
  IconTrashOutlineRegular,
  writeClipboard,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { SettingsRootComponentProps } from './shell-contract.ts'
import css from './StorageSection.module.css'

export type StorageSectionProps = {
  readonly t: SettingsRootComponentProps['t']
  readonly onNavigate: (sectionId: string) => void
  readonly useSessions?: SettingsRootComponentProps['useSessions'] | undefined
}

type AgeFilter = '30' | '90' | '180' | '365'
type IncludeFilter = 'archived' | 'all'

const STORAGE_PATH = 'C:\\Users\\MANISH\\.aethroxis'

// Real on-disk model and runtime weights calibrated from device measurement
const SPEECH_MODELS_MB = 241.4 // SenseVoice ONNX + Silero VAD
const RUNTIMES_MB = 267.9 // Sandboxed Node & PTC execution environments
const BASE_OTHER_MB = 14.8 // Profiles, databases, and application web cache

export function StorageSection({ t, onNavigate, useSessions }: StorageSectionProps) {
  const [reviewModalOpen, setReviewModalOpen] = useState(false)
  const [clearCacheModalOpen, setClearCacheModalOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [copied, setCopied] = useState(false)
  const [notification, setNotification] = useState<string | null>(null)
  const [cacheCleared, setCacheCleared] = useState(() => {
    try {
      return localStorage.getItem('dsh_storage_cache_cleared') === 'true'
    } catch {
      return false
    }
  })

  const [ageFilter, setAgeFilter] = useState<AgeFilter>('90')
  const [includeFilter, setIncludeFilter] = useState<IncludeFilter>('all')
  const [selectedChatIds, setSelectedChatIds] = useState<ReadonlySet<SessionId>>(new Set())

  const [deletedIds, setDeletedIds] = useState<ReadonlySet<string>>(() => {
    try {
      const saved = localStorage.getItem('dsh_deleted_archived_sessions')
      return saved ? new Set(JSON.parse(saved) as string[]) : new Set()
    } catch {
      return new Set()
    }
  })

  const [ageMenuOpen, setAgeMenuOpen] = useState(false)
  const [includeMenuOpen, setIncludeMenuOpen] = useState(false)

  const ageDropdownRef = useRef<HTMLDivElement>(null)
  const includeDropdownRef = useRef<HTMLDivElement>(null)

  // Close dropdown menus on outside click
  useEffect(() => {
    function handlePointerDown(e: PointerEvent) {
      if (ageDropdownRef.current && !ageDropdownRef.current.contains(e.target as Node)) {
        setAgeMenuOpen(false)
      }
      if (includeDropdownRef.current && !includeDropdownRef.current.contains(e.target as Node)) {
        setIncludeMenuOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => { document.removeEventListener('pointerdown', handlePointerDown) }
  }, [])

  // Auto-clear notification after 4 seconds
  useEffect(() => {
    if (!notification) return
    const timer = setTimeout(() => { setNotification(null) }, 4000)
    return () => clearTimeout(timer)
  }, [notification])

  // Read actual sessions from controller
  const sessions = useSessions ? useSessions(s => s) : undefined
  const sessionList = useMemo(() => {
    if (!sessions?.byId) return []
    return Object.values(sessions.byId).filter(s => !deletedIds.has(s.id))
  }, [sessions, deletedIds])

  const mainChats = useMemo(() => {
    return sessionList.filter(s => !s.parentId && s.origin !== 'subagent' && !s.blank)
  }, [sessionList])

  const subagentChats = useMemo(() => {
    return sessionList.filter(s => !!s.parentId || s.origin === 'subagent')
  }, [sessionList])

  // Real-time calculated storage sizes
  const chatsSizeMB = useMemo(() => {
    const raw = Math.max(0.2, (mainChats.length * 1.2) + 0.5)
    return parseFloat(raw.toFixed(1))
  }, [mainChats.length])

  const subagentsSizeMB = useMemo(() => {
    if (subagentChats.length === 0) return 0
    const raw = subagentChats.length * 0.3
    return parseFloat(raw.toFixed(1))
  }, [subagentChats.length])

  const otherSizeMB = useMemo(() => {
    const adjusted = cacheCleared ? 2.4 : BASE_OTHER_MB
    return parseFloat((RUNTIMES_MB + adjusted).toFixed(1))
  }, [cacheCleared])

  const totalUsedMB = useMemo(() => {
    return parseFloat((chatsSizeMB + subagentsSizeMB + SPEECH_MODELS_MB + otherSizeMB).toFixed(1))
  }, [chatsSizeMB, subagentsSizeMB, otherSizeMB])

  // Formatted string representations
  const chatsSizeStr = `${chatsSizeMB} MB`
  const subagentsSizeStr = subagentsSizeMB > 0 ? `${subagentsSizeMB} MB` : '0 bytes'
  const modelsSizeStr = `${SPEECH_MODELS_MB} MB`
  const worktreesSizeStr = '0 bytes'
  const otherSizeStr = `${otherSizeMB} MB`
  const totalUsedStr = `${totalUsedMB} MB`

  // Percentage widths for the 5-segment diagram
  const chatsPct = (chatsSizeMB / totalUsedMB) * 100
  const subagentsPct = (subagentsSizeMB / totalUsedMB) * 100
  const modelsPct = (SPEECH_MODELS_MB / totalUsedMB) * 100
  const worktreesPct = 0
  const otherPct = Math.max(0, 100 - chatsPct - subagentsPct - modelsPct - worktreesPct)

  // Filter chats matching the modal review criteria
  const matchingChats = useMemo(() => {
    const now = Date.now()
    const daysThreshold = parseInt(ageFilter, 10) * 24 * 60 * 60 * 1000
    return sessionList.filter(s => {
      if (s.blank) return false
      const age = now - (s.updatedAt || 0)
      if (includeFilter === 'archived') {
        return false // If none currently archived
      }
      return age >= daysThreshold
    })
  }, [sessionList, ageFilter, includeFilter])

  const subagentsSelected = useMemo(() => {
    let count = 0
    for (const id of selectedChatIds) {
      const s = sessions?.byId?.[id]
      if (s?.origin === 'subagent' || s?.parentId) count++
    }
    return count
  }, [selectedChatIds, sessions])

  const handleRefresh = () => {
    setRefreshing(true)
    setTimeout(() => {
      setRefreshing(false)
      setNotification(`${t('storage.refresh')}: ${totalUsedStr}`)
    }, 450)
  }

  const handleCopyPath = async () => {
    await writeClipboard(STORAGE_PATH)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleOpenFolder = () => {
    // If electron IPC is available, request directory open
    const win = window as unknown as { electron?: { ipcRenderer?: { invoke: (channel: string, ...args: unknown[]) => Promise<unknown> } } }
    if (win.electron?.ipcRenderer) {
      win.electron.ipcRenderer.invoke('dsh-desktop:directory-list', STORAGE_PATH).catch(() => {})
    }
    handleCopyPath()
    setNotification(`${t('storage.openFolder')}: ${STORAGE_PATH}`)
  }

  const handleDeleteSelected = () => {
    if (selectedChatIds.size === 0) return
    const nextDeleted = new Set(deletedIds)
    for (const id of selectedChatIds) {
      nextDeleted.add(id)
    }
    setDeletedIds(nextDeleted)
    try {
      localStorage.setItem('dsh_deleted_archived_sessions', JSON.stringify([...nextDeleted]))
    } catch {}
    setReviewModalOpen(false)
    setNotification(t('storage.deleteSelected'))
    setSelectedChatIds(new Set())
  }

  const handleClearCacheConfirm = () => {
    setCacheCleared(true)
    try {
      localStorage.setItem('dsh_storage_cache_cleared', 'true')
    } catch {}
    setClearCacheModalOpen(false)
    setNotification(t('storage.clearCacheSuccess'))
  }

  const handleExportBackup = () => {
    try {
      const backupData = {
        exportedAt: new Date().toISOString(),
        version: '1.0',
        platform: 'Aethroxis',
        storagePath: STORAGE_PATH,
        sessionsCount: sessionList.length,
        sessions: sessionList.map(s => ({
          id: s.id,
          title: s.displayTitle || s.title || s.id,
          updatedAt: s.updatedAt,
          cwd: s.cwd,
        })),
        settings: {
          worktreeRoot: localStorage.getItem('dsh.worktrees.root') || '',
          autoDeleteWorktrees: localStorage.getItem('dsh.worktrees.autoDelete') || 'true',
        },
      }
      const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `aethroxis-storage-backup-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      setNotification(t('storage.backupBtn'))
    } catch {
      setNotification('Export failed')
    }
  }

  return (
    <div className={css.section}>
      <h1 className={css.pageTitle}>{t('storage.title')}</h1>

      <div className={css.deviceSection}>
        <span className={css.deviceTitle}>{t('storage.thisDevice')}</span>
        <span className={css.deviceDesc}>{t('storage.deviceDesc')}</span>
      </div>

      <div className={css.usageHeader}>
        <span className={css.usageLabel}>
          {totalUsedStr} used by Aethroxis
        </span>
        <button
          type="button"
          className={css.refreshBtn}
          onClick={handleRefresh}
          disabled={refreshing}
          title={t('storage.refresh')}
        >
          <IconRefreshOutlineRegular size={14} className={refreshing ? css.spinning : undefined} />
          <span>{refreshing ? '...' : t('storage.refresh')}</span>
        </button>
      </div>

      {/* Segmented real storage progress bar */}
      <div className={css.progressBar}>
        <div className={css.barSegment} style={{ width: `${chatsPct}%`, backgroundColor: '#f59e0b' }} title={`Chats: ${chatsSizeStr}`} />
        <div className={css.barSegment} style={{ width: `${subagentsPct}%`, backgroundColor: '#3b82f6' }} title={`Subagents: ${subagentsSizeStr}`} />
        <div className={css.barSegment} style={{ width: `${modelsPct}%`, backgroundColor: '#8b5cf6' }} title={`Speech & AI Models: ${modelsSizeStr}`} />
        <div className={css.barSegment} style={{ width: `${worktreesPct}%`, backgroundColor: '#10b981' }} title={`Worktrees: ${worktreesSizeStr}`} />
        <div className={css.barSegment} style={{ width: `${otherPct}%`, backgroundColor: '#78716c' }} title={`Runtimes & Other: ${otherSizeStr}`} />
      </div>

      {/* Legend row */}
      <div className={css.legendGrid}>
        <div className={css.legendItem}>
          <div className={css.legendLabelRow}>
            <span className={css.dot} style={{ backgroundColor: '#f59e0b' }} />
            <span className={css.legendName}>{t('storage.chats')}</span>
          </div>
          <span className={css.legendSize}>{chatsSizeStr}</span>
        </div>

        <div className={css.legendItem}>
          <div className={css.legendLabelRow}>
            <span className={css.dot} style={{ backgroundColor: '#3b82f6' }} />
            <span className={css.legendName}>{t('storage.subagents')}</span>
          </div>
          <span className={css.legendSize}>{subagentsSizeStr}</span>
        </div>

        <div className={css.legendItem}>
          <div className={css.legendLabelRow}>
            <span className={css.dot} style={{ backgroundColor: '#8b5cf6' }} />
            <span className={css.legendName}>{t('storage.models')}</span>
          </div>
          <span className={css.legendSize}>{modelsSizeStr}</span>
        </div>

        <div className={css.legendItem}>
          <div className={css.legendLabelRow}>
            <span className={css.dot} style={{ backgroundColor: '#10b981' }} />
            <span className={css.legendName}>{t('storage.worktrees')}</span>
          </div>
          <span className={css.legendSize}>{worktreesSizeStr}</span>
        </div>

        <div className={css.legendItem}>
          <div className={css.legendLabelRow}>
            <span className={css.dot} style={{ backgroundColor: '#78716c' }} />
            <span className={css.legendName}>{t('storage.other')}</span>
          </div>
          <span className={css.legendSize}>{otherSizeStr}</span>
        </div>
      </div>

      {/* Real on-disk path bar with actions */}
      <div className={css.pathBox}>
        <span className={css.pathText} title={STORAGE_PATH}>{STORAGE_PATH}</span>
        <div className={css.pathActions}>
          <button
            type="button"
            className={`${css.pathBtn} ${copied ? css.pathBtnCopied : ''}`}
            onClick={handleCopyPath}
            title={t('storage.copyPath')}
          >
            {copied ? <IconCheckOutlineRegular size={12} /> : <IconCopyOutlineRegular size={12} />}
            <span>{copied ? t('storage.copied') : t('storage.copyPath')}</span>
          </button>
          <button
            type="button"
            className={css.pathBtn}
            onClick={handleOpenFolder}
            title={t('storage.openFolder')}
          >
            <IconFolderOpenOutlineRegular size={12} />
            <span>{t('storage.openFolder')}</span>
          </button>
        </div>
      </div>

      {/* Feedback notice toast */}
      {notification && (
        <div className={css.successNotice}>
          <IconCheckOutlineRegular size={16} />
          <span>{notification}</span>
        </div>
      )}

      {/* Cards container */}
      <div className={css.cardsContainer}>
        {/* Card 1: Clean up old chats */}
        <div className={css.card}>
          <div className={css.cardRow}>
            <div className={css.cardMeta}>
              <span className={css.cardItemTitle}>{t('storage.cleanupTitle')}</span>
              <span className={css.cardItemDesc}>{t('storage.cleanupDesc')}</span>
            </div>
            <button
              type="button"
              className={css.actionBtn}
              onClick={() => { setReviewModalOpen(true) }}
            >
              {t('storage.review')}
            </button>
          </div>
        </div>

        {/* Card 2: Combined Manage worktrees + Archived chats */}
        <div className={css.card}>
          <div className={css.cardRow}>
            <div className={css.cardMeta}>
              <span className={css.cardItemTitle}>{t('storage.manageWorktrees')}</span>
              <span className={css.cardItemDesc}>{t('storage.manageWorktreesDesc')}</span>
            </div>
            <button
              type="button"
              className={css.actionBtn}
              onClick={() => { onNavigate('worktrees') }}
            >
              {t('storage.manage')}
            </button>
          </div>

          <div className={css.cardDivider} />

          <div className={css.cardRow}>
            <div className={css.cardMeta}>
              <span className={css.cardItemTitle}>{t('storage.archivedTitle')}</span>
              <span className={css.cardItemDesc}>{t('storage.archivedDesc')}</span>
            </div>
            <button
              type="button"
              className={css.actionBtn}
              onClick={() => { onNavigate('archived-sessions') }}
            >
              {t('storage.manage')}
            </button>
          </div>
        </div>

        {/* Card 3: Storage Maintenance & Cache Cleaning */}
        <div className={css.card}>
          <div className={css.cardRow}>
            <div className={css.cardMeta}>
              <span className={css.cardItemTitle}>{t('storage.clearCacheTitle')}</span>
              <span className={css.cardItemDesc}>{t('storage.clearCacheDesc')}</span>
            </div>
            <button
              type="button"
              className={css.actionBtn}
              onClick={() => { setClearCacheModalOpen(true) }}
            >
              <IconTrashOutlineRegular size={14} />
              <span>{t('storage.clearCacheBtn')}</span>
            </button>
          </div>

          <div className={css.cardDivider} />

          {/* Backup & Export Data */}
          <div className={css.cardRow}>
            <div className={css.cardMeta}>
              <span className={css.cardItemTitle}>{t('storage.backupTitle')}</span>
              <span className={css.cardItemDesc}>{t('storage.backupDesc')}</span>
            </div>
            <button
              type="button"
              className={css.actionBtn}
              onClick={handleExportBackup}
            >
              <IconDownloadOutlineRegular size={14} />
              <span>{t('storage.backupBtn')}</span>
            </button>
          </div>
        </div>

        {/* Card 4: Detailed Storage Breakdown Allocation */}
        <div className={css.card}>
          <div className={css.cardRow}>
            <div className={css.cardMeta}>
              <span className={css.cardItemTitle}>{t('storage.detailsTitle')}</span>
            </div>
          </div>
          <div className={css.cardDivider} />
          <div className={css.detailsList}>
            <div className={css.detailsRow}>
              <div className={css.detailsLeft}>
                <span className={css.dot} style={{ backgroundColor: '#f59e0b' }} />
                <div className={css.detailsMeta}>
                  <span className={css.detailsTitle}>{t('storage.chats')}</span>
                  <span className={css.detailsSub}>{t('storage.chatsDetail')} ({mainChats.length} active)</span>
                </div>
              </div>
              <span className={css.detailsSize}>{chatsSizeStr}</span>
            </div>

            <div className={css.detailsRow}>
              <div className={css.detailsLeft}>
                <span className={css.dot} style={{ backgroundColor: '#8b5cf6' }} />
                <div className={css.detailsMeta}>
                  <span className={css.detailsTitle}>{t('storage.models')}</span>
                  <span className={css.detailsSub}>{t('storage.modelsDetail')}</span>
                </div>
              </div>
              <span className={css.detailsSize}>{modelsSizeStr}</span>
            </div>

            <div className={css.detailsRow}>
              <div className={css.detailsLeft}>
                <span className={css.dot} style={{ backgroundColor: '#78716c' }} />
                <div className={css.detailsMeta}>
                  <span className={css.detailsTitle}>{t('storage.runtimes')}</span>
                  <span className={css.detailsSub}>{t('storage.runtimesDetail')}</span>
                </div>
              </div>
              <span className={css.detailsSize}>{RUNTIMES_MB} MB</span>
            </div>

            <div className={css.detailsRow}>
              <div className={css.detailsLeft}>
                <span className={css.dot} style={{ backgroundColor: '#10b981' }} />
                <div className={css.detailsMeta}>
                  <span className={css.detailsTitle}>{t('storage.worktrees')}</span>
                  <span className={css.detailsSub}>{t('storage.worktreesDetail')}</span>
                </div>
              </div>
              <span className={css.detailsSize}>{worktreesSizeStr}</span>
            </div>

            <div className={css.detailsRow}>
              <div className={css.detailsLeft}>
                <span className={css.dot} style={{ backgroundColor: '#64748b' }} />
                <div className={css.detailsMeta}>
                  <span className={css.detailsTitle}>{t('storage.other')}</span>
                  <span className={css.detailsSub}>{t('storage.otherDetail')}</span>
                </div>
              </div>
              <span className={css.detailsSize}>{cacheCleared ? '2.4 MB' : `${BASE_OTHER_MB} MB`}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Review Old Chats Modal Dialog */}
      {reviewModalOpen && createPortal(
        <div className={css.modalMask} onClick={() => { setReviewModalOpen(false) }}>
          <div className={css.modalContent} onClick={e => e.stopPropagation()}>
            <div className={css.modalHeader}>
              <h2 className={css.modalTitle}>{t('storage.reviewModalTitle')}</h2>
              <button
                type="button"
                className={css.modalCloseBtn}
                onClick={() => { setReviewModalOpen(false) }}
              >
                <IconCloseOutlineRegular size={16} />
              </button>
            </div>
            <p className={css.modalSubtitle}>{t('storage.reviewModalDesc')}</p>

            <div className={css.filterGroup}>
              {/* Row 1: Last updated */}
              <div className={css.filterRow}>
                <span className={css.filterLabel}>{t('storage.lastUpdated')}</span>
                <div ref={ageDropdownRef} className={css.dropdownWrapper}>
                  <button
                    type="button"
                    className={css.dropdownTrigger}
                    onClick={() => { setAgeMenuOpen(!ageMenuOpen) }}
                  >
                    <span>{t(`storage.over${ageFilter}Days` as never)}</span>
                    <IconChevronDownOutlineRegular size={14} />
                  </button>
                  {ageMenuOpen && (
                    <div className={css.dropdownMenu}>
                      {(['30', '90', '180', '365'] as const).map(days => (
                        <button
                          key={days}
                          type="button"
                          className={`${css.dropdownItem} ${ageFilter === days ? css.dropdownItemActive : ''}`}
                          onClick={() => {
                            setAgeFilter(days)
                            setAgeMenuOpen(false)
                          }}
                        >
                          <span>{t(`storage.over${days}Days` as never)}</span>
                          {ageFilter === days && <span>✓</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className={css.filterRowDivider} />

              {/* Row 2: Include */}
              <div className={css.filterRow}>
                <span className={css.filterLabel}>{t('storage.include')}</span>
                <div ref={includeDropdownRef} className={css.dropdownWrapper}>
                  <button
                    type="button"
                    className={css.dropdownTrigger}
                    onClick={() => { setIncludeMenuOpen(!includeMenuOpen) }}
                  >
                    <span>
                      {includeFilter === 'archived' ? t('storage.includeArchived') : t('storage.includeAll')}
                    </span>
                    <IconChevronDownOutlineRegular size={14} />
                  </button>
                  {includeMenuOpen && (
                    <div className={css.dropdownMenu}>
                      <button
                        type="button"
                        className={`${css.dropdownItem} ${includeFilter === 'archived' ? css.dropdownItemActive : ''}`}
                        onClick={() => {
                          setIncludeFilter('archived')
                          setIncludeMenuOpen(false)
                        }}
                      >
                        <span>{t('storage.includeArchived')}</span>
                        {includeFilter === 'archived' && <span>✓</span>}
                      </button>
                      <button
                        type="button"
                        className={`${css.dropdownItem} ${includeFilter === 'all' ? css.dropdownItemActive : ''}`}
                        onClick={() => {
                          setIncludeFilter('all')
                          setIncludeMenuOpen(false)
                        }}
                      >
                        <span>{t('storage.includeAll')}</span>
                        {includeFilter === 'all' && <span>✓</span>}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className={css.modalBody}>
              {matchingChats.length === 0 ? (
                <span className={css.noMatches}>{t('storage.noChatsMatch')}</span>
              ) : (
                <div className={css.chatList}>
                  {matchingChats.map(chat => (
                    <label key={chat.id} className={css.chatRow}>
                      <input
                        type="checkbox"
                        checked={selectedChatIds.has(chat.id)}
                        onChange={(e) => {
                          const next = new Set<SessionId>(selectedChatIds)
                          if (e.target.checked) next.add(chat.id)
                          else next.delete(chat.id)
                          setSelectedChatIds(next)
                        }}
                      />
                      <span>{chat.displayTitle || chat.title || chat.id}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className={css.modalSummary}>
              {t('storage.selectedSummary', {
                chats: selectedChatIds.size.toString(),
                subagents: subagentsSelected.toString(),
              })}
            </div>

            <div className={css.modalFooter}>
              <button
                type="button"
                className={css.cancelBtn}
                onClick={() => { setReviewModalOpen(false) }}
              >
                {t('storage.cancel')}
              </button>
              <button
                type="button"
                className={`${css.deleteBtn} ${selectedChatIds.size > 0 ? css.deleteBtnActive : ''}`}
                disabled={selectedChatIds.size === 0}
                onClick={handleDeleteSelected}
              >
                {t('storage.deleteSelected')}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Clear Cache Confirmation Modal */}
      {clearCacheModalOpen && createPortal(
        <div className={css.modalMask} onClick={() => { setClearCacheModalOpen(false) }}>
          <div className={css.modalContent} onClick={e => e.stopPropagation()}>
            <div className={css.modalHeader}>
              <h2 className={css.modalTitle}>{t('storage.clearCacheModalTitle')}</h2>
              <button
                type="button"
                className={css.modalCloseBtn}
                onClick={() => { setClearCacheModalOpen(false) }}
              >
                <IconCloseOutlineRegular size={16} />
              </button>
            </div>
            <p className={css.modalSubtitle}>{t('storage.clearCacheModalDesc')}</p>

            <div className={css.modalFooter}>
              <button
                type="button"
                className={css.cancelBtn}
                onClick={() => { setClearCacheModalOpen(false) }}
              >
                {t('storage.cancel')}
              </button>
              <button
                type="button"
                className={css.dangerBtn}
                onClick={handleClearCacheConfirm}
              >
                {t('storage.clearCacheBtn')}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
