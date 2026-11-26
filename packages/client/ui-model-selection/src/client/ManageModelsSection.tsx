/**
 * Manage Models Settings Section: dedicated page in the Settings panel
 * allowing users to search, enable, or disable models available in the model selector.
 */

import { useMemo, useState, useSyncExternalStore } from 'react'
import {
  Button,
  IconCloseFillRegular,
  IconSearchOutlineRegular,
  Switch,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { ModelCatalogModel } from '@deepseek-ai/dsh-api-session-controller/types'
import type { ModelCatalogState } from './catalog.ts'
import { loadDisabledModelIds, saveDisabledModelIds } from './model-visibility.ts'
import type { ModelKey } from './locales.ts'
import styles from './ManageModelsSection.module.css'

export interface ManageModelsSectionInjected {
  t: (key: ModelKey, params?: Record<string, string | number>) => string
  catalog?: SnapshotStore<ModelCatalogState>
}

export type ManageModelsSectionProps =
  Partial<PropsRuntime<'settings.section'>> & ManageModelsSectionInjected

const EMPTY_CATALOG: ModelCatalogState = { value: null, status: 'idle', error: null }
const noopSubscribe = () => () => {}

interface ManagedModelEntry {
  model: ModelCatalogModel
  providerName: string
}

export function ManageModelsSection({ t, catalog }: ManageModelsSectionProps) {
  const [disabledIds, setDisabledIds] = useState<Set<string>>(() => loadDisabledModelIds())
  const [search, setSearch] = useState('')
  const catalogState = useSyncExternalStore(
    catalog ? fn => catalog.subscribe(fn) : noopSubscribe,
    catalog ? () => catalog.getSnapshot() : () => EMPTY_CATALOG,
  )

  const allModels = useMemo<readonly ManagedModelEntry[]>(() => {
    const byId = new Map<string, ManagedModelEntry>()
    for (const group of catalogState.value?.groups ?? []) {
      for (const model of group.models) {
        if (!byId.has(model.id)) byId.set(model.id, { model, providerName: group.name })
      }
    }
    return [...byId.values()].sort((a, b) => a.model.name.localeCompare(b.model.name))
  }, [catalogState.value])

  const toggleModel = (id: string, enabled: boolean) => {
    setDisabledIds((prev) => {
      const next = new Set(prev)
      if (enabled) {
        next.delete(id)
      } else {
        // Keep at least one model enabled
        const currentlyEnabled = allModels.filter(entry => !next.has(entry.model.id)).length
        if (currentlyEnabled <= 1) return prev
        next.add(id)
      }
      saveDisabledModelIds(next)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('storage'))
      }
      return next
    })
  }

  const enableAll = () => {
    const next = new Set<string>()
    setDisabledIds(next)
    saveDisabledModelIds(next)
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'))
    }
  }

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return allModels
    return allModels.filter(entry =>
      entry.model.name.toLowerCase().includes(q)
      || entry.model.id.toLowerCase().includes(q)
      || entry.providerName.toLowerCase().includes(q),
    )
  }, [allModels, search])

  const enabledCount = allModels.filter(entry => !disabledIds.has(entry.model.id)).length

  return (
    <div className={styles.section}>
      <div className={styles.headerRow}>
        <div>
          <h2 className={styles.title}>{t('manage.title')}</h2>
          <p className={styles.intro}>{t('manage.description')}</p>
        </div>
        <div className={styles.headerActions}>
          <span className={styles.countBadge}>
            {t('manage.enabledCount', { enabled: enabledCount, total: allModels.length })}
          </span>
          {enabledCount < allModels.length && (
            <Button size="sm" variant="outline" onClick={enableAll}>
              {t('manage.enableAll')}
            </Button>
          )}
        </div>
      </div>

      <div className={styles.searchWrap}>
        <span className={styles.searchIcon} aria-hidden="true">
          <IconSearchOutlineRegular size={16} />
        </span>
        <input
          type="text"
          className={styles.searchField}
          value={search}
          onChange={(e) => { setSearch(e.target.value) }}
          placeholder={t('manage.search')}
          aria-label={t('manage.search')}
        />
        {search && (
          <button
            type="button"
            className={styles.searchClear}
            onClick={() => { setSearch('') }}
            aria-label={t('search.clear')}
          >
            <IconCloseFillRegular size={14} />
          </button>
        )}
      </div>

      <div className={styles.modelList}>
        {filteredModels.length === 0 ? (
          <div className={styles.emptyState}>{t('search.empty')}</div>
        ) : (
          filteredModels.map(({ model, providerName }) => {
            const isEnabled = !disabledIds.has(model.id)
            return (
              <div key={model.id} className={styles.modelCard}>
                <div className={styles.modelInfo}>
                  <div className={styles.modelNameRow}>
                    <span className={styles.modelName}>{model.name}</span>
                    {model.reasoning && (
                      <span className={styles.reasoningBadge}>Reasoning</span>
                    )}
                  </div>
                  <span className={styles.modelId}>{`${providerName} · ${model.id}`}</span>
                </div>
                <div className={styles.modelToggle}>
                  <Switch
                    checked={isEnabled}
                    onChange={(checked) => { toggleModel(model.id, checked) }}
                    label={model.name}
                  />
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
