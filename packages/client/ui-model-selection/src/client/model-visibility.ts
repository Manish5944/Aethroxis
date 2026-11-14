/**
 * Storage and helpers for managing user-toggled model visibility.
 */

const STORAGE_KEY = 'aethroxis.disabled_models'

/**
 * Load the set of model IDs that the user has explicitly disabled.
 */
export function loadDisabledModelIds(): Set<string> {
  if (typeof window === 'undefined' || !window.localStorage) {
    return new Set<string>()
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return new Set<string>()
    const parsed = JSON.parse(raw) as unknown
    if (Array.isArray(parsed)) {
      return new Set<string>(parsed.filter((item): item is string => typeof item === 'string'))
    }
  } catch {
    // Graceful fallback to default (all models enabled)
  }
  return new Set<string>()
}

/**
 * Save the set of model IDs that the user has explicitly disabled.
 */
export function saveDisabledModelIds(disabled: Set<string>): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...disabled]))
  } catch {
    // LocalStorage quota or access error handled gracefully
  }
}
