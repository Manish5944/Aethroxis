/**
 * Settings -> AI Plan section mirroring OpenBot's `Providers` master-detail architecture:
 * 1. Providers list screen:
 *    - `Default provider` selector card with brand logos
 *    - `Connected` card with right-aligned inline `Search providers` bar
 *    - `Other providers` card listing downloadable/account-connectable platforms
 * 2. Provider detail subpage (opened by clicking any row):
 *    - `DetailHeader` (brand tile, title, status pill dot, subtitle)
 *    - `Sign in` / `Setup` card (`Download`, progress bar + `Cancel`, Google/OAuth `Connect`, `Reconnect`, `Disconnect`)
 *    - `Runtime` card (`Version`, source, `Check again`)
 *    - `Models` card (model search, `Show all` / `Hide all` / `Reset`,
 *      per-model On/Off `Switch`es synced with Manage Models & Home ModelSelect)
 *    - `Use` card (`Make default` + provider-level On/Off `Switch`)
 *    - `Delete` card (confirmed removal of downloaded runtime binaries)
 *
 * Strictly excludes API-key-only providers (`DeepSeek`, `Inception`, `OpenRouter`)
 * and omits `API key` buttons from AI Plan rows.
 */

import { useEffect, useState } from 'react'
import {
  Button,
  IconChevronRightOutlineRegular,
  Modal,
  Switch,
} from '@aethroxis/client-ui-primitives'
import type { InjectFace } from '@aethroxis/client-ui-slots'
import type { AiPlanId, AiPlanInfo } from '@aethroxis/api-remotes/client'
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

const DISABLED_MODELS_STORAGE_KEY = 'aethroxis.disabled_models'
const DISABLED_PROVIDERS_STORAGE_KEY = 'aethroxis.disabled_providers'
const MODEL_VISIBILITY_CHANGE_EVENT = 'aethroxis:model-visibility-change'

const PROVIDER_DISPLAY_ORDER: readonly AiPlanId[] = [
  'opencode',
  'codex',
  'claude',
  'grok',
  'antigravity',
  'cursor',
  'cline',
  'kimi',
  'devin',
  'copilot',
  'mistral',
  'pi',
  'muse',
]

function orderPlans(plans: readonly AiPlanInfo[]): readonly AiPlanInfo[] {
  const rank = new Map<AiPlanId, number>(PROVIDER_DISPLAY_ORDER.map((id, idx) => [id, idx]))
  return [...plans].sort((a, b) => (rank.get(a.id) ?? 99) - (rank.get(b.id) ?? 99))
}

function readStoredIdSet(key: string): Set<string> {
  if (typeof localStorage === 'undefined') return new Set()
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return new Set()
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((item): item is string => typeof item === 'string'))
    }
  } catch {
    // Corrupted localStorage falls back cleanly to default visibility.
  }
  return new Set()
}

function writeStoredIdSet(key: string, ids: ReadonlySet<string>): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(key, JSON.stringify([...ids]))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(MODEL_VISIBILITY_CHANGE_EVENT))
    }
  } catch {
    // Storage quota or privacy mode failure is non-fatal.
  }
}

function scopedModelKey(providerId: string, modelId: string): string {
  return `${providerId}/${modelId}`
}

function isModelHidden(disabledModels: ReadonlySet<string>, providerId: string, modelId: string): boolean {
  return disabledModels.has(scopedModelKey(providerId, modelId)) || disabledModels.has(modelId)
}

function SearchIcon() {
  return (
    <svg width={13} height={13} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
      <circle cx={7} cy={7} r={4.8} />
      <path d="M10.8 10.8 14 14" strokeLinecap="round" />
    </svg>
  )
}

function ChevronsUpDownIcon() {
  return (
    <svg width={12} height={12} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="m5 6 3-3 3 3M5 10l3 3 3-3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width={13} height={13} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <path d="M3.5 8.5 6.5 11.5 12.5 4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function isPlanConnected(plan: AiPlanInfo, disabledProviders: ReadonlySet<string>): boolean {
  if (disabledProviders.has(plan.llmProviderId)) return false
  return plan.connected
}

function planRowSummary(
  plan: AiPlanInfo,
  disabledProviders: ReadonlySet<string>,
  t: (key: keyof typeof en) => string,
): { text: string; tone: 'muted' | 'warn' | 'error' } {
  if (disabledProviders.has(plan.llmProviderId)) {
    return { text: t('aiPlanStatusOff'), tone: 'muted' }
  }
  if (plan.runtimeStatus === 'downloading') {
    const pct = plan.progressPercent ?? 15
    return { text: t('aiPlanStatusDownloading').replace('{percent}', String(pct)), tone: 'muted' }
  }
  if (plan.inFlight) {
    return { text: t('aiPlanStatusConnecting'), tone: 'muted' }
  }
  if (plan.runtimeStatus === 'error') {
    return { text: plan.downloadError ?? t('aiPlanStatusError'), tone: 'error' }
  }
  if (plan.runtimeStatus === 'not_downloaded') {
    return { text: t('aiPlanStatusNotDownloaded'), tone: 'muted' }
  }
  if (plan.id === 'opencode' && plan.connected) {
    return { text: t('aiPlanAvailableOnComputer'), tone: 'muted' }
  }
  if (plan.connected) {
    return { text: plan.email ?? plan.description, tone: 'muted' }
  }
  return { text: t('aiPlanStatusNotConnected'), tone: 'muted' }
}

type DetailStatusTone = 'connected' | 'attention' | 'connecting' | 'idle'

function detailStatusBadge(
  plan: AiPlanInfo,
  isProviderOff: boolean,
  t: (key: keyof typeof en) => string,
): { tone: DetailStatusTone; label: string } {
  if (isProviderOff) {
    return { tone: 'idle', label: t('aiPlanStatusOff') }
  }
  if (plan.runtimeStatus === 'downloading') {
    const pct = plan.progressPercent ?? 15
    return { tone: 'connecting', label: t('aiPlanStatusDownloading').replace('{percent}', String(pct)) }
  }
  if (plan.inFlight) {
    return { tone: 'connecting', label: t('aiPlanStatusConnecting') }
  }
  if (plan.runtimeStatus === 'error') {
    return { tone: 'attention', label: t('aiPlanStatusError') }
  }
  if (plan.runtimeStatus === 'not_downloaded') {
    return { tone: 'attention', label: t('aiPlanStatusNotDownloaded') }
  }
  if (plan.connected) {
    return { tone: 'connected', label: t('aiPlanStatusConnected') }
  }
  return { tone: 'attention', label: t('aiPlanStatusNotConnected') }
}

/** Custom accessible provider selector with SVG brand logo matching OpenBot's Default provider dropdown. */
function DefaultProviderPicker({
  plans,
  defaultProviderId,
  disabledProviders,
  t,
  onSelect,
}: {
  readonly plans: readonly AiPlanInfo[]
  readonly defaultProviderId: string | undefined
  readonly disabledProviders: ReadonlySet<string>
  readonly t: (key: keyof typeof en) => string
  readonly onSelect: (planId: AiPlanId) => void
}) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const handleOutside = (event: MouseEvent): void => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest('[data-default-provider-picker]') !== null) return
      setOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
    }
  }, [open])

  const selectable = plans.filter(
    plan => !disabledProviders.has(plan.llmProviderId) && (plan.connected || plan.llmProviderId === defaultProviderId),
  )
  const selected = plans.find(plan => plan.llmProviderId === defaultProviderId) ?? selectable[0]

  return (
    <div className={styles['selectWrap']} data-default-provider-picker="">
      <button
        type="button"
        className={styles['selectTrigger']}
        aria-label={t('aiPlanDefaultProvider')}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={selectable.length === 0}
        onClick={() => { setOpen(prev => !prev) }}
      >
        <span className={styles['selectValueLabel']}>
          {selected !== undefined ? (
            <>
              <ProviderLogo variant={selected.id} size={15} />
              <span>{selected.name}</span>
            </>
          ) : (
            <span>{t('aiPlanDefaultEmpty')}</span>
          )}
        </span>
        <ChevronsUpDownIcon />
      </button>

      {open ? (
        <div className={styles['selectMenu']} role="listbox" aria-label={t('aiPlanDefaultProvider')}>
          {selectable.map((plan) => {
            const isActive = selected?.id === plan.id
            return (
              <button
                key={plan.id}
                type="button"
                role="option"
                aria-selected={isActive}
                className={`${styles['selectOption']}${isActive ? ` ${styles['selectOptionActive']}` : ''}`}
                data-default-provider-option={plan.id}
                onClick={() => {
                  setOpen(false)
                  onSelect(plan.id)
                }}
              >
                <span className={styles['selectValueLabel']}>
                  <ProviderLogo variant={plan.id} size={15} />
                  <span>{plan.name}</span>
                </span>
                {isActive ? <CheckIcon /> : null}
              </button>
            )
          })}
        </div>
      ) : null}
    </div>
  )
}

/** Single provider navigation row inside OpenBot's Connected / Other providers lists. */
function ProviderListRow({
  plan,
  disabledProviders,
  t,
  onOpen,
}: {
  readonly plan: AiPlanInfo
  readonly disabledProviders: ReadonlySet<string>
  readonly t: (key: keyof typeof en) => string
  readonly onOpen: (planId: AiPlanId) => void
}) {
  const isOff = disabledProviders.has(plan.llmProviderId)
  const summary = planRowSummary(plan, disabledProviders, t)
  const isSpinning = !isOff && (plan.runtimeStatus === 'downloading' || plan.inFlight)
  const descClass = summary.tone === 'error'
    ? styles['errorDesc']
    : summary.tone === 'warn'
      ? styles['warningDesc']
      : styles['rowDesc']

  return (
    <button
      type="button"
      className={styles['navRow']}
      data-plan-row={plan.id}
      data-runtime-status={plan.runtimeStatus}
      onClick={() => { onOpen(plan.id) }}
    >
      <span className={styles['rowIdentity']}>
        <span className={`${styles['rowIcon']}${isOff ? ` ${styles['rowIconOff']}` : ''}`}>
          <ProviderLogo variant={plan.id} size={18} />
        </span>
        <span className={styles['rowText']}>
          <span className={styles['rowTitle']}>{plan.name}</span>
          <span className={descClass}>{summary.text}</span>
        </span>
      </span>

      <span className={styles['rowTrailing']}>
        {isSpinning ? <span className={styles['spinner']} aria-hidden="true" /> : null}
        {plan.runtimeStatus === 'error' ? <span className={styles['badgeError']}>{t('aiPlanStatusError')}</span> : null}
        <IconChevronRightOutlineRegular size={16} />
      </span>
    </button>
  )
}

/** OpenBot-style single provider detail view (Sign in / Download, Runtime, Models, Use, Delete). */
function ProviderDetailPage({
  plan,
  defaultModel,
  busyPlanId,
  modelQuery,
  disabledModels,
  disabledProviders,
  t,
  onBack,
  onModelQueryChange,
  onToggleModel,
  onSetAllModels,
  onResetModels,
  onToggleProviderOn,
  onMakeDefault,
  onDownload,
  onCancelDownload,
  onRecheck,
  onConnect,
  onDisconnect,
  onRequestDelete,
}: {
  readonly plan: AiPlanInfo
  readonly defaultModel: { readonly provider: string; readonly model: string } | undefined
  readonly busyPlanId: AiPlanId | undefined
  readonly modelQuery: string
  readonly disabledModels: ReadonlySet<string>
  readonly disabledProviders: ReadonlySet<string>
  readonly t: (key: keyof typeof en) => string
  readonly onBack: () => void
  readonly onModelQueryChange: (query: string) => void
  readonly onToggleModel: (providerId: string, modelId: string, enabled: boolean) => void
  readonly onSetAllModels: (providerId: string, modelIds: readonly string[], enabled: boolean) => void
  readonly onResetModels: (providerId: string, modelIds: readonly string[]) => void
  readonly onToggleProviderOn: (providerId: string, enabled: boolean) => void
  readonly onMakeDefault: (planId: AiPlanId, preferredModelId?: string) => void
  readonly onDownload: (planId: AiPlanId) => void
  readonly onCancelDownload: (planId: AiPlanId) => void
  readonly onRecheck: (planId: AiPlanId) => void
  readonly onConnect: (planId: AiPlanId) => void
  readonly onDisconnect: (planId: AiPlanId) => void
  readonly onRequestDelete: (plan: AiPlanInfo) => void
}) {
  const isBusy = busyPlanId === plan.id || plan.inFlight
  const isProviderOff = disabledProviders.has(plan.llmProviderId)
  const isDefault = defaultModel?.provider === plan.llmProviderId
  const badge = detailStatusBadge(plan, isProviderOff, t)
  const pct = plan.progressPercent ?? 15

  const pillToneClass = badge.tone === 'connected'
    ? styles['statusConnected']
    : badge.tone === 'attention'
      ? styles['statusAttention']
      : badge.tone === 'connecting'
        ? styles['statusConnecting']
        : styles['statusIdle']

  const models = plan.models
  const normalizedQuery = modelQuery.trim().toLowerCase()
  const filteredModels = normalizedQuery.length === 0
    ? models
    : models.filter(model => `${model.name} ${model.id}`.toLowerCase().includes(normalizedQuery))
  const shownModelsCount = models.filter(model => !isModelHidden(disabledModels, plan.llmProviderId, model.id)).length
  const anyModelCustomized = models.some(model => isModelHidden(disabledModels, plan.llmProviderId, model.id))
  const allModelIds = models.map(model => model.id)
  const firstEnabledModelId = models.find(model => !isModelHidden(disabledModels, plan.llmProviderId, model.id))?.id

  const versionText = plan.runtimeStatus === 'not_downloaded'
    ? t('aiPlanStatusNotDownloaded')
    : plan.runtimeStatus === 'error'
      ? (plan.downloadError ?? t('aiPlanStatusError'))
      : plan.runtimeStatus === 'downloading'
        ? t('aiPlanDownloading').replace('{percent}', String(pct))
        : plan.runtimeSource === 'system'
          ? t('aiPlanDetailVersionSystem').replace('{version}', plan.version ?? 'CLI')
          : t('aiPlanDetailVersionManaged').replace('{version}', plan.version ?? 'latest')

  const runtimeMissing = plan.runtimeStatus !== 'ready' && !plan.connected
  const showDelete = (plan.runtimeStatus === 'ready' && (plan.id === 'opencode' || plan.runtimeSource === 'managed'))
    || (plan.runtimeStatus === 'error' && plan.runtimeSource === 'managed')

  return (
    <>
      <nav className={styles['breadcrumbBar']} aria-label={t('aiPlanBreadcrumbRoot')}>
        <button type="button" className={styles['breadcrumbLink']} onClick={onBack}>
          {t('aiPlanBreadcrumbRoot')}
        </button>
        <span className={styles['breadcrumbSep']} aria-hidden="true">
          <IconChevronRightOutlineRegular size={14} />
        </span>
        <span className={styles['breadcrumbCurrent']}>{plan.name}</span>
      </nav>

      <div className={styles['detailHeader']}>
        <span className={styles['detailLogoTile']}>
          <ProviderLogo variant={plan.id} size={22} />
        </span>
        <div className={styles['detailHeaderCopy']}>
          <div className={styles['detailTitleRow']}>
            <h2 className={styles['detailName']}>{plan.name}</h2>
            <span className={`${styles['statusPill']} ${pillToneClass}`}>
              <span className={styles['statusDot']} aria-hidden="true" />
              <span>{badge.label}</span>
            </span>
          </div>
          <span className={styles['detailSubtitle']}>
            {isDefault
              ? t('aiPlanDetailDefaultSubtitle')
              : (plan.connected && !isProviderOff ? plan.description : t('aiPlanDetailNoAgentUses'))}
          </span>
        </div>
      </div>

      {/* Section A: Sign-in / Download */}
      <div className={styles['sectionBlock']}>
        <h3 className={styles['sectionHeading']}>{t('aiPlanDetailSignInSection')}</h3>
        <div className={styles['cardGroup']}>
          <div className={styles['itemRow']} data-detail-auth-row={plan.id}>
            <div className={styles['rowText']}>
              <span className={styles['rowTitle']}>
                {plan.runtimeStatus === 'downloading'
                  ? t('aiPlanDownloading').replace('{percent}', String(pct))
                  : plan.runtimeStatus === 'not_downloaded'
                    ? t('aiPlanStatusNotDownloaded')
                    : plan.runtimeStatus === 'error'
                      ? t('aiPlanStatusError')
                      : plan.id === 'opencode'
                        ? t('aiPlanAvailableOnComputer')
                        : (plan.email ?? (plan.connected ? t('aiPlanStatusConnected') : t('aiPlanStatusNotConnected')))}
              </span>
              <span
                className={
                  plan.runtimeStatus === 'not_downloaded' || plan.runtimeStatus === 'error'
                    ? styles['errorDesc']
                    : styles['rowDesc']
                }
              >
                {plan.runtimeStatus === 'not_downloaded'
                  ? t('aiPlanNotDownloadedHint').replace('{plan}', plan.name)
                  : plan.runtimeStatus === 'error'
                    ? (plan.downloadError ?? t('aiPlanLoadError'))
                    : plan.id === 'opencode'
                      ? plan.description
                      : (plan.connected ? plan.description : plan.signInMessage)}
              </span>
              {plan.runtimeStatus === 'downloading' ? (
                <div className={styles['progressWrap']}>
                  <div
                    className={styles['progressTrack']}
                    role="progressbar"
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div className={styles['progressFill']} style={{ width: `${String(pct)}%` }} />
                  </div>
                </div>
              ) : null}
            </div>

            <div className={styles['rowActions']}>
              {plan.runtimeStatus === 'not_downloaded' ? (
                <button
                  type="button"
                  className={styles['primaryConnectBtn']}
                  disabled={isBusy}
                  onClick={() => { onDownload(plan.id) }}
                >
                  {t('aiPlanDownload')}
                </button>
              ) : null}

              {plan.runtimeStatus === 'error' ? (
                <Button variant="outline" size="sm" disabled={isBusy} onClick={() => { onDownload(plan.id) }}>
                  {t('aiPlanRetryDownload')}
                </Button>
              ) : null}

              {plan.runtimeStatus === 'downloading' ? (
                <Button variant="outline" size="sm" onClick={() => { onCancelDownload(plan.id) }}>
                  {t('aiPlanModalCancel')}
                </Button>
              ) : null}

              {plan.runtimeStatus === 'ready' && plan.id !== 'opencode' && !plan.connected ? (
                <button
                  type="button"
                  className={styles['primaryConnectBtn']}
                  disabled={isBusy}
                  onClick={() => { onConnect(plan.id) }}
                >
                  {isBusy ? t('aiPlanConnectingCta') : t('aiPlanConnectCta')}
                </button>
              ) : null}

              {plan.runtimeStatus === 'ready' && plan.id !== 'opencode' && plan.connected ? (
                <>
                  <Button variant="outline" size="sm" disabled={isBusy} onClick={() => { onConnect(plan.id) }}>
                    {isBusy ? t('aiPlanConnectingCta') : t('aiPlanReconnect')}
                  </Button>
                  <Button variant="outline" size="sm" disabled={isBusy} onClick={() => { onDisconnect(plan.id) }}>
                    {t('aiPlanDisconnect')}
                  </Button>
                </>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {!runtimeMissing ? (
        <>
          {/* Section B: Runtime */}
          <div className={styles['sectionBlock']}>
            <h3 className={styles['sectionHeading']}>{t('aiPlanDetailRuntimeSection')}</h3>
            <div className={styles['cardGroup']}>
              <div className={styles['itemRow']}>
                <div className={styles['rowText']}>
                  <span className={styles['rowTitle']}>{t('aiPlanDetailVersionTitle')}</span>
                  <span className={plan.runtimeStatus === 'error' ? styles['errorDesc'] : styles['rowDesc']}>
                    {versionText}
                  </span>
                </div>
                <div className={styles['rowActions']}>
                  <Button variant="outline" size="sm" disabled={isBusy} onClick={() => { onRecheck(plan.id) }}>
                    {t('aiPlanCheckAgain')}
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* Section C: Models (per-model On/Off switches synced with Manage Models & Home ModelSelect) */}
          <div className={styles['sectionBlock']}>
            <div className={styles['sectionHeaderRow']}>
              <div className={styles['sectionTitleGroup']}>
                <h3 className={styles['sectionHeading']}>{t('aiPlanDetailModelsSection')}</h3>
                <p className={styles['sectionSubdesc']}>
                  {t('aiPlanDetailModelsDesc')
                    .replace('{shown}', String(shownModelsCount))
                    .replace('{total}', String(models.length))}
                </p>
              </div>
              {models.length > 0 ? (
                <div className={styles['sectionHeaderActions']}>
                  {anyModelCustomized ? (
                    <button
                      type="button"
                      className={styles['inlineActionBtn']}
                      onClick={() => { onResetModels(plan.llmProviderId, allModelIds) }}
                    >
                      {t('aiPlanDetailModelsReset')}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={styles['inlineActionBtn']}
                    onClick={() => { onSetAllModels(plan.llmProviderId, allModelIds, shownModelsCount === 0) }}
                  >
                    {shownModelsCount === 0 ? t('aiPlanDetailModelsShowAll') : t('aiPlanDetailModelsHideAll')}
                  </button>
                </div>
              ) : null}
            </div>

            {models.length > 0 ? (
              <>
                <input
                  type="search"
                  className={styles['modelsSearchInput']}
                  placeholder={t('aiPlanDetailModelsSearch')}
                  aria-label={t('aiPlanDetailModelsSearch')}
                  value={modelQuery}
                  onChange={(event) => { onModelQueryChange(event.target.value) }}
                />
                <div className={styles['modelsCard']} data-detail-models={plan.id}>
                  {filteredModels.length === 0 ? (
                    <div className={styles['emptyRow']}>{t('aiPlanDetailModelsNoMatch')}</div>
                  ) : (
                    <ul className={styles['modelsList']}>
                      {filteredModels.map((model) => {
                        const enabled = !isModelHidden(disabledModels, plan.llmProviderId, model.id)
                        return (
                          <li key={model.id} className={styles['modelRow']} data-detail-model-row={model.id}>
                            <div className={styles['modelInfo']}>
                              <span className={styles['modelName']}>{model.name}</span>
                              <span className={styles['modelId']}>{model.id}</span>
                            </div>
                            <Switch
                              checked={enabled}
                              label={`${model.name} (${model.id})`}
                              onChange={(next: boolean) => { onToggleModel(plan.llmProviderId, model.id, next) }}
                            />
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              </>
            ) : (
              <div className={styles['cardGroup']}>
                <div className={styles['emptyRow']}>{t('aiPlanDetailModelsEmpty')}</div>
              </div>
            )}
          </div>

          {/* Section D: Use (Default for new chats + provider-level On/Off switch) */}
          <div className={styles['sectionBlock']}>
            <h3 className={styles['sectionHeading']}>{t('aiPlanDetailUseSection')}</h3>
            <div className={styles['cardGroup']}>
              <div className={styles['itemRow']}>
                <div className={styles['rowText']}>
                  <span className={styles['rowTitle']}>{t('aiPlanDetailDefaultForNew')}</span>
                  <span className={styles['rowDesc']}>
                    {isDefault
                      ? t('aiPlanDetailCurrentDefault')
                      : (!plan.connected || isProviderOff)
                        ? t('aiPlanDetailDefaultConnectFirst').replace('{plan}', plan.name)
                        : plan.description}
                  </span>
                </div>
                <div className={styles['rowActions']}>
                  {isDefault ? (
                    <span className={`${styles['statusPill']} ${styles['statusConnected']}`}>
                      <span className={styles['statusDot']} aria-hidden="true" />
                      <span>{t('aiPlanDetailCurrentDefault')}</span>
                    </span>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={!plan.connected || isProviderOff || allModelIds.length === 0}
                      onClick={() => { onMakeDefault(plan.id, firstEnabledModelId) }}
                    >
                      {t('aiPlanDetailMakeDefault')}
                    </Button>
                  )}
                </div>
              </div>

              <div className={styles['itemRow']}>
                <div className={styles['rowText']}>
                  <span className={styles['rowTitle']}>{t('aiPlanDetailUseTitle').replace('{plan}', plan.name)}</span>
                  <span className={styles['rowDesc']}>{t('aiPlanDetailUseHint').replace('{plan}', plan.name)}</span>
                </div>
                <div className={styles['rowActions']}>
                  <Switch
                    checked={!isProviderOff}
                    label={t('aiPlanDetailUseTitle').replace('{plan}', plan.name)}
                    onChange={(next: boolean) => { onToggleProviderOn(plan.llmProviderId, next) }}
                  />
                </div>
              </div>
            </div>
          </div>
        </>
      ) : null}

      {/* Section E: Delete / Remove download */}
      {showDelete ? (
        <div className={styles['sectionBlock']}>
          <h3 className={styles['sectionHeading']}>{t('aiPlanDetailDeleteSection')}</h3>
          <div className={styles['dangerCard']}>
            <div className={styles['rowText']}>
              <span className={styles['rowTitle']}>{t('aiPlanDetailDeleteTitle').replace('{plan}', plan.name)}</span>
              <span className={styles['rowDesc']}>{t('aiPlanDetailDeleteDesc').replace('{plan}', plan.name)}</span>
            </div>
            <button
              type="button"
              className={styles['dangerBtn']}
              disabled={isBusy}
              onClick={() => { onRequestDelete(plan) }}
            >
              {t('aiPlanDetailDeleteAction')}
            </button>
          </div>
        </div>
      ) : null}
    </>
  )
}

/** OpenBot-style Settings -> AI Plan (`Providers`) master-detail panel. */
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
  const [disabledModels, setDisabledModels] = useState<Set<string>>(() => readStoredIdSet(DISABLED_MODELS_STORAGE_KEY))
  const [disabledProviders, setDisabledProviders] = useState<Set<string>>(() => readStoredIdSet(DISABLED_PROVIDERS_STORAGE_KEY))
  const [confirmDeletePlan, setConfirmDeletePlan] = useState<AiPlanInfo | undefined>()

  useEffect(() => {
    void controller.load()
  }, [controller])

  useEffect(() => {
    const syncVisibility = (): void => {
      setDisabledModels(readStoredIdSet(DISABLED_MODELS_STORAGE_KEY))
      setDisabledProviders(readStoredIdSet(DISABLED_PROVIDERS_STORAGE_KEY))
    }
    window.addEventListener(MODEL_VISIBILITY_CHANGE_EVENT, syncVisibility)
    window.addEventListener('storage', syncVisibility)
    return () => {
      window.removeEventListener(MODEL_VISIBILITY_CHANGE_EVENT, syncVisibility)
      window.removeEventListener('storage', syncVisibility)
    }
  }, [])

  const toggleModelVisibility = (providerId: string, modelId: string, enabled: boolean): void => {
    const next = new Set(disabledModels)
    next.delete(modelId)
    if (enabled) next.delete(scopedModelKey(providerId, modelId))
    else next.add(scopedModelKey(providerId, modelId))
    setDisabledModels(next)
    writeStoredIdSet(DISABLED_MODELS_STORAGE_KEY, next)
  }

  const setAllModelsVisibility = (providerId: string, modelIds: readonly string[], enabled: boolean): void => {
    const next = new Set(disabledModels)
    for (const modelId of modelIds) {
      next.delete(modelId)
      if (enabled) next.delete(scopedModelKey(providerId, modelId))
      else next.add(scopedModelKey(providerId, modelId))
    }
    setDisabledModels(next)
    writeStoredIdSet(DISABLED_MODELS_STORAGE_KEY, next)
  }

  const resetModelsVisibility = (providerId: string, modelIds: readonly string[]): void => {
    setAllModelsVisibility(providerId, modelIds, true)
  }

  const toggleProviderVisibility = (providerId: string, enabled: boolean): void => {
    const next = new Set(disabledProviders)
    if (enabled) next.delete(providerId)
    else next.add(providerId)
    setDisabledProviders(next)
    writeStoredIdSet(DISABLED_PROVIDERS_STORAGE_KEY, next)
  }

  const plans = orderPlans(state.data?.plans ?? [])
  const defaultModel = state.data?.defaultModel
  const activeAttempt = state.attempt
  const activeAttemptPlan = activeAttempt === undefined
    ? undefined
    : plans.find(plan => plan.id === activeAttempt.planId)

  const selectedPlan = state.view === 'detail' && state.selectedPlanId !== undefined
    ? plans.find(plan => plan.id === state.selectedPlanId)
    : undefined

  const query = state.searchQuery.trim().toLowerCase()
  const visiblePlans = query.length === 0
    ? plans
    : plans.filter((plan) => {
      const summary = planRowSummary(plan, disabledProviders, t).text
      return `${plan.name} ${plan.description} ${summary} ${plan.email ?? ''}`.toLowerCase().includes(query)
    })

  const connectedRows = visiblePlans.filter(plan => isPlanConnected(plan, disabledProviders))
  const otherRows = visiblePlans.filter(plan => !isPlanConnected(plan, disabledProviders))

  const connectedEmptyCopy = query.length === 0
    ? t('aiPlanNoneConnected')
    : otherRows.length === 0
      ? t('aiPlanNoMatch').replace('{query}', state.searchQuery.trim())
      : t('aiPlanNoConnectedMatch').replace('{query}', state.searchQuery.trim())

  return (
    <div className={styles['section']} data-section="ai-plan">
      {selectedPlan === undefined ? (
        <>
          <h2 className={styles['pageTitle']}>{t('aiPlanTitle')}</h2>

          {state.error !== undefined ? (
            <p className={styles['errorText']} role="alert">{state.error}</p>
          ) : null}

          <div className={styles['defaultCardGroup']}>
            <div className={styles['itemRow']}>
              <div className={styles['rowText']}>
                <span className={styles['rowTitle']}>{t('aiPlanDefaultProvider')}</span>
                <span className={styles['rowDesc']}>{t('aiPlanDefaultHint')}</span>
              </div>
              <DefaultProviderPicker
                plans={plans}
                defaultProviderId={defaultModel?.provider}
                disabledProviders={disabledProviders}
                t={t}
                onSelect={(planId) => { void controller.selectDefaultProvider(planId) }}
              />
            </div>
          </div>

          <div className={styles['sectionBlock']} data-providers-section="connected">
            <div className={styles['sectionHeaderRow']}>
              <h3 className={styles['sectionHeading']}>{t('aiPlanConnectedSection')}</h3>
              <label className={styles['searchWrap']}>
                <span className={styles['searchIcon']}>
                  <SearchIcon />
                </span>
                <input
                  type="search"
                  className={styles['searchInput']}
                  placeholder={t('aiPlanSearchProviders')}
                  aria-label={t('aiPlanSearchProviders')}
                  value={state.searchQuery}
                  onChange={(event) => { controller.setSearchQuery(event.target.value) }}
                />
              </label>
            </div>

            <div className={styles['cardGroup']}>
              {connectedRows.length === 0 ? (
                <div className={styles['emptyRow']}>{connectedEmptyCopy}</div>
              ) : (
                connectedRows.map(plan => (
                  <ProviderListRow
                    key={plan.id}
                    plan={plan}
                    disabledProviders={disabledProviders}
                    t={t}
                    onOpen={(planId) => { controller.openProvider(planId) }}
                  />
                ))
              )}
            </div>
          </div>

          {otherRows.length > 0 ? (
            <div className={styles['sectionBlock']} data-providers-section="other">
              <h3 className={styles['sectionHeading']}>{t('aiPlanOtherSection')}</h3>
              <div className={styles['cardGroup']}>
                {otherRows.map(plan => (
                  <ProviderListRow
                    key={plan.id}
                    plan={plan}
                    disabledProviders={disabledProviders}
                    t={t}
                    onOpen={(planId) => { controller.openProvider(planId) }}
                  />
                ))}
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <>
          {state.error !== undefined ? (
            <p className={styles['errorText']} role="alert">{state.error}</p>
          ) : null}

          <ProviderDetailPage
            plan={selectedPlan}
            defaultModel={defaultModel}
            busyPlanId={state.busyPlanId}
            modelQuery={state.modelQuery}
            disabledModels={disabledModels}
            disabledProviders={disabledProviders}
            t={t}
            onBack={() => { controller.goList() }}
            onModelQueryChange={(next) => { controller.setModelQuery(next) }}
            onToggleModel={toggleModelVisibility}
            onSetAllModels={setAllModelsVisibility}
            onResetModels={resetModelsVisibility}
            onToggleProviderOn={toggleProviderVisibility}
            onMakeDefault={(planId, preferredModelId) => {
              void controller.selectDefaultProvider(planId, preferredModelId)
            }}
            onDownload={(planId) => { void controller.downloadPlan(planId) }}
            onCancelDownload={(planId) => { void controller.cancelPlanDownload(planId) }}
            onRecheck={(planId) => { void controller.recheckPlan(planId) }}
            onConnect={(planId) => { void controller.connectPlan(planId) }}
            onDisconnect={(planId) => { void controller.disconnectPlan(planId) }}
            onRequestDelete={(plan) => { setConfirmDeletePlan(plan) }}
          />
        </>
      )}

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
        open={confirmDeletePlan !== undefined}
        onClose={() => { setConfirmDeletePlan(undefined) }}
        title={t('aiPlanDetailDeleteTitle').replace('{plan}', confirmDeletePlan?.name ?? '')}
        description={t('aiPlanDetailDeleteDesc').replace('{plan}', confirmDeletePlan?.name ?? '')}
        closeLabel={t('close')}
        footer={(
          <>
            <Button variant="outline" onClick={() => { setConfirmDeletePlan(undefined) }}>
              {t('cancel')}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                const target = confirmDeletePlan
                setConfirmDeletePlan(undefined)
                if (target !== undefined) {
                  void controller.removePlanDownload(target.id)
                }
              }}
            >
              {t('aiPlanDetailDeleteAction')}
            </Button>
          </>
        )}
      >
        {null}
      </Modal>
    </div>
  )
}
