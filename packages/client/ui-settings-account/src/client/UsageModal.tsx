import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { formatBalance } from './formatBalance.ts'
import type { LocalWalletState } from './upi-qr.ts'
import css from './TopUpQrModal.module.css'

export interface UsageModalProps {
  open: boolean
  onClose: () => void
  onOpenTopUp: () => void
  wallet: LocalWalletState
  t: PropsLocale<'settings.account'>['t']
}

/**
 * In-app wallet balance and recharge history modal replacing external Platform links.
 */
export function UsageModal({ open, onClose, onOpenTopUp, wallet, t }: UsageModalProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('usageModalTitle')}
      closeLabel={t('close')}
      footer={(
        <div className={css.actionsRow}>
          <Button variant="outline" size="sm" onClick={onClose}>{t('close')}</Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              onClose()
              onOpenTopUp()
            }}
          >
            {t('topUp')}
          </Button>
        </div>
      )}
    >
      <div className={css.modalBody}>
        <div className={css.summaryCard}>
          <div className={css.summaryCaption}>{t('usageLocalWallet')}</div>
          <div className={css.summaryAmount}>{formatBalance(wallet.balanceInr.toFixed(2), '₹')}</div>
        </div>

        <div className={css.historyList}>
          {wallet.history.length === 0 ? (
            <div className={css.emptyHistory}>{t('usageEmpty')}</div>
          ) : (
            wallet.history.map(item => (
              <div key={item.refId} className={css.historyItem}>
                <div className={css.historyLeft}>
                  <span className={css.historyRef}>{item.refId}</span>
                  <span className={css.historyDate}>
                    {`${item.vpa} • ${new Date(item.timestamp).toLocaleString()}`}
                  </span>
                </div>
                <span className={css.historyAmount}>{`+${formatBalance(item.amountInr.toFixed(2), '₹')}`}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  )
}
