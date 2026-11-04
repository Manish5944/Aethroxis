/**
 * OmniSearchModal: Command palette and quick search pop-up system.
 * Provides unified search and quick navigation across Actions, Chats, Files, and Settings.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import clsx from 'clsx'
import {
  Modal,
  IconNewChatOutlineRegular,
  IconFolderCloseRegular,
  IconSettingsOutlineMedium,
  IconUserOutlineMedium,
  IconDataOutlineMedium,
  IconKeyboardOutlineMedium,
  IconArchiveOutlineMedium,
  IconPluginPinwheelOutlineMedium,
  IconChevronDownOutlineRegular,
  IconCloseOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { DirectoryListing } from '@deepseek-ai/dsh-host-directory-picker/types'
import css from './OmniSearchModal.module.css'

export type OmniTab = 'all' | 'actions' | 'chats' | 'files' | 'text'

export interface OmniSearchModalProps {
  readonly open: boolean
  readonly onClose: () => void
  readonly startSession?: (() => void) | undefined
  readonly openSession?: ((sessionId: SessionId) => void) | undefined
  readonly requestAddWorkspace?: (() => void) | undefined
  readonly openSettingsSection?: ((sectionId: string) => void) | undefined
  readonly listDirectory?: ((path?: string, signal?: AbortSignal) => Promise<DirectoryListing>) | undefined
  readonly sessions?: SessionListState | undefined
}

/** Speech bubble icon for chat conversations */
function IconChatBubble({ size = 16 }: { readonly size?: number }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.37 11.25C1.59 9.89 1.32 8.3 1.62 6.76C1.92 5.22 2.76 3.84 4.0 2.88C5.23 1.91 6.77 1.43 8.34 1.51C9.9 1.59 11.39 2.24 12.51 3.32C13.64 4.41 14.34 5.87 14.48 7.43C14.61 8.99 14.18 10.55 13.26 11.82C12.34 13.09 10.99 13.98 9.46 14.33C8.19 14.63 6.86 14.53 5.65 14.06C5.17 13.87 4.77 13.49 4.27 13.4C3.67 13.28 2.95 13.56 2.04 14.33L2.37 11.25Z" />
    </svg>
  )
}

/** Up arrow icon for directory tree navigation */
function IconArrowUp({ size = 16 }: { readonly size?: number }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 13V3M3 8l5-5 5 5" />
    </svg>
  )
}

/** Document file icon for regular files */

/** Worktrees branching icon matching settings navigation */
function IconWorktrees({ size = 18 }: { readonly size?: number | undefined }): ReactNode {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.5 9.2h3c1.5 0 3.2-1.2 6-4.7" />
      <path d="M7.5 4.5h4v4" />
      <path d="M8 10.5l3.5 3.5" />
      <path d="M11.5 10.5v3.5h-3.5" />
    </svg>
  )
}

function IconFileDocument({ size = 16 }: { readonly size?: number }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 2.5h5.5l3.5 3.5v7.5a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1z" />
      <path d="M9 2.5v3.5h3.5" />
      <line x1="6" y1="8.5" x2="10" y2="8.5" />
      <line x1="6" y1="11" x2="10" y2="11" />
    </svg>
  )
}

/** Compute parent folder path */
function getParentDirectory(currentPath: string): string | null {
  const isWindows = /^[A-Za-z]:[\\/]/.test(currentPath)
  if (isWindows) {
    const clean = currentPath.replace(/\/+$/, '').replace(/\\+$/, '')
    const lastSlash = Math.max(clean.lastIndexOf('/'), clean.lastIndexOf('\\'))
    if (lastSlash <= 2) {
      if (clean.length > 3) {
        return clean.substring(0, 3)
      }
      return null
    }
    return clean.substring(0, lastSlash)
  }
  const clean = currentPath.replace(/\/+$/, '')
  const lastSlash = clean.lastIndexOf('/')
  if (lastSlash <= 0) return lastSlash === 0 ? '/' : null
  return clean.substring(0, lastSlash)
}

interface DesktopDirectoryPickerBridge {
  readonly pick?: () => Promise<string | null>
  readonly list?: (path?: string) => Promise<{
    readonly path?: string
    readonly entries?: readonly { readonly name: string; readonly isDir: boolean; readonly path: string; readonly hidden?: boolean }[]
  }>
  readonly home?: () => Promise<string>
}

function getDesktopPicker(): DesktopDirectoryPickerBridge | undefined {
  const globalAny = globalThis as unknown as { __DSH_DIRECTORY_PICKER__?: DesktopDirectoryPickerBridge }
  return globalAny.__DSH_DIRECTORY_PICKER__
}

export function OmniSearchModal({
  open,
  onClose,
  startSession,
  openSession,
  requestAddWorkspace,
  openSettingsSection,
  listDirectory,
  sessions,
}: OmniSearchModalProps): ReactNode {
  const [activeTab, setActiveTab] = useState<OmniTab>('actions')
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)

  // Files & Text tabs shared state
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null)
  const [folderFiles, setFolderFiles] = useState<readonly { name: string; isDir: boolean; path: string }[]>([])
  const [showFolderDropdown, setShowFolderDropdown] = useState(false)
  const [folderModalOpen, setFolderModalOpen] = useState(false)

  // Folder picker dialog state
  const [pickerPath, setPickerPath] = useState('C:\\Users\\MANISH')
  const [pickerFolders, setPickerFolders] = useState<readonly string[]>([])
  const [selectedPickerFolder, setSelectedPickerFolder] = useState<string | null>(null)
  const [pickerLoading, setPickerLoading] = useState(false)

  const inputRef = useRef<HTMLInputElement | null>(null)
  const dropdownRef = useRef<HTMLDivElement | null>(null)

  // Reset state on open
  useEffect(() => {
    if (open) {
      setQuery('')
      setSelectedIndex(0)
      setShowFolderDropdown(false)
      window.setTimeout(() => {
        inputRef.current?.focus()
      }, 50)
    }
  }, [open])

  // Close dropdown on click outside
  useEffect(() => {
    if (!showFolderDropdown) return
    const handleClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowFolderDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => { document.removeEventListener('mousedown', handleClick) }
  }, [showFolderDropdown])

  // Load real directories in the folder picker dialog
  const loadPickerPath = async (targetPath: string) => {
    setPickerPath(targetPath)
    setSelectedPickerFolder(null)
    setPickerLoading(true)

    try {
      const desktopPicker = getDesktopPicker()
      if (desktopPicker?.list) {
        const res = await desktopPicker.list(targetPath)
        const dirs = (res.entries || [])
          .filter(e => e.isDir && !e.hidden)
          .map(e => e.name)
        setPickerFolders(dirs)
        if (res.path) setPickerPath(res.path)
        return
      }

      if (listDirectory) {
        const listing = await listDirectory(targetPath)
        const dirs = listing.entries
          .filter(e => !e.hidden)
          .map(e => e.name)
        setPickerFolders(dirs)
        if (listing.path) setPickerPath(listing.path)
        return
      }
      setPickerFolders([])
    } catch {
      setPickerFolders([])
    } finally {
      setPickerLoading(false)
    }
  }

  // Load files for a chosen folder
  const loadFolderFiles = async (chosenFolder: string) => {
    try {
      const desktopPicker = getDesktopPicker()
      if (desktopPicker?.list) {
        const res = await desktopPicker.list(chosenFolder)
        setFolderFiles((res.entries || []).map(e => ({ name: e.name, isDir: e.isDir, path: e.path })))
        return
      }

      if (listDirectory) {
        const listing = await listDirectory(chosenFolder)
        setFolderFiles(listing.entries.map(e => ({ name: e.name, isDir: true, path: e.path })))
        return
      }
      setFolderFiles([])
    } catch {
      setFolderFiles([])
    }
  }

  // Open folder picker dialog and discover real initial folder
  const handleOpenFolderModal = async () => {
    setShowFolderDropdown(false)
    setFolderModalOpen(true)
    let initial = selectedFolder
    if (!initial) {
      const desktopPicker = getDesktopPicker()
      if (desktopPicker?.home) {
        try {
          initial = await desktopPicker.home()
        } catch {
          /* fallback */
        }
      }
    }
    if (!initial) initial = 'C:\\Users\\MANISH'
    void loadPickerPath(initial)
  }

  // Pick folder using native OS dialog if preferred
  const handlePickNativeFolder = async () => {
    setShowFolderDropdown(false)
    const desktopPicker = getDesktopPicker()
    if (desktopPicker?.pick) {
      const picked = await desktopPicker.pick()
      if (picked) {
        setSelectedFolder(picked)
        void loadFolderFiles(picked)
      }
    } else {
      void handleOpenFolderModal()
    }
  }

  // Up arrow click in folder picker dialog
  const handleUpDirectory = () => {
    const parent = getParentDirectory(pickerPath)
    if (parent) {
      void loadPickerPath(parent)
    }
  }

  // Navigate deeper into clicked folder
  const handleDoubleClickFolder = (folderName: string) => {
    const sep = pickerPath.includes('/') ? '/' : '\\'
    const cleanPath = pickerPath.endsWith(sep) ? pickerPath : `${pickerPath}${sep}`
    const newPath = `${cleanPath}${folderName}`
    void loadPickerPath(newPath)
  }

  // Confirm folder selection
  const handleConfirmFolder = () => {
    let chosen = pickerPath
    if (selectedPickerFolder) {
      const sep = pickerPath.includes('/') ? '/' : '\\'
      const cleanPath = pickerPath.endsWith(sep) ? pickerPath : `${pickerPath}${sep}`
      chosen = `${cleanPath}${selectedPickerFolder}`
    }
    setSelectedFolder(chosen)
    setFolderModalOpen(false)
    void loadFolderFiles(chosen)
  }

  // Directly select current folder path
  const handleSelectCurrentFolder = () => {
    setSelectedFolder(pickerPath)
    setFolderModalOpen(false)
    void loadFolderFiles(pickerPath)
  }

  // Quick actions definition
  const quickActions = useMemo(() => [
    {
      id: 'new-chat',
      label: 'New chat',
      shortcut: 'Ctrl+N',
      icon: <IconNewChatOutlineRegular size={18} />,
      run: () => {
        onClose()
        startSession?.()
      },
    },
    {
      id: 'open-folder',
      label: 'Open folder',
      shortcut: 'Ctrl+O',
      icon: <IconFolderCloseRegular size={18} />,
      run: () => {
        onClose()
        requestAddWorkspace?.()
      },
    },
  ], [onClose, startSession, requestAddWorkspace])

  // Settings items definition
  const settingsItems = useMemo(() => [
    {
      id: 'general',
      label: 'General',
      icon: <IconSettingsOutlineMedium size={18} />,
      run: () => {
        onClose()
        openSettingsSection?.('general')
      },
    },
    {
      id: 'account',
      label: 'Account',
      icon: <IconUserOutlineMedium size={18} />,
      run: () => {
        onClose()
        openSettingsSection?.('account')
      },
    },
    {
      id: 'models',
      label: 'Models',
      icon: <IconDataOutlineMedium size={18} />,
      run: () => {
        onClose()
        openSettingsSection?.('models')
      },
    },
    {
      id: 'shortcuts',
      label: 'Keyboard shortcuts',
      icon: <IconKeyboardOutlineMedium size={18} />,
      run: () => {
        onClose()
        openSettingsSection?.('shortcuts')
      },
    },
    {
      id: 'archived-sessions',
      label: 'Archived chats',
      icon: <IconArchiveOutlineMedium size={18} />,
      run: () => {
        onClose()
        openSettingsSection?.('archived-sessions')
      },
    },
    {
      id: 'plugin-manager',
      label: 'Plugins',
      icon: <IconPluginPinwheelOutlineMedium size={18} />,
      run: () => {
        onClose()
        openSettingsSection?.('plugin-manager')
      },
    },
    {
      id: 'storage',
      label: 'Storage',
      icon: <IconFolderCloseRegular size={18} />,
      run: () => {
        onClose()
        openSettingsSection?.('storage')
      },
    },
    {
      id: 'worktrees',
      label: 'Worktrees',
      icon: <IconWorktrees size={18} />,
      run: () => {
        onClose()
        openSettingsSection?.('worktrees')
      },
    },
  ], [onClose, openSettingsSection])

  // Chat items derived from sessions
  const chatItems = useMemo(() => {
    if (!sessions?.byId) return []
    return Object.values(sessions.byId)
      .filter(s => !s.blank)
      .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
      .map(s => ({
        id: s.id,
        label: s.displayTitle || s.title || 'Untitled chat',
        meta: s.id.length > 18 ? `${s.id.slice(0, 16)}...` : s.id,
        icon: <IconChatBubble size={16} />,
        run: () => {
          onClose()
          openSession?.(s.id)
        },
      }))
  }, [sessions, onClose, openSession])

  // Filtered lists based on search query
  const q = query.trim().toLowerCase()

  const filteredQuickActions = useMemo(() => {
    if (!q) return quickActions
    return quickActions.filter(a => a.label.toLowerCase().includes(q))
  }, [quickActions, q])

  const filteredSettings = useMemo(() => {
    if (!q) return settingsItems
    return settingsItems.filter(s => s.label.toLowerCase().includes(q))
  }, [settingsItems, q])

  const filteredChats = useMemo(() => {
    if (!q) return chatItems
    return chatItems.filter(c => c.label.toLowerCase().includes(q) || c.id.toLowerCase().includes(q))
  }, [chatItems, q])

  const filteredFiles = useMemo(() => {
    if (!q) return folderFiles
    return folderFiles.filter(f => f.name.toLowerCase().includes(q))
  }, [folderFiles, q])

  // Total selectable items in current view for keyboard traversal
  const currentSelectableCount = useMemo(() => {
    if (activeTab === 'actions') return filteredQuickActions.length + filteredSettings.length
    if (activeTab === 'chats') return filteredChats.length
    if (activeTab === 'files' || activeTab === 'text') return filteredFiles.length
    // all
    return filteredQuickActions.length + filteredSettings.length + filteredChats.length
  }, [activeTab, filteredQuickActions, filteredSettings, filteredChats, filteredFiles])

  // Handle keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (folderModalOpen) {
        setFolderModalOpen(false)
      } else {
        onClose()
      }
      return
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (currentSelectableCount > 0) {
        setSelectedIndex(prev => (prev + 1) % currentSelectableCount)
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (currentSelectableCount > 0) {
        setSelectedIndex(prev => (prev - 1 + currentSelectableCount) % currentSelectableCount)
      }
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (activeTab === 'files' || activeTab === 'text') {
        const file = filteredFiles[selectedIndex]
        if (file) {
          if (file.isDir) {
            setSelectedFolder(file.path)
            void loadFolderFiles(file.path)
          } else {
            onClose()
          }
        }
        return
      }
      let cursor = 0
      if (activeTab === 'actions' || activeTab === 'all') {
        for (const action of filteredQuickActions) {
          if (cursor === selectedIndex) { action.run(); return }
          cursor++
        }
        for (const setting of filteredSettings) {
          if (cursor === selectedIndex) { setting.run(); return }
          cursor++
        }
      }
      if (activeTab === 'chats' || activeTab === 'all') {
        for (const chat of filteredChats) {
          if (cursor === selectedIndex) { chat.run(); return }
          cursor++
        }
      }
    }
  }

  if (!open) return null

  // Dynamic input placeholder
  const inputPlaceholder = {
    all: 'Search actions, chats...',
    actions: 'Search actions',
    chats: 'Search chats',
    files: 'Search files',
    text: 'Search text',
  }[activeTab]

  return (
    <Modal
      headless
      open={open}
      onClose={folderModalOpen ? () => { setFolderModalOpen(false) } : onClose}
      title="Quick search and actions"
      className={clsx(css.omniCard)}
      backdropBlur={true}
      onKeyDownCapture={handleKeyDown}
    >
      {/* Top Search Input */}
      <div className={css.omniHeader}>
        <input
          ref={inputRef}
          className={css.omniInput}
          type="text"
          placeholder={inputPlaceholder}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setSelectedIndex(0)
          }}
        />
      </div>

      {/* Content Body */}
      <div className={css.omniBody}>
        {/* Actions Tab or All Tab */}
        {(activeTab === 'actions' || activeTab === 'all') && (
          <>
            {filteredQuickActions.length > 0 && (
              <>
                <div className={css.sectionHeader}>Quick actions</div>
                {filteredQuickActions.map((action, idx) => {
                  const isSelected = selectedIndex === idx
                  return (
                    <button
                      key={action.id}
                      type="button"
                      className={clsx(css.actionRow, isSelected && css.selected)}
                      onClick={action.run}
                      onMouseEnter={() => { setSelectedIndex(idx) }}
                    >
                      <span className={css.rowIcon}>{action.icon}</span>
                      <span className={css.rowLabel}>{action.label}</span>
                      {action.shortcut && <span className={css.rowShortcut}>{action.shortcut}</span>}
                    </button>
                  )
                })}
              </>
            )}

            {filteredSettings.length > 0 && (
              <>
                <div className={css.sectionHeader}>Settings</div>
                {filteredSettings.map((setting, idx) => {
                  const itemIndex = filteredQuickActions.length + idx
                  const isSelected = selectedIndex === itemIndex
                  return (
                    <button
                      key={setting.id}
                      type="button"
                      className={clsx(css.actionRow, isSelected && css.selected)}
                      onClick={setting.run}
                      onMouseEnter={() => { setSelectedIndex(itemIndex) }}
                    >
                      <span className={css.rowIcon}>{setting.icon}</span>
                      <span className={css.rowLabel}>{setting.label}</span>
                    </button>
                  )
                })}
              </>
            )}
          </>
        )}

        {/* Chats Tab or All Tab */}
        {(activeTab === 'chats' || activeTab === 'all') && (
          <>
            {(activeTab === 'chats' || activeTab === 'all') && filteredChats.length > 0 && (
              <div className={css.sectionHeader}>Chats</div>
            )}
            {filteredChats.map((chat, idx) => {
              const itemIndex = (activeTab === 'chats' ? 0 : filteredQuickActions.length + filteredSettings.length) + idx
              const isSelected = selectedIndex === itemIndex
              return (
                <button
                  key={chat.id}
                  type="button"
                  className={clsx(css.actionRow, isSelected && css.selected)}
                  onClick={chat.run}
                  onMouseEnter={() => { setSelectedIndex(itemIndex) }}
                >
                  <span className={css.rowIcon}>{chat.icon}</span>
                  <span className={css.rowLabel}>{chat.label}</span>
                  {chat.meta && <span className={css.rowShortcut}>{chat.meta}</span>}
                </button>
              )
            })}
            {activeTab === 'chats' && filteredChats.length === 0 && (
              <div className={css.emptyState}>No chats found</div>
            )}
          </>
        )}

        {/* Files Tab & Text Tab (Operate identically with folder picker and real files) */}
        {(activeTab === 'files' || activeTab === 'text') && (
          <>
            {selectedFolder === null ? (
              <div className={css.emptyState}>
                {activeTab === 'files' ? 'Choose a folder to search files' : 'Choose a folder to search text'}
              </div>
            ) : (
              <>
                <div className={css.sectionHeader}>Folder: {selectedFolder}</div>
                {filteredFiles.map((file, idx) => (
                  <button
                    key={file.path || file.name}
                    type="button"
                    className={clsx(css.actionRow, selectedIndex === idx && css.selected)}
                    onClick={() => {
                      if (file.isDir) {
                        setSelectedFolder(file.path)
                        void loadFolderFiles(file.path)
                      } else {
                        onClose()
                      }
                    }}
                    onMouseEnter={() => { setSelectedIndex(idx) }}
                  >
                    <span className={css.rowIcon}>
                      {file.isDir ? <IconFolderCloseRegular size={16} /> : <IconFileDocument size={16} />}
                    </span>
                    <span className={css.rowLabel}>{file.name}</span>
                    <span className={css.rowShortcut}>{file.isDir ? 'Folder' : ''}</span>
                  </button>
                ))}
                {filteredFiles.length === 0 && (
                  <div className={css.emptyState}>No items found in this folder</div>
                )}
              </>
            )}
          </>
        )}
      </div>

      {/* Footer with Tab Pills & Choose folder */}
      <div className={css.omniFooter}>
        <div className={css.tabsList}>
          {(['all', 'actions', 'chats', 'files', 'text'] as const).map(tab => (
            <button
              key={tab}
              type="button"
              className={clsx(css.tabPill, activeTab === tab && css.tabPillActive)}
              onClick={() => {
                setActiveTab(tab)
                setSelectedIndex(0)
                inputRef.current?.focus()
              }}
            >
              {tab === 'all' && 'All'}
              {tab === 'actions' && 'Actions'}
              {tab === 'chats' && 'Chats'}
              {tab === 'files' && 'Files'}
              {tab === 'text' && 'Text'}
            </button>
          ))}
        </div>

        {/* Files & Text tabs: Dropdown button */}
        {(activeTab === 'files' || activeTab === 'text') && (
          <div style={{ position: 'relative' }} ref={dropdownRef}>
            <button
              type="button"
              className={css.chooseFolderTrigger}
              onClick={() => { setShowFolderDropdown(prev => !prev) }}
            >
              <span>{selectedFolder ? selectedFolder.split(/[/|\\]/).pop() || 'Choose folder...' : 'Choose folder...'}</span>
              <IconChevronDownOutlineRegular size={12} />
            </button>

            {showFolderDropdown && (
              <div className={css.chooseFolderDropdown}>
                <button
                  type="button"
                  className={css.dropdownItem}
                  onClick={() => { void handleOpenFolderModal() }}
                >
                  <IconFolderCloseRegular size={14} />
                  <span>Choose folder...</span>
                </button>
                <button
                  type="button"
                  className={css.dropdownItem}
                  onClick={() => { void handlePickNativeFolder() }}
                >
                  <IconFolderCloseRegular size={14} />
                  <span>Browse system folder...</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Choose Search Folder Modal Dialog */}
      {folderModalOpen && (
        <div
          className={css.folderPickerMask}
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setFolderModalOpen(false)
          }}
        >
          <div className={css.folderPickerCard} role="dialog" aria-modal="true" aria-label="Choose search folder">
            <div className={css.folderPickerHeader}>
              <h2 className={css.folderPickerTitle}>Choose search folder</h2>
              <button
                type="button"
                className={css.folderPickerClose}
                aria-label="Close"
                onClick={() => { setFolderModalOpen(false) }}
              >
                <IconCloseOutlineRegular size={16} />
              </button>
            </div>

            {/* Path navigation row */}
            <div className={css.pathRow}>
              <button
                type="button"
                className={css.upButton}
                aria-label="Up to parent folder"
                disabled={!getParentDirectory(pickerPath)}
                onClick={handleUpDirectory}
              >
                <IconArrowUp size={16} />
              </button>
              <input
                className={css.pathInput}
                type="text"
                value={pickerPath}
                onChange={(e) => { setPickerPath(e.target.value) }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    void loadPickerPath(pickerPath)
                  }
                }}
              />
            </div>

            <div className={css.folderSubhead}>
              <button
                type="button"
                className={css.folderSubheadAction}
                onClick={handleSelectCurrentFolder}
                title="Select this current folder directly"
              >
                Select current folder
              </button>
            </div>

            {/* Folder list box */}
            <div className={css.folderListBox}>
              {pickerLoading ? (
                <div className={css.emptyState} style={{ padding: '20px' }}>Loading folders...</div>
              ) : pickerFolders.length === 0 ? (
                <div className={css.emptyState} style={{ padding: '20px' }}>No subfolders found</div>
              ) : (
                pickerFolders.map((folder) => {
                  const isSelected = selectedPickerFolder === folder
                  return (
                    <button
                      key={folder}
                      type="button"
                      className={clsx(css.folderItem, isSelected && css.folderItemSelected)}
                      onClick={() => { setSelectedPickerFolder(folder) }}
                      onDoubleClick={() => { handleDoubleClickFolder(folder) }}
                    >
                      <span className={css.folderItemIcon}>
                        <IconFolderCloseRegular size={16} />
                      </span>
                      <span className={css.folderItemName}>{folder}</span>
                    </button>
                  )
                })
              )}
            </div>

            {/* Modal action buttons */}
            <div className={css.folderPickerFooter}>
              <button
                type="button"
                className={css.cancelButton}
                onClick={() => { setFolderModalOpen(false) }}
              >
                Cancel
              </button>
              <button
                type="button"
                className={css.chooseButton}
                onClick={handleConfirmFolder}
              >
                Choose
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}
