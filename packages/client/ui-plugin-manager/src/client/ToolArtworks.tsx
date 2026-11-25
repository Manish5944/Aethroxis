/**
 * Custom modern vector artworks for essential tools in the Tools page.
 * Replaces default legacy icons with vibrant, polished, branded illustrations.
 */
import { useId, type ReactNode } from 'react'
import type { IconProps } from '@deepseek-ai/dsh-client-ui-primitives'

const useArtworkId = (): string => `tool_art_${useId().replaceAll(':', '')}`

/** Modern terminal with prompt and cursor. */
export function ToolArtworkShell({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      {/* Title dots */}
      <circle cx="8" cy="8" r="1.5" fill="#EF4444" fillOpacity="0.8" />
      <circle cx="12.5" cy="8" r="1.5" fill="#F59E0B" fillOpacity="0.8" />
      <circle cx="17" cy="8" r="1.5" fill="#10B981" fillOpacity="0.8" />
      {/* Prompt >_ */}
      <path d="M9 16L15 21L9 26" stroke="#34D399" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18 26H26" stroke="#60A5FA" strokeWidth="2.4" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0F172A" />
          <stop offset="1" stopColor="#1E293B" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** Modern multi-agent network intelligence icon. */
export function ToolArtworkSubagent({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      {/* Network connector lines */}
      <path d="M18 11V18M18 18L11 25M18 18L25 25" stroke="#E0E7FF" strokeWidth="1.8" strokeLinecap="round" strokeOpacity="0.6" />
      {/* Central intelligent node */}
      <circle cx="18" cy="11" r="4.5" fill="#FFFFFF" />
      <circle cx="18" cy="11" r="2.2" fill="#6366F1" />
      {/* Sub-agent node left */}
      <circle cx="11" cy="25" r="3.5" fill="#A5B4FC" />
      <circle cx="11" cy="25" r="1.8" fill="#4F46E5" />
      {/* Sub-agent node right */}
      <circle cx="25" cy="25" r="3.5" fill="#A5B4FC" />
      <circle cx="25" cy="25" r="1.8" fill="#4F46E5" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6366F1" />
          <stop offset="1" stopColor="#4338CA" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** Modern web globe and radar search icon. */
export function ToolArtworkSearch({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      {/* Globe meridians */}
      <ellipse cx="18" cy="18" rx="10" ry="10" stroke="#BAE6FD" strokeWidth="1.6" strokeOpacity="0.5" />
      <ellipse cx="18" cy="18" rx="4.5" ry="10" stroke="#BAE6FD" strokeWidth="1.4" strokeOpacity="0.7" />
      <line x1="8" y1="18" x2="28" y2="18" stroke="#BAE6FD" strokeWidth="1.4" strokeOpacity="0.7" />
      {/* Search lens in foreground */}
      <circle cx="21" cy="21" r="5" fill="#0284C7" stroke="#FFFFFF" strokeWidth="1.8" />
      <line x1="25" y1="25" x2="29" y2="29" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#0EA5E9" />
          <stop offset="1" stopColor="#0369A1" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** Modern microphone and audio soundwaves. */
export function ToolArtworkVoice({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      {/* Soundwave bars */}
      <line x1="8" y1="15" x2="8" y2="21" stroke="#FDE047" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="11" y1="13" x2="11" y2="23" stroke="#FDE047" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="25" y1="13" x2="25" y2="23" stroke="#FDE047" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="28" y1="15" x2="28" y2="21" stroke="#FDE047" strokeWidth="1.8" strokeLinecap="round" />
      {/* Microphone capsule */}
      <rect x="15" y="9" width="6" height="12" rx="3" fill="#FFFFFF" />
      {/* Mic holder */}
      <path d="M13 17C13 20.3 15.2 23 18 23C20.8 23 23 20.3 23 17" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="18" y1="23" x2="18" y2="27" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="15" y1="27" x2="21" y2="27" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#EC4899" />
          <stop offset="1" stopColor="#8B5CF6" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** Modern session history and search. */
export function ToolArtworkSessionSearch({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      {/* Chat document cards */}
      <rect x="8" y="8" width="16" height="13" rx="2.5" fill="#FFFFFF" fillOpacity="0.3" />
      <rect x="11" y="11" width="16" height="14" rx="2.5" fill="#FFFFFF" />
      <line x1="14" y1="15" x2="22" y2="15" stroke="#D97706" strokeWidth="1.5" strokeLinecap="round" />
      <line x1="14" y1="18" x2="20" y2="18" stroke="#D97706" strokeWidth="1.5" strokeLinecap="round" />
      {/* Magnifier glass */}
      <circle cx="22" cy="22" r="4.5" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="1.8" />
      <line x1="25.5" y1="25.5" x2="29" y2="29" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F59E0B" />
          <stop offset="1" stopColor="#D97706" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** Modern Git worktree and branching graph. */
export function ToolArtworkWorktree({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      {/* Branch lines */}
      <path d="M12 9V27" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
      <path d="M12 18C16 18 18 14 24 14" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
      {/* Commit nodes */}
      <circle cx="12" cy="11" r="3" fill="#FFFFFF" />
      <circle cx="12" cy="25" r="3" fill="#FFFFFF" />
      <circle cx="24" cy="14" r="3.2" fill="#FEF08A" stroke="#FFFFFF" strokeWidth="1.5" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F43F5E" />
          <stop offset="1" stopColor="#E11D48" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** Persistent terminal sessions. */
export function ToolArtworkPersistentTerminal({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      {/* Background terminal stack */}
      <rect x="7" y="7" width="18" height="15" rx="3" fill="#1E40AF" fillOpacity="0.4" />
      {/* Front active terminal */}
      <rect x="10" y="11" width="19" height="17" rx="3" fill="#1E293B" stroke="#60A5FA" strokeWidth="1" />
      {/* Active pulse dot */}
      <circle cx="13" cy="14" r="1.5" fill="#10B981" />
      {/* Terminal prompt */}
      <path d="M14 19L17 21.5L14 24" stroke="#60A5FA" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <line x1="19" y1="24" x2="24" y2="24" stroke="#A7F3D0" strokeWidth="1.6" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#2563EB" />
          <stop offset="1" stopColor="#1D4ED8" />
        </linearGradient>
      </defs>
    </svg>
  )
}

/** Multi-agent collaborative team. */
export function ToolArtworkAgentTeam({ size = 36, className }: IconProps): ReactNode {
  const uid = useArtworkId()
  return (
    <svg width={size} height={size} className={className} viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">
      <rect width="36" height="36" rx="9" fill={`url(#${uid}bg)`} />
      {/* Collaborative circles */}
      <circle cx="18" cy="13" r="3.5" fill="#FFFFFF" />
      <circle cx="11" cy="22" r="3" fill="#DDD6FE" />
      <circle cx="25" cy="22" r="3" fill="#DDD6FE" />
      {/* Connecting halo */}
      <path d="M13 25C13 21 16 19 18 19C20 19 23 21 23 25" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M8 28C8 26 10 24 12 24" stroke="#DDD6FE" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M28 28C28 26 26 24 24 24" stroke="#DDD6FE" strokeWidth="1.5" strokeLinecap="round" />
      <defs>
        <linearGradient id={`${uid}bg`} x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8B5CF6" />
          <stop offset="1" stopColor="#6D28D9" />
        </linearGradient>
      </defs>
    </svg>
  )
}
