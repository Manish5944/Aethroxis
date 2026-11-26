import { useEffect, useMemo, useState } from 'react'
import { Button, Input, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import {
  encodeQrPath,
  loadSavedUpiName,
  loadSavedUpiVpa,
  recordLocalTopUp,
  saveUpiVpa,
} from './upi-qr.ts'
import css from './TopUpQrModal.module.css'

const PRESET_AMOUNTS = [175, 435, 870, 1740, 4350, 8700, 43500] as const

export interface TopUpQrModalProps {
  open: boolean
  onClose: () => void
  t: PropsLocale<'settings.account'>['t']
}

/**
 * In-app UPI / PhonePe QR recharge dialog: pick or enter any INR amount and scan
 * the generated dynamic UPI QR code without opening external DeepSeek URLs.
 */
export function TopUpQrModal({ open, onClose, t }: TopUpQrModalProps) {
  const [amount, setAmount] = useState<number>(175)
  const [customInput, setCustomInput] = useState<string>('')
  const [vpa, setVpa] = useState<string>(() => loadSavedUpiVpa())
  const [editingVpa, setEditingVpa] = useState(false)
  const [vpaDraft, setVpaDraft] = useState<string>(() => loadSavedUpiVpa())
  const [copied, setCopied] = useState(false)
  const [remainingSec, setRemainingSec] = useState(300)
  const [confirmed, setConfirmed] = useState(false)
  const [refId, setRefId] = useState<string>(() => `TXN-${Date.now().toString(36).toUpperCase()}`)

  useEffect(() => {
    if (!open) return
    setRemainingSec(300)
    setConfirmed(false)
    setRefId(`TXN-${Date.now().toString(36).toUpperCase()}`)
    const timer = window.setInterval(() => {
      setRemainingSec(prev => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => { window.clearInterval(timer) }
  }, [open])

  const effectiveAmount = useMemo(() => {
    if (customInput.trim() === '') return amount
    const parsed = Number.parseFloat(customInput)
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : amount
  }, [amount, customInput])

  const merchantName = useMemo(() => loadSavedUpiName(), [])
  const qr = useMemo(() => {
    const uri = `upi://pay?pa=${vpa}&pn=${encodeURIComponent(merchantName)}&am=${effectiveAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Aethroxis ${refId}`)}`
    return encodeQrPath(uri)
  }, [vpa, merchantName, effectiveAmount, refId])

  const mins = Math.floor(remainingSec / 60).toString().padStart(2, '0')
  const secs = (remainingSec % 60).toString().padStart(2, '0')

  const handleConfirm = () => {
    recordLocalTopUp(effectiveAmount, vpa, refId)
    setConfirmed(true)
    window.setTimeout(() => {
      onClose()
    }, 1100)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('upiModalTitle')}
      closeLabel={t('close')}
      footer={(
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
      )}
    >
      <div className={css.modalBody}>
        <div className={css.amountSection}>
          <span className={css.sectionLabel}>{t('upiSelectAmount')}</span>
          <div className={css.tierGrid}>
            {PRESET_AMOUNTS.map((tier) => {
              const active = customInput.trim() === '' && amount === tier
              return (
                <button
                  key={tier}
                  type="button"
                  className={`${css.tierBtn} ${active ? css.tierBtnActive : ''}`}
                  onClick={() => {
                    setCustomInput('')
                    setAmount(tier)
                  }}
                >
                  {`₹${tier.toLocaleString('en-IN')}`}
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
        </div>

        <div className={css.summaryCard}>
          <div className={css.summaryCaption}>{t('upiTotalAmount')}</div>
          <div className={css.summaryAmount}>{`₹${effectiveAmount.toLocaleString('en-IN')}.00`}</div>
          <div className={css.summarySub}>{t('upiZeroFee')}</div>
        </div>

        <div className={css.qrWrap}>
          <div className={css.qrBox}>
            <svg
              viewBox={`-2 -2 ${qr.size + 4} ${qr.size + 4}`}
              width={184}
              height={184}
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

        <div className={css.vpaCard}>
          <div className={css.vpaMeta}>
            <span className={css.vpaLabel}>{t('upiMerchantLabel')}</span>
            {editingVpa ? (
              <Input
                type="text"
                value={vpaDraft}
                aria-label={t('upiMerchantLabel')}
                onChange={(event) => { setVpaDraft(event.target.value) }}
              />
            ) : (
              <span className={css.vpaValue}>{vpa}</span>
            )}
          </div>
          <div className={css.vpaActions}>
            {editingVpa ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const trimmed = vpaDraft.trim()
                  if (trimmed.includes('@')) {
                    saveUpiVpa(trimmed)
                    setVpa(trimmed)
                  }
                  setEditingVpa(false)
                }}
              >
                {t('upiSaveVpa')}
              </Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setVpaDraft(vpa)
                    setEditingVpa(true)
                  }}
                >
                  {t('upiEditVpa')}
                </Button>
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
              </>
            )}
          </div>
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
      </div>
    </Modal>
  )
}
