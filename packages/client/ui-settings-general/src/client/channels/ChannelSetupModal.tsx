import { useEffect, useState, type FormEvent, type ReactElement } from 'react'
import type { ChannelDefinition } from './types.ts'
import { channelStore } from './channelStore.ts'
import { CloseIcon, EyeIcon, EyeOffIcon, renderChannelBrandIcon } from './channelIcons.tsx'
import { WhatsAppSetupPanel } from './WhatsAppSetupPanel.tsx'
import css from './ChannelSetupModal.module.css'

export interface ChannelSetupModalProps {
  readonly definition: ChannelDefinition
  readonly onClose: () => void
}

export function ChannelSetupModal({ definition, onClose }: ChannelSetupModalProps): ReactElement {
  if (definition.id === 'whatsapp') {
    return <WhatsAppSetupPanel definition={definition} onClose={onClose} />
  }
  return <GenericChannelSetupModal definition={definition} onClose={onClose} />
}

function GenericChannelSetupModal({ definition, onClose }: ChannelSetupModalProps): ReactElement {
  const currentRecord = channelStore.getConnection(definition.id)
  const isConnected = currentRecord.status === 'connected'

  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = { ...currentRecord.credentials }
    for (const f of definition.fields) {
      if (initial[f.key] === undefined && f.defaultBoolean !== undefined) {
        initial[f.key] = String(f.defaultBoolean)
      }
    }
    return initial
  })

  const [showPassword, setShowPassword] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(currentRecord.lastError ?? null)

  // Close on ESC
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => { window.removeEventListener('keydown', handleKeyDown) }
  }, [onClose])

  const handleFieldChange = (key: string, value: string) => {
    setFieldValues(prev => ({ ...prev, [key]: value }))
    setError(null)
  }

  const togglePasswordVisibility = (key: string) => {
    setShowPassword(prev => ({ ...prev, [key]: !prev[key] }))
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)

    const result = await channelStore.connect(definition.id, fieldValues)
    setBusy(false)

    if (result.success) {
      onClose()
    } else {
      setError(result.error ?? 'Connection failed')
    }
  }

  const handleDisconnect = () => {
    channelStore.disconnect(definition.id)
    onClose()
  }

  return (
    <div className={css.backdrop} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className={css.modal} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        {/* Header */}
        <div className={css.header}>
          <div className={css.iconBox}>
            {renderChannelBrandIcon(definition.id, 36)}
          </div>
          <div className={css.headerText}>
            <h2 id="modal-title" className={css.title}>{definition.displayName}</h2>
            <p className={css.subtitle}>{definition.description}</p>
          </div>
          <button
            type="button"
            className={css.closeButton}
            onClick={onClose}
            aria-label="Close"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={(e) => { void handleSubmit(e) }} className={css.body}>
          {/* Help callout */}
          <div className={css.helpBox}>
            <div className={css.helpTitle}>How to connect</div>
            <div>{definition.helpText}</div>
            {definition.helpUrl && (
              <a
                href={definition.helpUrl}
                target="_blank"
                rel="noreferrer"
                className={css.helpLink}
              >
                Developer Portal & Docs ↗
              </a>
            )}
          </div>

          {/* Error notice */}
          {error && (
            <div className={css.errorBanner}>
              {error}
            </div>
          )}

          {/* Form fields */}
          <div className={css.form}>
            {definition.fields.map((field) => {
              if (field.type === 'boolean') {
                const checked = fieldValues[field.key] === 'true'
                return (
                  <label key={field.key} className={css.checkboxRow}>
                    <input
                      type="checkbox"
                      className={css.checkbox}
                      checked={checked}
                      onChange={(e) => { handleFieldChange(field.key, e.target.checked ? 'true' : 'false') }}
                    />
                    <span className={css.checkboxLabel}>{field.label}</span>
                  </label>
                )
              }

              const isSecret = field.type === 'secret'
              const reveal = showPassword[field.key]

              return (
                <div key={field.key} className={css.fieldGroup}>
                  <label className={css.fieldLabel}>
                    {field.label}
                    {field.required && <span className={css.requiredStar}>*</span>}
                  </label>
                  <div className={css.inputWrapper}>
                    <input
                      type={isSecret && !reveal ? 'password' : 'text'}
                      className={`${css.textInput} ${isSecret ? css.textInputWithToggle : ''}`}
                      placeholder={field.placeholder ?? ''}
                      value={fieldValues[field.key] ?? ''}
                      onChange={(e) => { handleFieldChange(field.key, e.target.value) }}
                    />
                    {isSecret && (
                      <button
                        type="button"
                        className={css.passwordToggle}
                        onClick={() => { togglePasswordVisibility(field.key) }}
                        aria-label={reveal ? 'Hide value' : 'Show value'}
                      >
                        {reveal ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </form>

        {/* Footer */}
        <div className={css.footer}>
          <div>
            {isConnected ? (
              <button
                type="button"
                className={css.btnDanger}
                onClick={handleDisconnect}
              >
                Disconnect
              </button>
            ) : (
              <div className={css.statusIndicator}>
                <span>Status: Not configured</span>
              </div>
            )}
          </div>
          <div className={css.footerRight}>
            <button
              type="button"
              className={css.btnSecondary}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="button"
              className={css.btnPrimary}
              disabled={busy}
              onClick={(e) => { void handleSubmit(e) }}
            >
              {busy && <div className={css.spinner} />}
              <span>{isConnected ? 'Update' : 'Connect'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
