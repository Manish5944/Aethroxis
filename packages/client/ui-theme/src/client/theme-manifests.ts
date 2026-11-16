/**
 * Theme pack definitions, accent specifications, and installed packs management.
 * Models the themes and accent swatch system adapted directly from PenguinHarness
 * with Aethroxis design system integration.
 */

export type ThemeBase = 'root' | 'modern' | 'foundation'

export interface ThemePackSwatch {
  canvas: string
  ink: string
  accent: string
}

export interface AccentPreset {
  id: string
  swatch: string
  nameZh?: string
  nameEn?: string
}

export interface ThemePackManifest {
  id: string
  names: { zh: string; en: string }
  version: string
  base: ThemeBase
  swatches: {
    light: ThemePackSwatch
    dark: ThemePackSwatch
  }
  accent: {
    own: { light: string; dark: string }
    presets: AccentPreset[]
  }
  fonts: {
    latin: string
    cjk: string
  }
  builtin?: boolean
  loadable?: boolean
  defaultMode?: 'light' | 'dark'
}

export const FROST_PACK: ThemePackManifest = {
  id: 'frost',
  names: { zh: '冰霜毛玻璃 (Frost)', en: 'Frost Glass' },
  version: '1.0.0',
  base: 'modern',
  builtin: true,
  loadable: true,
  defaultMode: 'light',
  swatches: {
    light: { canvas: '#fafafa', ink: '#232527', accent: '#232527' },
    dark: { canvas: '#1b1c1e', ink: '#e4e4e5', accent: '#f5f5f6' },
  },
  accent: {
    own: { light: '#232527', dark: '#f5f5f6' },
    presets: [
      { id: 'forest', swatch: '#006838', nameZh: '森林绿', nameEn: 'Forest' },
      { id: 'ocean', swatch: '#3b6ea8', nameZh: '海洋蓝', nameEn: 'Ocean' },
      { id: 'clay', swatch: '#b8552f', nameZh: '陶土红', nameEn: 'Clay' },
      { id: 'plum', swatch: '#7a4d8f', nameZh: '梅子紫', nameEn: 'Plum' },
      { id: 'honey', swatch: '#96660f', nameZh: '蜂蜜金', nameEn: 'Honey' },
      { id: 'slate', swatch: '#5c6470', nameZh: '板岩灰', nameEn: 'Slate' },
    ],
  },
  fonts: { latin: 'MiSans', cjk: 'MiSans' },
}

/** Built-in theme packs shipped with Aethroxis Harness. */
export const BUILTIN_THEME_PACKS: readonly ThemePackManifest[] = [
  FROST_PACK,
  {
    id: 'classic',
    names: { zh: 'Aethroxis Harness 经典', en: 'Aethroxis Harness Classic' },
    version: '1.0.0',
    base: 'root',
    builtin: true,
    loadable: true,
    defaultMode: 'light',
    swatches: {
      light: { canvas: '#ffffff', ink: '#0f172a', accent: '#2563eb' },
      dark: { canvas: '#0b0f17', ink: '#f1f5f9', accent: '#3b82f6' },
    },
    accent: {
      own: { light: '#2563eb', dark: '#3b82f6' },
      presets: [
        { id: 'blue', swatch: '#2563eb', nameZh: '经典蓝', nameEn: 'Blue' },
        { id: 'indigo', swatch: '#4f46e5', nameZh: '极光靛', nameEn: 'Indigo' },
        { id: 'cyan', swatch: '#0891b2', nameZh: '科技青', nameEn: 'Cyan' },
        { id: 'emerald', swatch: '#059669', nameZh: '自然绿', nameEn: 'Emerald' },
        { id: 'rose', swatch: '#e11d48', nameZh: '玫瑰红', nameEn: 'Rose' },
        { id: 'amber', swatch: '#d97706', nameZh: '琥珀金', nameEn: 'Amber' },
      ],
    },
    fonts: { latin: 'Inter', cjk: 'Noto Sans SC' },
  },
  {
    id: 'github',
    names: { zh: '朴素 (Primer)', en: 'Primer' },
    version: '1.0.0',
    base: 'foundation',
    builtin: true,
    loadable: true,
    defaultMode: 'light',
    swatches: {
      light: { canvas: '#ffffff', ink: '#101828', accent: '#111827' },
      dark: { canvas: '#121212', ink: '#d6d6d6', accent: '#f3f4f6' },
    },
    accent: {
      own: { light: '#111827', dark: '#f3f4f6' },
      presets: [
        { id: 'blue', swatch: '#2563eb', nameZh: '经典蓝', nameEn: 'Blue' },
        { id: 'green', swatch: '#15803d', nameZh: '自然绿', nameEn: 'Green' },
        { id: 'violet', swatch: '#7c3aed', nameZh: '紫罗兰', nameEn: 'Violet' },
        { id: 'rose', swatch: '#be123c', nameZh: '玫瑰红', nameEn: 'Rose' },
        { id: 'amber', swatch: '#b45309', nameZh: '琥珀色', nameEn: 'Amber' },
      ],
    },
    fonts: { latin: 'ui-sans-serif', cjk: 'PingFang SC' },
  },
  {
    id: 'geek',
    names: { zh: '极客 (Console)', en: 'Console' },
    version: '1.0.0',
    base: 'foundation',
    builtin: true,
    loadable: true,
    defaultMode: 'dark',
    swatches: {
      light: { canvas: '#fbfafa', ink: '#1d1d1f', accent: '#1d1d1f' },
      dark: { canvas: '#131010', ink: '#d9d4d3', accent: '#f4f2f2' },
    },
    accent: {
      own: { light: '#1d1d1f', dark: '#f4f2f2' },
      presets: [
        { id: 'orange', swatch: '#e32a01', nameZh: '荧光橙', nameEn: 'Orange' },
        { id: 'phosphor', swatch: '#1f7a1f', nameZh: '磷光绿', nameEn: 'Phosphor' },
        { id: 'cyan', swatch: '#0e7490', nameZh: '极客青', nameEn: 'Cyan' },
        { id: 'magenta', swatch: '#b0177e', nameZh: '洋红色', nameEn: 'Magenta' },
        { id: 'gold', swatch: '#8a6d00', nameZh: '复古金', nameEn: 'Gold' },
        { id: 'cobalt', swatch: '#003ee9', nameZh: '钴蓝', nameEn: 'Cobalt' },
      ],
    },
    fonts: { latin: 'IBM Plex Sans Variable', cjk: 'Noto Sans SC Variable' },
  },
  {
    id: 'doodle',
    names: { zh: '卡通 (Doodle)', en: 'Doodle' },
    version: '1.0.0',
    base: 'modern',
    builtin: true,
    loadable: true,
    defaultMode: 'light',
    swatches: {
      light: { canvas: '#fbf9f4', ink: '#2b2521', accent: '#2b2521' },
      dark: { canvas: '#1c1a17', ink: '#efe8dc', accent: '#ece5d6' },
    },
    accent: {
      own: { light: '#2b2521', dark: '#ece5d6' },
      presets: [
        { id: 'marker', swatch: '#bb4f27', nameZh: '记号笔', nameEn: 'Marker' },
        { id: 'ballpoint', swatch: '#2c4f9e', nameZh: '圆珠笔蓝', nameEn: 'Ballpoint' },
        { id: 'grass', swatch: '#2f6b45', nameZh: '青草绿', nameEn: 'Grass' },
        { id: 'crayon', swatch: '#b3261e', nameZh: '蜡笔红', nameEn: 'Crayon' },
        { id: 'grape', swatch: '#6a46b8', nameZh: '葡萄紫', nameEn: 'Grape' },
      ],
    },
    fonts: { latin: 'Shantell Sans Variable', cjk: 'LXGW WenKai GB Screen' },
  },
  {
    id: 'cyber',
    names: { zh: '赛博暗影 (DeepSeek Cyber)', en: 'DeepSeek Cyber' },
    version: '1.0.0',
    base: 'foundation',
    builtin: true,
    loadable: true,
    defaultMode: 'dark',
    swatches: {
      light: { canvas: '#f8fafc', ink: '#0f172a', accent: '#0284c7' },
      dark: { canvas: '#090d16', ink: '#e2e8f0', accent: '#06b6d4' },
    },
    accent: {
      own: { light: '#0284c7', dark: '#06b6d4' },
      presets: [
        { id: 'cyber-cyan', swatch: '#06b6d4', nameZh: '赛博青', nameEn: 'Cyber Cyan' },
        { id: 'neon-purple', swatch: '#a855f7', nameZh: '霓虹紫', nameEn: 'Neon Purple' },
        { id: 'matrix-green', swatch: '#22c55e', nameZh: '矩阵绿', nameEn: 'Matrix Green' },
        { id: 'electric-blue', swatch: '#3b82f6', nameZh: '电光蓝', nameEn: 'Electric Blue' },
      ],
    },
    fonts: { latin: 'JetBrains Mono Variable', cjk: 'Noto Sans SC' },
  },
  {
    id: 'emerald',
    names: { zh: '翡翠工坊 (Emerald Studio)', en: 'Emerald Studio' },
    version: '1.0.0',
    base: 'modern',
    builtin: true,
    loadable: true,
    defaultMode: 'light',
    swatches: {
      light: { canvas: '#f0fdf4', ink: '#14532d', accent: '#15803d' },
      dark: { canvas: '#052e16', ink: '#dcfce7', accent: '#22c55e' },
    },
    accent: {
      own: { light: '#15803d', dark: '#22c55e' },
      presets: [
        { id: 'forest', swatch: '#15803d', nameZh: '森林绿', nameEn: 'Forest' },
        { id: 'mint', swatch: '#10b981', nameZh: '薄荷绿', nameEn: 'Mint' },
        { id: 'moss', swatch: '#4d7c0f', nameZh: '苔藓绿', nameEn: 'Moss' },
      ],
    },
    fonts: { latin: 'Inter', cjk: 'Noto Sans SC' },
  },
  {
    id: 'sunset',
    names: { zh: '落日晚霞 (Sunset Orange)', en: 'Sunset Orange' },
    version: '1.0.0',
    base: 'modern',
    builtin: true,
    loadable: true,
    defaultMode: 'light',
    swatches: {
      light: { canvas: '#fff7ed', ink: '#7c2d12', accent: '#ea580c' },
      dark: { canvas: '#2a1108', ink: '#ffedd5', accent: '#f97316' },
    },
    accent: {
      own: { light: '#ea580c', dark: '#f97316' },
      presets: [
        { id: 'orange', swatch: '#ea580c', nameZh: '暖橙', nameEn: 'Orange' },
        { id: 'terracotta', swatch: '#c2410c', nameZh: '赤陶', nameEn: 'Terracotta' },
        { id: 'amber', swatch: '#d97706', nameZh: '金阳', nameEn: 'Amber' },
      ],
    },
    fonts: { latin: 'Inter', cjk: 'Noto Sans SC' },
  },
  {
    id: 'midnight',
    names: { zh: '深邃紫晶 (Midnight Amethyst)', en: 'Midnight Amethyst' },
    version: '1.0.0',
    base: 'foundation',
    builtin: true,
    loadable: true,
    defaultMode: 'dark',
    swatches: {
      light: { canvas: '#faf5ff', ink: '#3b0764', accent: '#7c3aed' },
      dark: { canvas: '#090514', ink: '#f3e8ff', accent: '#a855f7' },
    },
    accent: {
      own: { light: '#7c3aed', dark: '#a855f7' },
      presets: [
        { id: 'amethyst', swatch: '#7c3aed', nameZh: '紫晶', nameEn: 'Amethyst' },
        { id: 'violet', swatch: '#8b5cf6', nameZh: '紫罗兰', nameEn: 'Violet' },
        { id: 'fuchsia', swatch: '#c026d3', nameZh: '品红', nameEn: 'Fuchsia' },
      ],
    },
    fonts: { latin: 'Inter', cjk: 'Noto Sans SC' },
  },
]

const CUSTOM_THEME_PACKS_KEY = 'aethroxis.theme.custom_packs'

/** Read user-imported custom theme packs from localStorage. */
export function readCustomThemePacks(): ThemePackManifest[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(CUSTOM_THEME_PACKS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return parsed.map(item => ({
        ...item,
        builtin: false,
        loadable: true,
      }))
    }
  } catch {
    // Malformed storage fallback
  }
  return []
}

/** Save custom theme packs to localStorage. */
export function saveCustomThemePacks(packs: ThemePackManifest[]): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(CUSTOM_THEME_PACKS_KEY, JSON.stringify(packs))
  } catch {
    // Storage quota fallback
  }
}

/** Get full list of all available themes (built-in + imported). */
export function getAllThemes(customPacks: ThemePackManifest[] = readCustomThemePacks()): ThemePackManifest[] {
  const customFiltered = customPacks.filter(p => !BUILTIN_THEME_PACKS.some(b => b.id === p.id))
  return [...BUILTIN_THEME_PACKS, ...customFiltered]
}

export const DEFAULT_THEME_PACK: ThemePackManifest = FROST_PACK

/** Finds a theme by id or falls back to Frost / Aethroxis Classic. */
export function findTheme(id: string, customPacks: ThemePackManifest[] = []): ThemePackManifest {
  const all = getAllThemes(customPacks)
  return all.find(t => t.id === id) ?? DEFAULT_THEME_PACK
}

export interface SwatchOption {
  id: string
  hex: string
  label: string
}

/**
 * Returns all accent swatches for the given theme and dark/light mode:
 * Theme's own neutral accent first, followed by preset accent choices.
 */
export function accentSwatches(theme: ThemePackManifest, dark: boolean): SwatchOption[] {
  const ownHex = dark ? theme.accent.own.dark : theme.accent.own.light
  const items: SwatchOption[] = [
    { id: 'own', hex: ownHex, label: 'Theme own' },
  ]
  for (const preset of theme.accent.presets) {
    items.push({
      id: preset.id,
      hex: preset.swatch,
      label: preset.nameEn ?? preset.id,
    })
  }
  return items
}

/** Determines effective accent hex: if active matches a preset or own, returns it, else fallback to own. */
export function effectiveAccent(theme: ThemePackManifest, currentHex: string | null, dark: boolean): string {
  const swatches = accentSwatches(theme, dark)
  const fallback = swatches[0]?.hex ?? '#2563eb'
  if (!currentHex) return fallback
  const match = swatches.find(s => s.hex.toLowerCase() === currentHex.toLowerCase())
  return match ? match.hex : fallback
}
