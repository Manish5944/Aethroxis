/** Identifier for each of the 6 DLP3D avatar models. */
export type AvatarModelId = 'character1' | 'character2' | 'character3' | 'character4' | 'character5' | 'character6'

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

/** The 6 character models and backgrounds from github.com/dlp3d-ai/dlp3d.ai */
export const DLP3D_AVATAR_MODELS: readonly AvatarModelSpec[] = [
  {
    id: 'character1',
    name: 'Ani-default',
    title: 'Ani-Avatar (Dark Gothic)',
    role: 'Cyberpunk System Specialist',
    description: 'Blonde twin-tails, black gothic corset dress, real-time voice & screen agent',
    preview: '/dlp3d/characters/Ani-default.png',
    background: '/dlp3d/hdr/hdr-cyber_black.png',
    modelGlb: 'Ani-default_481.glb',
    webUrl: '/dlp3d/viewer.html?model=character2',
    themeColor: '#ec4899',
    accentGlow: 'rgba(236, 72, 153, 0.4)',
  },
  {
    id: 'character2',
    name: 'KQ-default',
    title: 'KQ-Avatar (Electro Neko)',
    role: 'Primary AI Companion',
    description: 'Purple hair with cat ears, celestial violet dress, agile code assistant',
    preview: '/dlp3d/characters/KQ-default.png',
    background: '/dlp3d/hdr/hdr-cyber_black.png',
    modelGlb: 'KQ-default_420.glb',
    webUrl: '/dlp3d/viewer.html?model=character1',
    themeColor: '#8b5cf6',
    accentGlow: 'rgba(139, 92, 246, 0.4)',
  },
  {
    id: 'character3',
    name: 'HT-default',
    title: 'HT-Avatar (Pyro Ghost)',
    role: 'Deep Intelligence Agent',
    description: 'Brown twin-tails with plum cap, playful ghostly spirit guide',
    preview: '/dlp3d/characters/HT-default.png',
    background: '/dlp3d/hdr/hdr-seabed.jpg',
    modelGlb: 'HT-default_214.glb',
    webUrl: '/dlp3d/viewer.html?model=character3',
    themeColor: '#f97316',
    accentGlow: 'rgba(249, 115, 22, 0.4)',
  },
  {
    id: 'character4',
    name: 'FNN-default',
    title: 'FNN-Avatar (Hydro Archon)',
    role: 'Creative Director & Strategist',
    description: 'Blue & white hair with royal top hat, elegant theatrical maestro',
    preview: '/dlp3d/characters/FNN-default.png',
    background: '/dlp3d/hdr/hdr-seabed.jpg',
    modelGlb: 'FNN-default_296.glb',
    webUrl: '/dlp3d/viewer.html?model=character4',
    themeColor: '#38bdf8',
    accentGlow: 'rgba(56, 189, 248, 0.4)',
  },
  {
    id: 'character5',
    name: 'KL-default',
    title: 'KL-Avatar (Spark Knight)',
    role: 'Rapid Innovation Spark',
    description: 'Blonde elf with red witch hat and backpack, energetic explorer',
    preview: '/dlp3d/characters/KL-default.png',
    background: '/dlp3d/hdr/hdr-street.jpg',
    modelGlb: 'KL-default_214.glb',
    webUrl: '/dlp3d/viewer.html?model=character5',
    themeColor: '#ef4444',
    accentGlow: 'rgba(239, 68, 68, 0.4)',
  },
  {
    id: 'character6',
    name: 'NXD-default',
    title: 'NXD-Avatar (Dendro Sage)',
    role: 'Knowledge & Wisdom Architect',
    description: 'White & green elf with side ponytail, deep semantic knowledge base',
    preview: '/dlp3d/characters/NXD-default.png',
    background: '/dlp3d/hdr/hdr-cyber_black.png',
    modelGlb: 'NXD-default_321.glb',
    webUrl: '/dlp3d/viewer.html?model=character6',
    themeColor: '#10b981',
    accentGlow: 'rgba(16, 185, 129, 0.4)',
  },
] as const

/** Per-session active avatar state. */
export interface AvatarCompanionState {
  readonly activeBySession: Readonly<Record<string, AvatarModelId | null>>
}

/** Global event name dispatched when an avatar is turned ON to request expanding the right sidebar. */
export const EVENT_OPEN_AVATAR_SIDEBAR = 'aethroxis:open-avatar-sidebar'
