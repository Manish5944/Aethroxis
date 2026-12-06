/**
 * Standalone transparent-background vector logos (36x36 viewBox, zero square background fill)
 * for all 18 built-in and official tools, plus the monochrome wireframe cube fallback
 * used for bundle component rows and newly installed plugins without custom artwork.
 */
import { useId, type ReactNode } from 'react'
import type { IconProps } from '@aethroxis/client-ui-primitives'

const useArtworkId = (): string => `tool_art_${useId().replaceAll(':', '')}`

/** Monochrome wireframe isometric cube used for component rows and default plugin fallbacks. */
export function ToolArtworkCube({ size = 36, className }: IconProps): ReactNode {
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M18 9.25L25.6 13.625V22.375L18 26.75L10.4 22.375V13.625L18 9.25Z"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M10.4 13.625L18 18L25.6 13.625M18 18V26.75"
        stroke="currentColor"
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** 1. Shell executor — Sculpted emerald-jade command chevron paired with steel cursor bar. */
export function ToolArtworkShell({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M6.5 9.2L17.2 18L6.5 26.8"
        stroke={`url(#${uid}chev)`}
        strokeWidth="3.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M17.5 26.5H29.5"
        stroke={`url(#${uid}bar)`}
        strokeWidth="3.8"
        strokeLinecap="round"
      />
      <circle cx="27.8" cy="11.2" r="2.2" fill="#10B981" />
      <defs>
        <linearGradient id={`${uid}chev`} x1="6" y1="8" x2="18" y2="28" gradientUnits="userSpaceOnUse">
          <stop stopColor="#34D399" />
          <stop offset="1" stopColor="#059669" />
        </linearGradient>
        <linearGradient id={`${uid}bar`} x1="17" y1="26" x2="30" y2="27" gradientUnits="userSpaceOnUse">
          <stop stopColor="#334155" />
          <stop offset="1" stopColor="#64748B" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 2. Agent loop — Dual-tone indigo & sky orbital arrows circling an autonomous core spark. */
export function ToolArtworkAgentLoop({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M7.2 15.8C8.2 10 13.3 5.8 19.3 5.8C23.1 5.8 26.5 7.5 28.8 10.3"
        stroke={`url(#${uid}top)`}
        strokeWidth="3.1"
        strokeLinecap="round"
      />
      <path
        d="M24.2 11.1H29.6V5.7"
        stroke={`url(#${uid}top)`}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M28.8 20.2C27.8 26 22.7 30.2 16.7 30.2C12.9 30.2 9.5 28.5 7.2 25.7"
        stroke={`url(#${uid}bot)`}
        strokeWidth="3.1"
        strokeLinecap="round"
      />
      <path
        d="M11.8 24.9H6.4V30.3"
        stroke={`url(#${uid}bot)`}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M18 12.6L19.7 16.3L23.4 18L19.7 19.7L18 23.4L16.3 19.7L12.6 18L16.3 16.3L18 12.6Z" fill={`url(#${uid}core)`} />
      <defs>
        <linearGradient id={`${uid}top`} x1="7" y1="6" x2="29" y2="12" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6366F1" />
          <stop offset="1" stopColor="#4338CA" />
        </linearGradient>
        <linearGradient id={`${uid}bot`} x1="7" y1="24" x2="29" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0EA5E9" />
          <stop offset="1" stopColor="#4F46E5" />
        </linearGradient>
        <linearGradient id={`${uid}core`} x1="13" y1="13" x2="23" y2="23" gradientUnits="userSpaceOnUse">
          <stop stopColor="#818CF8" />
          <stop offset="1" stopColor="#4F46E5" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 3. Subagents — Orchestrator hub delegating across crisp cobalt-sky relay branches. */
export function ToolArtworkSubagent({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M18 12.2V17.4M18 17.4C18 20.6 9.5 19.8 9.5 23.8M18 17.4C18 20.6 26.5 19.8 26.5 23.8"
        stroke={`url(#${uid}line)`}
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="18" cy="9.2" r="5" fill={`url(#${uid}hub)`} />
      <circle cx="18" cy="9.2" r="2" fill="#FFFFFF" />
      <circle cx="9.5" cy="26.5" r="4.1" fill={`url(#${uid}leaf)`} />
      <circle cx="9.5" cy="26.5" r="1.5" fill="#FFFFFF" />
      <circle cx="26.5" cy="26.5" r="4.1" fill={`url(#${uid}leaf)`} />
      <circle cx="26.5" cy="26.5" r="1.5" fill="#FFFFFF" />
      <defs>
        <linearGradient id={`${uid}line`} x1="9" y1="13" x2="27" y2="24" gradientUnits="userSpaceOnUse">
          <stop stopColor="#38BDF8" />
          <stop offset="1" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id={`${uid}hub`} x1="13" y1="4" x2="23" y2="14" gradientUnits="userSpaceOnUse">
          <stop stopColor="#3B82F6" />
          <stop offset="1" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient id={`${uid}leaf`} x1="6" y1="22" x2="30" y2="31" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0EA5E9" />
          <stop offset="1" stopColor="#2563EB" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 4. Web search — Translucent azure world globe paired with overlapping cobalt search lens. */
export function ToolArtworkSearch({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="16.2" cy="16.2" r="11.2" fill={`url(#${uid}fill)`} fillOpacity="0.14" stroke={`url(#${uid}globe)`} strokeWidth="2.1" />
      <ellipse cx="16.2" cy="16.2" rx="5.1" ry="11.2" stroke={`url(#${uid}globe)`} strokeWidth="1.7" />
      <path d="M5.4 16.2H27" stroke={`url(#${uid}globe)`} strokeWidth="1.7" strokeLinecap="round" />
      <path d="M7.6 10.6C10.2 11.7 13.1 12.2 16.2 12.2C19.3 12.2 22.2 11.7 24.8 10.6" stroke={`url(#${uid}globe)`} strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="24" cy="24" r="5.5" fill="#E0F2FE" stroke={`url(#${uid}lens)`} strokeWidth="2.4" />
      <path d="M28.1 28.1L32.2 32.2" stroke={`url(#${uid}lens)`} strokeWidth="3" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}fill`} x1="5" y1="5" x2="27" y2="27" gradientUnits="userSpaceOnUse">
          <stop stopColor="#38BDF8" />
          <stop offset="1" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id={`${uid}globe`} x1="5" y1="5" x2="27" y2="27" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0EA5E9" />
          <stop offset="1" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id={`${uid}lens`} x1="18" y1="18" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2563EB" />
          <stop offset="1" stopColor="#1E3A8A" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 5. Agent Teams — Amethyst collaborative trio silhouettes with balanced depth. */
export function ToolArtworkAgentTeam({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <circle cx="8.6" cy="14" r="3" fill={`url(#${uid}side)`} />
      <path d="M3.6 26.8C3.6 22.8 5.7 20.2 8.7 20.2C10.1 20.2 11.3 20.7 12.1 21.6" stroke={`url(#${uid}side)`} strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="27.4" cy="14" r="3" fill={`url(#${uid}side)`} />
      <path d="M32.4 26.8C32.4 22.8 30.3 20.2 27.3 20.2C25.9 20.2 24.7 20.7 23.9 21.6" stroke={`url(#${uid}side)`} strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="18" cy="11.2" r="4.4" fill={`url(#${uid}center)`} />
      <path d="M10.4 28.6C10.4 23.1 13.7 19.4 18 19.4C22.3 19.4 25.6 23.1 25.6 28.6Z" fill={`url(#${uid}center)`} />
      <defs>
        <linearGradient id={`${uid}center`} x1="11" y1="7" x2="25" y2="29" gradientUnits="userSpaceOnUse">
          <stop stopColor="#A855F7" />
          <stop offset="1" stopColor="#6D28D9" />
        </linearGradient>
        <linearGradient id={`${uid}side`} x1="4" y1="11" x2="32" y2="27" gradientUnits="userSpaceOnUse">
          <stop stopColor="#818CF8" />
          <stop offset="1" stopColor="#7C3AED" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 6. Voice Input — Coral-crimson studio condenser microphone with glowing audio bars. */
export function ToolArtworkVoice({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <line x1="5.2" y1="14.5" x2="5.2" y2="21.5" stroke="#FB7185" strokeWidth="2.4" strokeLinecap="round" />
      <line x1="9" y1="11" x2="9" y2="25" stroke="#F43F5E" strokeWidth="2.4" strokeLinecap="round" />
      <line x1="27" y1="11" x2="27" y2="25" stroke="#F43F5E" strokeWidth="2.4" strokeLinecap="round" />
      <line x1="30.8" y1="14.5" x2="30.8" y2="21.5" stroke="#FB7185" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="14.2" y="5.5" width="7.6" height="15.2" rx="3.8" fill={`url(#${uid}mic)`} />
      <path d="M11.6 16.5C11.6 20.1 14.5 23 18 23C21.5 23 24.4 20.1 24.4 16.5" stroke="#475569" strokeWidth="2.3" strokeLinecap="round" />
      <line x1="18" y1="23.2" x2="18" y2="29.5" stroke="#475569" strokeWidth="2.3" strokeLinecap="round" />
      <line x1="13.5" y1="29.5" x2="22.5" y2="29.5" stroke="#475569" strokeWidth="2.3" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}mic`} x1="14" y1="5" x2="22" y2="21" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FB7185" />
          <stop offset="1" stopColor="#E11D48" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 7. Auto Review — Split-facet emerald verification shield with crisp cutout checkmark. */
export function ToolArtworkAutoReview({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M18 4L29.5 8.2V17.4C29.5 24.3 24.6 30.1 18 32.2V4Z"
        fill={`url(#${uid}right)`}
      />
      <path
        d="M18 4L6.5 8.2V17.4C6.5 24.3 11.4 30.1 18 32.2V4Z"
        fill={`url(#${uid}left)`}
      />
      <path
        d="M12.6 18.2L16.3 21.9L23.8 14.4"
        stroke="#FFFFFF"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient id={`${uid}left`} x1="6" y1="4" x2="18" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#34D399" />
          <stop offset="1" stopColor="#10B981" />
        </linearGradient>
        <linearGradient id={`${uid}right`} x1="18" y1="4" x2="30" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#10B981" />
          <stop offset="1" stopColor="#047857" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 8. Inspector — Clean cobalt telemetry sheet with layered cyan diagnostic loupe. */
export function ToolArtworkInspector({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="5" y="6" width="20.5" height="21" rx="4" fill="#EFF6FF" stroke={`url(#${uid}sheet)`} strokeWidth="2.1" />
      <line x1="9.5" y1="12" x2="21" y2="12" stroke="#2563EB" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="9.5" y1="16.5" x2="18" y2="16.5" stroke="#60A5FA" strokeWidth="2.1" strokeLinecap="round" />
      <line x1="9.5" y1="21" x2="15" y2="21" stroke="#93C5FD" strokeWidth="2.1" strokeLinecap="round" />
      <circle cx="24" cy="24" r="5.6" fill="#E0F2FE" stroke={`url(#${uid}lens)`} strokeWidth="2.5" />
      <path d="M28.1 28.1L32 32" stroke={`url(#${uid}lens)`} strokeWidth="3" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}sheet`} x1="5" y1="6" x2="26" y2="27" gradientUnits="userSpaceOnUse">
          <stop stopColor="#38BDF8" />
          <stop offset="1" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id={`${uid}lens`} x1="18" y1="18" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0284C7" />
          <stop offset="1" stopColor="#4F46E5" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 9. Worktree — Authentic Git-inspired vermilion branching graph with dual ringed nodes. */
export function ToolArtworkWorktree({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M10.5 8.5V27.5" stroke={`url(#${uid}git)`} strokeWidth="3" strokeLinecap="round" />
      <path d="M10.5 21.5C15.8 21.5 18 14.5 25.5 14.5" stroke={`url(#${uid}branch)`} strokeWidth="3" strokeLinecap="round" />
      <circle cx="10.5" cy="9" r="3.8" fill={`url(#${uid}git)`} />
      <circle cx="10.5" cy="9" r="1.5" fill="#FFFFFF" />
      <circle cx="10.5" cy="27" r="3.8" fill={`url(#${uid}git)`} />
      <circle cx="10.5" cy="27" r="1.5" fill="#FFFFFF" />
      <circle cx="25.5" cy="14.5" r="4.1" fill={`url(#${uid}branch)`} />
      <circle cx="25.5" cy="14.5" r="1.6" fill="#FFFFFF" />
      <defs>
        <linearGradient id={`${uid}git`} x1="10" y1="5" x2="11" y2="31" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F97316" />
          <stop offset="1" stopColor="#E11D48" />
        </linearGradient>
        <linearGradient id={`${uid}branch`} x1="11" y1="21" x2="29" y2="11" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FB7185" />
          <stop offset="1" stopColor="#E11D48" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 10. CoT Translation — Interlocking cyan "A" and indigo "文" linguistic emblems. */
export function ToolArtworkTranslation({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M5.5 19.5L10.8 7L16.1 19.5M7.3 15.8H14.3" stroke={`url(#${uid}latin)`} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M23.5 14.5V17.4M17.2 17.5H29.8M26.6 17.5C25.5 22.8 22.1 26.6 17.4 28.6M19.8 20.8C22.4 24.3 25.8 26.7 29.8 28.6" stroke={`url(#${uid}cjk)`} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M23.5 8.5C27.2 9.4 29.6 11.6 30.2 14.5" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" />
      <path d="M12.5 27.5C8.8 26.6 6.4 24.4 5.8 21.5" stroke="#818CF8" strokeWidth="2" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}latin`} x1="5" y1="7" x2="16" y2="20" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0EA5E9" />
          <stop offset="1" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id={`${uid}cjk`} x1="17" y1="14" x2="30" y2="29" gradientUnits="userSpaceOnUse">
          <stop stopColor="#3B82F6" />
          <stop offset="1" stopColor="#4338CA" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 11. Persistent Terminal — Open split-pane wire window with emerald active prompt indicator. */
export function ToolArtworkPersistentTerminal({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="4.5" y="7" width="27" height="22" rx="4.5" fill="#EFF6FF" fillOpacity="0.45" stroke={`url(#${uid}frame)`} strokeWidth="2.3" />
      <line x1="18" y1="7.5" x2="18" y2="28.5" stroke={`url(#${uid}frame)`} strokeWidth="2" />
      <path d="M8.5 14L12.5 17.5L8.5 21" stroke="#10B981" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="21.5" y1="15.5" x2="27.5" y2="15.5" stroke="#2563EB" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="21.5" y1="20.5" x2="25.5" y2="20.5" stroke="#60A5FA" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="27.5" cy="24.5" r="2" fill="#10B981" />
      <defs>
        <linearGradient id={`${uid}frame`} x1="4" y1="7" x2="32" y2="29" gradientUnits="userSpaceOnUse">
          <stop stopColor="#3B82F6" />
          <stop offset="1" stopColor="#1D4ED8" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 12. Session Search — Amber conversation thread lines with overlapping gold-crimson loupe. */
export function ToolArtworkSessionSearch({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="5" y="6.5" width="20.5" height="19.5" rx="4.5" fill="#FFFBEB" stroke={`url(#${uid}card)`} strokeWidth="2.1" />
      <line x1="9.5" y1="12.5" x2="20.5" y2="12.5" stroke="#D97706" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="9.5" y1="17" x2="17" y2="17" stroke="#F59E0B" strokeWidth="2.1" strokeLinecap="round" />
      <circle cx="24" cy="24" r="5.5" fill="#FEF3C7" stroke={`url(#${uid}lens)`} strokeWidth="2.4" />
      <path d="M28.1 28.1L32 32" stroke={`url(#${uid}lens)`} strokeWidth="3" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}card`} x1="5" y1="6" x2="25" y2="26" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FBBF24" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
        <linearGradient id={`${uid}lens`} x1="18" y1="18" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#EA580C" />
          <stop offset="1" stopColor="#B45309" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 13. Session Titles — Coral editorial document page accented with golden AI sparkle. */
export function ToolArtworkSessionTitles({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect x="5.5" y="9" width="21" height="21.5" rx="4" fill="#FFF7ED" stroke={`url(#${uid}doc)`} strokeWidth="2.2" />
      <line x1="9.8" y1="15" x2="21.5" y2="15" stroke="#EA580C" strokeWidth="2.8" strokeLinecap="round" />
      <line x1="9.8" y1="20.5" x2="22.2" y2="20.5" stroke="#FB923C" strokeWidth="2.1" strokeLinecap="round" />
      <line x1="9.8" y1="25" x2="17.5" y2="25" stroke="#FDBA74" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M27.5 3.5L29 7.8L33.3 9.3L29 10.8L27.5 15.1L26 10.8L21.7 9.3L26 7.8L27.5 3.5Z" fill={`url(#${uid}star)`} />
      <defs>
        <linearGradient id={`${uid}doc`} x1="5" y1="9" x2="26" y2="31" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FB923C" />
          <stop offset="1" stopColor="#C2410C" />
        </linearGradient>
        <linearGradient id={`${uid}star`} x1="22" y1="3" x2="33" y2="15" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FBBF24" />
          <stop offset="1" stopColor="#EA580C" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 14. Badge Skill — Royal indigo die-cut tag mark with eyelet and mint checkmark. */
export function ToolArtworkBadgeSkill({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M5.5 9.2C5.5 7.2 7.2 5.5 9.2 5.5H18.4L30.2 17.3C31.3 18.4 31.3 20.2 30.2 21.3L21.3 30.2C20.2 31.3 18.4 31.3 17.3 30.2L5.5 18.4V9.2Z"
        fill={`url(#${uid}tag)`}
      />
      <circle cx="11.2" cy="11.2" r="2.2" fill="#FFFFFF" />
      <path d="M15.4 19.6L18.4 22.6L24.4 16.6" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <defs>
        <linearGradient id={`${uid}tag`} x1="5" y1="5" x2="31" y2="31" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6366F1" />
          <stop offset="1" stopColor="#3730A3" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 15. Ralph Loop — Dimensional violet-magenta continuous infinity loop ribbon. */
export function ToolArtworkRalph({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M15.3 15.4C13.3 12.2 10.8 11 8.5 11C5.2 11 3.2 13.8 3.2 18C3.2 22.2 5.2 25 8.5 25C12.5 25 15.7 20 18 18C20.3 16 23.5 11 27.5 11C30.8 11 32.8 13.8 32.8 18C32.8 22.2 30.8 25 27.5 25C25.2 25 22.7 23.8 20.7 20.6"
        stroke={`url(#${uid}loop)`}
        strokeWidth="3.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient id={`${uid}loop`} x1="3" y1="11" x2="33" y2="25" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6366F1" />
          <stop offset="0.5" stopColor="#A855F7" />
          <stop offset="1" stopColor="#EC4899" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 16. Codex Subagent — Authentic OpenAI-Codex six-petal geometric knot in OpenAI emerald-teal. */
export function ToolArtworkCodex({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g transform="translate(3 3) scale(1.25)">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          fill={`url(#${uid}codex)`}
          d="M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z"
        />
      </g>
      <defs>
        <linearGradient id={`${uid}codex`} x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
          <stop stopColor="#10A37F" />
          <stop offset="1" stopColor="#0D9488" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 17. Claude Code Subagent — Genuine Claude AI warm terracotta organic radial starburst. */
export function ToolArtworkClaudeCode({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g fill={`url(#${uid}claude)`}>
        <path d="M18 3.2L19.6 15.2L18 16.5L16.4 15.2Z" />
        <path d="M25.4 5.2L19.4 15.6L18 16.5L17.4 14.8Z" />
        <path d="M30.8 10.6L19.9 16.6L18 16.9L18.4 15.2Z" />
        <path d="M32.8 18L20.8 19.6L19.5 18L20.8 16.4Z" />
        <path d="M30.8 25.4L20.4 19.4L19.5 18L21.2 17.4Z" />
        <path d="M25.4 30.8L19.4 19.9L19.1 18L20.8 18.4Z" />
        <path d="M18 32.8L16.4 20.8L18 19.5L19.6 20.8Z" />
        <path d="M10.6 30.8L16.6 20.4L18 19.5L18.6 21.2Z" />
        <path d="M5.2 25.4L16.1 19.4L18 19.1L17.6 20.8Z" />
        <path d="M3.2 18L15.2 16.4L16.5 18L15.2 19.6Z" />
        <path d="M5.2 10.6L15.6 16.6L16.5 18L14.8 18.6Z" />
        <path d="M10.6 5.2L16.6 16.1L16.9 18L15.2 17.6Z" />
        <circle cx="18" cy="18" r="2.7" />
      </g>
      <defs>
        <linearGradient id={`${uid}claude`} x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#E07A57" />
          <stop offset="1" stopColor="#C85835" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 18. Plugin Marketplace — Sleek App Store inspired cerulean-blue interlocking A-frame mark. */
export function ToolArtworkMarketplace({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M19.8 6L8.2 28.8" stroke={`url(#${uid}left)`} strokeWidth="3.3" strokeLinecap="round" />
      <path d="M16.2 6L27.8 28.8" stroke={`url(#${uid}right)`} strokeWidth="3.3" strokeLinecap="round" />
      <path d="M5.5 23H30.5" stroke={`url(#${uid}bar)`} strokeWidth="3.3" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}left`} x1="8" y1="6" x2="20" y2="29" gradientUnits="userSpaceOnUse">
          <stop stopColor="#38BDF8" />
          <stop offset="1" stopColor="#0284C7" />
        </linearGradient>
        <linearGradient id={`${uid}right`} x1="16" y1="6" x2="28" y2="29" gradientUnits="userSpaceOnUse">
          <stop stopColor="#3B82F6" />
          <stop offset="1" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient id={`${uid}bar`} x1="5" y1="23" x2="31" y2="23" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0EA5E9" />
          <stop offset="1" stopColor="#2563EB" />
        </linearGradient>
      </defs>
    </svg>
  )
}
