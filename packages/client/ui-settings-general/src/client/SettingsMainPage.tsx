import { useEffect, useRef } from 'react'
import { settingsPortalStore } from './settings-portal.ts'
import css from './SettingsRoot.module.css'

/**
 * Main panel component for the Settings view.
 * Registers its DOM element with the settingsPortalStore so that the active
 * settings section can be portalled here from SettingsRoot.
 */
export function SettingsMainPage() {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    settingsPortalStore.setTarget(containerRef.current)
    return () => {
      settingsPortalStore.setTarget(null)
    }
  }, [])

  return (
    <div ref={containerRef} className={css.mainContainer} />
  )
}
