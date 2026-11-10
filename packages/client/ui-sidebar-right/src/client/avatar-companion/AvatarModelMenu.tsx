import { useState, type ReactNode } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { DLP3D_AVATAR_MODELS, type AvatarModelId } from './types.ts'
import { toggleAvatarModel, useActiveAvatarId } from './store.ts'
import css from './AvatarModelMenu.module.css'

export interface AvatarModelMenuProps {
  readonly sessionId: SessionId | string | undefined
  readonly onClose?: () => void
}

/**
 * Avatar Model Dropdown Menu:
 * Renders the 3 DLP3D character models with interactive ON/OFF switches.
 * Radio semantics: turning ON one turns OFF any currently active model.
 * Turning OFF the active model turns it off completely.
 *
 * @param props - Session ID and close callback.
 * @returns The menu content.
 */
export function AvatarModelMenu({ sessionId, onClose }: AvatarModelMenuProps): ReactNode {
  const activeId = useActiveAvatarId(sessionId)
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({})

  const handleToggle = (modelId: AvatarModelId) => {
    if (!sessionId) return
    toggleAvatarModel(sessionId, modelId)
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
