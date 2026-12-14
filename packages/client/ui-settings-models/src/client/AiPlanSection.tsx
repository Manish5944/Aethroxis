/**
 * Settings -> Ai Plan section modeled on OpenBot's AI plan & free-models flow:
 * 1. Root 2-choice grouped card (`Use free models` & `Use my AI subscription`)
 * 2. Free models screen downloading/managing `@opencode/cli` (`opencode-free`)
 * 3. Connect your plan screen (`ChatGPT`, `Claude`, `Grok` + searchable `More plans` modal)
 */

import { useEffect, useState } from 'react'
import {
  Button,
  IconChevronLeftOutlineRegular,
  IconChevronRightOutlineRegular,
  Modal,
} from '@aethroxis/client-ui-primitives'
import type { InjectFace } from '@aethroxis/client-ui-slots'
import type { AiPlanFreeRuntimeState, AiPlanId, AiPlanInfo } from '@aethroxis/api-remotes/client'
import type { AiPlanStore } from './ai-plan-store.ts'
import type { en } from './locales.ts'
import { PlanConnectModal } from './PlanConnectModal.tsx'
import { ProviderLogo } from './ProviderLogo.tsx'
import styles from './AiPlanSection.module.css'

/** Injected dependencies supplied by `@aethroxis/client-ui-settings-models`. */
export interface AiPlanSectionInjected {
  /** Section state store backed by `ctx.remote.aiPlan`. */
  readonly controller: AiPlanStore
  /** Reactive store handle consumed via `useSyncExternalStore`. */
  hooks: {
    snapshot: AiPlanStore['store']
  }
  /** Section localization lookup. */
  readonly t: (key: keyof typeof en) => string
}

/** Props passed to {@link AiPlanSection} from the Settings slot outlet. */
export type AiPlanSectionProps = Partial<InjectFace<AiPlanSectionInjected>>

function phaseLabel(
  free: AiPlanFreeRuntimeState,
  t: (key: keyof typeof en) => string,
): string {
  switch (free.phase) {
    case 'fetching_metadata': return t('aiPlanFreePhaseMeta')
    case 'downloading':
      return t('aiPlanFreePhaseDownload').replace('{percent}', String(free.progressPercent ?? 15))
    case 'extracting': return t('aiPlanFreePhaseExtract')
    case 'verifying': return t('aiPlanFreePhaseVerify')
    default: return t('aiPlanFreeInstalling')
  }
}

/** Render a single plan connector row with its brand logo and action controls. */
function PlanConnectorRow({
  plan,
  busyPlanId,
  t,
  onConnect,
  onDisconnect,
}: {
  readonly plan: AiPlanInfo
  readonly busyPlanId: AiPlanId | undefined
  readonly t: (key: keyof typeof en) => string
  readonly onConnect: (planId: AiPlanId) => void
  readonly onDisconnect: (planId: AiPlanId) => void
}) {
  const isBusy = busyPlanId === plan.id || plan.inFlight
  return (
    <div className={styles['planRow']} data-plan-row={plan.id}>
      <div className={styles['planIdentity']}>
        <span className={styles['planLogoBox']}>
          <ProviderLogo variant={plan.id} size={18} />
        </span>
        <div className={styles['planMeta']}>
          <div className={styles['planNameRow']}>
            <span className={styles['planName']}>{plan.name}</span>
            {plan.connected ? (
              <span className={styles['badgeConnected']}>{t('aiPlanConnectedBadge')}</span>
            ) : null}
            {plan.routeActive ? (
              <span className={styles['badgeNeutral']}>{t('aiPlanActiveRouteBadge')}</span>
            ) : null}
          </div>
          <span className={styles['planDesc']}>{plan.description}</span>
        </div>
      </div>

      <div className={styles['planActions']}>
        {plan.connected ? (
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={isBusy || !plan.available}
              onClick={() => { onConnect(plan.id) }}
            >
              {isBusy ? t('aiPlanConnectingCta') : t('aiPlanReconnect')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={isBusy}
              onClick={() => { onDisconnect(plan.id) }}
            >
              {t('aiPlanDisconnect')}
            </Button>
          </>
        ) : (
          <Button
            variant="outline"
            size="sm"
            disabled={isBusy || !plan.available}
            onClick={() => { onConnect(plan.id) }}
          >
            {isBusy
              ? t('aiPlanConnectingCta')
              : plan.available
                ? t('aiPlanConnectCta')
                : t('aiPlanUnavailable')}
          </Button>
        )}
      </div>
    </div>
  )
}

/** Ai Plan settings page: free OpenCode runtime + AI subscription OAuth connectors. */
export function AiPlanSection({ controller, useSnapshot, t }: AiPlanSectionProps) {
  if (controller === undefined || useSnapshot === undefined || t === undefined) return null
  return <AiPlanSectionInner controller={controller} useSnapshot={useSnapshot} t={t} />
}

function AiPlanSectionInner({
  controller,
  useSnapshot,
  t,
}: InjectFace<AiPlanSectionInjected>) {
  const state = useSnapshot(value => value)
  const [confirmUninstall, setConfirmUninstall] = useState(false)

  useEffect(() => {
    void controller.load()
  }, [controller])

  const plans = state.data?.plans ?? []
  const freeModels = state.data?.freeModels
  const defaultModel = state.data?.defaultModel
  const activeAttempt = state.attempt
  const activeAttemptPlan = activeAttempt === undefined
    ? undefined
    : plans.find(plan => plan.id === activeAttempt.planId)

  const featuredPlans = plans.filter(plan => plan.group === 'featured')
  const connectedMorePlans = plans.filter(plan => plan.group === 'more' && (plan.connected || plan.routeActive))
  const visiblePlans = [...featuredPlans, ...connectedMorePlans]

  const query = state.searchQuery.trim().toLowerCase()
  const morePlans = plans.filter(plan => plan.group === 'more')
  const filteredMorePlans = query.length === 0
    ? morePlans
    : morePlans.filter(plan =>
      plan.name.toLowerCase().includes(query) || plan.description.toLowerCase().includes(query))

  return (
    <div className={styles['section']} data-section="ai-plan">
      {state.view === 'root' ? (
        <>
          <div className={styles['header']}>
            <h2 className={styles['title']}>{t('aiPlanTitle')}</h2>
            <p className={styles['intro']}>{t('aiPlanIntro')}</p>
          </div>

          {state.error !== undefined ? (
            <p className={styles['errorText']} role="alert">{state.error}</p>
          ) : null}

          <div className={styles['choiceGroup']}>
            <button
              type="button"
              className={styles['choiceRow']}
              data-ai-plan-choice="free"
              onClick={() => { void controller.openFreeModels() }}
            >
              <span className={styles['choiceText']}>
                <span className={styles['planNameRow']}>
                  <span className={styles['choiceTitle']}>{t('aiPlanChoiceFreeTitle')}</span>
                  {freeModels?.status === 'installed' ? (
                    <span className={styles['badgeConnected']}>{t('aiPlanFreeReadyStatus')}</span>
                  ) : null}
                </span>
                <span className={styles['choiceHint']}>{t('aiPlanChoiceFreeHint')}</span>
              </span>
              <span className={styles['choiceTrailing']}>
                <ProviderLogo variant="opencode-free" size={18} />
                <IconChevronRightOutlineRegular size={16} />
              </span>
            </button>

            <button
              type="button"
              className={styles['choiceRow']}
              data-ai-plan-choice="subscription"
              onClick={() => { controller.openSubscriptionPlans() }}
            >
              <span className={styles['choiceText']}>
                <span className={styles['choiceTitle']}>{t('aiPlanChoiceSubTitle')}</span>
                <span className={styles['choiceHint']}>{t('aiPlanChoiceSubHint')}</span>
              </span>
              <span className={styles['choiceTrailing']}>
                <span className={styles['logoCluster']}>
                  <ProviderLogo variant="openai-codex" size={18} />
                  <ProviderLogo variant="anthropic" size={18} />
                  <ProviderLogo variant="xai" size={18} />
                </span>
                <IconChevronRightOutlineRegular size={16} />
              </span>
            </button>
          </div>
        </>
      ) : null}

      {state.view === 'free' ? (
        <>
          <div className={styles['backRow']}>
            <Button variant="ghost" size="sm" onClick={() => { controller.goRoot() }}>
              <IconChevronLeftOutlineRegular size={16} />
              {t('aiPlanBack')}
            </Button>
          </div>

          <div className={styles['header']}>
            <h2 className={styles['title']}>{t('aiPlanFreeTitle')}</h2>
            <p className={styles['intro']}>{t('aiPlanFreeSubtitle')}</p>
          </div>

          {state.error !== undefined ? (
            <p className={styles['errorText']} role="alert">{state.error}</p>
          ) : null}

          <div className={styles['freeCard']} data-opencode-status={freeModels?.status ?? 'not_installed'}>
            <div className={styles['freeTop']}>
              <div className={styles['planIdentity']}>
                <span className={styles['planLogoBox']}>
                  <ProviderLogo variant="opencode-free" size={18} />
                </span>
                <div className={styles['planMeta']}>
                  <div className={styles['planNameRow']}>
                    <span className={styles['planName']}>{t('aiPlanChoiceFreeTitle')}</span>
                    {freeModels?.status === 'installed' ? (
                      <span className={styles['badgeConnected']}>{t('aiPlanFreeReadyStatus')}</span>
                    ) : null}
                    {freeModels?.version !== undefined ? (
                      <span className={styles['badgeNeutral']}>
                        {t('aiPlanFreeVersionLabel').replace('{version}', freeModels.version)}
                      </span>
                    ) : null}
                  </div>
                  <span className={styles['planDesc']}>
                    {freeModels?.status === 'installing'
                      ? phaseLabel(freeModels, t)
                      : t('aiPlanChoiceFreeHint')}
                  </span>
                </div>
              </div>

              <div className={styles['planActions']}>
                {freeModels?.status === 'installing' ? (
                  <Button variant="outline" size="sm" onClick={() => { void controller.cancelFreeInstall() }}>
                    {t('aiPlanModalCancel')}
                  </Button>
                ) : null}
                {freeModels?.status === 'error' ? (
                  <Button variant="outline" size="sm" onClick={() => { void controller.startFreeInstall() }}>
                    {t('aiPlanFreeRetry')}
                  </Button>
                ) : null}
                {(freeModels === undefined || freeModels.status === 'not_installed') ? (
                  <Button variant="outline" size="sm" onClick={() => { void controller.startFreeInstall() }}>
                    {t('aiPlanFreeInstallCta')}
                  </Button>
                ) : null}
                {freeModels?.status === 'installed' ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => { setConfirmUninstall(true) }}
                  >
                    {t('aiPlanFreeUninstall')}
                  </Button>
                ) : null}
              </div>
            </div>

            {freeModels?.status === 'installing' ? (
              <div className={styles['progressTrack']} role="progressbar" aria-valuenow={freeModels.progressPercent ?? 0} aria-valuemin={0} aria-valuemax={100}>
                <div
                  className={styles['progressFill']}
                  style={{ width: `${String(freeModels.progressPercent ?? 10)}%` }}
                />
              </div>
            ) : null}

            {freeModels?.error !== undefined ? (
              <p className={styles['errorText']} role="alert">{freeModels.error}</p>
            ) : null}

            {freeModels?.status === 'installed' ? (
              freeModels.models.length === 0 ? (
                <p className={styles['intro']}>{t('aiPlanFreeNoModels')}</p>
              ) : (
                <ul className={styles['modelList']}>
                  {freeModels.models.map((model) => {
                    const isDefault = defaultModel !== undefined
                      && defaultModel.provider === freeModels.provider
                      && defaultModel.model === model.id
                    return (
                      <li key={model.id} className={styles['modelItem']}>
                        <div className={styles['modelItemText']}>
                          <span className={styles['modelItemName']}>{model.name}</span>
                          <span className={styles['modelItemId']}>{model.id}</span>
                        </div>
                        {isDefault ? (
                          <span className={styles['badgeConnected']}>{t('aiPlanFreeDefaultActive')}</span>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => { void controller.selectDefaultModel(freeModels.provider, model.id) }}
                          >
                            {t('aiPlanFreeUseDefault')}
                          </Button>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )
            ) : null}
          </div>
        </>
      ) : null}

      {state.view === 'plans' ? (
        <>
          <div className={styles['backRow']}>
            <Button variant="ghost" size="sm" onClick={() => { controller.goRoot() }}>
              <IconChevronLeftOutlineRegular size={16} />
              {t('aiPlanBack')}
            </Button>
          </div>

          <div className={styles['header']}>
            <h2 className={styles['title']}>{t('aiPlanConnectTitle')}</h2>
            <p className={styles['intro']}>{t('aiPlanConnectSubtitle')}</p>
          </div>

          {state.error !== undefined ? (
            <p className={styles['errorText']} role="alert">{state.error}</p>
          ) : null}

          <div className={styles['planList']}>
            {visiblePlans.map(plan => (
              <PlanConnectorRow
                key={plan.id}
                plan={plan}
                busyPlanId={state.busyPlanId}
                t={t}
                onConnect={(planId) => { void controller.connectPlan(planId) }}
                onDisconnect={(planId) => { void controller.disconnectPlan(planId) }}
              />
            ))}
          </div>

          <div className={styles['footerActions']}>
            <Button
              variant="outline"
              onClick={() => { controller.setMoreOpen(true) }}
              data-ai-plan-more-button=""
            >
              {t('aiPlanMorePlans')}
            </Button>
          </div>
        </>
      ) : null}

      <Modal
        open={state.moreOpen}
        onClose={() => { controller.setMoreOpen(false) }}
        title={t('aiPlanMoreTitle')}
        description={t('aiPlanMoreSubtitle')}
        closeLabel={t('close')}
        footer={(
          <Button variant="outline" onClick={() => { controller.setMoreOpen(false) }}>
            {t('close')}
          </Button>
        )}
      >
        <div className={styles['dialogBody']}>
          <input
            className={styles['inputField']}
            type="search"
            value={state.searchQuery}
            placeholder={t('aiPlanMoreSearch')}
            aria-label={t('aiPlanMoreSearch')}
            onChange={(event) => { controller.setSearchQuery(event.target.value) }}
          />
          {filteredMorePlans.length === 0 ? (
            <p className={styles['intro']} role="status">{t('aiPlanMoreEmpty')}</p>
          ) : (
            <div className={styles['planList']}>
              {filteredMorePlans.map(plan => (
                <PlanConnectorRow
                  key={plan.id}
                  plan={plan}
                  busyPlanId={state.busyPlanId}
                  t={t}
                  onConnect={(planId) => { void controller.connectPlan(planId) }}
                  onDisconnect={(planId) => { void controller.disconnectPlan(planId) }}
                />
              ))}
            </div>
          )}
        </div>
      </Modal>

      <PlanConnectModal
        attempt={activeAttempt}
        plan={activeAttemptPlan}
        t={t}
        onSubmitPrompt={answer => controller.submitPrompt(answer)}
        onCancelAttempt={() => controller.cancelAttempt()}
        onDismiss={() => { controller.dismissAttempt() }}
        onRetry={() => activeAttempt === undefined ? Promise.resolve() : controller.connectPlan(activeAttempt.planId)}
      />

      <Modal
        open={confirmUninstall}
        onClose={() => { setConfirmUninstall(false) }}
        title={t('aiPlanFreeUninstall')}
        description={t('aiPlanFreeSubtitle')}
        closeLabel={t('close')}
        footer={(
          <>
            <Button variant="outline" onClick={() => { setConfirmUninstall(false) }}>
              {t('cancel')}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmUninstall(false)
                void controller.uninstallFreeModels()
              }}
            >
              {t('aiPlanFreeUninstall')}
            </Button>
          </>
        )}
      >
        {null}
      </Modal>
    </div>
  )
}
