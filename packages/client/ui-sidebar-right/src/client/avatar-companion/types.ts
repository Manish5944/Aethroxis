/** Identifier for each of the 3 DLP3D avatar models. */
export type AvatarModelId = 'character1' | 'character2' | 'character3'

/** Full specification of an avatar model from the DLP3D GitHub repository. */
export interface AvatarModelSpec {
  readonly id: AvatarModelId
  readonly name: string
  readonly title: string
  readonly role: string
  readonly description: string
  readonly preview: string
  readonly background: string
  readonly modelGlb: string
  readonly webUrl: string
  readonly themeColor: string
  readonly accentGlow: string
}

/** The 3 character models and backgrounds from github.com/dlp3d-ai/dlp3d.ai */
export const DLP3D_AVATAR_MODELS: readonly AvatarModelSpec[] = [
  {
    id: 'character1',
    name: 'KQ-default',
    title: 'KQ-Avatar (Dark Gothic)',
    role: 'Primary AI Companion',
    description: 'Blonde twin-tails, black gothic corset dress, live voice & screen agent',
    preview: '/dlp3d/characters/KQ-default.png',
    background: '/dlp3d/hdr/hdr-cyber_black.png',
    modelGlb: 'KQ-default_420.glb',
    webUrl: '/dlp3d/viewer.html?model=character1',
    themeColor: '#8b5cf6',
    accentGlow: 'rgba(139, 92, 246, 0.4)',
  },
  {
    id: 'character2',
    name: 'Ani-default',
    title: 'Ani-Avatar (Cyber Anime)',
    role: 'Cyberpunk Code Assistant',
    description: 'Futuristic anime style, real-time code analysis & speech companion',
    preview: '/dlp3d/characters/Ani-default.png',
    background: '/dlp3d/hdr/hdr-street.jpg',
    modelGlb: 'Ani-default_481.glb',
    webUrl: '/dlp3d/viewer.html?model=character2',
    themeColor: '#ec4899',
    accentGlow: 'rgba(236, 72, 153, 0.4)',
  },
  {
    id: 'character3',
    name: 'HT-default',
    title: 'HT-Avatar (Sci-Fi Holo)',
    role: 'Deep Intelligence Agent',
    description: 'High-tech holographic avatar, deep architectural reasoning',
    preview: '/dlp3d/characters/HT-default.png',
    background: '/dlp3d/hdr/hdr-seabed.jpg',
    modelGlb: 'HT-default_214.glb',
    webUrl: '/dlp3d/viewer.html?model=character3',
    themeColor: '#06b6d4',
    accentGlow: 'rgba(6, 182, 212, 0.4)',
  },
] as const

/** Per-session active avatar state. */
export interface AvatarCompanionState {
  readonly activeBySession: Readonly<Record<string, AvatarModelId | null>>
}

/** Global event name dispatched when an avatar is turned ON to request expanding the right sidebar. */
export const EVENT_OPEN_AVATAR_SIDEBAR = 'aethroxis:open-avatar-sidebar'
