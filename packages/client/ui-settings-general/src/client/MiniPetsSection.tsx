/**
 * Mini & Pets settings section: configure always-on-top desktop mini companion pets,
 * switch between chibi 3D avatars (Klee and Nahida), customize desktop scale and behaviors,
 * and summon/dismiss the floating PC widget.
 */
import { useEffect, useState } from 'react'
import type { SettingsRootComponentProps } from './shell-contract.ts'
import css from './MiniPetsSection.module.css'

export type MiniPetsSectionProps = {
  readonly t: SettingsRootComponentProps['t']
}

interface MiniPetModel {
  id: 'character5' | 'character6'
  name: string
  role: string
  desc: string
  img: string
  glb: string
  transitionFrame: number
}

const MINI_PET_MODELS: readonly MiniPetModel[] = [
  {
    id: 'character5',
    name: 'KL-Avatar (Spark Knight)',
    role: 'Spark Knight',
    desc: 'Cheerful pyro elf with red witch hat and backpack. Always ready to explore and help with tasks!',
    img: '/dlp3d/characters/KL-default.png',
    glb: 'KL-default_214.glb',
    transitionFrame: 214,
  },
  {
    id: 'character6',
    name: 'NXD-Avatar (Dendro Sage)',
    role: 'Dendro Sage',
    desc: 'Wise and gentle green-white nature elf with side ponytail. Mindful, insightful, and knowledgeable.',
    img: '/dlp3d/characters/NXD-default.png',
    glb: 'NXD-default_321.glb',
    transitionFrame: 321,
  },
]

export function MiniPetsSection({ t }: MiniPetsSectionProps) {
  const [activeModelId, setActiveModelId] = useState<'character5' | 'character6'>(() => {
    try {
      const stored = localStorage.getItem('dsh.mini-pets.activeModel')
      return stored === 'character6' ? 'character6' : 'character5'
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

  useEffect(() => {
    const onStorageChange = () => {
      try {
        const storedModel = localStorage.getItem('dsh.mini-pets.activeModel')
        if (storedModel === 'character5' || storedModel === 'character6') {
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

  const handleToggleMini = () => {
    const nextState = !isMiniVisible
    setIsMiniVisible(nextState)
    try {
      localStorage.setItem('dsh.mini-pets.visible', String(nextState))
      window.dispatchEvent(new CustomEvent('dsh:mini-pets-changed', {
        detail: { visible: nextState, model: activeModelId },
      }))
    } catch {}
  }

  const handleSelectModel = (modelId: 'character5' | 'character6') => {
    setActiveModelId(modelId)
    try {
      localStorage.setItem('dsh.mini-pets.activeModel', modelId)
      window.dispatchEvent(new CustomEvent('dsh:mini-pets-changed', {
        detail: { visible: isMiniVisible, model: modelId },
      }))
    } catch {}
  }

  const activeModel = MINI_PET_MODELS.find(m => m.id === activeModelId) ?? MINI_PET_MODELS[0]

  return (
    <div className={css.container}>
      {/* Header with Title, Hotkey hint, and Show Mini toggle button */}
      <div className={css.header}>
        <div className={css.titleArea}>
          <h2 className={css.title}>{t('miniPets.title')}</h2>
          <p className={css.subtitle}>{t('miniPets.subtitle')}</p>
        </div>
        <button
          type="button"
          className={`${css.launchButton} ${isMiniVisible ? css.launchButtonActive : ''}`}
          onClick={handleToggleMini}
        >
          {isMiniVisible ? (
            <>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <rect x="2" y="2" width="12" height="12" rx="3" />
              </svg>
              <span>{t('miniPets.hideMini')}</span>
            </>
          ) : (
            <>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polygon points="5 3 13 8 5 13 5 3" />
              </svg>
              <span>{t('miniPets.showMini')}</span>
            </>
          )}
        </button>
      </div>

      {/* Active Pet Preview Card */}
      <div className={css.showcaseCard}>
        <div className={css.showcaseBadgeRow}>
          <span className={css.badgeActive}>{t('miniPets.active')}</span>
          <span className={css.badgeAOT}>{t('miniPets.alwaysOnTop')}</span>
        </div>

        <div className={css.previewViewerBox}>
          <iframe
            key={activeModelId}
            src={`/dlp3d/viewer.html?model=${activeModelId}`}
            className={css.previewIframe}
            title={activeModel?.name ?? 'Mini Pet Avatar'}
          />
        </div>

        <div className={css.showcaseControls}>
          <button
            type="button"
            className={css.customizeBtn}
            onClick={() => { handleToggleMini() }}
          >
            {isMiniVisible ? 'Focus Mini' : 'Summon on Desktop'}
          </button>
        </div>
      </div>

      {/* My Pets Grid */}
      <div className={css.sectionBlock}>
        <div className={css.sectionHeader}>
          <h3 className={css.sectionTitle}>{t('miniPets.myPets')}</h3>
        </div>

        <div className={css.petsGrid}>
          {MINI_PET_MODELS.map((model) => {
            const isSelected = model.id === activeModelId
            return (
              <div
                key={model.id}
                className={`${css.petCard} ${isSelected ? css.petCardSelected : ''}`}
                onClick={() => { handleSelectModel(model.id) }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    handleSelectModel(model.id)
                  }
                }}
              >
                <div className={css.petAvatarWrapper}>
                  <img src={model.img} alt={model.name} className={css.petAvatarImg} />
                </div>
                <div className={css.petInfo}>
                  <div className={css.petNameRow}>
                    <span className={css.petName}>{model.name}</span>
                  </div>
                  <p className={css.petDesc}>{model.desc}</p>
                  <div className={css.petActionRow}>
                    {isSelected ? (
                      <span className={css.activeTag}>
                        <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                          <circle cx="8" cy="8" r="6" />
                        </svg>
                        {t('miniPets.active')}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className={css.selectBtn}
                        onClick={(e) => {
                          e.stopPropagation()
                          handleSelectModel(model.id)
                        }}
                      >
                        {t('miniPets.selectPet')}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Information Notes */}
      <div className={css.featureInfo}>
        <b>Tip: </b> Press <b>Alt + Win + P</b> from anywhere on Windows to instantly
        summon or hide your floating Mini Pet companion. The pet floats on top of other
        desktop windows, allowing you to prompt tasks and receive background notifications.
      </div>
    </div>
  )
}
