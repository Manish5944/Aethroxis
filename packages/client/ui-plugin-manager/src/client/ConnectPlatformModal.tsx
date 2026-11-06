/**
 * Modal dialog for configuring credentials and connecting third-party platforms with Activepieces-style schemas.
 */

import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import {
  Button,
  IconCheckOutlineRegular,
  IconShieldOutlineRegular,
  Modal,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { PlatformCatalogItem } from './platforms-catalog.ts'
import {
  resolvePlatformAuthSchema,
  verifyPlatformConnection,
  type PlatformCredentialRecord,
} from './platform-credentials-store.ts'
import type { Translate } from './presentation.ts'
import css from './ConnectPlatformModal.module.css'

/** Properties for the ConnectPlatformModal dialog. */
export interface ConnectPlatformModalProps {
  /** Whether the modal dialog is visibly mounted. */
  readonly open: boolean
  /** The target platform item to connect. */
  readonly platform: PlatformCatalogItem | null
  /** Saved credentials if already configured. */
  readonly existingCredential?: PlatformCredentialRecord | null
  /** Callback triggered to close the dialog. */
  readonly onClose: () => void
  /** Callback invoked when the user saves or updates credentials. */
  readonly onSave: (credential: {
    apiKey?: string | undefined
    secondaryKey?: string | undefined
    fields: Record<string, string>
  }) => void
  /** Optional callback to disconnect the platform. */
  readonly onDisconnect?: () => void
  /** Localization dictionary translate function. */
  readonly t: Translate
}

/**
 * Modal dialog for connecting a platform with authentic multi-field auth schemas and credential verification.
 * @param props - Dialog controls, catalog platform metadata, and save callbacks.
 * @returns Dialog element or null when inactive.
 */
export function ConnectPlatformModal({
  open,
  platform,
  existingCredential,
  onClose,
  onSave,
  onDisconnect,
  t,
}: ConnectPlatformModalProps): ReactNode {
  const dialogId = useId()
  const [formValues, setFormValues] = useState<Record<string, string>>({})
  const [showMask, setShowMask] = useState<Record<string, boolean>>({})
  const [isConnecting, setIsConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open && platform) {
      const schema = resolvePlatformAuthSchema(platform.id, platform.category)
      const initial: Record<string, string> = {}

      // Seed with existing fields if saved
      if (existingCredential?.fields) {
        for (const [k, v] of Object.entries(existingCredential.fields)) {
          initial[k] = v
        }
      } else if (existingCredential) {
        // Fallback migration from legacy apiKey/secondaryKey
        const primaryField = schema.fields.find(f => f.type === 'password') ?? schema.fields[0]
        const secondaryField = schema.fields.find(f => f !== primaryField)
        if (primaryField && existingCredential.apiKey) {
          initial[primaryField.key] = existingCredential.apiKey
        }
        if (secondaryField && existingCredential.secondaryKey) {
          initial[secondaryField.key] = existingCredential.secondaryKey
        }
      }

      // Apply schema default values for unspecified fields
      for (const field of schema.fields) {
        if (initial[field.key] === undefined && field.defaultValue !== undefined) {
          initial[field.key] = field.defaultValue
        }
      }

      setFormValues(initial)
      setShowMask({})
      setError(null)
      setIsConnecting(false)
    }
  }, [open, platform, existingCredential])

  if (!open || !platform) return null

  const schema = resolvePlatformAuthSchema(platform.id, platform.category)
  const isConnected = existingCredential !== null && existingCredential !== undefined

  const handleFieldChange = (key: string, value: string): void => {
    setFormValues(prev => ({ ...prev, [key]: value }))
    if (error) setError(null)
  }

  const toggleFieldMask = (key: string): void => {
    setShowMask(prev => ({ ...prev, [key]: !prev[key] }))
  }

  const handleSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    setIsConnecting(true)
    setError(null)

    const verification = await verifyPlatformConnection(platform.id, formValues)
    if (!verification.ok) {
      setError(verification.error ?? t('platformRequiredKeyError'))
      setIsConnecting(false)
      return
    }

    setIsConnecting(false)
    onSave({
      fields: formValues,
    })
  }

  const handleDisconnect = (): void => {
    if (onDisconnect) {
      onDisconnect()
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${t('connectPlatformTitle')} - ${platform.name}`}
      closeLabel={t('close')}
      className={css.modal ?? ''}
    >
      <div className={css.header}>
        <div className={css.logoWrap}>
          <img src={platform.iconUri} alt="" className={css.logoImg} />
        </div>
        <div className={css.headerTexts}>
          <div className={css.headerTop}>
            <h3 className={css.title}>{platform.name}</h3>
            <span className={css.categoryTag}>{platform.category}</span>
          </div>
          <p className={css.description}>{platform.description}</p>
        </div>
      </div>

      <form className={css.form} onSubmit={(e) => { void handleSubmit(e) }}>
        {isConnected && (
          <div className={css.connectedBanner}>
            <IconCheckOutlineRegular size={14} aria-hidden="true" />
            <span>{t('platformConnected')}</span>
          </div>
        )}

        {schema.fields.map((field) => {
          const fieldId = `${dialogId}-${field.key}`
          const currentValue = formValues[field.key] ?? ''
          const isMasked = field.type === 'password' && !showMask[field.key]

          return (
            <div key={field.key} className={css.field}>
              <label className={css.label} htmlFor={fieldId}>
                <span>{field.label}</span>
                {field.required && <span className={css.requiredStar}>*</span>}
              </label>

              {field.type === 'dropdown' ? (
                <select
                  id={fieldId}
                  className={css.selectInput}
                  value={currentValue}
                  onChange={(e) => { handleFieldChange(field.key, e.target.value) }}
                >
                  {field.options?.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              ) : (
                <div className={css.inputWrap}>
                  <input
                    id={fieldId}
                    type={isMasked ? 'password' : 'text'}
                    className={`${css.textInput} ${field.type === 'password' ? css.textInputWithToggle : ''}`}
                    placeholder={field.placeholder ?? ''}
                    value={currentValue}
                    onChange={(e) => { handleFieldChange(field.key, e.target.value) }}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {field.type === 'password' && (
                    <button
                      type="button"
                      className={css.toggleMaskBtn}
                      onClick={() => { toggleFieldMask(field.key) }}
                      title={showMask[field.key] ? 'Hide value' : 'Show value'}
                    >
                      {showMask[field.key] ? 'Hide' : 'Show'}
                    </button>
                  )}
                </div>
              )}

              {field.help && <p className={css.fieldHelp}>{field.help}</p>}
            </div>
          )
        })}

        {error && <span className={css.errorText}>{error}</span>}

        <div className={css.securityNote}>
          <IconShieldOutlineRegular size={13} aria-hidden="true" />
          <span>{t('platformStorageNote')}</span>
        </div>

        <div className={css.footer}>
          {isConnected && onDisconnect && (
            <div className={css.footerLeft}>
              <Button
                variant="outline"
                type="button"
                className={`${css.actionBtn} ${css.disconnectBtn}`}
                onClick={handleDisconnect}
              >
                {t('platformDisconnectBtn')}
              </Button>
            </div>
          )}
          <Button
            variant="outline"
            type="button"
            className={css.actionBtn}
            onClick={onClose}
          >
            {t('cancel')}
          </Button>
          <Button
            variant="primary"
            type="submit"
            className={css.actionBtn}
            disabled={isConnecting}
          >
            {isConnecting ? t('platformConnecting') : t('platformConnectBtn')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
