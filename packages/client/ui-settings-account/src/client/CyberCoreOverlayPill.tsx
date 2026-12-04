/**
 * Frame-wide floating CyberCore status pill mounted in `shell.overlay` only
 * while CyberCore mode is ON.
 */
import type { ReactNode } from 'react'
import { useSyncExternalStore } from 'react'
import { StateDot } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { CyberCoreShieldGlyph } from './CyberCoreIcon.tsx'
import type { CyberCoreStoreHandle } from './cybercore-store.ts'
import css from './CyberCoreConsole.module.css'

export interface CyberCoreOverlayInjected {
  store: CyberCoreStoreHandle
  openConsole: () => void
}

export type CyberCoreOverlayPillProps = InjectFace<CyberCoreOverlayInjected> & PropsLocale<'settings.account'>

/**
 * Floating status indicator bar giving 1-click access to the CyberCore Console
 * and Emergency Stop while CyberCore is active.
 */
export function CyberCoreOverlayPill({ store, openConsole, t }: CyberCoreOverlayPillProps): ReactNode {
  const client = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  if (!client.status.enabled) return null

  const posture = client.status.dashboard?.security_posture?.score
  const emergencyStop = client.status.dashboard?.emergency_stop === true
  const dotState = emergencyStop ? 'error' : (client.status.backendHealthy && client.status.mcpConnected ? 'done' : 'ongoing')

  const triggerStop = async (): Promise<void> => {
    try {
      await store.proxy('POST', '/api/security/emergency-stop', {
        active: !emergencyStop,
        actor: 'aethroxis-operator',
      })
      await store.refresh()
    } catch {
      openConsole()
    }
  }

  return (
    <div className={css.overlayPill} role="status" aria-label={t('cybercoreLabel')}>
      <button type="button" className={css.pillButton} onClick={openConsole}>
        <CyberCoreShieldGlyph size={14} active />
        <StateDot state={dotState} />
        <span>{t('cybercorePillLabel')}</span>
        <span>•</span>
        <span>{typeof posture === 'number' ? `${String(posture)}/100` : String(client.status.registeredTools.length)}</span>
      </button>
      <button
        type="button"
        className={css.pillStopButton}
        disabled={client.busyAction}
        onClick={() => { void triggerStop() }}
      >
        {emergencyStop ? t('cybercoreEmergencyReset') : t('cybercoreEmergencyStop')}
      </button>
    </div>
  )
}
