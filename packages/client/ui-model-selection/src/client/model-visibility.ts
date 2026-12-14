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
 * @returns set of disabled model IDs.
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
