/** CyberCore shield icon used in the Account Menu, Overlay Pill, and Sidebar entry. */
import type { ReactNode } from 'react'
import { SHIELD_OUTLINE_PATH } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/** Inline 16px shield emblem for menu rows and pills. */
export function CyberCoreShieldGlyph({ size = 16, active = false }: { size?: number; active?: boolean }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d={SHIELD_OUTLINE_PATH}
        stroke="currentColor"
        strokeWidth="1.35"
        fill={active ? 'currentColor' : 'none'}
        fillOpacity={active ? 0.16 : 0}
      />
      <path
        d="M8.2 5.1V8.4M8.2 10.6H8.21"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** Sidebar entry glyph matching the `sidebar.panellist` runtime props contract. */
export function CyberCorePanelIcon({ size }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return <CyberCoreShieldGlyph size={size} active />
}
