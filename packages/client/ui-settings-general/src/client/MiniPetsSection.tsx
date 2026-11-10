/**
 * Mini & Pets settings section: configure always-on-top desktop mini companion pets,
 * switch between 3D avatar characters (Ani, KQ, HT, FNN, KL, and NXD),
 * matching the Codex "Pick a pet" design system with transparent full-body companions.
 */
import { useEffect, useState } from 'react'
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

  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [newPetName, setNewPetName] = useState('')
  const [newPetDesc, setNewPetDesc] = useState('')
  const [newPetGlb, setNewPetGlb] = useState('')

  useEffect(() => {
    const onStorageChange = () => {
      try {
        const storedModel = localStorage.getItem('dsh.mini-pets.activeModel') as MiniPetModelId | null
        const valid = ['character1', 'character2', 'character3', 'character4', 'character5', 'character6']
        if (storedModel && valid.includes(storedModel)) {
          setActiveModelId(storedModel)
        }
        setIsMiniVisible(localStorage.getItem('dsh.mini-pets.visible') === 'true')
      } catch {}
    }
    window.addEventListener('storage', onStorageChange)
    window.addEventListener('dsh:mini-pets-changed', onStorageChange)
    return () => {
      window.removeEventListener('storage', onStorageChange)
      window.removeEventListener('dsh:mini-pets-changed', onStorageChange)
    }
  }, [])

  const openDesktopWindow = (modelId: MiniPetModelId) => {
    if (typeof window !== 'undefined') {
      window.open(
        `/dlp3d/viewer.html?model=${modelId}&mode=companion&standalone=1`,
        'MiniPetCompanion',
        'width=240,height=340,menubar=no,toolbar=no,location=no,status=no,resizable=no',
      )
    }
  }

  const handleToggleMini = () => {
    const nextState = !isMiniVisible
    setIsMiniVisible(nextState)
    if (nextState) {
      openDesktopWindow(activeModelId)
    }
    try {
      localStorage.setItem('dsh.mini-pets.visible', String(nextState))
      window.dispatchEvent(new CustomEvent('dsh:mini-pets-changed', {
        detail: { visible: nextState, model: activeModelId },
      }))
    } catch {}
  }

  const handleSelectModel = (modelId: MiniPetModelId) => {
    setActiveModelId(modelId)
    try {
      localStorage.setItem('dsh.mini-pets.activeModel', modelId)
      window.dispatchEvent(new CustomEvent('dsh:mini-pets-changed', {
        detail: { visible: isMiniVisible, model: modelId },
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
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M14 2v4h-4" />
              <path d="M2 14v-4h4" />
              <path d="M3.51 9a9 9 0 0 1 1.62-5.49L2 2" />
              <path d="M12.49 7a9 9 0 0 1-1.62 5.49L14 14" />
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

          {/* Float on PC Button */}
          <button
            type="button"
            className={css.actionPillBtn}
            onClick={() => { openDesktopWindow(activeModelId) }}
            title={t('miniPets.floatOnPc')}
          >
            {t('miniPets.floatOnPc')}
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
    </div>
  )
}
