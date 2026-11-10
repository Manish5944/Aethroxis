export type AvatarModelId = 'character1' | 'character2' | 'character3'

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
    webUrl: 'https://dlp3d-ai.github.io/dlp3d.ai/',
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
    webUrl: 'https://dlp3d-ai.github.io/dlp3d.ai/',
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
    webUrl: 'https://dlp3d-ai.github.io/dlp3d.ai/',
    themeColor: '#06b6d4',
    accentGlow: 'rgba(6, 182, 212, 0.4)',
  },
] as const

export const EVENT_AVATAR_TOGGLE = 'aethroxis:avatar-toggle'
