/**
 * Appearance settings section: visual style, mode selector, light & dark theme customizers.
 * Aligned with the standard settings card design system (like AccountSection).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  IconCheckOutlineRegular,
  IconChevronDownOutlineRegular,
  IconCopyOutlineRegular,
  IconDownloadOutlineRegular,
} from '@aethroxis/client-ui-primitives'
import type { PropsLocale, PropsRuntime } from '@aethroxis/client-ui-slots'
import type { ThemePreference } from '../theme-settings.ts'
import type { ThemeRuntime, ThemeSnapshot } from './index.ts'
import css from './AppearanceSection.module.css'

/** Injected business face for the Appearance settings section. */
export interface AppearanceSectionInjected {
  /** Active theme runtime service. */
  theme: ThemeRuntime
  /** Returns the current theme snapshot. */
  getTheme: () => ThemeSnapshot
  /** Optional change subscriber. */
  subscribe?: ((fn: (snapshot: ThemeSnapshot) => void) => () => void) | undefined
}

/** Full component props: optional runtime share + locale seat + injected face. */
export type AppearanceSectionProps =
  Partial<PropsRuntime<'settings.section'>> & PropsLocale<'settings.theme'> & AppearanceSectionInjected

interface ThemeCustomization {
  preset: string
  accent: string
  accentName: string
  background: string
  foreground: string
  font: string
}

interface PresetSpec {
  label: string
  badgeColor: string
  accent: string
  accentName: string
  background: string
  foreground: string
  font: string
}

const STORAGE_KEY = 'dsh_appearance_custom_theme'

const DEFAULT_LIGHT: ThemeCustomization = {
  preset: 'xcode',
  accent: '#0E0EFF',
  accentName: 'custom',
  background: '#FFFFFF',
  foreground: '#000000',
  font: 'System',
}

const DEFAULT_DARK: ThemeCustomization = {
  preset: 'chatgpt',
  accent: '#2563EB',
  accentName: 'blue',
  background: '#181818',
  foreground: '#FFFFFF',
  font: 'System',
}

const LIGHT_PRESETS: Record<string, PresetSpec> = {
  absolutely: { label: 'Absolutely', badgeColor: '#EA580C', accent: '#EA580C', accentName: 'orange', background: '#FAFAF9', foreground: '#1C1917', font: 'System' },
  catppuccin: { label: 'Catppuccin', badgeColor: '#8839EF', accent: '#8839EF', accentName: 'purple', background: '#EFF1F5', foreground: '#4C4F69', font: 'System' },
  everforest: { label: 'Everforest', badgeColor: '#8DA101', accent: '#8DA101', accentName: 'green', background: '#FDF6E3', foreground: '#5C6A72', font: 'System' },
  github: { label: 'GitHub', badgeColor: '#0969DA', accent: '#0969DA', accentName: 'blue', background: '#F6F8FA', foreground: '#1F2328', font: 'System' },
  gruvbox: { label: 'Gruvbox', badgeColor: '#D79921', accent: '#B57614', accentName: 'orange', background: '#FBF1C7', foreground: '#3C3836', font: 'System' },
  linear: { label: 'Linear', badgeColor: '#5E6AD2', accent: '#5E6AD2', accentName: 'purple', background: '#F7F8F9', foreground: '#1A1B23', font: 'System' },
  notion: { label: 'Notion', badgeColor: '#2383E2', accent: '#2383E2', accentName: 'blue', background: '#FFFFFF', foreground: '#37352F', font: 'System' },
  one: { label: 'One', badgeColor: '#61AFEF', accent: '#4078F2', accentName: 'blue', background: '#FAFAFA', foreground: '#383A42', font: 'System' },
  proof: { label: 'Proof', badgeColor: '#566952', accent: '#566952', accentName: 'green', background: '#F4F5F2', foreground: '#2D342E', font: 'System' },
  raycast: { label: 'Raycast', badgeColor: '#FF6363', accent: '#FF6363', accentName: 'red', background: '#F9F9FB', foreground: '#1E1E24', font: 'System' },
  rosePine: { label: 'Rose Pine', badgeColor: '#EB6F92', accent: '#B7557A', accentName: 'pink', background: '#FAF4ED', foreground: '#575279', font: 'System' },
  solarized: { label: 'Solarized', badgeColor: '#B58900', accent: '#268BD2', accentName: 'blue', background: '#FDF6E3', foreground: '#657B83', font: 'System' },
  vercel: { label: 'Vercel', badgeColor: '#0070F3', accent: '#0070F3', accentName: 'blue', background: '#FFFFFF', foreground: '#000000', font: 'System' },
  vscodePlus: { label: 'VS Code Plus', badgeColor: '#007ACC', accent: '#007ACC', accentName: 'blue', background: '#FFFFFF', foreground: '#23272E', font: 'System' },
  xcode: { label: 'Xcode', badgeColor: '#0E0EFF', accent: '#0E0EFF', accentName: 'blue', background: '#FFFFFF', foreground: '#000000', font: 'System' },
  defaultLight: { label: 'Default Light', badgeColor: '#0066CC', accent: '#0066CC', accentName: 'blue', background: '#FFFFFF', foreground: '#1E2025', font: 'System' },
}

const DARK_PRESETS: Record<string, PresetSpec> = {
  chatgpt: { label: 'ChatGPT', badgeColor: '#10A37F', accent: '#2563EB', accentName: 'blue', background: '#181818', foreground: '#ECECF1', font: 'System' },
  absolutely: { label: 'Absolutely', badgeColor: '#EA580C', accent: '#F97316', accentName: 'orange', background: '#1C1917', foreground: '#F5F5F4', font: 'System' },
  catppuccin: { label: 'Catppuccin', badgeColor: '#CBA6F7', accent: '#CBA6F7', accentName: 'purple', background: '#1E1E2E', foreground: '#CDD6F4', font: 'System' },
  everforest: { label: 'Everforest', badgeColor: '#A7C080', accent: '#A7C080', accentName: 'green', background: '#2D353B', foreground: '#D3C6AA', font: 'System' },
  github: { label: 'GitHub', badgeColor: '#58A6FF', accent: '#2F81F7', accentName: 'blue', background: '#0D1117', foreground: '#E6EDF3', font: 'System' },
  gruvbox: { label: 'Gruvbox', badgeColor: '#FABD2F', accent: '#D79921', accentName: 'orange', background: '#282828', foreground: '#EBDBB2', font: 'System' },
  linear: { label: 'Linear', badgeColor: '#5E6AD2', accent: '#5E6AD2', accentName: 'purple', background: '#121316', foreground: '#EEEFF1', font: 'System' },
  notion: { label: 'Notion', badgeColor: '#2383E2', accent: '#2383E2', accentName: 'blue', background: '#191919', foreground: '#E0E0E0', font: 'System' },
  one: { label: 'One', badgeColor: '#61AFEF', accent: '#61AFEF', accentName: 'blue', background: '#282C34', foreground: '#ABB2BF', font: 'System' },
  proof: { label: 'Proof', badgeColor: '#789972', accent: '#789972', accentName: 'green', background: '#1E221F', foreground: '#D9DFD8', font: 'System' },
  raycast: { label: 'Raycast', badgeColor: '#FF6363', accent: '#FF6363', accentName: 'red', background: '#151517', foreground: '#F2F2F7', font: 'System' },
  rosePine: { label: 'Rose Pine', badgeColor: '#EB6F92', accent: '#EB6F92', accentName: 'pink', background: '#191724', foreground: '#E0DEF4', font: 'System' },
  solarized: { label: 'Solarized', badgeColor: '#B58900', accent: '#268BD2', accentName: 'blue', background: '#002B36', foreground: '#839496', font: 'System' },
  vercel: { label: 'Vercel', badgeColor: '#FFFFFF', accent: '#0070F3', accentName: 'blue', background: '#000000', foreground: '#FFFFFF', font: 'System' },
  vscodePlus: { label: 'VS Code Plus', badgeColor: '#007ACC', accent: '#007ACC', accentName: 'blue', background: '#1E1E1E', foreground: '#CCCCCC', font: 'System' },
  xcode: { label: 'Xcode', badgeColor: '#0E0EFF', accent: '#0E0EFF', accentName: 'blue', background: '#1F1F24', foreground: '#F2F2F7', font: 'System' },
  monokai: { label: 'Monokai', badgeColor: '#A6E22E', accent: '#A6E22E', accentName: 'green', background: '#272822', foreground: '#F8F8F2', font: 'System' },
  dracula: { label: 'Dracula', badgeColor: '#BD93F9', accent: '#BD93F9', accentName: 'purple', background: '#282A36', foreground: '#F8F8F2', font: 'System' },
}

interface AccentOption {
  id: string
  label: string
  hex: string
  hasDot: boolean
}

const LIGHT_ACCENT_OPTIONS: AccentOption[] = [
  { id: 'default', label: 'Default', hex: '#000000', hasDot: true },
  { id: 'blue', label: 'Blue', hex: '#2563EB', hasDot: true },
  { id: 'green', label: 'Green', hex: '#10B981', hasDot: true },
  { id: 'yellow', label: 'Yellow', hex: '#F59E0B', hasDot: true },
  { id: 'pink', label: 'Pink', hex: '#EC4899', hasDot: true },
  { id: 'orange', label: 'Orange', hex: '#F97316', hasDot: true },
  { id: 'purple', label: 'Purple', hex: '#8B5CF6', hasDot: true },
  { id: 'black', label: 'Black', hex: '#000000', hasDot: true },
  { id: 'custom', label: 'Custom', hex: '#0E0EFF', hasDot: false },
]

const DARK_ACCENT_OPTIONS: AccentOption[] = [
  { id: 'default', label: 'Default', hex: '#FFFFFF', hasDot: true },
  { id: 'blue', label: 'Blue', hex: '#2563EB', hasDot: true },
  { id: 'green', label: 'Green', hex: '#10B981', hasDot: true },
  { id: 'yellow', label: 'Yellow', hex: '#F59E0B', hasDot: true },
  { id: 'pink', label: 'Pink', hex: '#EC4899', hasDot: true },
  { id: 'orange', label: 'Orange', hex: '#F97316', hasDot: true },
  { id: 'purple', label: 'Purple', hex: '#8B5CF6', hasDot: true },
  { id: 'black', label: 'Black', hex: '#000000', hasDot: true },
  { id: 'custom', label: 'Custom', hex: '#2563EB', hasDot: false },
]

/** Comprehensive font list matching the user system screenshots. */
const FONT_OPTIONS = [
  'Agency FB',
  'Algerian',
  'Aparajita',
  'Arial',
  'Arial Rounded MT',
  'Bahnschrift',
  'Baskerville Old Face',
  'Bauhaus 93',
  'Bell MT',
  'Berlin Sans FB',
  'Bernard MT',
  'Blackadder ITC',
  'Bodoni MT',
  'Bodoni MT Poster',
  'Book Antiqua',
  'Bookman Old Style',
  'Bookshelf Symbol 7',
  'Bradley Hand ITC',
  'Britannic',
  'Broadway',
  'Brush Script MT',
  'Calibri',
  'Californian FB',
  'Calisto MT',
  'Cambria',
  'Cambria Math',
  'Candara',
  'Cascadia Code',
  'Cascadia Mono',
  'Castellar',
  'Centaur',
  'Century',
  'Century Gothic',
  'Ebrima',
  'Edwardian Script ITC',
  'Elephant',
  'Engravers MT',
  'Eras ITC',
  'Felix Titling',
  'Fira Code',
  'Footlight MT',
  'Forte',
  'Franklin Gothic',
  'Franklin Gothic Book',
  'Freestyle Script',
  'French Script MT',
  'Inter',
  'JetBrains Mono',
  'Roboto',
  'Segoe UI',
  'SF Pro',
  'Utsaah',
  'Verdana',
  'Viner Hand ITC',
  'Vivaldi',
  'Vladimir Script',
  'Webdings',
  'Wide Latin',
  'Wingdings',
  'Wingdings 2',
  'Wingdings 3',
  'Yu Gothic',
  'Yu Gothic UI',
]

interface HsvColor {
  h: number
  s: number
  v: number
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

function parseHexColor(input: string): { r: number; g: number; b: number } | null {
  const clean = input.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = clean.charAt(0)
    const g = clean.charAt(1)
    const b = clean.charAt(2)
    return {
      r: Number.parseInt(r + r, 16),
      g: Number.parseInt(g + g, 16),
      b: Number.parseInt(b + b, 16),
    }
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return {
      r: Number.parseInt(clean.slice(0, 2), 16),
      g: Number.parseInt(clean.slice(2, 4), 16),
      b: Number.parseInt(clean.slice(4, 6), 16),
    }
  }
  return null
}

function rgbToHsv(r: number, g: number, b: number): HsvColor {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const delta = max - min
  let h = 0
  if (delta > 0) {
    if (max === rn) h = 60 * (((gn - bn) / delta) % 6)
    else if (max === gn) h = 60 * ((bn - rn) / delta + 2)
    else h = 60 * ((rn - gn) / delta + 4)
  }
  if (h < 0) h += 360
  const s = max === 0 ? 0 : delta / max
  return { h, s, v: max }
}

function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = v - c
  let rn = 0
  let gn = 0
  let bn = 0
  if (h < 60) { rn = c; gn = x }
  else if (h < 120) { rn = x; gn = c }
  else if (h < 180) { gn = c; bn = x }
  else if (h < 240) { gn = x; bn = c }
  else if (h < 300) { rn = x; bn = c }
  else { rn = c; bn = x }
  const toHex = (n: number): string => Math.round((n + m) * 255).toString(16).padStart(2, '0').toUpperCase()
  return `#${toHex(rn)}${toHex(gn)}${toHex(bn)}`
}

function hexToHsv(input: string, fallbackHue = 96): HsvColor {
  const parsed = parseHexColor(input)
  if (!parsed) return { h: fallbackHue, s: 1, v: 1 }
  const next = rgbToHsv(parsed.r, parsed.g, parsed.b)
  return next.s === 0 ? { ...next, h: fallbackHue } : next
}

interface ColorSwatchPickerProps {
  value: string
  open: boolean
  ariaLabel: string
  onToggle: (e: React.MouseEvent) => void
  onOpen: () => void
  onChange: (hex: string) => void
}

function ColorSwatchPicker({
  value,
  open,
  ariaLabel,
  onToggle,
  onOpen,
  onChange,
}: ColorSwatchPickerProps): ReactNode {
  const [hsv, setHsv] = useState<HsvColor>(() => hexToHsv(value))
  const hsvRef = useRef(hsv)
  hsvRef.current = hsv
  const svBoxRef = useRef<HTMLDivElement>(null)
  const hueTrackRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const parsed = parseHexColor(value)
    if (!parsed) return
    const next = rgbToHsv(parsed.r, parsed.g, parsed.b)
    setHsv(prev => ({
      h: next.s === 0 ? prev.h : next.h,
      s: next.s,
      v: next.v,
    }))
  }, [value])

  const commitHsv = (next: HsvColor): void => {
    hsvRef.current = next
    setHsv(next)
    onChange(hsvToHex(next.h, next.s, next.v))
  }

  const trackDrag = (
    event: React.PointerEvent<HTMLDivElement>,
    element: HTMLDivElement | null,
    updatePoint: (rx: number, ry: number) => void,
  ): void => {
    if (!element) return
    event.preventDefault()
    event.stopPropagation()
    const applyClientPoint = (clientX: number, clientY: number): void => {
      const rect = element.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return
      const rx = clamp01((clientX - rect.left) / rect.width)
      const ry = clamp01((clientY - rect.top) / rect.height)
      updatePoint(rx, ry)
    }
    applyClientPoint(event.clientX, event.clientY)
    const onMove = (moveEvent: PointerEvent): void => {
      applyClientPoint(moveEvent.clientX, moveEvent.clientY)
    }
    const onUp = (): void => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const hueColor = `hsl(${Math.round(hsv.h)}, 100%, 50%)`
  const previewHex = parseHexColor(value) ? value : hsvToHex(hsv.h, hsv.s, hsv.v)

  return (
    <div className={css.colorPillWrap}>
      <div
        className={css.colorPill}
        onClick={onToggle}
      >
        <span className={css.colorDot} style={{ backgroundColor: previewHex }} />
        <input
          type="text"
          className={css.hexText}
          aria-label={ariaLabel}
          value={value}
          onChange={(e) => { onChange(e.target.value) }}
          onClick={(e) => {
            e.stopPropagation()
            onOpen()
          }}
        />
      </div>
      {open && (
        <div
          className={css.colorPickerPopover}
          role="dialog"
          aria-label={ariaLabel}
          data-color-picker-popover="true"
          onClick={(e) => { e.stopPropagation() }}
        >
          <div
            ref={svBoxRef}
            className={css.colorSvBox}
            style={{ backgroundColor: hueColor }}
            onPointerDown={(e) => {
              trackDrag(e, svBoxRef.current, (rx, ry) => {
                commitHsv({ h: hsvRef.current.h, s: rx, v: 1 - ry })
              })
            }}
          >
            <div className={css.colorSvWhite} />
            <div className={css.colorSvBlack} />
            <div
              className={css.colorSvThumb}
              style={{
                left: `${hsv.s * 100}%`,
                top: `${(1 - hsv.v) * 100}%`,
                backgroundColor: previewHex,
              }}
            />
          </div>
          <div
            ref={hueTrackRef}
            className={css.colorHueTrack}
            role="slider"
            aria-label={ariaLabel}
            aria-valuemin={0}
            aria-valuemax={360}
            aria-valuenow={Math.round(hsv.h)}
            onPointerDown={(e) => {
              trackDrag(e, hueTrackRef.current, (rx) => {
                commitHsv({ h: rx * 360, s: hsvRef.current.s, v: hsvRef.current.v })
              })
            }}
          >
            <div
              className={css.colorHueThumb}
              style={{
                left: `${(hsv.h / 360) * 100}%`,
                backgroundColor: hueColor,
              }}
            />
          </div>
        </div>
      )}
    </div>
  )
}

function loadStoredConfig(): { light: ThemeCustomization; dark: ThemeCustomization } {
  if (typeof window === 'undefined') return { light: DEFAULT_LIGHT, dark: DEFAULT_DARK }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as { light?: Partial<ThemeCustomization>; dark?: Partial<ThemeCustomization> }
      return {
        light: { ...DEFAULT_LIGHT, ...parsed.light },
        dark: { ...DEFAULT_DARK, ...parsed.dark },
      }
    }
  } catch { /* ignore */ }
  return { light: DEFAULT_LIGHT, dark: DEFAULT_DARK }
}

/**
 * Render the Appearance section with card styling consistent with the standard settings system.
 * @param props - composed section slot props.
 * @returns the section element tree.
 */
export function AppearanceSection({ t, theme, getTheme, subscribe }: AppearanceSectionProps): ReactNode {
  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.getElementById('aethroxis-custom-bg-layer')?.remove()
      document.getElementById('aethroxis-wallpaper-styles')?.remove()
      delete document.documentElement.dataset.wallpaper
      delete document.documentElement.dataset.textSize
      document.documentElement.style.removeProperty('--aethroxis-bg-image')
    }
  }, [])

  const initialTheme = getTheme()
  const [currentMode, setCurrentMode] = useState<ThemePreference>(initialTheme.preference)

  useEffect(() => {
    if (subscribe) {
      return subscribe((snap) => {
        setCurrentMode(snap.preference)
      })
    }
    return undefined
  }, [subscribe])

  const [stored, setStored] = useState(loadStoredConfig)
  const [activeDropdown, setActiveDropdown] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  // Apply theme changes safely: only override brand accent and font family, preserving native platform surfaces
  useEffect(() => {
    const { light, dark } = stored

    if (light.accent && dark.accent) {
      theme.overrideTokens('dsh-appearance-custom', {
        '--dsw-alias-brand-primary': { light: light.accent, dark: dark.accent },
      })
    }

    const snapshot = getTheme()
    const activeScheme = snapshot.active.colorScheme
    const activeFont = activeScheme === 'dark' ? dark.font : light.font
    if (typeof theme.setFontFamily === 'function') {
      theme.setFontFamily('text', activeFont === 'System' ? '' : activeFont)
    }
  }, [stored, currentMode, theme, getTheme])

  // Close dropdown or color picker on outside click or Escape
  useEffect(() => {
    const handleOutside = (): void => { setActiveDropdown(null) }
    const handleKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setActiveDropdown(null)
    }
    if (activeDropdown !== null) {
      window.addEventListener('click', handleOutside)
      window.addEventListener('keydown', handleKey)
      return () => {
        window.removeEventListener('click', handleOutside)
        window.removeEventListener('keydown', handleKey)
      }
    }
    return undefined
  }, [activeDropdown])

  const saveConfig = (updater: (prev: typeof stored) => typeof stored): void => {
    setStored((prev) => {
      const next = updater(prev)
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      } catch { /* ignore */ }
      return next
    })
  }

  const handleSelectMode = (mode: ThemePreference): void => {
    setCurrentMode(mode)
    if (typeof theme.setTheme === 'function') {
      theme.setTheme(mode)
    }
  }

  const handleCopy = async (): Promise<void> => {
    const exportData = {
      mode: currentMode,
      light: stored.light,
      dark: stored.dark,
    }
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(JSON.stringify(exportData, null, 2))
        setCopied(true)
        setTimeout(() => { setCopied(false) }, 2000)
      }
    } catch { /* ignore */ }
  }

  const handleDownload = (): void => {
    if (typeof document === 'undefined') return
    const exportData = {
      mode: currentMode,
      light: stored.light,
      dark: stored.dark,
      exportedAt: new Date().toISOString(),
    }
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'aethroxis-appearance-theme.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  const toggleDropdown = (e: React.MouseEvent, name: string): void => {
    e.stopPropagation()
    setActiveDropdown(prev => (prev === name ? null : name))
  }

  const lightActivePreset = LIGHT_PRESETS[stored.light.preset]
  const darkActivePreset = DARK_PRESETS[stored.dark.preset]

  return (
    <section className={css.section} aria-label={t('appearance.title')}>
      <div className={css.header}>
        <h2 className={css.title}>{t('appearance.title')}</h2>
      </div>

      {/* Mode Selector Card */}
      <div className={css.card}>
        <div className={css.modeRow}>
          <span className={css.label}>{t('appearance.mode')}</span>
          <div className={css.modeGroup}>
            {/* Auto / System */}
            <button
              type="button"
              className={`${css.modeButton} ${currentMode === 'system' ? css.modeSelected : ''}`}
              onClick={() => { handleSelectMode('system') }}
              aria-label={t('appearance.system')}
              aria-pressed={currentMode === 'system'}
            >
              <div className={css.previewSplit}>
                <div className={css.previewSplitLeft}>
                  <div className={css.mockDotLight} />
                  <div className={css.mockLineBlue} />
                  <div className={css.mockLineGrey} />
                  <div className={css.mockLineGreyShort} />
                </div>
                <div className={css.previewSplitRight}>
                  <div className={css.mockDotDark} />
                  <div className={css.mockLineBlue} />
                  <div className={css.mockLineDark} />
                  <div className={css.mockLineDarkShort} />
                </div>
              </div>
            </button>

            {/* Light */}
            <button
              type="button"
              className={`${css.modeButton} ${currentMode === 'light' ? css.modeSelected : ''}`}
              onClick={() => { handleSelectMode('light') }}
              aria-label={t('appearance.light')}
              aria-pressed={currentMode === 'light'}
            >
              <div className={css.previewLight}>
                <div className={css.mockDotLight} />
                <div className={css.mockLineBlueWide} />
                <div className={css.mockLineGreyFull} />
                <div className={css.mockLineGreyMid} />
                <div className={css.mockAccentDot} />
              </div>
            </button>

            {/* Dark */}
            <button
              type="button"
              className={`${css.modeButton} ${currentMode === 'dark' ? css.modeSelected : ''}`}
              onClick={() => { handleSelectMode('dark') }}
              aria-label={t('appearance.dark')}
              aria-pressed={currentMode === 'dark'}
            >
              <div className={css.previewDark}>
                <div className={css.mockDotDark} />
                <div className={css.mockLineBlueWide} />
                <div className={css.mockLineDarkFull} />
                <div className={css.mockLineDarkMid} />
                <div className={css.mockAccentDot} />
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* Light Theme Card */}
      <div className={css.card}>
        <div className={css.themeCardHead}>
          <span className={css.cardTitle}>{t('appearance.lightTheme')}</span>
          <div className={css.headActions}>
            <button
              type="button"
              className={css.iconBtn}
              onClick={handleDownload}
              title={t('appearance.download')}
              aria-label={t('appearance.download')}
            >
              <IconDownloadOutlineRegular />
            </button>
            <button
              type="button"
              className={css.iconBtn}
              onClick={() => { void handleCopy() }}
              title={copied ? t('appearance.copied') : t('appearance.copy')}
              aria-label={t('appearance.copy')}
            >
              {copied ? <IconCheckOutlineRegular /> : <IconCopyOutlineRegular />}
            </button>
            <div className={css.dropdownWrapper}>
              <button
                type="button"
                className={css.pillBtn}
                onClick={(e) => { toggleDropdown(e, 'lightPreset') }}
              >
                <span
                  className={css.aaBadge}
                  style={lightActivePreset ? {
                    backgroundColor: `color-mix(in srgb, ${lightActivePreset.badgeColor} 18%, transparent)`,
                    color: lightActivePreset.badgeColor,
                  } : undefined}
                >
                  Aa
                </span>
                <span>{lightActivePreset?.label ?? t('appearance.custom')}</span>
                <IconChevronDownOutlineRegular className={css.chevron} />
              </button>
              {activeDropdown === 'lightPreset' && (
                <ul className={css.dropdownMenu}>
                  {Object.entries(LIGHT_PRESETS).map(([key, p]) => {
                    const isSelected = stored.light.preset === key
                    return (
                      <li key={key}>
                        <button
                          type="button"
                          className={`${css.dropdownItem} ${isSelected ? css.dropdownItemSelected : ''}`}
                          onClick={() => {
                            saveConfig(prev => ({
                              ...prev,
                              light: {
                                ...prev.light,
                                preset: key,
                                accent: p.accent,
                                accentName: p.accentName,
                                background: p.background,
                                foreground: p.foreground,
                                font: p.font,
                              },
                            }))
                            setActiveDropdown(null)
                          }}
                        >
                          <div className={css.dropdownItemLeft}>
                            <span
                              className={css.aaBadge}
                              style={{
                                backgroundColor: `color-mix(in srgb, ${p.badgeColor} 18%, transparent)`,
                                color: p.badgeColor,
                              }}
                            >
                              Aa
                            </span>
                            <span>{p.label}</span>
                          </div>
                          {isSelected && <IconCheckOutlineRegular className={css.dropdownItemCheck} />}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>

        <div className={css.divider} />

        {/* Accent Row */}
        <div className={css.row}>
          <span className={css.label}>{t('appearance.accent')}</span>
          <div className={css.rowEnd}>
            <div className={css.dropdownWrapper}>
              <button
                type="button"
                className={css.pillBtn}
                onClick={(e) => { toggleDropdown(e, 'lightAccent') }}
              >
                {stored.light.accentName !== 'custom' && (
                  <span
                    className={css.dropdownColorDot}
                    style={{ backgroundColor: stored.light.accent }}
                  />
                )}
                <span>
                  {stored.light.accentName === 'custom'
                    ? t('appearance.custom')
                    : (t(`appearance.color.${stored.light.accentName}` as never) || stored.light.accentName)}
                </span>
                <IconChevronDownOutlineRegular className={css.chevron} />
              </button>
              {activeDropdown === 'lightAccent' && (
                <ul className={css.dropdownMenu}>
                  {LIGHT_ACCENT_OPTIONS.map((opt) => {
                    const isSelected = stored.light.accentName === opt.id
                    return (
                      <li key={opt.id}>
                        <button
                          type="button"
                          className={`${css.dropdownItem} ${isSelected ? css.dropdownItemSelected : ''}`}
                          onClick={() => {
                            saveConfig(prev => ({
                              ...prev,
                              light: {
                                ...prev.light,
                                accentName: opt.id,
                                accent: opt.id === 'custom' ? prev.light.accent : opt.hex,
                                preset: 'custom',
                              },
                            }))
                            setActiveDropdown(null)
                          }}
                        >
                          <div className={css.dropdownItemLeft}>
                            {opt.hasDot && (
                              <span
                                className={css.dropdownColorDot}
                                style={{ backgroundColor: opt.hex }}
                              />
                            )}
                            <span>{opt.id === 'custom' ? t('appearance.custom') : (t(`appearance.color.${opt.id}` as never) || opt.label)}</span>
                          </div>
                          {isSelected && <IconCheckOutlineRegular className={css.dropdownItemCheck} />}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>

            {stored.light.accentName === 'custom' && (
              <ColorSwatchPicker
                value={stored.light.accent}
                open={activeDropdown === 'picker:lightAccent'}
                ariaLabel={`${t('appearance.lightTheme')} ${t('appearance.accent')}`}
                onToggle={(e) => { toggleDropdown(e, 'picker:lightAccent') }}
                onOpen={() => { setActiveDropdown('picker:lightAccent') }}
                onChange={(val) => {
                  saveConfig(prev => ({
                    ...prev,
                    light: { ...prev.light, accent: val, accentName: 'custom', preset: 'custom' },
                  }))
                }}
              />
            )}
          </div>
        </div>

        <div className={css.divider} />

        {/* Background Row */}
        <div className={css.row}>
          <span className={css.label}>{t('appearance.background')}</span>
          <div className={css.rowEnd}>
            <ColorSwatchPicker
              value={stored.light.background}
              open={activeDropdown === 'picker:lightBg'}
              ariaLabel={`${t('appearance.lightTheme')} ${t('appearance.background')}`}
              onToggle={(e) => { toggleDropdown(e, 'picker:lightBg') }}
              onOpen={() => { setActiveDropdown('picker:lightBg') }}
              onChange={(val) => {
                saveConfig(prev => ({
                  ...prev,
                  light: { ...prev.light, background: val, preset: 'custom' },
                }))
              }}
            />
          </div>
        </div>

        <div className={css.divider} />

        {/* Foreground Row */}
        <div className={css.row}>
          <span className={css.label}>{t('appearance.foreground')}</span>
          <div className={css.rowEnd}>
            <ColorSwatchPicker
              value={stored.light.foreground}
              open={activeDropdown === 'picker:lightFg'}
              ariaLabel={`${t('appearance.lightTheme')} ${t('appearance.foreground')}`}
              onToggle={(e) => { toggleDropdown(e, 'picker:lightFg') }}
              onOpen={() => { setActiveDropdown('picker:lightFg') }}
              onChange={(val) => {
                saveConfig(prev => ({
                  ...prev,
                  light: { ...prev.light, foreground: val, preset: 'custom' },
                }))
              }}
            />
          </div>
        </div>

        <div className={css.divider} />

        {/* Font Row */}
        <div className={css.row}>
          <span className={css.label}>{t('appearance.font')}</span>
          <div className={css.rowEnd}>
            <div className={css.dropdownWrapper}>
              <button
                type="button"
                className={css.pillBtn}
                onClick={(e) => { toggleDropdown(e, 'lightFont') }}
              >
                <span>{stored.light.font}</span>
                <IconChevronDownOutlineRegular className={css.chevron} />
              </button>
              {activeDropdown === 'lightFont' && (
                <ul className={css.dropdownMenuUp}>
                  <li key="System">
                    <button
                      type="button"
                      className={`${css.fontDropdownItem} ${stored.light.font === 'System' ? css.dropdownItemSelected : ''}`}
                      onClick={() => {
                        saveConfig(prev => ({ ...prev, light: { ...prev.light, font: 'System' } }))
                        setActiveDropdown(null)
                      }}
                    >
                      <span>System</span>
                      {stored.light.font === 'System' && <IconCheckOutlineRegular className={css.dropdownItemCheck} />}
                    </button>
                  </li>
                  <li className={css.dropdownDividerItem} aria-hidden="true">
                    <div className={css.dropdownDivider} />
                  </li>
                  {FONT_OPTIONS.map((font) => {
                    const isSelected = stored.light.font === font
                    return (
                      <li key={font}>
                        <button
                          type="button"
                          className={`${css.fontDropdownItem} ${isSelected ? css.dropdownItemSelected : ''}`}
                          onClick={() => {
                            saveConfig(prev => ({ ...prev, light: { ...prev.light, font } }))
                            setActiveDropdown(null)
                          }}
                          style={{ fontFamily: font }}
                        >
                          <span>{font}</span>
                          {isSelected && <IconCheckOutlineRegular className={css.dropdownItemCheck} />}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Dark Theme Card */}
      <div className={css.card}>
        <div className={css.themeCardHead}>
          <span className={css.cardTitle}>{t('appearance.darkTheme')}</span>
          <div className={css.headActions}>
            <button
              type="button"
              className={css.iconBtn}
              onClick={handleDownload}
              title={t('appearance.download')}
              aria-label={t('appearance.download')}
            >
              <IconDownloadOutlineRegular />
            </button>
            <button
              type="button"
              className={css.iconBtn}
              onClick={() => { void handleCopy() }}
              title={copied ? t('appearance.copied') : t('appearance.copy')}
              aria-label={t('appearance.copy')}
            >
              {copied ? <IconCheckOutlineRegular /> : <IconCopyOutlineRegular />}
            </button>
            <div className={css.dropdownWrapper}>
              <button
                type="button"
                className={css.pillBtn}
                onClick={(e) => { toggleDropdown(e, 'darkPreset') }}
              >
                <span
                  className={css.aaBadge}
                  style={darkActivePreset ? {
                    backgroundColor: `color-mix(in srgb, ${darkActivePreset.badgeColor} 18%, transparent)`,
                    color: darkActivePreset.badgeColor,
                  } : undefined}
                >
                  Aa
                </span>
                <span>{darkActivePreset?.label ?? t('appearance.custom')}</span>
                <IconChevronDownOutlineRegular className={css.chevron} />
              </button>
              {activeDropdown === 'darkPreset' && (
                <ul className={css.dropdownMenu}>
                  {Object.entries(DARK_PRESETS).map(([key, p]) => {
                    const isSelected = stored.dark.preset === key
                    return (
                      <li key={key}>
                        <button
                          type="button"
                          className={`${css.dropdownItem} ${isSelected ? css.dropdownItemSelected : ''}`}
                          onClick={() => {
                            saveConfig(prev => ({
                              ...prev,
                              dark: {
                                ...prev.dark,
                                preset: key,
                                accent: p.accent,
                                accentName: p.accentName,
                                background: p.background,
                                foreground: p.foreground,
                                font: p.font,
                              },
                            }))
                            setActiveDropdown(null)
                          }}
                        >
                          <div className={css.dropdownItemLeft}>
                            <span
                              className={css.aaBadge}
                              style={{
                                backgroundColor: `color-mix(in srgb, ${p.badgeColor} 18%, transparent)`,
                                color: p.badgeColor,
                              }}
                            >
                              Aa
                            </span>
                            <span>{p.label}</span>
                          </div>
                          {isSelected && <IconCheckOutlineRegular className={css.dropdownItemCheck} />}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>

        <div className={css.divider} />

        {/* Accent Row */}
        <div className={css.row}>
          <span className={css.label}>{t('appearance.accent')}</span>
          <div className={css.rowEnd}>
            <div className={css.dropdownWrapper}>
              <button
                type="button"
                className={css.pillBtn}
                onClick={(e) => { toggleDropdown(e, 'darkAccent') }}
              >
                {stored.dark.accentName !== 'custom' && (
                  <span
                    className={css.dropdownColorDot}
                    style={{ backgroundColor: stored.dark.accent }}
                  />
                )}
                <span>
                  {stored.dark.accentName === 'custom'
                    ? t('appearance.custom')
                    : (t(`appearance.color.${stored.dark.accentName}` as never) || stored.dark.accentName)}
                </span>
                <IconChevronDownOutlineRegular className={css.chevron} />
              </button>
              {activeDropdown === 'darkAccent' && (
                <ul className={css.dropdownMenu}>
                  {DARK_ACCENT_OPTIONS.map((opt) => {
                    const isSelected = stored.dark.accentName === opt.id
                    return (
                      <li key={opt.id}>
                        <button
                          type="button"
                          className={`${css.dropdownItem} ${isSelected ? css.dropdownItemSelected : ''}`}
                          onClick={() => {
                            saveConfig(prev => ({
                              ...prev,
                              dark: {
                                ...prev.dark,
                                accentName: opt.id,
                                accent: opt.id === 'custom' ? prev.dark.accent : opt.hex,
                                preset: 'custom',
                              },
                            }))
                            setActiveDropdown(null)
                          }}
                        >
                          <div className={css.dropdownItemLeft}>
                            {opt.hasDot && (
                              <span
                                className={css.dropdownColorDot}
                                style={{ backgroundColor: opt.hex }}
                              />
                            )}
                            <span>{opt.id === 'custom' ? t('appearance.custom') : (t(`appearance.color.${opt.id}` as never) || opt.label)}</span>
                          </div>
                          {isSelected && <IconCheckOutlineRegular className={css.dropdownItemCheck} />}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>

            {stored.dark.accentName === 'custom' && (
              <ColorSwatchPicker
                value={stored.dark.accent}
                open={activeDropdown === 'picker:darkAccent'}
                ariaLabel={`${t('appearance.darkTheme')} ${t('appearance.accent')}`}
                onToggle={(e) => { toggleDropdown(e, 'picker:darkAccent') }}
                onOpen={() => { setActiveDropdown('picker:darkAccent') }}
                onChange={(val) => {
                  saveConfig(prev => ({
                    ...prev,
                    dark: { ...prev.dark, accent: val, accentName: 'custom', preset: 'custom' },
                  }))
                }}
              />
            )}
          </div>
        </div>

        <div className={css.divider} />

        {/* Background Row */}
        <div className={css.row}>
          <span className={css.label}>{t('appearance.background')}</span>
          <div className={css.rowEnd}>
            <ColorSwatchPicker
              value={stored.dark.background}
              open={activeDropdown === 'picker:darkBg'}
              ariaLabel={`${t('appearance.darkTheme')} ${t('appearance.background')}`}
              onToggle={(e) => { toggleDropdown(e, 'picker:darkBg') }}
              onOpen={() => { setActiveDropdown('picker:darkBg') }}
              onChange={(val) => {
                saveConfig(prev => ({
                  ...prev,
                  dark: { ...prev.dark, background: val, preset: 'custom' },
                }))
              }}
            />
          </div>
        </div>

        <div className={css.divider} />

        {/* Foreground Row */}
        <div className={css.row}>
          <span className={css.label}>{t('appearance.foreground')}</span>
          <div className={css.rowEnd}>
            <ColorSwatchPicker
              value={stored.dark.foreground}
              open={activeDropdown === 'picker:darkFg'}
              ariaLabel={`${t('appearance.darkTheme')} ${t('appearance.foreground')}`}
              onToggle={(e) => { toggleDropdown(e, 'picker:darkFg') }}
              onOpen={() => { setActiveDropdown('picker:darkFg') }}
              onChange={(val) => {
                saveConfig(prev => ({
                  ...prev,
                  dark: { ...prev.dark, foreground: val, preset: 'custom' },
                }))
              }}
            />
          </div>
        </div>

        <div className={css.divider} />

        {/* Font Row */}
        <div className={css.row}>
          <span className={css.label}>{t('appearance.font')}</span>
          <div className={css.rowEnd}>
            <div className={css.dropdownWrapper}>
              <button
                type="button"
                className={css.pillBtn}
                onClick={(e) => { toggleDropdown(e, 'darkFont') }}
              >
                <span>{stored.dark.font}</span>
                <IconChevronDownOutlineRegular className={css.chevron} />
              </button>
              {activeDropdown === 'darkFont' && (
                <ul className={css.dropdownMenuUp}>
                  <li key="System">
                    <button
                      type="button"
                      className={`${css.fontDropdownItem} ${stored.dark.font === 'System' ? css.dropdownItemSelected : ''}`}
                      onClick={() => {
                        saveConfig(prev => ({ ...prev, dark: { ...prev.dark, font: 'System' } }))
                        setActiveDropdown(null)
                      }}
                    >
                      <span>System</span>
                      {stored.dark.font === 'System' && <IconCheckOutlineRegular className={css.dropdownItemCheck} />}
                    </button>
                  </li>
                  <li className={css.dropdownDividerItem} aria-hidden="true">
                    <div className={css.dropdownDivider} />
                  </li>
                  {FONT_OPTIONS.map((font) => {
                    const isSelected = stored.dark.font === font
                    return (
                      <li key={font}>
                        <button
                          type="button"
                          className={`${css.fontDropdownItem} ${isSelected ? css.dropdownItemSelected : ''}`}
                          onClick={() => {
                            saveConfig(prev => ({ ...prev, dark: { ...prev.dark, font } }))
                            setActiveDropdown(null)
                          }}
                          style={{ fontFamily: font }}
                        >
                          <span>{font}</span>
                          {isSelected && <IconCheckOutlineRegular className={css.dropdownItemCheck} />}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
