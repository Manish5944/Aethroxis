/**
 * Manage Models Settings Section: lets the user search and toggle both
 * provider-level visibility and individual model visibility for Home ModelSelect.
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import {
  Button,
  IconCloseFillRegular,
  IconSearchOutlineRegular,
  Switch,
} from '@aethroxis/client-ui-primitives'
import type { PropsRuntime } from '@aethroxis/client-ui-slots'
import type { SnapshotStore } from '@aethroxis/client-store'
import type { ModelCatalogState } from './catalog.ts'
import type { ModelKey } from './locales.ts'
import {
  isModelDisabled,
  loadDisabledModelIds,
  loadDisabledProviderIds,
  MODEL_VISIBILITY_CHANGE_EVENT,
  saveDisabledModelIds,
  saveDisabledProviderIds,
  setModelDisabled,
} from './model-visibility.ts'
import { orderModelProviders } from './provider-order.ts'
import css from './ManageModelsSection.module.css'

/** Injected props for {@link ManageModelsSection}. */
export interface ManageModelsSectionInjected {
  /** Locale helper scoped to `model`. */
  readonly t: (key: ModelKey, params?: Record<string, string | number>) => string
  /** Shared Host model catalog store. */
  readonly catalog?: SnapshotStore<ModelCatalogState>
}

/** Props passed to {@link ManageModelsSection} from the Settings slot outlet. */
export type ManageModelsSectionProps =
  Partial<PropsRuntime<'settings.section'>> & ManageModelsSectionInjected

const EMPTY_CATALOG: ModelCatalogState = { value: null, status: 'idle', error: null }
const noopSubscribe = () => () => {}

function isPlanProviderId(providerId: string): boolean {
  return providerId === 'opencode-free' || providerId.endsWith('-plan')
}

/**
 * Settings section grouped by provider with per-provider and per-model On/Off switches.
 * @param props - injected catalog store and translations.
 */
export function ManageModelsSection({ t, catalog }: ManageModelsSectionProps) {
  const catalogState = useSyncExternalStore(
    catalog !== undefined ? fn => catalog.subscribe(fn) : noopSubscribe,
    catalog !== undefined ? () => catalog.getSnapshot() : () => EMPTY_CATALOG,
  )
  const [query, setQuery] = useState('')
  const [disabledIds, setDisabledIds] = useState<Set<string>>(() => loadDisabledModelIds())
  const [disabledProviders, setDisabledProviders] = useState<Set<string>>(() => loadDisabledProviderIds())

  useEffect(() => {
    const syncVisibility = (): void => {
      setDisabledIds(loadDisabledModelIds())
      setDisabledProviders(loadDisabledProviderIds())
    }
    window.addEventListener('storage', syncVisibility)
    window.addEventListener(MODEL_VISIBILITY_CHANGE_EVENT, syncVisibility)
    return () => {
      window.removeEventListener('storage', syncVisibility)
      window.removeEventListener(MODEL_VISIBILITY_CHANGE_EVENT, syncVisibility)
    }
  }, [])

  const orderedGroups = useMemo(
    () => orderModelProviders(catalogState.value?.groups ?? []),
    [catalogState.value?.groups],
  )

  const allModels = useMemo(
    () => orderedGroups.flatMap(group => group.models.map(model => ({ group, model }))),
    [orderedGroups],
  )

  const needle = query.trim().toLowerCase()
  const filteredGroups = useMemo(() => {
    if (needle.length === 0) return orderedGroups
    return orderedGroups
      .map((group) => {
        const providerTitle = group.id === 'deepseek-account' ? t('provider.account') : group.name
        const providerMatch = providerTitle.toLowerCase().includes(needle) || group.id.toLowerCase().includes(needle)
        if (providerMatch) return group
        const matchingModels = group.models.filter(
          model => model.name.toLowerCase().includes(needle) || model.id.toLowerCase().includes(needle),
        )
        return { ...group, models: matchingModels }
      })
      .filter(group => group.models.length > 0)
  }, [orderedGroups, needle, t])

  const isModelEnabled = (providerId: string, modelId: string): boolean =>
    !disabledProviders.has(providerId) && !isModelDisabled(disabledIds, providerId, modelId)

  const enabledCount = allModels.filter(({ group, model }) => isModelEnabled(group.id, model.id)).length
  const totalCount = allModels.length
  const allEnabled = totalCount > 0 && enabledCount === totalCount

  const updateDisabledModels = (next: Set<string>): void => {
    setDisabledIds(next)
    saveDisabledModelIds(next)
  }

  const updateDisabledProviders = (next: Set<string>): void => {
    setDisabledProviders(next)
    saveDisabledProviderIds(next)
  }

  const toggleProvider = (providerId: string, models: readonly { readonly id: string }[]): void => {
    const currentlyEnabled = !disabledProviders.has(providerId)
    const nextProviders = new Set(disabledProviders)
    if (currentlyEnabled) {
      nextProviders.add(providerId)
      updateDisabledProviders(nextProviders)
      return
    }
    nextProviders.delete(providerId)
    updateDisabledProviders(nextProviders)
    if (models.every(model => isModelDisabled(disabledIds, providerId, model.id))) {
      let nextModels = new Set(disabledIds)
      for (const model of models) nextModels = setModelDisabled(nextModels, providerId, model.id, false)
      updateDisabledModels(nextModels)
    }
  }

  const toggleModel = (providerId: string, modelId: string): void => {
    if (disabledProviders.has(providerId)) {
      const nextProviders = new Set(disabledProviders)
      nextProviders.delete(providerId)
      updateDisabledProviders(nextProviders)
      updateDisabledModels(setModelDisabled(disabledIds, providerId, modelId, false))
      return
    }
    updateDisabledModels(
      setModelDisabled(disabledIds, providerId, modelId, !isModelDisabled(disabledIds, providerId, modelId)),
    )
  }

  const toggleAll = (): void => {
    if (allEnabled) {
      let nextModels = new Set(disabledIds)
      for (const { group, model } of allModels) nextModels = setModelDisabled(nextModels, group.id, model.id, true)
      updateDisabledModels(nextModels)
    } else {
      updateDisabledProviders(new Set())
      updateDisabledModels(new Set())
    }
  }

  return (
    <div className={css.section} data-section="manage-models">
      <div className={css.headerRow}>
        <div>
          <h2 className={css.title}>{t('manage.title')}</h2>
          <p className={css.intro}>{t('manage.description')}</p>
        </div>
        <div className={css.headerActions}>
          {totalCount > 0 ? (
            <span className={css.countBadge}>
              {t('manage.enabledCount', { enabled: enabledCount, total: totalCount })}
            </span>
          ) : null}
          {totalCount > 0 ? (
            <Button variant="outline" size="sm" onClick={toggleAll}>
              {allEnabled ? t('manage.disableAll') : t('manage.enableAll')}
            </Button>
          ) : null}
        </div>
      </div>

      <div className={css.searchWrap}>
        <span className={css.searchIcon} aria-hidden="true">
          <IconSearchOutlineRegular size={16} />
        </span>
        <input
          type="search"
          className={css.searchField}
          value={query}
          onChange={(event) => { setQuery(event.target.value) }}
          placeholder={t('manage.search')}
          aria-label={t('manage.search')}
        />
        {query.length > 0 ? (
          <button
            type="button"
            className={css.searchClear}
            onClick={() => { setQuery('') }}
            aria-label={t('search.clear')}
          >
            <IconCloseFillRegular size={14} />
          </button>
        ) : null}
      </div>

      {filteredGroups.length === 0 ? (
        <div className={css.emptyState} role="status">
          {catalogState.status === 'loading' ? t('trigger.loading') : t(totalCount === 0 ? 'empty.models' : 'search.empty')}
        </div>
      ) : (
        <div className={css.modelList}>
          {filteredGroups.map((group) => {
            const providerTitle = group.id === 'deepseek-account' ? t('provider.account') : group.name
            const providerEnabled = !disabledProviders.has(group.id)
            const providerEnabledCount = providerEnabled
              ? group.models.filter(model => !isModelDisabled(disabledIds, group.id, model.id)).length
              : 0

            return (
              <section
                key={group.id}
                className={css.providerGroup}
                data-provider-group={group.id}
              >
                <div className={css.providerHeader}>
                  <div className={css.providerMeta}>
                    <span className={css.providerName}>{providerTitle}</span>
                    {isPlanProviderId(group.id) ? (
                      <span className={css.planBadge}>{t('manage.planBadge')}</span>
                    ) : null}
                    <span className={css.countBadge}>
                      {`${String(providerEnabledCount)} / ${String(group.models.length)}`}
                    </span>
                  </div>
                  <div className={css.modelToggle}>
                    <Switch
                      checked={providerEnabled}
                      label={t('manage.providerToggle', { provider: providerTitle })}
                      onChange={() => { toggleProvider(group.id, group.models) }}
                    />
                  </div>
                </div>

                <div className={providerEnabled ? css.providerModels : `${css.providerModels} ${css.providerModelsDisabled}`}>
                  {group.models.map((model) => {
                    const checked = isModelEnabled(group.id, model.id)
                    const hasReasoning = (model.reasoning?.efforts.length ?? 0) > 0
                    return (
                      <div key={`${group.id}:${model.id}`} className={css.modelCard} data-model-row={model.id}>
                        <div className={css.modelInfo}>
                          <div className={css.modelNameRow}>
                            <span className={css.modelName}>{model.name}</span>
                            {hasReasoning ? <span className={css.reasoningBadge}>Thinking</span> : null}
                          </div>
                          <span className={css.modelId}>{model.id}</span>
                        </div>
                        <div className={css.modelToggle}>
                          <Switch
                            checked={checked}
                            label={model.name}
                            onChange={() => { toggleModel(group.id, model.id) }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
