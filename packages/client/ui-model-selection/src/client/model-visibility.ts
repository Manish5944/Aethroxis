/**
 * Local storage persistence and live same-window notifications for model and
 * provider visibility toggles shared between Manage Models and Home ModelSelect.
 */

const DISABLED_MODELS_KEY = 'aethroxis.disabled_models'
const DISABLED_PROVIDERS_KEY = 'aethroxis.disabled_providers'

/** Custom window event dispatched whenever model or provider visibility changes in the same tab. */
export const MODEL_VISIBILITY_CHANGE_EVENT = 'aethroxis:model-visibility-change'

function readIdSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return new Set()
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((item): item is string => typeof item === 'string'))
    }
  } catch {
    // Corrupted storage falls back cleanly to all items visible.
  }
  return new Set()
}

function writeIdSet(key: string, ids: ReadonlySet<string>): void {
  try {
    localStorage.setItem(key, JSON.stringify([...ids]))
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(MODEL_VISIBILITY_CHANGE_EVENT))
    }
  } catch {
    // Storage quota or privacy mode failure is non-fatal.
  }
}

/**
 * Load the set of individually hidden model IDs from localStorage.
 * @returns set of disabled model IDs (provider-scoped keys plus legacy bare IDs).
 */
export function loadDisabledModelIds(): Set<string> {
  return readIdSet(DISABLED_MODELS_KEY)
}

/**
 * Persist the set of individually hidden model IDs and notify listeners.
 * @param ids - disabled model ID set.
 */
export function saveDisabledModelIds(ids: ReadonlySet<string>): void {
  writeIdSet(DISABLED_MODELS_KEY, ids)
}

/**
 * Compose the provider-scoped storage key for one model so the same model id
 * can be shown by one provider and hidden by another.
 * @param providerId - provider route id.
 * @param modelId - model id within the provider.
 * @returns provider-scoped visibility key.
 */
export function modelVisibilityKey(providerId: string, modelId: string): string {
  return `${providerId}/${modelId}`
}

/**
 * Whether a model is individually hidden, honoring provider-scoped keys and
 * legacy unscoped ids written before visibility became provider-scoped.
 * @param disabledIds - stored disabled model keys.
 * @param providerId - provider route id.
 * @param modelId - model id within the provider.
 * @returns `true` when a scoped or legacy key hides the model.
 */
export function isModelDisabled(
  disabledIds: ReadonlySet<string>,
  providerId: string,
  modelId: string,
): boolean {
  return disabledIds.has(modelVisibilityKey(providerId, modelId)) || disabledIds.has(modelId)
}

/**
 * Return a copy of `disabledIds` with one model hidden or shown. The copy drops
 * the model's legacy unscoped key so a re-enabled model is not hidden again.
 * @param disabledIds - stored disabled model keys.
 * @param providerId - provider route id.
 * @param modelId - model id within the provider.
 * @param disabled - whether the model should be hidden.
 * @returns updated disabled model key set.
 */
export function setModelDisabled(
  disabledIds: ReadonlySet<string>,
  providerId: string,
  modelId: string,
  disabled: boolean,
): Set<string> {
  const next = new Set(disabledIds)
  const key = modelVisibilityKey(providerId, modelId)
  next.delete(modelId)
  if (disabled) next.add(key)
  else next.delete(key)
  return next
}

/**
 * Load the set of hidden provider route IDs from localStorage.
 * @returns set of disabled provider IDs.
 */
export function loadDisabledProviderIds(): Set<string> {
  return readIdSet(DISABLED_PROVIDERS_KEY)
}

/**
 * Persist the set of hidden provider route IDs and notify listeners.
 * @param ids - disabled provider ID set.
 */
export function saveDisabledProviderIds(ids: ReadonlySet<string>): void {
  writeIdSet(DISABLED_PROVIDERS_KEY, ids)
}
