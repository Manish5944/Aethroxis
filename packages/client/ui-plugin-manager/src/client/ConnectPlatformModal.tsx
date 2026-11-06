/**
 * Modal dialog for configuring credentials and connecting third-party platforms via API Key.
 */

import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import {
  Button,
  IconCheckOutlineRegular,
  IconRightUpOutlineRegular,
  IconShieldOutlineRegular,
  Modal,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { PlatformCatalogItem } from './platforms-catalog.ts'
import {
  resolvePlatformDocInfo,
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
  readonly onSave: (credential: { apiKey: string; secondaryKey?: string | undefined }) => void
  /** Optional callback to disconnect the platform. */
  readonly onDisconnect?: () => void
  /** Localization dictionary translate function. */
  readonly t: Translate
}

/**
 * Modal dialog for connecting a platform via API key or connection token with guided documentation.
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
  const [apiKey, setApiKey] = useState('')
  const [secondaryKey, setSecondaryKey] = useState('')
  const [showSecret, setShowSecret] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open && platform) {
      setApiKey(existingCredential?.apiKey ?? '')
      setSecondaryKey(existingCredential?.secondaryKey ?? '')
      setShowSecret(false)
      setError(null)
    }
  }, [open, platform, existingCredential])

  if (!open || !platform) return null

  const docInfo = resolvePlatformDocInfo(platform)
  const isConnected = existingCredential !== null && existingCredential !== undefined

  const handleSubmit = (e: FormEvent): void => {
    e.preventDefault()
    if (!apiKey.trim()) {
      setError(t('platformRequiredKeyError'))
      return
    }
    setError(null)
    onSave({
      apiKey: apiKey.trim(),
      ...(secondaryKey.trim() ? { secondaryKey: secondaryKey.trim() } : {}),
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

      <form className={css.form} onSubmit={handleSubmit}>
        {isConnected && (
          <div className={css.connectedBanner}>
            <IconCheckOutlineRegular size={14} aria-hidden="true" />
            <span>{t('platformConnected')}</span>
          </div>
        )}

        <div className={css.docsBox}>
          <div className={css.docsHeader}>
            <IconShieldOutlineRegular size={14} aria-hidden="true" />
            <span>{t('platformDocsHelp')}</span>
          </div>
          <p className={css.docsHelpText}>{docInfo.primaryHelp}</p>
          <a
            href={docInfo.docUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={css.docsLinkButton}
          >
            <span>{docInfo.docLabel}</span>
            <IconRightUpOutlineRegular size={12} aria-hidden="true" />
          </a>
        </div>

        <div className={css.field}>
          <label className={css.label} htmlFor={`${dialogId}-api-key`}>
            <span>{docInfo.primaryLabel}</span>
            <span className={css.requiredStar}>*</span>
          </label>
          <div className={css.inputWrap}>
            <input
              id={`${dialogId}-api-key`}
              data-modal-autofocus
              type={showSecret ? 'text' : 'password'}
              className={`${css.textInput} ${css.textInputWithToggle} ${error ? css.textInputError : ''}`}
              placeholder={docInfo.primaryPlaceholder}
              value={apiKey}
              onChange={(e) => {
                setApiKey(e.target.value)
                if (error) setError(null)
              }}
              autoComplete="off"
              spellCheck={false}
            />
            <button
              type="button"
              className={css.toggleMaskBtn}
              onClick={() => { setShowSecret(prev => !prev) }}
              title={showSecret ? 'Hide value' : 'Show value'}
            >
              {showSecret ? 'Hide' : 'Show'}
            </button>
          </div>
          {error && <span className={css.errorText}>{error}</span>}
        </div>

        {docInfo.hasSecondary && (
          <div className={css.field}>
            <label className={css.label} htmlFor={`${dialogId}-secondary-key`}>
              <span>{docInfo.secondaryLabel ?? t('platformSecondaryKey')}</span>
            </label>
            <input
              id={`${dialogId}-secondary-key`}
              type="text"
              className={css.textInput}
              placeholder={docInfo.secondaryPlaceholder ?? t('platformSecondaryPlaceholder')}
              value={secondaryKey}
              onChange={(e) => { setSecondaryKey(e.target.value) }}
              autoComplete="off"
              spellCheck={false}
            />
            {docInfo.secondaryHelp && (
              <p className={css.helpText}>{docInfo.secondaryHelp}</p>
            )}
          </div>
        )}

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
                className={css.disconnectBtn}
                onClick={handleDisconnect}
              >
                {t('platformDisconnectBtn')}
              </Button>
            </div>
          )}
          <Button variant="outline" type="button" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button variant="primary" type="submit">
            {isConnected ? t('platformConfigureCredentials') : t('platformConnectBtn')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
