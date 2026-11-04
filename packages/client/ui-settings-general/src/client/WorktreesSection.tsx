/**
 * Worktrees settings section: creation and cleanup configurations,
 * automatic pruning, upstream fetching, and managed worktree view.
 */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { IconFolderCloseRegular, IconRefreshOutlineRegular, Switch } from '@deepseek-ai/dsh-client-ui-primitives'
import type { SettingsRootComponentProps } from './shell-contract.ts'
import css from './WorktreesSection.module.css'

export type WorktreesSectionProps = {
  readonly t: SettingsRootComponentProps['t']
}

const DEFAULT_WORKTREE_ROOT = 'C:/Users/MANISH/.aethroxis/worktrees'

const SUGGESTED_WORKTREE_PATHS = [
  { path: 'C:/Users/MANISH/.aethroxis/worktrees', tagKey: 'worktrees.defaultTag' },
  { path: 'G:/aethroxis/.agents/worktrees', tagKey: 'worktrees.workspaceTag' },
  { path: 'C:/Users/MANISH/worktrees', tagKey: 'worktrees.nav' },
] as const

export function WorktreesSection({ t }: WorktreesSectionProps) {
  const [worktreeRoot, setWorktreeRoot] = useState(() => {
    try {
      return localStorage.getItem('dsh.worktrees.root') ?? ''
    } catch {
      return ''
    }
  })

  const [fetchUpstream, setFetchUpstream] = useState(() => {
    try {
      return localStorage.getItem('dsh.worktrees.fetchUpstream') !== 'false'
    } catch {
      return true
    }
  })

  const [autoDelete, setAutoDelete] = useState(() => {
    try {
      return localStorage.getItem('dsh.worktrees.autoDelete') !== 'false'
    } catch {
      return true
    }
  })

  const [autoDeleteCount, setAutoDeleteCount] = useState(() => {
    try {
      return parseInt(localStorage.getItem('dsh.worktrees.autoDeleteCount') || '15', 10) || 15
    } catch {
      return 15
    }
  })

  const [askBeforeDelete, setAskBeforeDelete] = useState(() => {
    try {
      return localStorage.getItem('dsh.worktrees.askBeforeDelete') !== 'false'
    } catch {
      return true
    }
  })

  const [turnOffModalOpen, setTurnOffModalOpen] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const wrapperRef = useRef<HTMLDivElement>(null)

  // Close suggestions dropdown when clicking outside
  useEffect(() => {
    function handlePointerDown(e: PointerEvent) {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setSuggestionsOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => { document.removeEventListener('pointerdown', handlePointerDown) }
  }, [])

  const handleRootChange = (val: string) => {
    setWorktreeRoot(val)
    try {
      localStorage.setItem('dsh.worktrees.root', val)
    } catch {}
  }

  const handleSelectSuggestion = (path: string) => {
    handleRootChange(path)
    setSuggestionsOpen(false)
  }

  const handleToggleFetchUpstream = () => {
    const next = !fetchUpstream
    setFetchUpstream(next)
    try {
      localStorage.setItem('dsh.worktrees.fetchUpstream', String(next))
    } catch {}
  }

  const handleToggleAutoDelete = () => {
    if (autoDelete) {
      setTurnOffModalOpen(true)
    } else {
      setAutoDelete(true)
      try {
        localStorage.setItem('dsh.worktrees.autoDelete', 'true')
      } catch {}
    }
  }

  const handleConfirmTurnOff = () => {
    setAutoDelete(false)
    try {
      localStorage.setItem('dsh.worktrees.autoDelete', 'false')
    } catch {}
    setTurnOffModalOpen(false)
  }

  const handleChangeCount = (count: number) => {
    const val = Math.max(1, count)
    setAutoDeleteCount(val)
    try {
      localStorage.setItem('dsh.worktrees.autoDeleteCount', String(val))
    } catch {}
  }

  const handleToggleAskBeforeDelete = () => {
    const next = !askBeforeDelete
    setAskBeforeDelete(next)
    try {
      localStorage.setItem('dsh.worktrees.askBeforeDelete', String(next))
    } catch {}
  }

  const handleRefresh = () => {
    setRefreshing(true)
    setTimeout(() => { setRefreshing(false) }, 400)
  }

  const handleBrowseFolder = () => {
    // If electronic native directory pick is available, invoke it
    const electron = (window as unknown as { electron?: { ipcRenderer?: { invoke: (channel: string) => Promise<string | null> } } }).electron
    if (electron?.ipcRenderer) {
      electron.ipcRenderer.invoke('dsh:directory-pick').then((picked) => {
        if (picked) {
          handleRootChange(picked)
        }
      }).catch(() => {
        setSuggestionsOpen(true)
      })
    } else {
      setSuggestionsOpen(true)
    }
  }

  // Filter suggestion list based on current user search input
  const query = worktreeRoot.trim().toLowerCase()
  const filteredSuggestions = query
    ? SUGGESTED_WORKTREE_PATHS.filter(s => s.path.toLowerCase().includes(query))
    : SUGGESTED_WORKTREE_PATHS

  return (
    <div className={css.section}>
      <h1 className={css.pageTitle}>{t('worktrees.title')}</h1>

      {/* Creation and cleanup section */}
      <div className={css.sectionGroup}>
        <div className={css.groupHeader}>
          <span className={css.groupTitle}>{t('worktrees.creationAndCleanup')}</span>
        </div>

        <div className={css.card}>
          {/* Row 1: Worktree root */}
          <div className={css.cardRow}>
            <div className={css.cardMeta}>
              <span className={css.cardItemTitle}>{t('worktrees.rootTitle')}</span>
              <span className={css.cardItemDesc}>{t('worktrees.rootDesc')}</span>
            </div>

            <div ref={wrapperRef} className={css.inputWrapper}>
              <input
                type="text"
                className={css.inputField}
                value={worktreeRoot}
                onChange={e => handleRootChange(e.target.value)}
                onFocus={() => setSuggestionsOpen(true)}
                placeholder={DEFAULT_WORKTREE_ROOT}
                title={t('worktrees.searchPlaceholder')}
              />

              <button
                type="button"
                className={css.browseBtn}
                onClick={handleBrowseFolder}
                title={t('worktrees.browse')}
              >
                {t('worktrees.browse')}
              </button>

              {suggestionsOpen && (
                <div className={css.suggestionsDropdown}>
                  {filteredSuggestions.map(item => (
                    <button
                      key={item.path}
                      type="button"
                      className={`${css.suggestionItem} ${worktreeRoot === item.path ? css.suggestionItemActive : ''}`}
                      onClick={() => handleSelectSuggestion(item.path)}
                    >
                      <IconFolderCloseRegular size={14} className={css.suggestionIcon} />
                      <span className={css.suggestionText}>{item.path}</span>
                      <span className={css.suggestionTag}>{t(item.tagKey as never)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className={css.cardDivider} />

          {/* Row 2: Always fetch upstream */}
          <div className={css.cardRow}>
            <div className={css.cardMeta}>
              <span className={css.cardItemTitle}>{t('worktrees.fetchUpstream')}</span>
            </div>
            <Switch
              checked={fetchUpstream}
              onChange={handleToggleFetchUpstream}
              label={t('worktrees.fetchUpstream')}
            />
          </div>

          <div className={css.cardDivider} />

          {/* Row 3: Automatic worktree deletion */}
          <div className={css.cardRow}>
            <div className={css.cardMeta}>
              <span className={css.cardItemTitle}>{t('worktrees.autoDelete')}</span>
            </div>
            <div className={css.rowControls}>
              <input
                type="number"
                className={css.numberInput}
                value={autoDeleteCount}
                onChange={e => handleChangeCount(parseInt(e.target.value, 10) || 1)}
                min={1}
                max={999}
                disabled={!autoDelete}
              />
              <Switch
                checked={autoDelete}
                onChange={handleToggleAutoDelete}
                label={t('worktrees.autoDelete')}
              />
            </div>
          </div>

          <div className={css.cardDivider} />

          {/* Row 4: Ask before deleting worktrees */}
          <div className={css.cardRow}>
            <div className={css.cardMeta}>
              <span className={css.cardItemTitle}>{t('worktrees.askBeforeDelete')}</span>
            </div>
            <Switch
              checked={askBeforeDelete}
              onChange={handleToggleAskBeforeDelete}
              label={t('worktrees.askBeforeDelete')}
            />
          </div>
        </div>
      </div>

      {/* Managed worktrees section */}
      <div className={css.sectionGroup}>
        <div className={css.groupHeader}>
          <span className={css.groupTitle}>{t('worktrees.managedTitle')}</span>
          <button
            type="button"
            className={css.refreshIconBtn}
            onClick={handleRefresh}
            disabled={refreshing}
            title={t('storage.refresh')}
          >
            <IconRefreshOutlineRegular size={16} />
          </button>
        </div>

        <div className={css.emptyCard}>
          <span className={css.emptyText}>{t('worktrees.noWorktrees')}</span>
        </div>
      </div>

      {/* Turn off automatic deletion confirmation dialog */}
      {turnOffModalOpen && createPortal(
        <div className={css.modalMask} onClick={() => { setTurnOffModalOpen(false) }}>
          <div className={css.modalContent} onClick={e => e.stopPropagation()}>
            <h2 className={css.modalTitle}>{t('worktrees.confirmTurnOffTitle')}</h2>
            <p className={css.modalSubtitle}>{t('worktrees.confirmTurnOffDesc')}</p>

            <div className={css.modalFooter}>
              <button
                type="button"
                className={css.cancelBtn}
                onClick={() => { setTurnOffModalOpen(false) }}
              >
                {t('storage.cancel')}
              </button>
              <button
                type="button"
                className={css.turnOffBtn}
                onClick={handleConfirmTurnOff}
              >
                {t('worktrees.turnOff')}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}
