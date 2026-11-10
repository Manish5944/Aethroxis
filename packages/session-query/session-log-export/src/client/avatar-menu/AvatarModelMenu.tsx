import { useState, useEffect, type ReactNode } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { DLP3D_AVATAR_MODELS, type AvatarModelId, EVENT_AVATAR_TOGGLE } from './types.ts'
import css from './AvatarModelMenu.module.css'

export interface AvatarModelMenuProps {
  readonly sessionId: SessionId | string | undefined
  readonly onClose?: () => void
}

/** Global memory tracker for active avatar per session. */
declare global {
  interface Window {
    __AETHROXIS_ACTIVE_AVATAR__?: Record<string, AvatarModelId | null>
  }
}

function getActiveAvatar(sessionId: SessionId | string | undefined): AvatarModelId | null {
  if (typeof window === 'undefined' || !sessionId) return null
  window.__AETHROXIS_ACTIVE_AVATAR__ = window.__AETHROXIS_ACTIVE_AVATAR__ || {}
  return window.__AETHROXIS_ACTIVE_AVATAR__[String(sessionId)] ?? null
}

function setActiveAvatar(sessionId: SessionId | string | undefined, modelId: AvatarModelId | null): void {
  if (typeof window === 'undefined' || !sessionId) return
  window.__AETHROXIS_ACTIVE_AVATAR__ = window.__AETHROXIS_ACTIVE_AVATAR__ || {}
  window.__AETHROXIS_ACTIVE_AVATAR__[String(sessionId)] = modelId
}

/**
 * Avatar Model Dropdown Menu:
 * Renders the 3 DLP3D character models with interactive ON/OFF switches.
 * Radio semantics: turning ON one turns OFF any currently active model.
 * Turning OFF the active model turns it off completely.
 */
export function AvatarModelMenu({ sessionId, onClose }: AvatarModelMenuProps): ReactNode {
  const [activeId, setActiveId] = useState<AvatarModelId | null>(() => getActiveAvatar(sessionId))
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({})

  useEffect(() => {
    setActiveId(getActiveAvatar(sessionId))
    const handleAvatarUpdate = (e: Event) => {
      const customEvent = e as CustomEvent
      if (!customEvent.detail || customEvent.detail.sessionId === String(sessionId)) {
        setActiveId(getActiveAvatar(sessionId))
      }
    }
    window.addEventListener(EVENT_AVATAR_TOGGLE, handleAvatarUpdate)
    return () => { window.removeEventListener(EVENT_AVATAR_TOGGLE, handleAvatarUpdate) }
  }, [sessionId])

  const handleToggle = (modelId: AvatarModelId) => {
    if (!sessionId) return
    const next = activeId === modelId ? null : modelId
    setActiveAvatar(sessionId, next)
    setActiveId(next)

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(EVENT_AVATAR_TOGGLE, {
        detail: { sessionId: String(sessionId), modelId: next },
      }))
    }

    if (onClose) onClose()
  }

  return (
    <div className={css.container} role="menu" aria-label="3D AI Avatars">
      <div className={css.header}>
        <div className={css.titleRow}>
          <span className={css.title}>
            <span>🎭</span> 3D AI Avatars
          </span>
          <span className={css.badge}>DLP3D</span>
        </div>
        <span className={css.subtitle}>
          Turn ON a 3D model to chat, call & control PC
        </span>
      </div>

      <div className={css.modelList}>
        {DLP3D_AVATAR_MODELS.map((model) => {
          const isActive = activeId === model.id
          const hasImgError = imgErrors[model.id]

          return (
            <div
              key={model.id}
              className={`${css.modelCard} ${isActive ? css.modelCardActive : ''}`}
              role="menuitemcheckbox"
              aria-checked={isActive}
              tabIndex={0}
              onClick={() => handleToggle(model.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  handleToggle(model.id)
                }
              }}
            >
              <div className={css.leftInfo}>
                <div className={`${css.avatarThumb} ${isActive ? css.avatarThumbActive : ''}`}>
                  {!hasImgError ? (
                    <img
                      src={model.preview}
                      alt={model.title}
                      className={css.avatarImg}
                      onError={(e) => {
                        const target = e.currentTarget
                        if (!target.src.includes('raw.githubusercontent.com')) {
                          target.src = `https://raw.githubusercontent.com/dlp3d-ai/dlp3d.ai/main/public/img/preview/character/${model.name}.png`
                        } else {
                          setImgErrors(prev => ({ ...prev, [model.id]: true }))
                        }
                      }}
                    />
                  ) : (
                    <span className={css.avatarPlaceholder}>{model.name.slice(0, 2)}</span>
                  )}
                </div>
                <div className={css.meta}>
                  <span className={css.modelName}>{model.title}</span>
                  <span className={css.modelDesc}>{model.description}</span>
                </div>
              </div>

              <div className={`${css.toggleSwitch} ${isActive ? css.switchOn : css.switchOff}`}>
                {isActive ? 'ON' : 'OFF'}
              </div>
            </div>
          )
        })}
      </div>

      <div className={css.footerNote}>
        Only 1 model active at a time • Opens Right Sidebar
      </div>
    </div>
  )
}
