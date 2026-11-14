/**
 * Modal dialog for managing and filtering which models appear in the model selector.
 */

import { useMemo, useState } from 'react'
import type { ModelCatalogModel } from '@deepseek-ai/dsh-api-session-controller/types'
import {
  IconCloseFillRegular,
  IconSearchOutlineRegular,
  Modal,
  Switch,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { en } from './locales.ts'
import css from './ManageModelsModal.module.css'

export interface ManageModelsModalProps {
  open: boolean
  onClose: () => void
  allModels: readonly ModelCatalogModel[]
  disabledIds: Set<string>
  onToggle: (modelId: string, enabled: boolean) => void
  t: (key: keyof typeof en, params?: Record<string, string | number>) => string
}

export function ManageModelsModal({
  open,
  onClose,
  allModels,
  disabledIds,
  onToggle,
  t,
}: ManageModelsModalProps) {
  const [search, setSearch] = useState('')

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return allModels
    return allModels.filter(m =>
      m.name.toLowerCase().includes(q) || m.id.toLowerCase().includes(q),
    )
  }, [allModels, search])

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('manage.title')}
      closeLabel={t('manage.done')}
      description={t('manage.description')}
      {...css.modal === undefined ? {} : { className: css.modal }}
    >
      <div className={css.content}>
        <div className={css.searchBar}>
          <span className={css.searchIcon} aria-hidden="true">
            <IconSearchOutlineRegular size={15} />
          </span>
          <input
            type="text"
            className={css.searchInput}
            placeholder={t('manage.search')}
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className={css.searchClear}
              onClick={() => setSearch('')}
              aria-label={t('search.clear')}
            >
              <IconCloseFillRegular size={14} />
            </button>
          )}
        </div>

        <div className={css.list}>
          {filteredModels.length === 0 ? (
            <div className={css.emptyState}>
              {t('search.empty')}
            </div>
          ) : (
            filteredModels.map((model) => {
              const isEnabled = !disabledIds.has(model.id)
              return (
                <div key={model.id} className={css.item}>
                  <div className={css.modelDetails}>
                    <span className={css.modelName}>{model.name}</span>
                    <span className={css.modelSub}>{model.id}</span>
                  </div>
                  <Switch
                    checked={isEnabled}
                    onChange={checked => onToggle(model.id, checked)}
                    label={model.name}
                  />
                </div>
              )
            })
          )}
        </div>
      </div>
    </Modal>
  )
}
