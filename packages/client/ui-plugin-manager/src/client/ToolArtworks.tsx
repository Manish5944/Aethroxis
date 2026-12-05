/**
 * Apple-inspired vector artworks (36x36 squircles with curated gradients and crisp symbols)
 * for all built-in and official tools, plus the monochrome wireframe cube fallback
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

/** 1. Shell executor — Apple Terminal obsidian squircle with emerald prompt and bright cursor. */
export function ToolArtworkShell({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.16" />
      <circle cx="8.5" cy="8.5" r="1.35" fill="#FF5F56" />
      <circle cx="12.5" cy="8.5" r="1.35" fill="#FFBD2E" />
      <circle cx="16.5" cy="8.5" r="1.35" fill="#27C93F" />
      <path d="M9.5 15.5L15.5 20.5L9.5 25.5" stroke="#34D399" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18 25.5H26" stroke="#F8FAFC" strokeWidth="2.4" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1E2430" />
          <stop offset="1" stopColor="#0D1117" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 2. Agent loop — Apple Intelligence indigo-violet orbit loop with luminous dispatch core. */
export function ToolArtworkAgentLoop({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <path d="M10.5 16.5C11.2 12.1 15 9 19.5 9C22.2 9 24.7 10.2 26.3 12.1" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M23.5 12.5H26.7V9.3" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M25.5 19.5C24.8 23.9 21 27 16.5 27C13.8 27 11.3 25.8 9.7 23.9" stroke="#C7D2FE" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M12.5 23.5H9.3V26.7" stroke="#C7D2FE" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="18" cy="18" r="3" fill="#FFFFFF" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6366F1" />
          <stop offset="1" stopColor="#4338CA" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 3. Subagents — Apple hierarchy relay icon connecting parent orchestrator to child nodes. */
export function ToolArtworkSubagent({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <path d="M18 12.5V17.5M18 17.5C18 20 11.5 20 11.5 23M18 17.5C18 20 24.5 20 24.5 23" stroke="#DBEAFE" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="18" cy="11" r="4" fill="#FFFFFF" />
      <circle cx="18" cy="11" r="1.8" fill="#2563EB" />
      <circle cx="11.5" cy="24.5" r="3.2" fill="#FFFFFF" fillOpacity="0.92" />
      <circle cx="24.5" cy="24.5" r="3.2" fill="#FFFFFF" fillOpacity="0.92" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#3B82F6" />
          <stop offset="1" stopColor="#1D4ED8" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 4. Web search — Apple Safari-inspired globe meridians paired with magnifying glass. */
export function ToolArtworkSearch({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <circle cx="17" cy="17" r="9.2" stroke="#E0F2FE" strokeWidth="1.5" strokeOpacity="0.7" />
      <ellipse cx="17" cy="17" rx="4.2" ry="9.2" stroke="#E0F2FE" strokeWidth="1.35" strokeOpacity="0.7" />
      <line x1="7.8" y1="17" x2="26.2" y2="17" stroke="#E0F2FE" strokeWidth="1.35" strokeOpacity="0.7" />
      <circle cx="21.5" cy="21.5" r="4.6" fill="#0369A1" stroke="#FFFFFF" strokeWidth="1.9" />
      <line x1="25" y1="25" x2="28.5" y2="28.5" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#38BDF8" />
          <stop offset="1" stopColor="#0284C7" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 5. Agent Teams — Amethyst purple collaborative member avatars inside unified arc. */
export function ToolArtworkAgentTeam({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <circle cx="18" cy="12.5" r="3.4" fill="#FFFFFF" />
      <path d="M12.2 25.5C12.2 21.4 14.8 19 18 19C21.2 19 23.8 21.4 23.8 25.5" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="10.5" cy="16" r="2.3" fill="#EDE9FE" />
      <path d="M7.2 24.5C7.2 22 8.7 20.6 10.6 20.6" stroke="#EDE9FE" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="25.5" cy="16" r="2.3" fill="#EDE9FE" />
      <path d="M28.8 24.5C28.8 22 27.3 20.6 25.4 20.6" stroke="#EDE9FE" strokeWidth="1.7" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#9333EA" />
          <stop offset="1" stopColor="#6D28D9" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 6. Voice Input — Apple Voice Memos studio microphone capsule with audio waveform bars. */
export function ToolArtworkVoice({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <line x1="8" y1="15.5" x2="8" y2="20.5" stroke="#FDE047" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="11" y1="13" x2="11" y2="23" stroke="#FDE047" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="25" y1="13" x2="25" y2="23" stroke="#FDE047" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="28" y1="15.5" x2="28" y2="20.5" stroke="#FDE047" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="15.2" y="8.8" width="5.6" height="11.5" rx="2.8" fill="#FFFFFF" />
      <path d="M13 17C13 20 15.2 22.4 18 22.4C20.8 22.4 23 20 23 17" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="18" y1="22.4" x2="18" y2="26.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="15" y1="26.5" x2="21" y2="26.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F43F5E" />
          <stop offset="1" stopColor="#BE185D" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 7. Auto Review — Apple Security Emerald shield with verification checkmark. */
export function ToolArtworkAutoReview({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <path
        d="M18 7.5L26.5 10.6V17.4C26.5 22.6 22.8 27 18 28.5C13.2 27 9.5 22.6 9.5 17.4V10.6L18 7.5Z"
        fill="#FFFFFF"
        fillOpacity="0.94"
      />
      <path
        d="M14.2 18L16.9 20.7L22.2 15.3"
        stroke="#047857"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#10B981" />
          <stop offset="1" stopColor="#047857" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 8. Inspector — Apple Developer Activity card + precision inspection reticle lens. */
export function ToolArtworkInspector({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <rect x="8" y="9" width="16" height="14" rx="2.5" fill="#FFFFFF" fillOpacity="0.25" />
      <rect x="10" y="11" width="15" height="13" rx="2.5" fill="#FFFFFF" fillOpacity="0.94" />
      <line x1="13" y1="15" x2="21" y2="15" stroke="#0284C7" strokeWidth="1.7" strokeLinecap="round" />
      <line x1="13" y1="18.2" x2="18.5" y2="18.2" stroke="#4F46E5" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="22.5" cy="22.5" r="4.5" fill="#0EA5E9" stroke="#FFFFFF" strokeWidth="1.9" />
      <line x1="25.8" y1="25.8" x2="28.8" y2="28.8" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0EA5E9" />
          <stop offset="1" stopColor="#4F46E5" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 9. Worktree — Crimson-rose Git branching graph with golden leaf branch node. */
export function ToolArtworkWorktree({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <path d="M12.5 9.5V26.5" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M12.5 18.5C16.5 18.5 18.5 14 23.8 14" stroke="#FFFFFF" strokeWidth="2.1" strokeLinecap="round" />
      <circle cx="12.5" cy="11.5" r="2.9" fill="#FFFFFF" />
      <circle cx="12.5" cy="24.5" r="2.9" fill="#FFFFFF" />
      <circle cx="23.8" cy="14" r="3.1" fill="#FEF08A" stroke="#FFFFFF" strokeWidth="1.6" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FB7185" />
          <stop offset="1" stopColor="#E11D48" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 10. CoT Translation — Apple Translate-style staggered language tiles (A <-> 文). */
export function ToolArtworkTranslation({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <rect x="7.5" y="7.5" width="13.5" height="13.5" rx="3" fill="#FFFFFF" fillOpacity="0.94" />
      <path d="M11.6 17.2L14.2 10.8L16.8 17.2M12.4 15.2H16" stroke="#2563EB" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="15" y="15" width="13.5" height="13.5" rx="3" fill="#1E293B" stroke="#FFFFFF" strokeWidth="1.2" />
      <path d="M21.8 18V19.6M18.2 19.6H25.4M23.6 19.6C23.1 22.3 21.2 24.1 18.6 25M20 21.4C21.3 23.2 23.1 24.2 25.1 25" stroke="#38BDF8" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2563EB" />
          <stop offset="1" stopColor="#0891B2" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 11. Persistent Terminal — Deep royal blue multi-pane persistent shell session stack. */
export function ToolArtworkPersistentTerminal({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <rect x="7.5" y="7.5" width="17" height="14" rx="2.8" fill="#FFFFFF" fillOpacity="0.25" />
      <rect x="10" y="11" width="18.5" height="17" rx="3" fill="#0F172A" stroke="#93C5FD" strokeWidth="1.2" />
      <circle cx="13.5" cy="14.5" r="1.4" fill="#34D399" />
      <path d="M13.8 19L16.8 21.5L13.8 24" stroke="#60A5FA" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="18.5" y1="24" x2="24" y2="24" stroke="#F8FAFC" strokeWidth="1.7" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2563EB" />
          <stop offset="1" stopColor="#1E3A8A" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 12. Session Search — Apple Spotlight amber-gold squircle with stacked transcripts and lens. */
export function ToolArtworkSessionSearch({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <rect x="8.5" y="8.5" width="15" height="12.5" rx="2.5" fill="#FFFFFF" fillOpacity="0.32" />
      <rect x="11" y="11" width="15.5" height="13.5" rx="2.5" fill="#FFFFFF" fillOpacity="0.95" />
      <line x1="14" y1="15" x2="22" y2="15" stroke="#D97706" strokeWidth="1.6" strokeLinecap="round" />
      <line x1="14" y1="18.2" x2="19.5" y2="18.2" stroke="#D97706" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="22.2" cy="22.2" r="4.3" fill="#D97706" stroke="#FFFFFF" strokeWidth="1.8" />
      <line x1="25.5" y1="25.5" x2="28.8" y2="28.8" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 13. Session Titles — Apple Notes orange-coral squircle with headline card and AI sparkle. */
export function ToolArtworkSessionTitles({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <rect x="8.5" y="10.5" width="17.5" height="16.5" rx="3" fill="#FFFFFF" fillOpacity="0.95" />
      <line x1="12" y1="15.5" x2="21.5" y2="15.5" stroke="#EA580C" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="12" y1="19.5" x2="22.5" y2="19.5" stroke="#FDBA74" strokeWidth="1.7" strokeLinecap="round" />
      <line x1="12" y1="22.8" x2="18.5" y2="22.8" stroke="#FDBA74" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M25.5 7.2L26.4 9.6L28.8 10.5L26.4 11.4L25.5 13.8L24.6 11.4L22.2 10.5L24.6 9.6L25.5 7.2Z" fill="#FEF08A" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F97316" />
          <stop offset="1" stopColor="#C2410C" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 14. Badge Skill — Royal indigo squircle with verified DSH badge pill emblem. */
export function ToolArtworkBadgeSkill({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <path
        d="M9 12.5C9 10.8 10.3 9.5 12 9.5H19.5L27.5 17.5C28.4 18.4 28.4 19.9 27.5 20.8L21.3 27C20.4 27.9 18.9 27.9 18 27L10 19V12.5Z"
        fill="#FFFFFF"
        fillOpacity="0.95"
      />
      <circle cx="13.2" cy="13.8" r="1.6" fill="#4338CA" />
      <path d="M16.5 19.5L18.7 21.7L22.8 17.6" stroke="#4338CA" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#4F46E5" />
          <stop offset="1" stopColor="#3730A3" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 15. Ralph Loop — Electric violet-fuchsia continuous autonomous infinity loop. */
export function ToolArtworkRalph({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <path
        d="M15.8 16C14.2 13.7 12.2 13 10.5 13C8 13 6.5 15 6.5 18C6.5 21 8 23 10.5 23C13.6 23 16 19.5 18 18C20 16.5 22.4 13 25.5 13C28 13 29.5 15 29.5 18C29.5 21 28 23 25.5 23C23.8 23 21.8 22.3 20.2 20"
        stroke="#FFFFFF"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#A855F7" />
          <stop offset="1" stopColor="#7E22CE" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 16. Codex Subagent — Crisp emerald-teal Apple code brackets with central spark node. */
export function ToolArtworkCodex({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <path d="M13.5 12.5L8.5 18L13.5 23.5" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M22.5 12.5L27.5 18L22.5 23.5" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="18" cy="18" r="2.6" fill="#A7F3D0" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#14B8A6" />
          <stop offset="1" stopColor="#0F766E" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 17. Claude Code Subagent — Signature warm terracotta squircle with radial spark and prompt lines. */
export function ToolArtworkClaudeCode({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <path
        d="M18 9.2V26.8M9.2 18H26.8M11.8 11.8L24.2 24.2M24.2 11.8L11.8 24.2"
        stroke="#FFFFFF"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <circle cx="18" cy="18" r="2.8" fill="#EA580C" stroke="#FFFFFF" strokeWidth="1.5" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#EA580C" />
          <stop offset="1" stopColor="#9A3412" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** 18. Plugin Marketplace — Apple App Store cerulean-blue squircle with geometric A-frame storefront emblem. */
export function ToolArtworkMarketplace({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      <rect x="0.5" y="0.5" width="35" height="35" rx="8.5" stroke="#FFFFFF" strokeOpacity="0.2" />
      <path d="M18 9.5L10.5 24.5" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M18 9.5L25.5 24.5" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M9.5 20.5H26.5" stroke="#BAE6FD" strokeWidth="2.3" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#38BDF8" />
          <stop offset="1" stopColor="#2563EB" />
        </linearGradient>
      </defs>
    </svg>
  )
}
