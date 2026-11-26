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

type Currency = 'USD' | 'INR'
type PaymentMethod = 'paypal-card' | 'visa-master' | 'gpay-upi'

const USD_AMOUNTS = [2, 5, 10, 20, 50, 100, 500] as const
const INR_AMOUNTS = [175, 435, 870, 1740, 4350, 8700, 43500] as const
const INR_PER_USD = 87.5
const TAX_RATE = 0.06

export interface TopUpQrModalProps {
  open: boolean
  currentBalanceInr?: number
  onClose: () => void
  t: PropsLocale<'settings.account'>['t']
}

/**
 * Full-page Top up view matching the original single-column USD/INR top-up layout
 * with payment-method cards, connected merchant account footer, and next-step QR pay.
 */
export function TopUpQrModal({ open, currentBalanceInr = 0, onClose, t }: TopUpQrModalProps) {
  const layerRef = useRef<HTMLDivElement>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  const [currency, setCurrency] = useState<Currency>('USD')
  const [selectedUsd, setSelectedUsd] = useState<number>(2)
  const [selectedInr, setSelectedInr] = useState<number>(175)
  const [isCustom, setIsCustom] = useState(false)
  const [customInput, setCustomInput] = useState<string>('')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('paypal-card')
  const [showPricing, setShowPricing] = useState(false)
  const [step, setStep] = useState<'select' | 'pay'>('select')

  const [vpa, setVpa] = useState<string>(() => loadSavedUpiVpa())
  const [merchantName, setMerchantName] = useState<string>(() => loadSavedUpiName())
  const [editingAccount, setEditingAccount] = useState(false)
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
    setStep('select')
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

  const baseAmount = useMemo(() => {
    if (isCustom) {
      const parsed = Number.parseFloat(customInput)
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
    }
    return currency === 'USD' ? selectedUsd : selectedInr
  }, [currency, isCustom, customInput, selectedUsd, selectedInr])

  const taxAmount = useMemo(() => Math.round(baseAmount * TAX_RATE * 100) / 100, [baseAmount])
  const totalAmount = useMemo(() => Math.round((baseAmount + taxAmount) * 100) / 100, [baseAmount, taxAmount])
  const payableInr = useMemo(
    () => (currency === 'USD' ? Math.round(totalAmount * INR_PER_USD) : Math.round(totalAmount)),
    [currency, totalAmount],
  )
  const creditInr = useMemo(
    () => (currency === 'USD' ? Math.round(baseAmount * INR_PER_USD) : Math.round(baseAmount)),
    [currency, baseAmount],
  )

  const upiUri = useMemo(
    () => `upi://pay?pa=${vpa}&pn=${encodeURIComponent(merchantName)}&am=${Math.max(1, payableInr).toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Aethroxis ${refId}`)}`,
    [vpa, merchantName, payableInr, refId],
  )
  const qr = useMemo(() => encodeQrPath(upiUri), [upiUri])

  if (!open) return null

  const symbol = currency === 'USD' ? '$' : '₹'
  const mins = Math.floor(remainingSec / 60).toString().padStart(2, '0')
  const secs = (remainingSec % 60).toString().padStart(2, '0')

  const handleConfirm = () => {
    if (creditInr <= 0) return
    recordLocalTopUp(creditInr, vpa, refId)
    setConfirmed(true)
    window.setTimeout(() => {
      onClose()
    }, 900)
  }

  const saveAccount = () => {
    const trimmedVpa = vpaDraft.trim()
    if (trimmedVpa) {
      saveUpiVpa(trimmedVpa)
      setVpa(trimmedVpa)
    }
    const trimmedName = nameDraft.trim()
    if (trimmedName) {
      saveUpiName(trimmedName)
      setMerchantName(trimmedName)
    }
    setEditingAccount(false)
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
        <span className={css.summaryCaption}>{`${t('balance')}: ₹${currentBalanceInr.toFixed(2)}`}</span>
      </header>

      <div className={css.viewport}>
        <div className={css.centeredColumn}>
          <h1 className={css.pageTitle}>{t('upiModalTitle')}</h1>

          {step === 'select' ? (
            <>
              <div className={css.currencyTrack} role="tablist" aria-label="Currency">
                <button
                  type="button"
                  role="tab"
                  aria-selected={currency === 'USD'}
                  className={`${css.currencyTab} ${currency === 'USD' ? css.currencyTabActive : ''}`}
                  onClick={() => {
                    setCurrency('USD')
                    setIsCustom(false)
                    setCustomInput('')
                  }}
                >
                  USD
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={currency === 'INR'}
                  className={`${css.currencyTab} ${currency === 'INR' ? css.currencyTabActive : ''}`}
                  onClick={() => {
                    setCurrency('INR')
                    setIsCustom(false)
                    setCustomInput('')
                  }}
                >
                  INR
                </button>
              </div>

              <div className={css.fieldGroup}>
                <span className={css.fieldLabel}>{t('upiSelectAmount')}</span>
                <div className={css.amountRow}>
                  {(currency === 'USD' ? USD_AMOUNTS : INR_AMOUNTS).map((value) => {
                    const active = !isCustom && (currency === 'USD' ? selectedUsd === value : selectedInr === value)
                    return (
                      <button
                        key={value}
                        type="button"
                        className={`${css.amountPill} ${active ? css.amountPillActive : ''}`}
                        onClick={() => {
                          setIsCustom(false)
                          setCustomInput('')
                          if (currency === 'USD') setSelectedUsd(value)
                          else setSelectedInr(value)
                        }}
                      >
                        {currency === 'USD' ? `$${value}` : `₹${value.toLocaleString('en-IN')}`}
                      </button>
                    )
                  })}
                  <button
                    type="button"
                    className={`${css.amountPill} ${isCustom ? css.amountPillActive : ''}`}
                    onClick={() => { setIsCustom(true) }}
                  >
                    {t('upiCustomPill')}
                  </button>
                  <button
                    type="button"
                    className={css.pricingLink}
                    onClick={() => { setShowPricing(prev => !prev) }}
                  >
                    {t('upiPricingLabel')}
                  </button>
                </div>

                {showPricing && (
                  <div className={css.pricingHint}>{t('upiPricingNote')}</div>
                )}

                {isCustom && (
                  <div className={css.customInputRow}>
                    <span className={css.currencySymbol}>{symbol}</span>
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
                )}
              </div>

              <div className={css.totalBlock}>
                <span className={css.fieldLabel}>{t('upiTotalLabel')}</span>
                <div className={css.totalAmount}>{`${symbol}${totalAmount.toFixed(2)}`}</div>
                <span className={css.totalBreakdown}>
                  {`Total excluding tax ${symbol}${baseAmount.toFixed(2)} + ${currency === 'USD' ? 'VAT' : 'GST'}(6%) ${symbol}${taxAmount.toFixed(2)}`}
                </span>
              </div>

              <div className={css.fieldGroup}>
                <span className={css.fieldLabel}>{t('upiPaymentMethodLabel')}</span>
                <div className={css.methodsList}>
                  <button
                    type="button"
                    className={`${css.methodRow} ${paymentMethod === 'paypal-card' ? css.methodRowActive : ''}`}
                    onClick={() => { setPaymentMethod('paypal-card') }}
                  >
                    <span className={css.methodLogos}>
                      <span style={{ color: '#003087', fontWeight: 700, fontStyle: 'italic' }}>PayPal</span>
                      <span className={css.methodDivider}>/</span>
                      <span>{t('upiMethodPayPalCard')}</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`${css.methodRow} ${paymentMethod === 'visa-master' ? css.methodRowActive : ''}`}
                    onClick={() => { setPaymentMethod('visa-master') }}
                  >
                    <span className={css.methodLogos}>
                      <span style={{ color: '#1a1f71', fontWeight: 800, letterSpacing: '0.03em' }}>VISA</span>
                      <span className={css.methodDivider}>/</span>
                      <span>mastercard</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`${css.methodRow} ${paymentMethod === 'gpay-upi' ? css.methodRowActive : ''}`}
                    onClick={() => { setPaymentMethod('gpay-upi') }}
                  >
                    <span className={css.methodLogos}>
                      <span style={{ fontWeight: 600 }}>G Pay</span>
                      <span className={css.methodDivider}>/</span>
                      <span>PhonePe • UPI</span>
                    </span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                className={css.nextStepBtn}
                disabled={baseAmount <= 0}
                onClick={() => { setStep('pay') }}
              >
                {t('upiNextStep')}
              </button>
            </>
          ) : (
            <div className={css.checkoutCard}>
              <div className={css.summaryCard}>
                <div className={css.summaryCaption}>{t('upiTotalAmount')}</div>
                <div className={css.summaryAmount}>
                  {currency === 'USD'
                    ? `$${totalAmount.toFixed(2)} (₹${payableInr.toLocaleString('en-IN')}.00)`
                    : `₹${totalAmount.toFixed(2)}`}
                </div>
                <div className={css.summarySub}>
                  {`${t('upiAmountGoesTo')}: ${vpa} (${merchantName})`}
                </div>
              </div>

              <div className={css.qrWrap}>
                <div className={css.qrBox}>
                  <svg
                    viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`}
                    width={196}
                    height={196}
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
                <Button variant="outline" size="sm" onClick={() => { setStep('select') }}>
                  {t('upiBackStep')}
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={confirmed || creditInr <= 0}
                  onClick={handleConfirm}
                >
                  {t('upiConfirmPay')}
                </Button>
              </div>
            </div>
          )}

          <div className={css.accountFooter}>
            <div className={css.accountFooterLine}>
              <span>{`${t('upiAmountGoesTo')} ${vpa}`}</span>
              <button
                type="button"
                className={css.inlineEditBtn}
                onClick={() => {
                  setVpaDraft(vpa)
                  setNameDraft(merchantName)
                  setEditingAccount(prev => !prev)
                }}
              >
                {t('upiEditVpa')}
              </button>
            </div>

            {editingAccount && (
              <div className={css.vpaEditorCard}>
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
                  <Button variant="outline" size="sm" onClick={() => { setEditingAccount(false) }}>
                    {t('cancel')}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
