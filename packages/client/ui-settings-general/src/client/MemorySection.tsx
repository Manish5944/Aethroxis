/**
 * Personalization & Memory settings section: configure Aethroxis memories,
 * tool-assisted chat learning, delete stored memories, and edit machine-level
 * AGENTS.md custom instructions on the host.
 */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  IconCheckOutlineRegular,
  IconChevronDownOutlineRegular,
  IconChevronRightOutlineRegular,
  IconPlusOutlineRegular,
  IconTrashOutlineRegular,
  Switch,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { SettingsRootComponentProps } from './shell-contract.ts'
import css from './MemorySection.module.css'

export type MemorySectionProps = {
  readonly t: SettingsRootComponentProps['t']
}

/** Crisp laptop outline icon for host selector */
function IconLaptop({ size = 16, className }: { readonly size?: number | undefined; readonly className?: string | undefined }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.3}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="2.5" y="3.5" width="11" height="7.5" rx="1" />
      <path d="M1 12.5h14" />
    </svg>
  )
}

/** Arrow pointing left for Back navigation */
function IconArrowLeft({ size = 16, className }: { readonly size?: number | undefined; readonly className?: string | undefined }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M13 8H3M7 4L3 8l4 4" />
    </svg>
  )
}

interface DesktopInstructionsBridge {
  read?: () => Promise<string>
  write?: (content: string) => Promise<{ success: boolean; path: string; error?: string }>
  deleteMemories?: (deletedList?: readonly string[]) => Promise<boolean>
  readMemories?: () => Promise<string[] | null>
  writeMemories?: (memories: readonly string[]) => Promise<boolean>
  readMemoriesTrash?: () => Promise<string[] | null>
}

declare global {
  interface Window {
    __DSH_INSTRUCTIONS__?: DesktopInstructionsBridge | undefined
  }
}

const DEFAULT_MEMORIES = [
  'User preferred coding stack: TypeScript, React, Vite, Node.js with strict type checking',
  'Primary workspace path: G:\\Aethroxis',
  'Operating system environment: Windows 11 with PowerShell shell execution',
  'Communication preference: direct, clear explanations in Hindi with clickable markdown links',
]

export function MemorySection({ t }: MemorySectionProps) {
  const [viewMode, setViewMode] = useState<'main' | 'instructions'>('main')
  const [hostDropdownOpen, setHostDropdownOpen] = useState(false)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [savedSuccessfully, setSavedSuccessfully] = useState(false)

  // Toggle settings backed by localStorage
  const [enableMemories, setEnableMemories] = useState(() => {
    try {
      const saved = localStorage.getItem('dsh_aethroxis_memories_enabled')
      return saved === null ? true : saved === 'true'
    } catch {
      return true
    }
  })

  const [allowToolMemories, setAllowToolMemories] = useState(() => {
    try {
      const saved = localStorage.getItem('dsh_aethroxis_tool_memories_enabled')
      return saved === null ? true : saved === 'true'
    } catch {
      return true
    }
  })

  const [autoCompaction, setAutoCompaction] = useState(() => {
    try {
      const saved = localStorage.getItem('dsh_aethroxis_autocompaction')
      return saved === null ? true : saved === 'true'
    } catch {
      return true
    }
  })

  // Stored memories list
  const [memoriesList, setMemoriesList] = useState<readonly string[]>(() => {
    try {
      const saved = localStorage.getItem('dsh_aethroxis_memories')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) return parsed as string[]
      }
      return DEFAULT_MEMORIES
    } catch {
      return DEFAULT_MEMORIES
    }
  })

  // Deleted memories trash / recovery buffer
  const [deletedTrash, setDeletedTrash] = useState<readonly string[]>(() => {
    try {
      const saved = localStorage.getItem('dsh_aethroxis_memories_trash')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) return parsed as string[]
      }
      return []
    } catch {
      return []
    }
  })

  const [newMemoryInput, setNewMemoryInput] = useState('')

  // Custom instructions text
  const [instructions, setInstructions] = useState('')
  const [instructionsDraft, setInstructionsDraft] = useState('')
  const [savingInstructions, setSavingInstructions] = useState(false)

  const hostDropdownRef = useRef<HTMLDivElement>(null)

  // Load instructions and memories from disk / backend bridge on mount
  useEffect(() => {
    let cancelled = false
    async function loadData() {
      // 1. Instructions from AGENTS.md
      if (window.__DSH_INSTRUCTIONS__?.read) {
        try {
          const content = await window.__DSH_INSTRUCTIONS__.read()
          if (!cancelled && content) {
            setInstructions(content)
            setInstructionsDraft(content)
          }
        } catch {}
      } else {
        try {
          const local = localStorage.getItem('dsh_aethroxis_instructions')
          if (!cancelled && local) {
            setInstructions(local)
            setInstructionsDraft(local)
          }
        } catch {}
      }

      // 2. Memories from disk
      let loadedFromDisk = false
      if (window.__DSH_INSTRUCTIONS__?.readMemories) {
        try {
          const diskMems = await window.__DSH_INSTRUCTIONS__.readMemories()
          if (!cancelled && Array.isArray(diskMems)) {
            setMemoriesList(diskMems)
            localStorage.setItem('dsh_aethroxis_memories', JSON.stringify(diskMems))
            localStorage.setItem('dsh_aethroxis_memories_initialized', 'true')
            loadedFromDisk = true
          }
        } catch {}
      }

      // 2b. Trash / Deleted memories from disk
      if (window.__DSH_INSTRUCTIONS__?.readMemoriesTrash) {
        try {
          const diskTrash = await window.__DSH_INSTRUCTIONS__.readMemoriesTrash()
          if (!cancelled && Array.isArray(diskTrash) && diskTrash.length > 0) {
            setDeletedTrash(diskTrash)
            localStorage.setItem('dsh_aethroxis_memories_trash', JSON.stringify(diskTrash))
          }
        } catch {}
      }

      // 3. Fallback to localStorage if not loaded from disk
      if (!loadedFromDisk) {
        try {
          const saved = localStorage.getItem('dsh_aethroxis_memories')
          if (saved !== null) {
            const parsed = JSON.parse(saved)
            if (Array.isArray(parsed)) {
              if (!cancelled) setMemoriesList(parsed)
              return
            }
          }
        } catch {}
      }

      // 4. Default seed only on fresh, uninitialized start
      if (!cancelled && !loadedFromDisk && localStorage.getItem('dsh_aethroxis_memories_initialized') !== 'true') {
        setMemoriesList(DEFAULT_MEMORIES)
        try {
          localStorage.setItem('dsh_aethroxis_memories', JSON.stringify(DEFAULT_MEMORIES))
          localStorage.setItem('dsh_aethroxis_memories_initialized', 'true')
        } catch {}
        if (window.__DSH_INSTRUCTIONS__?.writeMemories) {
          void window.__DSH_INSTRUCTIONS__.writeMemories(DEFAULT_MEMORIES)
        }
      }
    }
    void loadData()
    return () => { cancelled = true }
  }, [])

  // Close host dropdown when clicking outside
  useEffect(() => {
    function handlePointerDown(e: PointerEvent) {
      if (hostDropdownRef.current && !hostDropdownRef.current.contains(e.target as Node)) {
        setHostDropdownOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    return () => { document.removeEventListener('pointerdown', handlePointerDown) }
  }, [])

  const handleToggleEnableMemories = (checked: boolean) => {
    setEnableMemories(checked)
    try {
      localStorage.setItem('dsh_aethroxis_memories_enabled', String(checked))
    } catch {}
  }

  const handleToggleToolMemories = (checked: boolean) => {
    setAllowToolMemories(checked)
    try {
      localStorage.setItem('dsh_aethroxis_tool_memories_enabled', String(checked))
    } catch {}
  }

  const handleToggleAutoCompaction = (checked: boolean) => {
    setAutoCompaction(checked)
    try {
      localStorage.setItem('dsh_aethroxis_autocompaction', String(checked))
    } catch {}
  }

  const handleDeleteAllMemories = async () => {
    if (memoriesList.length > 0) {
      setDeletedTrash(memoriesList)
      try {
        localStorage.setItem('dsh_aethroxis_memories_trash', JSON.stringify(memoriesList))
      } catch {}
    }
    setMemoriesList([])
    try {
      localStorage.setItem('dsh_aethroxis_memories', JSON.stringify([]))
      localStorage.setItem('dsh_aethroxis_memories_initialized', 'true')
    } catch {}
    if (window.__DSH_INSTRUCTIONS__?.deleteMemories) {
      try {
        await window.__DSH_INSTRUCTIONS__.deleteMemories(memoriesList)
      } catch {}
    }
    setDeleteConfirmOpen(false)
  }

  const handleRestoreDeleted = async () => {
    if (deletedTrash.length === 0) return
    const restored = [...deletedTrash]
    setMemoriesList(restored)
    try {
      localStorage.setItem('dsh_aethroxis_memories', JSON.stringify(restored))
      localStorage.setItem('dsh_aethroxis_memories_initialized', 'true')
    } catch {}
    if (window.__DSH_INSTRUCTIONS__?.writeMemories) {
      try {
        await window.__DSH_INSTRUCTIONS__.writeMemories(restored)
      } catch {}
    }
  }

  const handleRestoreDefaults = async () => {
    setMemoriesList(DEFAULT_MEMORIES)
    try {
      localStorage.setItem('dsh_aethroxis_memories', JSON.stringify(DEFAULT_MEMORIES))
      localStorage.setItem('dsh_aethroxis_memories_initialized', 'true')
    } catch {}
    if (window.__DSH_INSTRUCTIONS__?.writeMemories) {
      try {
        await window.__DSH_INSTRUCTIONS__.writeMemories(DEFAULT_MEMORIES)
      } catch {}
    }
  }

  const handleDeleteSingleMemory = async (index: number) => {
    const itemToDelete = memoriesList[index]
    const next = memoriesList.filter((_, i) => i !== index)
    setMemoriesList(next)
    if (itemToDelete) {
      setDeletedTrash((prev) => {
        const updated = [itemToDelete, ...prev.filter(x => x !== itemToDelete)]
        try {
          localStorage.setItem('dsh_aethroxis_memories_trash', JSON.stringify(updated))
        } catch {}
        return updated
      })
    }
    try {
      localStorage.setItem('dsh_aethroxis_memories', JSON.stringify(next))
      localStorage.setItem('dsh_aethroxis_memories_initialized', 'true')
    } catch {}
    if (window.__DSH_INSTRUCTIONS__?.writeMemories) {
      try {
        await window.__DSH_INSTRUCTIONS__.writeMemories(next)
      } catch {}
    }
  }

  const handleAddMemory = async () => {
    const text = newMemoryInput.trim()
    if (!text) return
    const next = [...memoriesList, text]
    setMemoriesList(next)
    try {
      localStorage.setItem('dsh_aethroxis_memories', JSON.stringify(next))
      localStorage.setItem('dsh_aethroxis_memories_initialized', 'true')
    } catch {}
    if (window.__DSH_INSTRUCTIONS__?.writeMemories) {
      try {
        await window.__DSH_INSTRUCTIONS__.writeMemories(next)
      } catch {}
    }
    setNewMemoryInput('')
  }

  const handleSaveInstructions = async () => {
    setSavingInstructions(true)
    try {
      localStorage.setItem('dsh_aethroxis_instructions', instructionsDraft)
    } catch {}
    if (window.__DSH_INSTRUCTIONS__?.write) {
      try {
        await window.__DSH_INSTRUCTIONS__.write(instructionsDraft)
      } catch {}
    }
    setInstructions(instructionsDraft)
    setSavingInstructions(false)
    setSavedSuccessfully(true)
    setTimeout(() => { setSavedSuccessfully(false) }, 2000)
  }

  // If in custom instructions editing sub-view (Image 3)
  if (viewMode === 'instructions') {
    return (
      <div className={css.editorContainer}>
        <div className={css.editorTopBar}>
          <button
            type="button"
            className={css.backBtn}
            onClick={() => { setViewMode('main') }}
            aria-label={t('memory.back')}
          >
            <IconArrowLeft size={16} />
            <span>{t('memory.back')}</span>
          </button>
          <div className={css.editorTopActions}>
            <button
              type="button"
              className={css.cancelBtn}
              onClick={() => {
                setInstructionsDraft(instructions)
                setViewMode('main')
              }}
            >
              {t('memory.cancel')}
            </button>
            <button
              type="button"
              className={css.saveBtn}
              onClick={handleSaveInstructions}
              disabled={savingInstructions}
            >
              {savingInstructions ? t('memory.saving') : savedSuccessfully ? t('memory.saved') : t('memory.save')}
            </button>
          </div>
        </div>

        <div className={css.editorHeader}>
          <h1 className={css.editorTitle}>{t('memory.aethroxisInstructionsTitle')}</h1>
          <p className={css.editorDesc}>{t('memory.aethroxisInstructionsDesc')}</p>
        </div>

        <textarea
          className={css.instructionsTextarea}
          value={instructionsDraft}
          onChange={e => setInstructionsDraft(e.target.value)}
          placeholder={t('memory.placeholder')}
          autoFocus
        />
      </div>
    )
  }

  // Main Personalization & Memory view (Image 2)
  return (
    <div className={css.section}>
      <h1 className={css.pageTitle}>{t('memory.title')}</h1>

      {/* Group 1: Aethroxis memory */}
      <div className={css.sectionGroup}>
        <div className={css.groupHeader}>
          <div>
            <div className={css.groupTitle}>{t('memory.sectionTitle')}</div>
            <div className={css.groupDesc}>{t('memory.sectionDesc')}</div>
          </div>

          {/* Host selector dropdown (Image 4) */}
          <div className={css.hostDropdownWrapper} ref={hostDropdownRef}>
            <button
              type="button"
              className={css.hostDropdownBtn}
              onClick={() => setHostDropdownOpen(prev => !prev)}
              aria-haspopup="true"
              aria-expanded={hostDropdownOpen}
            >
              <IconLaptop size={15} />
              <span>{t('memory.local')}</span>
              <IconChevronDownOutlineRegular size={14} />
            </button>

            {hostDropdownOpen && (
              <div className={css.hostPopover} role="menu">
                <div className={css.hostPopoverHeader}>{t('memory.host')}</div>
                <button
                  type="button"
                  className={css.hostPopoverItem}
                  onClick={() => setHostDropdownOpen(false)}
                >
                  <div className={css.hostItemLeft}>
                    <IconLaptop size={15} />
                    <span>{t('memory.local')}</span>
                  </div>
                  <IconCheckOutlineRegular size={14} />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Card 1: Memory Controls */}
        <div className={css.card}>
          {/* Row 1: Enable memories */}
          <div className={css.cardRow}>
            <div className={css.cardMeta}>
              <span className={css.cardItemTitle}>{t('memory.enableTitle')}</span>
              <span className={css.cardItemDesc}>{t('memory.enableDesc')}</span>
            </div>
            <Switch
              checked={enableMemories}
              onChange={handleToggleEnableMemories}
              label={t('memory.enableTitle')}
            />
          </div>

          <div className={css.cardDivider} />

          {/* Row 2: Allow memories from tool-assisted chats */}
          <div className={css.cardRow}>
            <div className={css.cardMeta}>
              <span className={css.cardItemTitle}>{t('memory.toolAssistedTitle')}</span>
              <span className={css.cardItemDesc}>{t('memory.toolAssistedDesc')}</span>
            </div>
            <Switch
              checked={allowToolMemories}
              onChange={handleToggleToolMemories}
              label={t('memory.toolAssistedTitle')}
            />
          </div>

          <div className={css.cardDivider} />

          {/* Row 3: Delete memories */}
          <div className={css.cardRow}>
            <div className={css.cardMeta}>
              <span className={css.cardItemTitle}>{t('memory.deleteTitle')}</span>
              <span className={css.cardItemDesc}>
                {memoriesList.length > 0
                  ? `${memoriesList.length} memories saved for Local`
                  : '0 memories saved for Local'}
              </span>
            </div>
            <button
              type="button"
              className={css.deleteBtn}
              onClick={() => setDeleteConfirmOpen(true)}
              disabled={memoriesList.length === 0}
              style={{ opacity: memoriesList.length === 0 ? 0.5 : 1, cursor: memoriesList.length === 0 ? 'not-allowed' : 'pointer' }}
            >
              {t('memory.deleteBtn')}
            </button>
          </div>
        </div>
      </div>

      {/* Group 2: Custom instructions */}
      <div className={css.sectionGroup}>
        <div className={css.groupTitle}>{t('memory.customInstructionsTitle')}</div>

        <div className={css.card}>
          <div
            className={css.cardRowClickable}
            onClick={() => {
              setInstructionsDraft(instructions)
              setViewMode('instructions')
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setInstructionsDraft(instructions)
                setViewMode('instructions')
              }
            }}
          >
            <div className={css.cardMeta}>
              <span className={css.cardItemTitle}>{t('memory.aethroxisInstructionsTitle')}</span>
              <span className={css.cardItemDesc}>{t('memory.aethroxisInstructionsDesc')}</span>
            </div>
            <IconChevronRightOutlineRegular size={16} className={css.chevronIcon} />
          </div>
        </div>
      </div>

      {/* Group 3: Real Working Stored Memories & Compaction */}
      <div className={css.sectionGroup}>
        <div className={css.groupHeader}>
          <div>
            <div className={css.groupTitle}>{t('memory.storedMemoriesTitle')}</div>
            <div className={css.groupDesc}>{t('memory.storedMemoriesDesc')}</div>
          </div>
        </div>

        <div className={css.card}>
          {/* Auto-compaction & context memory toggle */}
          <div className={css.cardRow}>
            <div className={css.cardMeta}>
              <span className={css.cardItemTitle}>{t('memory.autoCompactionTitle')}</span>
              <span className={css.cardItemDesc}>{t('memory.autoCompactionDesc')}</span>
            </div>
            <Switch
              checked={autoCompaction}
              onChange={handleToggleAutoCompaction}
              label={t('memory.autoCompactionTitle')}
            />
          </div>

          <div className={css.cardDivider} />

          {/* Stored memories facts list */}
          <div className={css.memoriesContainer}>
            {memoriesList.length === 0 ? (
              <div className={css.emptyMemoriesRow}>
                <span className={css.emptyMemories}>{t('memory.noMemories')}</span>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  {deletedTrash.length > 0 && (
                    <button
                      type="button"
                      className={css.restoreBtn}
                      onClick={handleRestoreDeleted}
                    >
                      {`Restore deleted memories (${deletedTrash.length})`}
                    </button>
                  )}
                  <button
                    type="button"
                    className={deletedTrash.length > 0 ? css.secondaryBtn : css.restoreBtn}
                    onClick={handleRestoreDefaults}
                  >
                    Restore starter memories
                  </button>
                </div>
              </div>
            ) : (
              memoriesList.map((mem, index) => (
                <div key={`${index}-${mem.slice(0, 20)}`} className={css.memoryItem}>
                  <span className={css.memoryText}>{mem}</span>
                  <button
                    type="button"
                    className={css.memoryDeleteBtn}
                    onClick={() => handleDeleteSingleMemory(index)}
                    title={t('storage.deleteSelected')}
                    aria-label={`Delete memory ${index + 1}`}
                  >
                    <IconTrashOutlineRegular size={14} />
                  </button>
                </div>
              ))
            )}

            {/* Quick add memory input */}
            <div className={css.addMemoryRow}>
              <input
                type="text"
                className={css.addMemoryInput}
                value={newMemoryInput}
                onChange={e => setNewMemoryInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleAddMemory() }}
                placeholder={t('memory.addMemoryPlaceholder')}
              />
              <button
                type="button"
                className={css.addMemoryBtn}
                onClick={handleAddMemory}
                disabled={!newMemoryInput.trim()}
              >
                <IconPlusOutlineRegular size={12} />
                <span>{t('memory.addMemory')}</span>
              </button>
            </div>

            {/* If there are items in trash that are currently missing from memoriesList */}
            {deletedTrash.filter(item => !memoriesList.includes(item)).length > 0 && memoriesList.length > 0 && (
              <div className={css.trashRecoveryBar}>
                <span className={css.trashRecoveryText}>
                  {`${deletedTrash.filter(item => !memoriesList.includes(item)).length} deleted memor${deletedTrash.filter(item => !memoriesList.includes(item)).length === 1 ? 'y' : 'ies'} in trash`}
                </span>
                <button
                  type="button"
                  className={css.restoreBtn}
                  onClick={() => {
                    const missing = deletedTrash.filter(item => !memoriesList.includes(item))
                    const next = [...memoriesList, ...missing]
                    setMemoriesList(next)
                    try {
                      localStorage.setItem('dsh_aethroxis_memories', JSON.stringify(next))
                    } catch {}
                    if (window.__DSH_INSTRUCTIONS__?.writeMemories) {
                      void window.__DSH_INSTRUCTIONS__.writeMemories(next)
                    }
                  }}
                >
                  {`Restore all (${deletedTrash.filter(item => !memoriesList.includes(item)).length})`}
                </button>
              </div>
            )}

            {/* Instruction file paths status */}
            <div className={css.systemStatusRow}>
              <span className={css.statusDot} />
              <span>{t('memory.machineStatus')}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal Dialog */}
      {deleteConfirmOpen && createPortal(
        <div className={css.modalMask} onClick={() => setDeleteConfirmOpen(false)}>
          <div className={css.modalContent} onClick={e => e.stopPropagation()}>
            <h2 className={css.modalTitle}>{t('memory.deleteModalTitle')}</h2>
            <p className={css.modalDesc}>
              {memoriesList.length > 0
                ? `This will clear all ${memoriesList.length} saved personalized memories for Local. You can restore them anytime using the restore option.`
                : t('memory.deleteModalDesc')}
            </p>
            <div className={css.modalActions}>
              <button
                type="button"
                className={css.modalCancelBtn}
                onClick={() => setDeleteConfirmOpen(false)}
              >
                {t('memory.cancel')}
              </button>
              <button
                type="button"
                className={css.modalDangerBtn}
                onClick={handleDeleteAllMemories}
              >
                {t('memory.confirmDelete')}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  )
}
