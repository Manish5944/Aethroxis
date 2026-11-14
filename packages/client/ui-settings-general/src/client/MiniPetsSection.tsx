/**
 * Mini & Pets settings section: configure always-on-top desktop mini companion pets,
 * switch between 3D avatar characters (Ani, KQ, HT, FNN, KL, and NXD),
 * matching the Codex "Pick a pet" design system with transparent full-body companions.
 */
import { useEffect, useRef, useState } from 'react'
import type { SettingsRootComponentProps } from './shell-contract.ts'
import type { MiniPetModelId } from './DesktopMiniCompanion.tsx'
import css from './MiniPetsSection.module.css'

export type MiniPetsSectionProps = {
  readonly t: SettingsRootComponentProps['t']
}

interface MiniPetModel {
  id: MiniPetModelId
  name: string
  role: string
  desc: string
  img: string
}

const MINI_PET_MODELS: readonly MiniPetModel[] = [
  {
    id: 'character2',
    name: 'Ani-default',
    role: 'Dark Gothic',
    desc: 'Gothic corset maiden with blonde twin-tails, elegant poise, and focused execution.',
    img: '/dlp3d/characters/Ani-default.png',
  },
  {
    id: 'character1',
    name: 'KQ-default',
    role: 'Electro Neko',
    desc: 'Celestial purple twin-tails with lightning agility and sharp code analysis.',
    img: '/dlp3d/characters/KQ-default.png',
  },
  {
    id: 'character3',
    name: 'HT-default',
    role: 'Pyro Ghost',
    desc: 'Brown twin-tails with cap and blossom motifs. Energetic, spirited, and playful.',
    img: '/dlp3d/characters/HT-default.png',
  },
  {
    id: 'character4',
    name: 'FNN-default',
    role: 'Hydro Archon',
    desc: 'Hydro Archon with blue and white feathered hair, top hat, and dramatic flair.',
    img: '/dlp3d/characters/FNN-default.png',
  },
  {
    id: 'character5',
    name: 'KL-default',
    role: 'Spark Knight',
    desc: 'Cheerful pyro elf with red witch hat and backpack. Always ready to explore and help with tasks!',
    img: '/dlp3d/characters/KL-default.png',
  },
  {
    id: 'character6',
    name: 'NXD-default',
    role: 'Dendro Sage',
    desc: 'Wise and gentle green-white nature elf with side ponytail. Mindful, insightful, and knowledgeable.',
    img: '/dlp3d/characters/NXD-default.png',
  },
]

export function MiniPetsSection({ t }: MiniPetsSectionProps) {
  const [activeModelId, setActiveModelId] = useState<MiniPetModelId>(() => {
    try {
      const stored = localStorage.getItem('dsh.mini-pets.activeModel') as MiniPetModelId | null
      const valid = ['character1', 'character2', 'character3', 'character4', 'character5', 'character6']
      if (stored && valid.includes(stored)) {
        return stored
      }
      return 'character5'
    } catch {
      return 'character5'
    }
  })

  const [isMiniVisible, setIsMiniVisible] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dsh.mini-pets.visible') === 'true'
    } catch {
      return false
    }
  })

  const [isSidebarMode, setIsSidebarMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dsh.mini-pets.sidebar-mode') === 'true'
    } catch {
      return false
    }
  })

  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false)
  const [petScale, setPetScale] = useState<number>(() => {
    try {
      const s = localStorage.getItem('dsh.mini-pets.scale')
      if (s) {
        const parsed = parseFloat(s)
        if (!isNaN(parsed) && parsed >= 0.6 && parsed <= 3.2) return parsed
      }
      return 1.0
    } catch {
      return 1.0
    }
  })
  const [newPetName, setNewPetName] = useState('')
  const [newPetDesc, setNewPetDesc] = useState('')
  const [newPetGlb, setNewPetGlb] = useState('')
  const companionWindowRef = useRef<Window | null>(null)

  const openDesktopWindow = (modelId: MiniPetModelId) => {
    if (typeof window !== 'undefined') {
      try {
        if (companionWindowRef.current && !companionWindowRef.current.closed) {
          companionWindowRef.current.postMessage({ type: 'SET_MODEL', modelId }, '*')
          companionWindowRef.current.focus()
          return
        }
        companionWindowRef.current = window.open(
          `/dlp3d/viewer.html?model=${modelId}&mode=companion&scale=${petScale}`,
          'AethroxisMiniPetCompanion',
          'width=240,height=540,menubar=no,toolbar=no,location=no,status=no',
        )
        try {
          localStorage.setItem('dsh.mini-pets.window-open', 'true')
        } catch {}
      } catch {}
    }
  }

  const closeDesktopWindow = () => {
    if (typeof window !== 'undefined') {
      try {
        if (companionWindowRef.current && !companionWindowRef.current.closed) {
          companionWindowRef.current.close()
          companionWindowRef.current = null
        }
      } catch {}
      try {
        localStorage.setItem('dsh.mini-pets.command', JSON.stringify({ action: 'close', time: Date.now() }))
        localStorage.setItem('dsh.mini-pets.window-open', 'false')
        localStorage.setItem('dsh.mini-pets.visible', 'false')
      } catch {}
    }
  }

  useEffect(() => {
    const onStorageChange = () => {
      try {
        const storedModel = localStorage.getItem('dsh.mini-pets.activeModel') as MiniPetModelId | null
        const valid = ['character1', 'character2', 'character3', 'character4', 'character5', 'character6']
        if (storedModel && valid.includes(storedModel)) {
          setActiveModelId(storedModel)
        }
        setIsMiniVisible(localStorage.getItem('dsh.mini-pets.visible') === 'true')
        setIsSidebarMode(localStorage.getItem('dsh.mini-pets.sidebar-mode') === 'true')
        const s = localStorage.getItem('dsh.mini-pets.scale')
        if (s) {
          const parsed = parseFloat(s)
          if (!isNaN(parsed) && parsed >= 0.6 && parsed <= 3.2) setPetScale(parsed)
        }
      } catch {}
    }
    const onWindowMsg = (e: MessageEvent) => {
      if (e.data && typeof e.data === 'object' && (e.data as { type?: string }).type === 'DSH_MINI_PET_CLOSED') {
        setIsMiniVisible(false)
        if (companionWindowRef.current) {
          companionWindowRef.current = null
        }
      }
    }
    window.addEventListener('storage', onStorageChange)
    window.addEventListener('dsh:mini-pets-changed', onStorageChange)
    window.addEventListener('message', onWindowMsg)
    return () => {
      window.removeEventListener('storage', onStorageChange)
      window.removeEventListener('dsh:mini-pets-changed', onStorageChange)
      window.removeEventListener('message', onWindowMsg)
    }
  }, [])

  const handleToggleMini = () => {
    const nextState = !isMiniVisible
    setIsMiniVisible(nextState)
    if (nextState) {
      openDesktopWindow(activeModelId)
    } else {
      closeDesktopWindow()
    }
    try {
      localStorage.setItem('dsh.mini-pets.visible', String(nextState))
      localStorage.setItem('dsh.mini-pets.window-open', String(nextState))
      window.dispatchEvent(new CustomEvent('dsh:mini-pets-changed', {
        detail: { visible: nextState, model: activeModelId, windowOpen: nextState },
      }))
    } catch {}
  }

  const handleScaleChange = (newScale: number) => {
    setPetScale(newScale)
    if (companionWindowRef.current && !companionWindowRef.current.closed) {
      companionWindowRef.current.postMessage({ type: 'SET_SCALE', scale: newScale }, '*')
    }
    try {
      localStorage.setItem('dsh.mini-pets.scale', String(newScale))
      window.dispatchEvent(new CustomEvent('dsh:mini-pets-changed', {
        detail: { scale: newScale },
      }))
    } catch {}
  }

  const handleResetScale = () => {
    handleScaleChange(1.0)
  }

  const handleToggleSidebarMode = () => {
    const nextState = !isSidebarMode
    setIsSidebarMode(nextState)
    try {
      localStorage.setItem('dsh.mini-pets.sidebar-mode', String(nextState))
      localStorage.setItem('dsh.mini-pets.activeModel', activeModelId)
      window.dispatchEvent(new CustomEvent('dsh:mini-pets-changed', {
        detail: { sidebarMode: nextState, model: activeModelId },
      }))
      if (nextState) {
        window.dispatchEvent(new CustomEvent('sidebar.right.toggle-open', { detail: { open: true } }))
      }
    } catch {}
  }

  const handleSelectModel = (modelId: MiniPetModelId) => {
    setActiveModelId(modelId)
    try {
      localStorage.setItem('dsh.mini-pets.activeModel', modelId)
    } catch {}

    if (isSidebarMode) {
      try {
        window.dispatchEvent(new CustomEvent('dsh:mini-pets-changed', {
          detail: { sidebarMode: true, model: modelId },
        }))
        window.dispatchEvent(new CustomEvent('sidebar.right.toggle-open', { detail: { open: true } }))
      } catch {}
      return
    }

    setIsMiniVisible(true)
    if (companionWindowRef.current && !companionWindowRef.current.closed) {
      companionWindowRef.current.postMessage({ type: 'SET_MODEL', modelId }, '*')
      companionWindowRef.current.focus()
    } else {
      openDesktopWindow(modelId)
    }
    try {
      localStorage.setItem('dsh.mini-pets.visible', 'true')
      localStorage.setItem('dsh.mini-pets.window-open', 'true')
      window.dispatchEvent(new CustomEvent('dsh:mini-pets-changed', {
        detail: { visible: true, model: modelId, windowOpen: true },
      }))
    } catch {}
  }

  const handleRefresh = () => {
    setIsRefreshing(true)
    try {
      const storedModel = localStorage.getItem('dsh.mini-pets.activeModel') as MiniPetModelId | null
      const valid = ['character1', 'character2', 'character3', 'character4', 'character5', 'character6']
      if (storedModel && valid.includes(storedModel)) {
        setActiveModelId(storedModel)
      }
      setIsMiniVisible(localStorage.getItem('dsh.mini-pets.visible') === 'true')
      window.dispatchEvent(new CustomEvent('dsh:mini-pets-changed', {
        detail: { visible: isMiniVisible, model: activeModelId },
      }))
    } catch {}
    setTimeout(() => {
      setIsRefreshing(false)
    }, 600)
  }

  const handleCreatePet = () => {
    if (!newPetName.trim()) return
    setIsCreateModalOpen(false)
    setNewPetName('')
    setNewPetDesc('')
    setNewPetGlb('')
  }

  return (
    <div className={css.container}>
      {/* Top Title: Pets */}
      <h2 className={css.pageTitle}>{t('miniPets.title')}</h2>

      {/* Subheader Block: Pick a pet + Actions (Refresh, Create, Wake Pet) */}
      <div className={css.subHeaderRow}>
        <div className={css.subHeaderLeft}>
          <h3 className={css.pickTitle}>{t('miniPets.pickAPet')}</h3>
          <p className={css.pickDesc}>{t('miniPets.pickAPetDesc')}</p>
        </div>
        <div className={css.subHeaderActions}>
          {/* Refresh icon button ↻ */}
          <button
            type="button"
            className={`${css.actionIconBtn} ${isRefreshing ? css.actionIconBtnRotating : ''}`}
            onClick={handleRefresh}
            title={t('miniPets.refresh')}
            aria-label={t('miniPets.refresh')}
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2" />
            </svg>
          </button>

          {/* Create Button */}
          <button
            type="button"
            className={css.actionPillBtn}
            onClick={() => { setIsCreateModalOpen(true) }}
          >
            {t('miniPets.create')}
          </button>

          {/* Wake Pet Button */}
          <button
            type="button"
            className={`${css.actionPillBtn} ${isMiniVisible ? css.actionPillBtnActive : ''}`}
            onClick={handleToggleMini}
          >
            {isMiniVisible ? t('miniPets.wakePetActive') : t('miniPets.wakePet')}
          </button>

          {/* Customize Pet Button (Image 1) */}
          <button
            type="button"
            className={css.actionPillBtn}
            onClick={() => { setIsCustomizeOpen(true) }}
            title={t('miniPets.customize')}
          >
            {t('miniPets.customize')}
          </button>

          {/* Select Sidebar Button */}
          <button
            type="button"
            className={`${css.actionPillBtn} ${isSidebarMode ? css.actionPillBtnActive : ''}`}
            onClick={handleToggleSidebarMode}
            title={t('miniPets.selectSidebar')}
          >
            {isSidebarMode ? t('miniPets.selectSidebarActive') : t('miniPets.selectSidebar')}
          </button>
        </div>
      </div>

      {/* Enclosed List Container matching Codex Pick a pet */}
      <div className={css.petListContainer}>
        {MINI_PET_MODELS.map((model) => {
          const isSelected = model.id === activeModelId
          return (
            <div key={model.id} className={css.petRow}>
              <div className={css.petRowLeft}>
                <div className={css.avatarFrame}>
                  <img src={model.img} alt={model.name} className={css.avatarImg} />
                </div>
                <div className={css.petTextInfo}>
                  <div className={css.petName}>{model.name}</div>
                  <div className={css.petDesc}>{model.desc}</div>
                </div>
              </div>
              <div className={css.petRowRight}>
                {isSelected ? (
                  <span className={css.selectedText}>{t('miniPets.selected')}</span>
                ) : (
                  <button
                    type="button"
                    className={css.selectBtn}
                    onClick={() => { handleSelectModel(model.id) }}
                  >
                    {t('miniPets.select')}
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Feature Information Note */}
      <div className={css.featureInfo}>
        <b>Tip: </b> Press <b>Alt + Win + P</b> from anywhere on Windows to instantly
        summon or hide your floating Mini Pet companion. The pet floats on top of other
        desktop windows, allowing you to prompt tasks and receive background notifications.
      </div>

      {/* Create Custom Pet Modal */}
      {isCreateModalOpen && (
        <div
          className={css.modalOverlay}
          onClick={() => { setIsCreateModalOpen(false) }}
          role="presentation"
        >
          <div
            className={css.modalCard}
            onClick={(e) => { e.stopPropagation() }}
            role="dialog"
            aria-modal="true"
          >
            <h3 className={css.modalTitle}>{t('miniPets.createModalTitle')}</h3>
            <p className={css.modalDesc}>{t('miniPets.createModalDesc')}</p>

            <div className={css.formGroup}>
              <label className={css.formLabel} htmlFor="petNameInput">
                {t('miniPets.petNameLabel')}
              </label>
              <input
                id="petNameInput"
                type="text"
                className={css.formInput}
                placeholder="e.g. Amber"
                value={newPetName}
                onChange={(e) => { setNewPetName(e.target.value) }}
              />
            </div>

            <div className={css.formGroup}>
              <label className={css.formLabel} htmlFor="petDescInput">
                {t('miniPets.petDescLabel')}
              </label>
              <input
                id="petDescInput"
                type="text"
                className={css.formInput}
                placeholder="e.g. Outrider of the Knights of Favonius"
                value={newPetDesc}
                onChange={(e) => { setNewPetDesc(e.target.value) }}
              />
            </div>

            <div className={css.formGroup}>
              <label className={css.formLabel} htmlFor="petGlbInput">
                {t('miniPets.petModelLabel')}
              </label>
              <input
                id="petGlbInput"
                type="text"
                className={css.formInput}
                placeholder="/dlp3d/characters/custom.glb"
                value={newPetGlb}
                onChange={(e) => { setNewPetGlb(e.target.value) }}
              />
            </div>

            <div className={css.modalButtons}>
              <button
                type="button"
                className={css.cancelBtn}
                onClick={() => { setIsCreateModalOpen(false) }}
              >
                {t('miniPets.cancel')}
              </button>
              <button
                type="button"
                className={css.submitBtn}
                onClick={handleCreatePet}
              >
                {t('miniPets.createBtn')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Customize Pet Size Modal (Image 1) */}
      {isCustomizeOpen && (
        <div className={css.modalOverlay} onClick={() => { setIsCustomizeOpen(false) }}>
          <div className={css.customizeCard} onClick={(e) => { e.stopPropagation() }}>
            <div className={css.customizeHeader}>
              <h4 className={css.customizeTitle}>{t('miniPets.customizePet')}</h4>
              <button
                type="button"
                className={css.customizeCloseBtn}
                onClick={() => { setIsCustomizeOpen(false) }}
                aria-label={t('close')}
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
                  <path d="M2.146 2.854a.5.5 0 1 1 .708-.708L8 7.293l5.146-5.147a.5.5 0 0 1 .708.708L8.707 8l5.147 5.146a.5.5 0 0 1-.708.708L8 8.707l-5.146 5.147a.5.5 0 0 1-.708-.708L7.293 8 2.146 2.854Z" />
                </svg>
              </button>
            </div>

            <div className={css.customizeBody}>
              <div className={css.customizeRow}>
                <div className={css.customizeLabelCol}>
                  <div className={css.customizeFieldTitle}>{t('miniPets.petSize')}</div>
                  <div className={css.customizeFieldDesc}>{t('miniPets.petSizeDesc')}</div>
                </div>

                <div className={css.customizeControlCol}>
                  <div className={css.sliderWrapper}>
                    <input
                      type="range"
                      min="0.8"
                      max="2.8"
                      step="0.05"
                      value={petScale}
                      className={css.sliderInput}
                      style={{
                        background: `linear-gradient(to right, #3b82f6 0%, #3b82f6 ${Math.round(((petScale - 0.8) / 2.0) * 100)}%, #e2e8f0 ${Math.round(((petScale - 0.8) / 2.0) * 100)}%, #e2e8f0 100%)`,
                      }}
                      onChange={(e) => { handleScaleChange(parseFloat(e.target.value)) }}
                    />
                  </div>
                  <button
                    type="button"
                    className={css.resetBtn}
                    onClick={handleResetScale}
                  >
                    {t('miniPets.reset')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
