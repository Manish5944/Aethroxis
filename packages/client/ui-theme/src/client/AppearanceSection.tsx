/**
 * Appearance settings section.
 */
import { useEffect } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { ThemeRuntime, ThemeSnapshot } from './index.ts'
import css from './AppearanceSection.module.css'

/** Injected business face for the Appearance settings section. */
export interface AppearanceSectionInjected {
  /** Active theme runtime service. */
  theme: ThemeRuntime
  /** Returns the current theme snapshot. */
  getTheme: () => ThemeSnapshot
}

/** Full component props: optional runtime share + locale seat + injected face. */
export type AppearanceSectionProps =
  Partial<PropsRuntime<'settings.section'>> & PropsLocale<'settings.theme'> & AppearanceSectionInjected

/**
 * Render the Appearance section.
 * @param props - composed section slot props.
 * @returns the section element tree.
 */
export function AppearanceSection({ t }: AppearanceSectionProps) {
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.getElementById('aethroxis-custom-bg-layer')?.remove()
      document.getElementById('aethroxis-wallpaper-styles')?.remove()
      delete document.documentElement.dataset.wallpaper
      delete document.documentElement.dataset.textSize
      document.documentElement.style.removeProperty('--aethroxis-bg-image')
    }
  }, [])

  return (
    <div className={css.section}>
      <div className={css.header}>
        <h2 className={css.title}>{t('appearance.title')}</h2>
      </div>
    </div>
  )
}
