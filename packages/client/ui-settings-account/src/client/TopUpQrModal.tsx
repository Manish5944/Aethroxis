import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button, IconChevronLeftOutlineRegular, Input } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { acquireOverlayInert } from './overlay-inert.ts'
import {
  encodeQrPath,
  loadSavedUpiName,
  loadSavedUpiVpa,
  recordLocalTopUp,
  saveUpiName,
  saveUpiVpa,
} from './upi-qr.ts'
import css from './TopUpQrModal.module.css'

const PRESET_AMOUNTS = [
  { inr: 175, usd: '$2' },
  { inr: 435, usd: '$5' },
  { inr: 870, usd: '$10' },
  { inr: 1740, usd: '$20' },
  { inr: 4350, usd: '$50' },
  { inr: 8700, usd: '$100' },
  { inr: 43500, usd: '$500' },
] as const

export interface TopUpQrModalProps {
  open: boolean
  currentBalanceInr?: number
  onClose: () => void
  t: PropsLocale<'settings.account'>['t']
}

/**
 * Full-page in-app UPI / PhonePe recharge view matching the Platform Top-Up layout:
 * select or enter an INR amount, connect your own receiving UPI account, and scan
 * the generated dynamic UPI QR code without external DeepSeek URLs.
 */
export function TopUpQrModal({ open, currentBalanceInr = 0, onClose, t }: TopUpQrModalProps) {
  const layerRef = useRef<HTMLDivElement>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  const [amount, setAmount] = useState<number>(175)
  const [customInput, setCustomInput] = useState<string>('')
  const [vpa, setVpa] = useState<string>(() => loadSavedUpiVpa())
  const [merchantName, setMerchantName] = useState<string>(() => loadSavedUpiName())
  const [editingVpa, setEditingVpa] = useState(false)
  const [vpaDraft, setVpaDraft] = useState<string>(() => loadSavedUpiVpa())
  const [nameDraft, setNameDraft] = useState<string>(() => loadSavedUpiName())
  const [copied, setCopied] = useState(false)
  const [remainingSec, setRemainingSec] = useState(300)
  const [confirmed, setConfirmed] = useState(false)
  const [refId, setRefId] = useState<string>(() => `TXN-${Date.now().toString(36).toUpperCase()}`)

  useLayoutEffect(() => {
    if (!open) return
    document.documentElement.setAttribute('data-platform-overlay', '')
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const background = Array.from(document.body.children).filter((element): element is HTMLElement =>
      element instanceof HTMLElement && element !== layerRef.current).map(element => acquireOverlayInert(element))
    backRef.current?.focus()
    return () => {
      document.documentElement.removeAttribute('data-platform-overlay')
      for (const release of background) release()
      if (previousFocus?.isConnected) previousFocus.focus()
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    setRemainingSec(300)
    setConfirmed(false)
    setRefId(`TXN-${Date.now().toString(36).toUpperCase()}`)
    const timer = window.setInterval(() => {
      setRemainingSec(prev => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onClose])

  const effectiveAmount = useMemo(() => {
    if (customInput.trim() === '') return amount
    const parsed = Number.parseFloat(customInput)
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : amount
  }, [amount, customInput])

  const upiUri = useMemo(
    () => `upi://pay?pa=${vpa}&pn=${encodeURIComponent(merchantName)}&am=${effectiveAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Aethroxis ${refId}`)}`,
    [vpa, merchantName, effectiveAmount, refId],
  )
  const qr = useMemo(() => encodeQrPath(upiUri), [upiUri])

  if (!open) return null

  const mins = Math.floor(remainingSec / 60).toString().padStart(2, '0')
  const secs = (remainingSec % 60).toString().padStart(2, '0')

  const handleConfirm = () => {
    recordLocalTopUp(effectiveAmount, vpa, refId)
    setConfirmed(true)
    window.setTimeout(() => {
      onClose()
    }, 900)
  }

  const saveAccount = () => {
    const trimmedVpa = vpaDraft.trim()
    if (trimmedVpa.includes('@')) {
      saveUpiVpa(trimmedVpa)
      setVpa(trimmedVpa)
    }
    const trimmedName = nameDraft.trim()
    if (trimmedName) {
      saveUpiName(trimmedName)
      setMerchantName(trimmedName)
    }
    setEditingVpa(false)
  }

  return createPortal(
    <div
      ref={layerRef}
      className={css.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={t('upiModalTitle')}
    >
      <header className={css.header} data-window-drag>
        <div className={css.controls}>
          <span className={css.trafficLights} aria-hidden="true" />
          <button ref={backRef} type="button" className={css.back} onClick={onClose}>
            <IconChevronLeftOutlineRegular size={16} />
            {t('backToHarness')}
          </button>
        </div>
        <div className={css.headerBalance}>
          <span>{t('balance')}</span>
          <strong>{`₹${currentBalanceInr.toFixed(2)}`}</strong>
        </div>
      </header>

      <div className={css.viewport}>
        <div className={css.pageContainer}>
          <div className={css.pageHero}>
            <div>
              <h1 className={css.pageTitle}>{t('upiModalTitle')}</h1>
              <p className={css.pageSubtitle}>{t('upiPageSubtitle')}</p>
            </div>
            <span className={css.connectedPill}>{`${t('upiConnectedBadge')} · ${vpa}`}</span>
          </div>

          <div className={css.twoColumn}>
            <div className={css.panelCard}>
              <span className={css.sectionLabel}>{t('upiSelectAmount')}</span>
              <div className={css.tierGrid}>
                {PRESET_AMOUNTS.map((tier) => {
                  const active = customInput.trim() === '' && amount === tier.inr
                  return (
                    <button
                      key={tier.inr}
                      type="button"
                      className={`${css.tierBtn} ${active ? css.tierBtnActive : ''}`}
                      onClick={() => {
                        setCustomInput('')
                        setAmount(tier.inr)
                      }}
                    >
                      <span className={css.tierPrimary}>{`₹${tier.inr.toLocaleString('en-IN')}`}</span>
                      <span className={css.tierSub}>{tier.usd}</span>
                    </button>
                  )
                })}
              </div>

              <div className={css.customRow}>
                <span className={css.currencyPrefix}>{'₹'}</span>
                <Input
                  type="number"
                  min={1}
                  step={1}
                  value={customInput}
                  placeholder={t('upiCustomAmount')}
                  aria-label={t('upiCustomAmount')}
                  onChange={(event) => { setCustomInput(event.target.value) }}
                />
              </div>

              <div className={css.vpaCard}>
                <div className={css.vpaHeader}>
                  <span className={css.vpaLabel}>{t('upiMerchantLabel')}</span>
                  {!editingVpa && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setVpaDraft(vpa)
                        setNameDraft(merchantName)
                        setEditingVpa(true)
                      }}
                    >
                      {t('upiEditVpa')}
                    </Button>
                  )}
                </div>

                {editingVpa ? (
                  <div className={css.editFields}>
                    <Input
                      type="text"
                      value={vpaDraft}
                      aria-label={t('upiMerchantLabel')}
                      placeholder="yourname@okicici"
                      onChange={(event) => { setVpaDraft(event.target.value) }}
                    />
                    <Input
                      type="text"
                      value={nameDraft}
                      aria-label={t('upiAccountNameLabel')}
                      placeholder={t('upiAccountNameLabel')}
                      onChange={(event) => { setNameDraft(event.target.value) }}
                    />
                    <div className={css.vpaActions}>
                      <Button variant="primary" size="sm" onClick={saveAccount}>
                        {t('upiSaveVpa')}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => { setEditingVpa(false) }}>
                        {t('cancel')}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className={css.vpaMeta}>
                    <span className={css.vpaValue}>{vpa}</span>
                    <span className={css.accountOwner}>{merchantName}</span>
                    <div className={css.vpaActions}>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          try {
                            void navigator.clipboard.writeText(vpa).then(() => {
                              setCopied(true)
                              window.setTimeout(() => { setCopied(false) }, 1600)
                            }).catch(() => undefined)
                          } catch {
                            // Ignore clipboard unavailability in restricted environments.
                          }
                        }}
                      >
                        {copied ? t('upiCopiedVpa') : t('upiCopyVpa')}
                      </Button>
                      <a className={css.upiDeepLink} href={upiUri}>
                        {t('upiOpenApp')}
                      </a>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className={css.panelCard}>
              <div className={css.summaryCard}>
                <div className={css.summaryCaption}>{t('upiTotalAmount')}</div>
                <div className={css.summaryAmount}>{`₹${effectiveAmount.toLocaleString('en-IN')}.00`}</div>
                <div className={css.summarySub}>{t('upiZeroFee')}</div>
              </div>

              <div className={css.qrWrap}>
                <div className={css.qrBox}>
                  <svg
                    viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`}
                    width={204}
                    height={204}
                    shapeRendering="crispEdges"
                    role="img"
                    aria-label={t('upiModalTitle')}
                  >
                    <rect x={-2} y={-2} width={qr.size + 4} height={qr.size + 4} fill="#ffffff" rx={1} />
                    <path d={qr.path} fill="#111827" />
                  </svg>
                </div>
              </div>

              <div className={css.appsRow}>
                <span className={css.appPill}>{t('upiSupportedApps')}</span>
              </div>

              <div className={css.metaRow}>
                <span>{refId}</span>
                <span>{remainingSec > 0 ? `${t('upiExpiresIn')} ${mins}:${secs}` : t('upiExpired')}</span>
              </div>

              {confirmed && (
                <div className={css.successBanner} role="status">
                  {t('upiConfirmed')}
                </div>
              )}

              <div className={css.actionsRow}>
                <Button variant="outline" size="sm" onClick={onClose}>{t('cancel')}</Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={confirmed || effectiveAmount <= 0}
                  onClick={handleConfirm}
                >
                  {t('upiConfirmPay')}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
