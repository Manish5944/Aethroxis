/**
 * Timezone preference row registered into the General section item slot
 * below the Language row: title + description + selector pill opening the timezone
 * choices.
 */
import { useMemo } from 'react'
import type { PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots'
import { IconChevronDownOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import { ianaZones, type createTimezoneRowStore } from './timezone-store.ts'
import css from './TimezoneRow.module.css'

/** Injected business face: the preference write. */
export interface TimezoneRowInjected {
  /** Switch the active timezone (an IANA timezone string or undefined to follow device). */
  setTimezone: (timezone: string | undefined) => void
}

/** Full component props: runtime share + store share + locale seat + injected face. */
export type TimezoneRowComponentProps =
  PropsRuntime<'settings.general.item'> & PropsStore<ReturnType<typeof createTimezoneRowStore>>
  & PropsLocale<'settings.locale'> & TimezoneRowInjected

/**
 * Render the Timezone row.
 * @param props - composed slot props.
 * @returns the row element tree.
 */
export function TimezoneRow({ t, setTimezone, useStore }: TimezoneRowComponentProps) {
  const timezone = useStore(s => s.timezone)
  const deviceTimezone = useStore(s => s.deviceTimezone)
  const zones = useMemo(() => ianaZones(), [])

  const { groups, standalone } = useMemo(() => {
    const groupMap = new Map<string, string[]>()
    const solo: string[] = []
    for (const zone of zones) {
      const slashIndex = zone.indexOf('/')
      if (slashIndex === -1) {
        solo.push(zone)
      } else {
        const prefix = zone.slice(0, slashIndex)
        let list = groupMap.get(prefix)
        if (!list) {
          list = []
          groupMap.set(prefix, list)
        }
        list.push(zone)
      }
    }
    return {
      groups: Array.from(groupMap.entries()).sort(([a], [b]) => a.localeCompare(b)),
      standalone: solo,
    }
  }, [zones])

  const deviceLabel = t('timezone.device', { zone: deviceTimezone || t('timezone.unknown') })

  return (
    <div className={css.row}>
      <div className={css.rowText}>
        <div className={css.title}>{t('timezone.title')}</div>
        <div className={css.desc}>{t('timezone.desc')}</div>
      </div>
      <div className={css.selectWrapper}>
        <select
          className={css.select}
          value={timezone ?? ''}
          onChange={(e) => {
            const val = e.target.value
            setTimezone(val === '' ? undefined : val)
          }}
          aria-label={t('timezone.title')}
          data-testid="timezone-select"
        >
          <option value="" className={css.option}>
            {deviceLabel}
          </option>
          {standalone.map(zone => (
            <option key={zone} value={zone} className={css.option}>
              {zone}
            </option>
          ))}
          {groups.map(([region, regionZones]) => (
            <optgroup key={region} label={region} className={css.optgroup}>
              {regionZones.map(zone => (
                <option key={zone} value={zone} className={css.option}>
                  {zone.replace(/_/g, ' ')}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <IconChevronDownOutlineRegular className={css.chevron} />
      </div>
    </div>
  )
}
