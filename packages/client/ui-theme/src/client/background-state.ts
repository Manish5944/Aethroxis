/**
 * Background wallpaper state, decoding, style generation, and DOM application.
 * Mirrors the background subsystem in PenguinHarness.
 */
import type { CSSProperties } from 'react'

export const BACKGROUND_FILE_TYPES = ['image/png', 'image/jpeg', 'image/webp']
export const BACKGROUND_MAX_BYTES = 20 * 1024 * 1024
const MAX_EDGE = 2560
const MAX_DATA_CHARS = 1024 * 1024

export const BACKGROUND_MODES = ['cover', 'contain', 'tile', 'original'] as const
export const BACKGROUND_POSITIONS = [
  'left top',
  'center top',
  'right top',
  'left center',
  'center center',
  'right center',
  'left bottom',
  'center bottom',
  'right bottom',
] as const

export type BackgroundMode = (typeof BACKGROUND_MODES)[number]
export type BackgroundPosition = (typeof BACKGROUND_POSITIONS)[number]

export interface BackgroundSettings {
  /** 0-100: percentage of page background that shows through the image. */
  transparency: number
  mode: BackgroundMode
  position: BackgroundPosition
}

export const DEFAULT_BACKGROUND_SETTINGS: BackgroundSettings = {
  transparency: 80,
  mode: 'cover',
  position: 'center center',
}

export const BACKGROUND_IMAGE_KEY = 'aethroxis.background.image'
export const BACKGROUND_SETTINGS_KEY = 'aethroxis.background.settings'

/** Read the stored background wallpaper image and display settings. */
export function readBackground(): {
  image: string | null
  settings: BackgroundSettings
} {
  let image: string | null = null
  let settings = { ...DEFAULT_BACKGROUND_SETTINGS }

  if (typeof localStorage === 'undefined') {
    return { image, settings }
  }

  try {
    const storedImage = localStorage.getItem(BACKGROUND_IMAGE_KEY)
    if (storedImage && storedImage.startsWith('data:image/')) {
      image = storedImage
    }
    const rawSettings = localStorage.getItem(BACKGROUND_SETTINGS_KEY)
    if (rawSettings) {
      const parsed = JSON.parse(rawSettings) as Partial<BackgroundSettings>
      if (parsed && typeof parsed === 'object') {
        settings = {
          transparency:
            typeof parsed.transparency === 'number' && Number.isFinite(parsed.transparency)
              ? Math.min(100, Math.max(0, parsed.transparency))
              : DEFAULT_BACKGROUND_SETTINGS.transparency,
          mode:
            BACKGROUND_MODES.find(m => m === parsed.mode) ?? DEFAULT_BACKGROUND_SETTINGS.mode,
          position:
            BACKGROUND_POSITIONS.find(p => p === parsed.position) ??
            DEFAULT_BACKGROUND_SETTINGS.position,
        }
      }
    }
  } catch {
    // Storage fallback
  }

  return { image, settings }
}

/** Save background wallpaper image and settings to localStorage. */
export function saveBackground(image: string | null, settings: BackgroundSettings): void {
  if (typeof localStorage === 'undefined') return
  try {
    if (image === null) {
      localStorage.removeItem(BACKGROUND_IMAGE_KEY)
    } else {
      localStorage.setItem(BACKGROUND_IMAGE_KEY, image)
    }
    localStorage.setItem(BACKGROUND_SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    // Quota fallback
  }
}

/**
 * Returns CSSProperties matching the wallpaper configuration for inline preview
 * or viewport background overlay.
 */
export function backgroundStyle(
  image: string | null,
  settings: BackgroundSettings,
): CSSProperties {
  return {
    backgroundImage: image === null ? 'none' : `url("${image}")`,
    backgroundSize:
      settings.mode === 'tile' || settings.mode === 'original' ? 'auto' : settings.mode,
    backgroundRepeat: settings.mode === 'tile' ? 'repeat' : 'no-repeat',
    backgroundPosition: settings.position,
    opacity: 1 - settings.transparency / 100,
  }
}

/**
 * Applies wallpaper directly to document body overlay and manages wallpaper visibility.
 */
export function applyBackgroundToDom(
  image: string | null,
  settings: BackgroundSettings,
): void {
  if (typeof document === 'undefined') return
  let layer = document.getElementById('aethroxis-custom-bg-layer')
  let styleTag = document.getElementById('aethroxis-wallpaper-styles') as HTMLStyleElement | null

  if (!image) {
    if (layer) layer.remove()
    if (styleTag) styleTag.remove()
    document.documentElement.style.removeProperty('--aethroxis-bg-image')
    delete document.documentElement.dataset.wallpaper
    return
  }

  document.documentElement.style.setProperty('--aethroxis-bg-image', `url("${image}")`)
  document.documentElement.dataset.wallpaper = 'true'

  if (!layer) {
    layer = document.createElement('div')
    layer.id = 'aethroxis-custom-bg-layer'
    layer.style.position = 'fixed'
    layer.style.inset = '0'
    layer.style.width = '100vw'
    layer.style.height = '100vh'
    layer.style.pointerEvents = 'none'
    layer.style.zIndex = '0'
    document.body.prepend(layer)
  }

  const bgStyle = backgroundStyle(image, settings)
  layer.style.backgroundImage = (bgStyle.backgroundImage as string) || `url("${image}")`
  layer.style.backgroundSize = (bgStyle.backgroundSize as string) || 'cover'
  layer.style.backgroundRepeat = (bgStyle.backgroundRepeat as string) || 'no-repeat'
  layer.style.backgroundPosition = (bgStyle.backgroundPosition as string) || 'center center'
  layer.style.opacity = String(bgStyle.opacity ?? (1 - settings.transparency / 100))

  if (!styleTag) {
    styleTag = document.createElement('style')
    styleTag.id = 'aethroxis-wallpaper-styles'
    document.head.appendChild(styleTag)
  }
  styleTag.textContent = `
    html[data-wallpaper] body {
      background-color: transparent !important;
    }
    html[data-wallpaper] [class*="frame"] {
      background-color: transparent !important;
    }
    html[data-wallpaper] [class*="centerCol"] {
      background-color: transparent !important;
    }
    html[data-wallpaper] [class*="sidebarCol"] {
      background-color: color-mix(in srgb, var(--dsw-specific-sidebar-fill, #18181b) 75%, transparent) !important;
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
    }
  `
}

/**
 * Bounds wallpaper decoding and storage without uploading to remote servers.
 * Converts to WebP base64 DataURL within storage budget.
 */
export async function backgroundImageFromFile(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const scale = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Image canvas unavailable')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const data = canvas.toDataURL('image/webp', 0.85)
    if (data.length > MAX_DATA_CHARS) throw new Error('Image exceeds local storage budget')
    return data
  } finally {
    URL.revokeObjectURL(url)
  }
}
