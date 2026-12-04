import { useEffect, useRef, useState, type ReactElement } from 'react'
import type { ChannelDefinition } from './types.ts'
import { channelStore } from './channelStore.ts'
import {
  getDesktopWhatsAppBridge,
  whatsappChannelService,
  type WhatsAppLinkStatus,
} from './whatsappService.ts'
import { CloseIcon, EyeIcon, EyeOffIcon, renderChannelBrandIcon } from './channelIcons.tsx'
import css from './ChannelSetupModal.module.css'

export interface WhatsAppSetupPanelProps {
  readonly definition: ChannelDefinition
  readonly onClose: () => void
}

export function WhatsAppSetupPanel({ definition, onClose }: WhatsAppSetupPanelProps): ReactElement {
  const existing = channelStore.getConnection('whatsapp')
  const existingConnectedCloud = existing.status === 'connected' && existing.credentials.mode === 'cloud'
  const existingConnectedLinked = existing.status === 'connected' && existing.credentials.mode === 'linked'

  const [mode, setMode] = useState<'linked' | 'cloud'>(existingConnectedCloud ? 'cloud' : 'linked')
  const [policyAccepted, setPolicyAccepted] = useState(
    existing.credentials.policy_confirmed === 'true',
  )
  const [allowedNumbers, setAllowedNumbers] = useState(existing.credentials.allowed_number ?? '')
  const [linkedStarted, setLinkedStarted] = useState(existingConnectedLinked)
  const [linkStatus, setLinkStatus] = useState<WhatsAppLinkStatus | undefined>(() => {
    const meta = existing.metadata as { accountHandle?: string; accountName?: string } | undefined
    if (!existingConnectedLinked) return undefined
    return {
      state: 'connected',
      accountHandle: meta?.accountHandle,
      accountName: meta?.accountName,
    }
  })
  const [linkedBusy, setLinkedBusy] = useState(false)
  const [linkedError, setLinkedError] = useState<string | null>(null)
  const [secondaryPhone, setSecondaryPhone] = useState<{
    url: string
    qrDataUrl: string
    expiresAt: string
  } | null>(null)

  const [cloudValues, setCloudValues] = useState<Record<string, string>>(() => ({
    ...existing.credentials,
    policy_confirmed: existing.credentials.policy_confirmed ?? 'false',
  }))
  const [showSecret, setShowSecret] = useState<Record<string, boolean>>({})
  const [cloudBusy, setCloudBusy] = useState(false)
  const [cloudError, setCloudError] = useState<string | null>(
    existingConnectedCloud ? existing.lastError ?? null : null,
  )

  const latestLinkRef = useRef<WhatsAppLinkStatus | undefined>(linkStatus)
  latestLinkRef.current = linkStatus
  const allowedNumbersRef = useRef(allowedNumbers)
  allowedNumbersRef.current = allowedNumbers

  // Close on Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => { window.removeEventListener('keydown', handleKeyDown) }
  }, [onClose])

  // Poll desktop Baileys pairing status while Linked wizard is active
  useEffect(() => {
    if (mode !== 'linked' || !linkedStarted) return
    const bridge = getDesktopWhatsAppBridge()
    if (!bridge) return

    let disposed = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const pollStatus = async (): Promise<void> => {
      try {
        const next = await bridge.getStatus()
        if (disposed) return
        setLinkStatus(next)
        setLinkedError(null)
        if (next.state === 'connected') {
          const prevConn = channelStore.getConnection('whatsapp')
          if (prevConn.status !== 'connected' || prevConn.credentials.mode !== 'linked') {
            channelStore.setWhatsAppLinkedState(
              'connected',
              {
                mode: 'linked',
                policy_confirmed: 'true',
                allowed_number: allowedNumbersRef.current.trim(),
              },
              {
                mode: 'linked',
                accountHandle: next.accountHandle,
                accountName: next.accountName,
              },
            )
          }
        }
      } catch (err) {
        if (!disposed) {
          setLinkedError(err instanceof Error ? err.message : String(err))
        }
      } finally {
        if (!disposed) {
          timer = setTimeout(() => { void pollStatus() }, 1800)
        }
      }
    }

    void pollStatus()

    return () => {
      disposed = true
      if (timer) clearTimeout(timer)
      const current = latestLinkRef.current
      if (current?.pairingId && current.state !== 'connected' && !existingConnectedLinked) {
        void bridge.cancelPairing(current.pairingId).catch(() => undefined)
      }
    }
  }, [mode, linkedStarted, existingConnectedLinked])

  // Clear stale QR image automatically on expiration
  useEffect(() => {
    const expiresAt = linkStatus?.expiresAt
    if (!linkStatus?.qrDataUrl || !expiresAt) return
    const waitMs = Math.max(0, Date.parse(expiresAt) - Date.now())
    const timer = setTimeout(() => {
      setLinkStatus(prev => (prev?.expiresAt === expiresAt ? { ...prev, qr: undefined, qrDataUrl: undefined } : prev))
    }, waitMs)
    return () => { clearTimeout(timer) }
  }, [linkStatus?.qrDataUrl, linkStatus?.expiresAt])

  const bridgeAvailable = getDesktopWhatsAppBridge() !== undefined

  const handleStartQr = async (): Promise<void> => {
    const bridge = getDesktopWhatsAppBridge()
    if (!bridge) {
      setLinkedError(
        'QR device linking requires the Aethroxis Desktop runtime. Use Meta Cloud API mode in web-only browser mode.',
      )
      return
    }
    setLinkedBusy(true)
    setLinkedError(null)
    try {
      const initial = await bridge.startPairing(allowedNumbers.trim() || undefined)
      setLinkStatus(initial)
      setLinkedStarted(true)
    } catch (err) {
      setLinkedError(err instanceof Error ? err.message : String(err))
    } finally {
      setLinkedBusy(false)
    }
  }

  const handleRestartQr = async (): Promise<void> => {
    const bridge = getDesktopWhatsAppBridge()
    if (!bridge) return
    setLinkedBusy(true)
    setLinkedError(null)
    try {
      const next = await bridge.restartPairing(linkStatus?.pairingId)
      setLinkStatus(next)
    } catch (err) {
      setLinkedError(err instanceof Error ? err.message : String(err))
    } finally {
      setLinkedBusy(false)
    }
  }

  const handleDisconnect = (): void => {
    setLinkedBusy(true)
    channelStore.disconnect('whatsapp')
    setLinkedStarted(false)
    setLinkStatus(undefined)
    setSecondaryPhone(null)
    setLinkedBusy(false)
    onClose()
  }

  const handleCloudSubmit = async (): Promise<void> => {
    setCloudBusy(true)
    setCloudError(null)
    const result = await channelStore.connect('whatsapp', { ...cloudValues, mode: 'cloud' })
    setCloudBusy(false)
    if (result.success) {
      onClose()
    } else {
      setCloudError(result.error ?? 'Connection failed')
    }
  }

  const handleGenerateSecondaryPhone = async (): Promise<void> => {
    const handle = linkStatus?.accountHandle
    if (!handle) return
    setLinkedBusy(true)
    try {
      const pair = await whatsappChannelService.createSecondaryPhonePairing(handle)
      if (pair) setSecondaryPhone(pair)
    } catch (err) {
      setLinkedError(err instanceof Error ? err.message : String(err))
    } finally {
      setLinkedBusy(false)
    }
  }

  const currentLinkState = linkStatus?.state ?? 'connecting'
  const linkedDigits = linkStatus?.accountHandle?.replace(/[^\d]/g, '') ?? ''
  const waMeUrl = /^\d{7,15}$/.test(linkedDigits) ? `https://wa.me/${linkedDigits}` : undefined
  const canRestart = currentLinkState === 'expired' || currentLinkState === 'failed' || currentLinkState === 'logged_out'
  const hasConnectedAccount = currentLinkState === 'connected' || Boolean(linkStatus?.accountHandle)
  const validQrVisible = Boolean(
    linkStatus?.qrDataUrl && linkStatus.expiresAt && Date.parse(linkStatus.expiresAt) > Date.now(),
  )

  return (
    <div className={css.backdrop} onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className={css.modal} role="dialog" aria-modal="true" aria-labelledby="whatsapp-modal-title">
        {/* Header */}
        <div className={css.header}>
          <div className={css.iconBox}>
            {renderChannelBrandIcon(definition.id, 36)}
          </div>
          <div className={css.headerText}>
            <h2 id="whatsapp-modal-title" className={css.title}>{definition.displayName}</h2>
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
        <div className={css.body}>
          {mode === 'linked' ? (
            <div className={css.whatsappStatusBox}>
              {linkedError && <div className={css.errorBanner}>{linkedError}</div>}

              {!linkedStarted ? (
                <>
                  <div className={css.helpBox}>
                    <div className={css.helpTitle}>Link via QR Code (n8n-io/nod workflow)</div>
                    <div>
                      Scan the code with the phone whose WhatsApp Aethroxis will use, then write to
                      Aethroxis in <strong>Message yourself</strong>.
                    </div>
                    <a
                      href="https://www.whatsapp.com/legal/terms-of-service"
                      target="_blank"
                      rel="noopener noreferrer"
                      className={css.helpLink}
                    >
                      WhatsApp Terms of Service ↗
                    </a>
                  </div>

                  <p className={css.whatsappParagraph}>
                    WhatsApp does not officially support linked-device automation, so there is a small
                    risk of account restrictions. A separate number keeps your personal chats safe.
                  </p>

                  {!bridgeAvailable && (
                    <div className={css.errorBanner}>
                      Desktop Baileys bridge (<code>__AETHROXIS_WHATSAPP__</code>) is only active in the Aethroxis
                      Desktop app. Switch to Meta Cloud API below if running in web-only mode.
                    </div>
                  )}

                  <div className={css.fieldGroup}>
                    <label className={css.fieldLabel}>Allowed Phone Numbers (Optional)</label>
                    <input
                      type="text"
                      className={css.textInput}
                      placeholder="e.g. 919876543210 (blank = Message yourself only, * = allow all)"
                      value={allowedNumbers}
                      onChange={(e) => { setAllowedNumbers(e.target.value) }}
                    />
                  </div>

                  <label className={css.checkboxRow}>
                    <input
                      type="checkbox"
                      className={css.checkbox}
                      checked={policyAccepted}
                      onChange={(e) => { setPolicyAccepted(e.target.checked) }}
                    />
                    <span className={css.checkboxLabel}>
                      I understand this risk and have checked the{' '}
                      <a
                        href="https://www.whatsapp.com/legal/terms-of-service"
                        target="_blank"
                        rel="noopener noreferrer"
                        className={css.whatsappInlineLink}
                      >
                        WhatsApp terms
                      </a>
                      .
                    </span>
                  </label>

                  <div className={css.whatsappModeSwitchRow}>
                    <button
                      type="button"
                      className={css.whatsappGhostLink}
                      onClick={() => { setMode('cloud') }}
                    >
                      Use Meta Cloud API instead
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {currentLinkState === 'connected' ? (
                    <>
                      <div className={css.whatsappIdentity}>
                        <strong>{linkStatus?.accountName || 'Linked WhatsApp Account'}</strong>
                        {linkStatus?.accountHandle && <span>{linkStatus.accountHandle}</span>}
                      </div>

                      <p className={css.whatsappParagraph}>
                        {waMeUrl ? (
                          <a
                            href={waMeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={css.whatsappInlineLink}
                          >
                            Open WhatsApp
                          </a>
                        ) : (
                          'Open WhatsApp'
                        )}
                        , select <strong>Message yourself</strong>, and send Aethroxis a prompt.
                      </p>

                      {secondaryPhone && Date.parse(secondaryPhone.expiresAt) > Date.now() ? (
                        <div className={css.whatsappStatusBox}>
                          <div className={css.whatsappQrFrame}>
                            <img
                              src={secondaryPhone.qrDataUrl}
                              alt="Open WhatsApp on another phone"
                              className={css.whatsappQrImage}
                            />
                          </div>
                          <p className={css.whatsappHint}>
                            Scan with your other phone and send the prefilled verification code (valid for 15 minutes).
                          </p>
                        </div>
                      ) : (
                        <div className={css.whatsappModeSwitchRow}>
                          <button
                            type="button"
                            className={css.whatsappGhostLink}
                            disabled={linkedBusy}
                            onClick={() => { void handleGenerateSecondaryPhone() }}
                          >
                            Write from another phone
                          </button>
                        </div>
                      )}
                    </>
                  ) : currentLinkState === 'awaiting_scan' ? (
                    <>
                      <p className={css.whatsappParagraph}>
                        In WhatsApp, open <strong>Settings → Linked Devices → Link a Device</strong>, then
                        scan this code:
                      </p>
                      {validQrVisible && linkStatus?.qrDataUrl ? (
                        <div className={css.whatsappQrFrame}>
                          <img
                            src={linkStatus.qrDataUrl}
                            alt="Scan to link WhatsApp with Aethroxis"
                            className={css.whatsappQrImage}
                          />
                        </div>
                      ) : (
                        <p className={css.whatsappHint}>Waiting for a refreshed QR code…</p>
                      )}
                      <p className={css.whatsappHint}>Closing this window cancels pairing setup.</p>
                    </>
                  ) : currentLinkState === 'connecting' || currentLinkState === 'disconnected' || currentLinkState === 'idle' ? (
                    <p className={css.whatsappParagraph}>
                      {currentLinkState === 'disconnected'
                        ? (linkStatus?.error ?? 'WhatsApp is disconnected. Reconnecting…')
                        : 'Connecting to WhatsApp…'}
                    </p>
                  ) : (
                    <div className={css.errorBanner}>
                      {linkStatus?.error ??
                        (currentLinkState === 'expired'
                          ? 'The WhatsApp QR setup expired. Start again to get a new code.'
                          : currentLinkState === 'logged_out'
                            ? 'WhatsApp signed out this device. Start again to link it.'
                            : 'WhatsApp could not connect. Check your network and try again.')}
                    </div>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className={css.form}>
              {cloudError && <div className={css.errorBanner}>{cloudError}</div>}

              <div className={css.helpBox}>
                <div className={css.helpTitle}>Meta WhatsApp Business Cloud API</div>
                <div>
                  Connect an official WhatsApp Business number using credentials from the Meta for
                  Developers dashboard.
                </div>
                <a
                  href="https://www.whatsapp.com/legal/business-solution-terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  className={css.helpLink}
                >
                  WhatsApp Business Terms ↗
                </a>
              </div>

              <div className={css.whatsappModeSwitchRow}>
                <button
                  type="button"
                  className={css.whatsappGhostLink}
                  onClick={() => { setMode('linked') }}
                >
                  Use QR Linked Device instead
                </button>
              </div>

              {definition.fields.map((field) => {
                if (field.type === 'boolean') {
                  const checked = cloudValues[field.key] === 'true'
                  return (
                    <label key={field.key} className={css.checkboxRow}>
                      <input
                        type="checkbox"
                        className={css.checkbox}
                        checked={checked}
                        onChange={(e) => {
                          setCloudValues(prev => ({ ...prev, [field.key]: e.target.checked ? 'true' : 'false' }))
                          setCloudError(null)
                        }}
                      />
                      <span className={css.checkboxLabel}>{field.label}</span>
                    </label>
                  )
                }

                const isSecret = field.type === 'secret'
                const reveal = showSecret[field.key]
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
                        value={cloudValues[field.key] ?? ''}
                        onChange={(e) => {
                          setCloudValues(prev => ({ ...prev, [field.key]: e.target.value }))
                          setCloudError(null)
                        }}
                      />
                      {isSecret && (
                        <button
                          type="button"
                          className={css.passwordToggle}
                          onClick={() => { setShowSecret(prev => ({ ...prev, [field.key]: !prev[field.key] })) }}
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
          )}
        </div>

        {/* Footer */}
        <div className={css.footer}>
          <div>
            {hasConnectedAccount || existing.status === 'connected' ? (
              <button
                type="button"
                className={css.btnDanger}
                disabled={linkedBusy || cloudBusy}
                onClick={() => { handleDisconnect() }}
              >
                Disconnect
              </button>
            ) : (
              <div className={css.statusIndicator}>
                <span>{linkedStarted ? `Status: ${currentLinkState}` : 'Status: Not configured'}</span>
              </div>
            )}
          </div>

          <div className={css.footerRight}>
            <button
              type="button"
              className={css.btnSecondary}
              onClick={onClose}
            >
              {currentLinkState === 'connected' ? 'Close' : 'Cancel'}
            </button>

            {mode === 'linked' ? (
              !linkedStarted ? (
                <button
                  type="button"
                  className={css.btnPrimary}
                  disabled={linkedBusy || !policyAccepted}
                  onClick={() => { void handleStartQr() }}
                >
                  {linkedBusy && <div className={css.spinner} />}
                  <span>{linkedBusy ? 'Preparing…' : 'Show QR code'}</span>
                </button>
              ) : currentLinkState === 'connected' ? (
                <button type="button" className={css.btnPrimary} onClick={onClose}>
                  <span>Done</span>
                </button>
              ) : canRestart ? (
                <button
                  type="button"
                  className={css.btnPrimary}
                  disabled={linkedBusy}
                  onClick={() => { void handleRestartQr() }}
                >
                  {linkedBusy && <div className={css.spinner} />}
                  <span>{linkedBusy ? 'Preparing…' : 'Start again'}</span>
                </button>
              ) : null
            ) : (
              <button
                type="button"
                className={css.btnPrimary}
                disabled={cloudBusy}
                onClick={() => { void handleCloudSubmit() }}
              >
                {cloudBusy && <div className={css.spinner} />}
                <span>{existingConnectedCloud ? 'Update' : 'Connect'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
