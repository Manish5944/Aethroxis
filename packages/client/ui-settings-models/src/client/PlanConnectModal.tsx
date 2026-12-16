/**
 * Interactive OAuth connection modal for subscription plans (`ChatGPT`, `Claude`,
 * `Grok`, and `More plans`). Renders authorization notices (`url`, device `code`
 * with copy button), active text/secret/select prompts, and live settlement.
 */

import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button, IconCopyOutlineRegular, IconGlobeOutlineRegular, Modal } from '@aethroxis/client-ui-primitives'
import type { AiPlanConnectAttemptView, AiPlanInfo } from '@aethroxis/api-remotes/client'
import type { en } from './locales.ts'
import { ProviderLogo } from './ProviderLogo.tsx'
import styles from './AiPlanSection.module.css'

/** Props for {@link PlanConnectModal}. */
export interface PlanConnectModalProps {
  /** Active or recently settled attempt snapshot; modal is closed when `undefined`. */
  readonly attempt: AiPlanConnectAttemptView | undefined
  /** Descriptor of the plan being connected. */
  readonly plan: AiPlanInfo | undefined
  /** Localized copy function. */
  readonly t: (key: keyof typeof en) => string
  /** Submit a prompt answer (`text`, `secret`, or chosen option id). */
  readonly onSubmitPrompt: (answer: string) => void | Promise<void>
  /** Abort an active attempt cleanly. */
  readonly onCancelAttempt: () => void | Promise<void>
  /** Dismiss a settled (`authorized`, `failed`, `cancelled`) modal. */
  readonly onDismiss: () => void
  /** Restart the OAuth attempt after a failure. */
  readonly onRetry: () => void | Promise<void>
}

function formatPlanCopy(template: string, planName: string): string {
  return template.replace('{plan}', planName)
}

/** Open the authorization URL cleanly in a new browser tab or desktop window. */
function openAuthUrl(url: string): void {
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
}

/** Copy device code cleanly when Clipboard API is exposed. */
async function copyDeviceCode(code: string): Promise<void> {
  if (typeof navigator !== 'undefined') {
    await navigator.clipboard.writeText(code)
  }
}

/** Modal dialog mediating browser OAuth URLs, device codes, and follow-up prompts. */
export function PlanConnectModal({
  attempt,
  plan,
  t,
  onSubmitPrompt,
  onCancelAttempt,
  onDismiss,
  onRetry,
}: PlanConnectModalProps) {
  const [answer, setAnswer] = useState('')
  const [copiedCode, setCopiedCode] = useState<string | undefined>()
  const [submitting, setSubmitting] = useState(false)
  const openedUrlsRef = useRef<Set<string>>(new Set())

  useEffect(() => {
    setAnswer('')
    setSubmitting(false)
  }, [attempt?.prompt?.promptId])

  useEffect(() => {
    setCopiedCode(undefined)
    openedUrlsRef.current.clear()
  }, [attempt?.attemptId])

  useEffect(() => {
    if (attempt === undefined) return
    if (attempt.status !== 'authorizing' && attempt.status !== 'prompting') return
    for (const notice of attempt.notices) {
      if (notice.url !== undefined && !openedUrlsRef.current.has(notice.url)) {
        openedUrlsRef.current.add(notice.url)
        openAuthUrl(notice.url)
      }
    }
  }, [attempt])

  const open = attempt !== undefined
  const planName = plan?.name ?? attempt?.planId ?? ''
  const isSettled = attempt?.status === 'authorized' || attempt?.status === 'failed' || attempt?.status === 'cancelled'

  let title = ''
  if (attempt !== undefined) {
    if (attempt.status === 'authorized') title = formatPlanCopy(t('aiPlanModalAuthorizedTitle'), planName)
    else if (attempt.status === 'failed') title = formatPlanCopy(t('aiPlanModalFailedTitle'), planName)
    else title = formatPlanCopy(t('aiPlanModalSigningInTitle'), planName)
  }

  const handleClose = (): void => {
    if (attempt === undefined) return
    if (isSettled) onDismiss()
    else void onCancelAttempt()
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (submitting) return
    setSubmitting(true)
    try {
      await onSubmitPrompt(answer)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={title}
      closeLabel={t('close')}
      footer={attempt === undefined ? null : (
        <>
          {!isSettled ? (
            <Button variant="outline" onClick={() => { void onCancelAttempt() }}>
              {t('aiPlanModalCancel')}
            </Button>
          ) : null}
          {attempt.status === 'failed' ? (
            <Button variant="outline" onClick={() => { void onRetry() }}>
              {t('aiPlanModalRetry')}
            </Button>
          ) : null}
          {isSettled ? (
            <Button variant="outline" data-modal-autofocus onClick={onDismiss}>
              {t('aiPlanModalDone')}
            </Button>
          ) : null}
        </>
      )}
    >
      {attempt === undefined ? null : (
        <div className={styles['dialogBody']}>
          {plan !== undefined ? (
            <div className={styles['planIdentity']}>
              <span className={styles['planLogoBox']}>
                <ProviderLogo variant={plan.id} size={18} />
              </span>
              <span className={styles['planMeta']}>
                <span className={styles['planName']}>{plan.name}</span>
                <span className={styles['planDesc']}>{plan.description}</span>
              </span>
            </div>
          ) : null}

          {attempt.notices.map((notice, index) => (
            <div key={index} className={styles['noticeCard']}>
              <p className={styles['noticeMessage']}>{notice.message}</p>
              {notice.code !== undefined ? (() => {
                const code = notice.code
                return (
                  <div className={styles['codeRow']}>
                    <code className={styles['codePill']}>{code}</code>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        void copyDeviceCode(code).then(() => { setCopiedCode(code) })
                      }}
                    >
                      <IconCopyOutlineRegular size={14} />
                      {copiedCode === code ? t('aiPlanModalCodeCopied') : t('aiPlanModalCopyCode')}
                    </Button>
                  </div>
                )
              })() : null}
              {notice.url !== undefined ? (() => {
                const targetUrl = notice.url
                return (
                  <div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => { openAuthUrl(targetUrl) }}
                    >
                      <IconGlobeOutlineRegular size={14} />
                      {t('aiPlanModalOpenBrowser')}
                    </Button>
                  </div>
                )
              })() : null}
            </div>
          ))}

          {attempt.prompt !== undefined ? (
            attempt.prompt.kind === 'select' && attempt.prompt.options !== undefined ? (
              <div className={styles['selectOptions']}>
                <p className={styles['noticeMessage']}>{attempt.prompt.message}</p>
                {attempt.prompt.options.map(option => (
                  <Button
                    key={option.id}
                    variant="outline"
                    disabled={submitting}
                    onClick={() => {
                      setSubmitting(true)
                      void Promise.resolve(onSubmitPrompt(option.id)).finally(() => { setSubmitting(false) })
                    }}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            ) : (
              <form className={styles['dialogBody']} onSubmit={(event) => { void handleSubmit(event) }}>
                <p className={styles['noticeMessage']}>{attempt.prompt.message}</p>
                <input
                  className={styles['inputField']}
                  type={attempt.prompt.kind === 'secret' ? 'password' : 'text'}
                  value={answer}
                  placeholder={attempt.prompt.placeholder ?? t('aiPlanModalPlaceholder')}
                  aria-label={attempt.prompt.message}
                  onChange={(event) => { setAnswer(event.target.value) }}
                  autoFocus
                />
                <div className={styles['footerActions']}>
                  <Button type="submit" variant="outline" disabled={submitting}>
                    {t('aiPlanModalSubmit')}
                  </Button>
                </div>
              </form>
            )
          ) : null}

          {attempt.status === 'authorizing' && attempt.notices.length === 0 ? (
            <p className={styles['intro']} role="status">{t('aiPlanModalWaiting')}</p>
          ) : null}

          {attempt.error !== undefined ? (
            <p className={styles['errorText']} role="alert">{attempt.error}</p>
          ) : null}
        </div>
      )}
    </Modal>
  )
}
