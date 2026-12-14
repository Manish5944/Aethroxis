/**
 * Settings -> Ai Plan section faithfully implementing OpenBot's 3-screen flow:
 * 1. Root 2-choice card (`Use free models` & `Use my AI subscription`) with live OpenCode download progress
 * 2. Free models screen downloading/managing `@opencode/cli` (`opencode-free`)
 * 3. Connect your plan screen (`ChatGPT`, `Claude`, `Gemini` + searchable `More providers` dialog)
 *
 * Only downloadable / subscription-connectable platforms appear here; API-key-only
 * providers belong strictly in Settings -> Models.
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

function DotsIcon() {
  return (
    <svg width={16} height={16} viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <circle cx={3} cy={8} r={1.3} />
      <circle cx={8} cy={8} r={1.3} />
      <circle cx={13} cy={8} r={1.3} />
    </svg>
  )
}

/** Render one downloadable subscription plan row matching OpenBot's Connect your plan screen. */
function PlanConnectorRow({
  plan,
  busyPlanId,
  menuOpenPlanId,
  t,
  onToggleMenu,
  onDownload,
  onCancelDownload,
  onRemoveDownload,
  onRecheck,
  onConnect,
  onDisconnect,
}: {
  readonly plan: AiPlanInfo
  readonly busyPlanId: AiPlanId | undefined
  readonly menuOpenPlanId: AiPlanId | undefined
  readonly t: (key: keyof typeof en) => string
  readonly onToggleMenu: (planId: AiPlanId | undefined) => void
  readonly onDownload: (planId: AiPlanId) => void
  readonly onCancelDownload: (planId: AiPlanId) => void
  readonly onRemoveDownload: (planId: AiPlanId) => void
  readonly onRecheck: (planId: AiPlanId) => void
  readonly onConnect: (planId: AiPlanId) => void
  readonly onDisconnect: (planId: AiPlanId) => void
}) {
  const isBusy = busyPlanId === plan.id || plan.inFlight
  const isMenuOpen = menuOpenPlanId === plan.id
  const pct = plan.progressPercent ?? 15

  const subtitle = plan.runtimeStatus === 'not_downloaded'
    ? (plan.id === 'antigravity'
      ? `${plan.description} · ${plan.signInMessage}`
      : t('aiPlanNotDownloadedHint').replace('{plan}', plan.name))
    : plan.runtimeStatus === 'error'
      ? (plan.downloadError ?? t('aiPlanLoadError'))
      : plan.runtimeStatus === 'downloading'
        ? t('aiPlanDownloading').replace('{percent}', String(pct))
        : (plan.email !== undefined
          ? `${plan.description} · ${plan.email}`
          : (plan.connected ? plan.description : `${plan.description} · ${plan.signInMessage}`))

  const isWarning = plan.runtimeStatus === 'not_downloaded' || plan.runtimeStatus === 'error'

  return (
    <div className={styles['planRow']} data-plan-row={plan.id} data-runtime-status={plan.runtimeStatus}>
      <div className={styles['planIdentity']}>
        <span className={styles['planLogoBox']}>
          <ProviderLogo variant={plan.id} size={18} />
        </span>
        <div className={styles['planMeta']}>
          <div className={styles['planNameRow']}>
            <span className={styles['planName']}>{plan.name}</span>
            {plan.runtimeStatus === 'ready' && plan.connected ? (
              <span className={styles['badgeConnected']}>{t('aiPlanConnectedBadge')}</span>
            ) : null}
            {plan.runtimeStatus === 'ready' && !plan.connected ? (
              <span className={styles['badgeWarning']}>{t('aiPlanNotConnectedBadge')}</span>
            ) : null}
          </div>
          <span className={isWarning ? styles['warningDesc'] : styles['planDesc']}>
            {subtitle}
          </span>
          {plan.runtimeStatus === 'downloading' ? (
            <div className={styles['inlineProgressWrap']}>
              <div
                className={styles['progressTrack']}
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className={styles['progressFill']} style={{ width: `${String(pct)}%` }} />
              </div>
              <span className={styles['downloadPct']}>{`${String(pct)}%`}</span>
            </div>
          ) : null}
        </div>
      </div>

      <div className={styles['planActions']}>
        {plan.runtimeStatus === 'not_downloaded' ? (
          <Button
            variant="outline"
            size="sm"
            disabled={isBusy}
            onClick={() => { onDownload(plan.id) }}
          >
            {t('aiPlanDownload')}
          </Button>
        ) : null}

        {plan.runtimeStatus === 'error' ? (
          <Button
            variant="outline"
            size="sm"
            disabled={isBusy}
            onClick={() => { onDownload(plan.id) }}
          >
            {t('aiPlanRetryDownload')}
          </Button>
        ) : null}

        {plan.runtimeStatus === 'downloading' ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => { onCancelDownload(plan.id) }}
          >
            {t('aiPlanModalCancel')}
          </Button>
        ) : null}

        {plan.runtimeStatus === 'ready' && !plan.connected ? (
          <>
            <button
              type="button"
              className={styles['primaryConnectBtn']}
              disabled={isBusy}
              onClick={() => { onConnect(plan.id) }}
            >
              {isBusy ? t('aiPlanConnectingCta') : t('aiPlanConnectCta')}
            </button>
            <button
              type="button"
              className={styles['moreDotsBtn']}
              aria-label={t('aiPlanMoreActions')}
              onClick={() => { onToggleMenu(isMenuOpen ? undefined : plan.id) }}
            >
              <DotsIcon />
            </button>
          </>
        ) : null}

        {plan.runtimeStatus === 'ready' && plan.connected ? (
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={isBusy}
              onClick={() => { onConnect(plan.id) }}
            >
              {isBusy ? t('aiPlanConnectingCta') : t('aiPlanReconnect')}
            </Button>
            <button
              type="button"
              className={styles['moreDotsBtn']}
              aria-label={t('aiPlanMoreActions')}
              onClick={() => { onToggleMenu(isMenuOpen ? undefined : plan.id) }}
            >
              <DotsIcon />
            </button>
          </>
        ) : null}

        {isMenuOpen ? (
          <div className={styles['overflowMenu']} role="menu">
            <button
              type="button"
              className={styles['overflowItem']}
              role="menuitem"
              onClick={() => {
                onToggleMenu(undefined)
                onRecheck(plan.id)
              }}
            >
              {t('aiPlanCheckAgain')}
            </button>
            {plan.connected ? (
              <button
                type="button"
                className={styles['overflowItem']}
                role="menuitem"
                onClick={() => {
                  onToggleMenu(undefined)
                  onDisconnect(plan.id)
                }}
              >
                {t('aiPlanDisconnect')}
              </button>
            ) : null}
            <button
              type="button"
              className={styles['overflowItem']}
              role="menuitem"
              onClick={() => {
                onToggleMenu(undefined)
                onRemoveDownload(plan.id)
              }}
            >
              {t('aiPlanRemoveDownload')}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  )
}

/** Ai Plan settings page: free OpenCode runtime + OpenBot subscription plan downloads & sign-in. */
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
  const [menuOpenPlanId, setMenuOpenPlanId] = useState<AiPlanId | undefined>()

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
  const extraVisibleMorePlans = plans.filter(plan =>
    plan.group === 'more'
    && (plan.connected || plan.routeActive || plan.runtimeStatus === 'downloading' || state.pinnedMorePlanIds.includes(plan.id)))
  const visiblePlans = [...featuredPlans, ...extraVisibleMorePlans]

  const query = state.searchQuery.trim().toLowerCase()
  const morePlans = plans.filter(plan => plan.group === 'more')
  const filteredMorePlans = query.length === 0
    ? morePlans
    : morePlans.filter(plan =>
      plan.name.toLowerCase().includes(query) || plan.description.toLowerCase().includes(query))

  return (
    <div className={styles['section']} data-section="ai-plan">
      {freeModels?.status === 'installing' ? (
        <div className={styles['downloadBanner']} data-opencode-banner="downloading">
          <div className={styles['downloadBannerHead']}>
            <span className={styles['downloadBannerTitle']}>
              <ProviderLogo variant="opencode" size={16} />
              <span>{t('aiPlanFreeTopProgress')}</span>
            </span>
            <span className={styles['downloadPct']}>{`${String(freeModels.progressPercent ?? 15)}%`}</span>
          </div>
          <div
            className={styles['progressTrack']}
            role="progressbar"
            aria-valuenow={freeModels.progressPercent ?? 15}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={styles['progressFill']}
              style={{ width: `${String(freeModels.progressPercent ?? 15)}%` }}
            />
          </div>
        </div>
      ) : null}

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
                  <ProviderLogo variant="codex" size={18} />
                  <ProviderLogo variant="claude" size={18} />
                  <ProviderLogo variant="antigravity" size={18} />
                </span>
                <IconChevronRightOutlineRegular size={16} />
              </span>
            </button>
          </div>

          {freeModels?.status === 'installing' ? (
            <p className={styles['downloadStillHint']}>{t('aiPlanFreeStillDownloading')}</p>
          ) : null}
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
              <div
                className={styles['progressTrack']}
                role="progressbar"
                aria-valuenow={freeModels.progressPercent ?? 0}
                aria-valuemin={0}
                aria-valuemax={100}
              >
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
                menuOpenPlanId={menuOpenPlanId}
                t={t}
                onToggleMenu={setMenuOpenPlanId}
                onDownload={(planId) => { void controller.downloadPlan(planId) }}
                onCancelDownload={(planId) => { void controller.cancelPlanDownload(planId) }}
                onRemoveDownload={(planId) => { void controller.removePlanDownload(planId) }}
                onRecheck={(planId) => { void controller.recheckPlan(planId) }}
                onConnect={(planId) => { void controller.connectPlan(planId) }}
                onDisconnect={(planId) => { void controller.disconnectPlan(planId) }}
              />
            ))}
          </div>

          <div className={styles['plansFooter']}>
            <span className={styles['footerHint']}>{t('aiPlanFooterHint')}</span>
            <button
              type="button"
              className={styles['moreProvidersBtn']}
              onClick={() => { controller.setMoreOpen(true) }}
              data-ai-plan-more-button=""
            >
              <span className={styles['logoCluster']}>
                <ProviderLogo variant="grok" size={14} />
                <ProviderLogo variant="cursor" size={14} />
              </span>
              <span>{t('aiPlanMoreProviders')}</span>
            </button>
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
                <button
                  key={plan.id}
                  type="button"
                  className={styles['morePickerRow']}
                  data-more-provider-row={plan.id}
                  onClick={() => { void controller.chooseMoreProvider(plan.id) }}
                >
                  <span className={styles['planLogoBox']}>
                    <ProviderLogo variant={plan.id} size={18} />
                  </span>
                  <div className={styles['planMeta']}>
                    <div className={styles['planNameRow']}>
                      <span className={styles['planName']}>{plan.name}</span>
                      {plan.connected ? (
                        <span className={styles['badgeConnected']}>{t('aiPlanConnectedBadge')}</span>
                      ) : null}
                    </div>
                    <span className={styles['planDesc']}>{plan.description}</span>
                  </div>
                </button>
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
