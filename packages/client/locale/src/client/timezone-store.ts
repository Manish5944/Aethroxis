/**
 * Timezone row slot store: a mirror of the timezone setting. The
 * plugin's apply-world change listener is the only writer; the row component
 * reads via props.useStore.
 */
import { defineStore, type EngineStoreHandle } from '@deepseek-ai/dsh-client-store'

/** Store state mirrored from the timezone setting. */
export interface TimezoneRowState {
  /** Selected IANA timezone (or undefined to follow device). */
  timezone: string | undefined
  /** Device detected IANA timezone. */
  deviceTimezone: string
  /** Service revision; -1 until first sync so revision 0 lands as a change. */
  revision: number
}

/** Detect device timezone. */
export function detectedDeviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

/** Every zone the picker offers: UTC, then the runtime's IANA zones. */
export function ianaZones(): readonly string[] {
  try {
    const zones = Intl.supportedValuesOf('timeZone')
    return Object.freeze(['UTC', ...zones])
  } catch {
    return Object.freeze(['UTC'])
  }
}

/** Declared action shape giving the exported factory a stable return type. */
type TimezoneRowActions = {
  sync: (draft: TimezoneRowState, timezone: string | undefined, revision: number) => void
}

/**
 * Declares the Timezone row state and write surface.
 * @returns the store handle.
 */
export function createTimezoneRowStore(): EngineStoreHandle<TimezoneRowState, TimezoneRowActions> {
  return defineStore({
    init: (): TimezoneRowState => ({
      timezone: undefined,
      deviceTimezone: detectedDeviceTimezone(),
      revision: -1,
    }),
    actions: {
      sync: (d, timezone: string | undefined, revision: number) => {
        if (revision <= d.revision) return
        d.timezone = timezone
        d.deviceTimezone = detectedDeviceTimezone()
        d.revision = revision
      },
    },
  })
}
