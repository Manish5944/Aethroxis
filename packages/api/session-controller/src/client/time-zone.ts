/** Browser-owned time-zone sampling for one prompt RPC. */

/**
 * Resolve the current browser IANA zone for one outbound operation.
 * @returns The browser-provided canonical zone.
 * @throws when the runtime cannot provide a non-empty zone.
 */
export function resolvedClientTimeZone(): string {
  if (typeof globalThis !== 'undefined') {
    const custom = (globalThis as { __AETHROXIS_CLIENT_TIMEZONE__?: string | undefined }).__AETHROXIS_CLIENT_TIMEZONE__
    if (typeof custom === 'string' && custom.length > 0) {
      return custom
    }
  }
  const timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone
  if (typeof timeZone !== 'string' || timeZone.length === 0) {
    throw new Error('browser time zone is unavailable')
  }
  return timeZone
}
