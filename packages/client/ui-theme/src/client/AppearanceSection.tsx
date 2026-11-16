/**
 * Appearance settings section: full appearance control matching Image 3.
 * Includes Theme preset, Mode (Light/Dark/System), Accent colors, Background wallpaper,
 * Font size, Latin/CJK Fonts, Terminal theme, Shortcuts launcher toggle, Tool short names,
 * and Theme packs curated for Aethroxis Harness.
 */
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import clsx from 'clsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { ThemeRuntime, ThemeSnapshot } from './index.ts'
import type { ThemePreference } from '../theme-settings.ts'
import css from './AppearanceSection.module.css'

export interface AppearanceSectionInjected {
  theme: ThemeRuntime
  getTheme: () => ThemeSnapshot
}

export type AppearanceSectionProps =
  Partial<PropsRuntime<'settings.section'>> & PropsLocale<'settings.theme'> & AppearanceSectionInjected

const ACCENT_COLORS = [
  { id: 'slate', hex: '#1e293b' },
  { id: 'green', hex: '#15803d' },
  { id: 'blue', hex: '#2563eb' },
  { id: 'orange', hex: '#ea580c' },
  { id: 'purple', hex: '#7c3aed' },
  { id: 'gold', hex: '#ca8a04' },
  { id: 'gray', hex: '#475569' },
] as const

const FONT_SIZES = [
  { label: 'XS', px: 12 },
  { label: 'S', px: 13 },
  { label: 'M', px: 14 },
  { label: 'L', px: 15 },
  { label: 'XL', px: 16 },
] as const

const LATIN_FONTS = [
  { value: 'default', isKey: true },
  { value: 'Inter, -apple-system, sans-serif', name: 'Inter' },
  { value: 'Montserrat, -apple-system, sans-serif', name: 'Montserrat' },
  { value: 'Roboto, -apple-system, sans-serif', name: 'Roboto' },
  { value: "'Segoe UI', -apple-system, sans-serif", name: 'Segoe UI' },
  { value: 'Arial, sans-serif', name: 'Arial' },
] as const

const CJK_FONTS = [
  { value: 'default', isKey: true },
  { value: "'PingFang SC', 'Hiragino Sans GB', sans-serif", name: 'PingFang SC' },
  { value: "'Microsoft YaHei', sans-serif", name: 'Microsoft YaHei' },
  { value: "'Noto Sans SC', sans-serif", name: 'Noto Sans SC' },
  { value: 'SimSun, serif', name: 'SimSun' },
] as const

const THEME_OPTIONS = [
  { id: 'frost', name: 'Frost' },
  { id: 'classic', name: 'Aethroxis Classic' },
  { id: 'cyber', name: 'DeepSeek Cyber' },
  { id: 'emerald', name: 'Emerald Studio' },
  { id: 'sunset', name: 'Sunset Orange' },
  { id: 'midnight', name: 'Midnight Amethyst' },
] as const

const THEME_PACKS = [
  {
    id: 'classic',
    titleKey: 'appearance.pack.classic.title' as const,
    descKey: 'appearance.pack.classic.desc' as const,
    swatches: ['#ffffff', '#f1f5f9', '#2563eb'],
    accent: '#2563eb',
    mode: 'light' as const,
  },
  {
    id: 'frost',
    titleKey: 'appearance.pack.frost.title' as const,
    descKey: 'appearance.pack.frost.desc' as const,
    swatches: ['#f0f9ff', '#e0f2fe', '#0284c7'],
    accent: '#0284c7',
    mode: 'light' as const,
  },
  {
    id: 'cyber',
    titleKey: 'appearance.pack.cyber.title' as const,
    descKey: 'appearance.pack.cyber.desc' as const,
    swatches: ['#0f172a', '#1e293b', '#06b6d4'],
    accent: '#06b6d4',
    mode: 'dark' as const,
  },
  {
    id: 'emerald',
    titleKey: 'appearance.pack.emerald.title' as const,
    descKey: 'appearance.pack.emerald.desc' as const,
    swatches: ['#f0fdf4', '#dcfce7', '#15803d'],
    accent: '#15803d',
    mode: 'light' as const,
  },
  {
    id: 'sunset',
    titleKey: 'appearance.pack.sunset.title' as const,
    descKey: 'appearance.pack.sunset.desc' as const,
    swatches: ['#fff7ed', '#ffedd5', '#ea580c'],
    accent: '#ea580c',
    mode: 'light' as const,
  },
  {
    id: 'midnight',
    titleKey: 'appearance.pack.midnight.title' as const,
    descKey: 'appearance.pack.midnight.desc' as const,
    swatches: ['#09090b', '#18181b', '#7c3aed'],
    accent: '#7c3aed',
    mode: 'dark' as const,
  },
] as const

function applyCustomBackground(dataUrl: string | null): void {
  if (typeof document === 'undefined') return
  let layer = document.getElementById('aethroxis-custom-bg-layer')
  if (!dataUrl) {
    if (layer) layer.remove()
    document.documentElement.style.removeProperty('--aethroxis-bg-image')
    return
  }
  document.documentElement.style.setProperty('--aethroxis-bg-image', `url(${dataUrl})`)
  if (!layer) {
    layer = document.createElement('div')
    layer.id = 'aethroxis-custom-bg-layer'
    layer.style.position = 'fixed'
    layer.style.top = '0'
    layer.style.left = '0'
    layer.style.width = '100vw'
    layer.style.height = '100vh'
    layer.style.pointerEvents = 'none'
    layer.style.zIndex = '0'
    layer.style.backgroundSize = 'cover'
    layer.style.backgroundPosition = 'center'
    layer.style.backgroundRepeat = 'no-repeat'
    layer.style.opacity = '0.14'
    document.body.prepend(layer)
  }
  layer.style.backgroundImage = `url(${dataUrl})`
}

function applyAccentColor(theme: ThemeRuntime, color: string): void {
  if (typeof document === 'undefined') return
  document.documentElement.style.setProperty('--dsw-alias-brand-primary', color)
  document.documentElement.style.setProperty('--dsw-accent-color', color)
  document.documentElement.style.setProperty('--accent-color', color)
  try {
    theme.overrideTokens('aethroxis-appearance-accent', {
      '--dsw-alias-brand-primary': { light: color, dark: color },
    })
  } catch {
    // Token override fallback
  }
}

function InfoIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  )
}

export function AppearanceSection({ t, theme, getTheme }: AppearanceSectionProps) {
  const initialSnapshot = getTheme()
  const [preference, setPreference] = useState<ThemePreference>(initialSnapshot.preference)
  const [currentFontSize, setCurrentFontSize] = useState<number>(initialSnapshot.fontSizes.text)
  const [activeThemeId, setActiveThemeId] = useState<string>(() => {
    return (typeof localStorage !== 'undefined' && localStorage.getItem('aethroxis_theme_preset')) || 'frost'
  })
  const [accentColor, setAccentColor] = useState<string>(() => {
    return (typeof localStorage !== 'undefined' && localStorage.getItem('aethroxis_accent')) || '#2563eb'
  })
  const [bgImage, setBgImage] = useState<string | null>(() => {
    return typeof localStorage !== 'undefined' ? localStorage.getItem('aethroxis_appearance_bg') : null
  })
  const [latinFont, setLatinFont] = useState<string>(() => {
    return (typeof localStorage !== 'undefined' && localStorage.getItem('aethroxis_font_latin')) || 'default'
  })
  const [cjkFont, setCjkFont] = useState<string>(() => {
    return (typeof localStorage !== 'undefined' && localStorage.getItem('aethroxis_font_cjk')) || 'default'
  })
  const [terminalTheme, setTerminalTheme] = useState<string>(() => {
    return (typeof localStorage !== 'undefined' && localStorage.getItem('aethroxis_terminal_theme')) || 'app'
  })
  const [shortcutsLauncher, setShortcutsLauncher] = useState<boolean>(() => {
    if (typeof localStorage === 'undefined') return true
    const saved = localStorage.getItem('aethroxis_shortcuts_launcher')
    return saved !== null ? saved === 'true' : true
  })
  const [toolShortNames, setToolShortNames] = useState<boolean>(() => {
    if (typeof localStorage === 'undefined') return false
    return localStorage.getItem('aethroxis_tool_short_names') === 'true'
  })

  const fileInputRef = useRef<HTMLInputElement>(null)

  // Sync with ThemeRuntime snapshot changes
  useEffect(() => {
    const handleSnapshot = () => {
      const snap = getTheme()
      setPreference(snap.preference)
      setCurrentFontSize(snap.fontSizes.text)
    }
    // Re-read on mount
    handleSnapshot()
  }, [getTheme])

  // Initial apply of saved accent and background
  useEffect(() => {
    applyAccentColor(theme, accentColor)
    applyCustomBackground(bgImage)
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-terminal-theme', terminalTheme)
    }
  }, [theme, accentColor, bgImage, terminalTheme])

  const handleThemePresetChange = useCallback((id: string) => {
    setActiveThemeId(id)
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('aethroxis_theme_preset', id)
    }
    const pack = THEME_PACKS.find(p => p.id === id)
    if (pack) {
      theme.setTheme(pack.mode)
      setPreference(pack.mode)
      setAccentColor(pack.accent)
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('aethroxis_accent', pack.accent)
      }
      applyAccentColor(theme, pack.accent)
    }
  }, [theme])

  const handleModeChange = useCallback((mode: ThemePreference) => {
    theme.setTheme(mode)
    setPreference(mode)
  }, [theme])

  const handleAccentChange = useCallback((color: string) => {
    setAccentColor(color)
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('aethroxis_accent', color)
    }
    applyAccentColor(theme, color)
  }, [theme])

  const handleFontSizeChange = useCallback((px: number) => {
    setCurrentFontSize(px)
    theme.setFontSize('text', px)
  }, [theme])

  const handleFileSelect = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string
      if (dataUrl) {
        setBgImage(dataUrl)
        if (typeof localStorage !== 'undefined') {
          try {
            localStorage.setItem('aethroxis_appearance_bg', dataUrl)
          } catch {
            // Storage quota exceeded fallback
          }
        }
        applyCustomBackground(dataUrl)
      }
    }
    reader.readAsDataURL(file)
  }, [])

  const handleClearBg = useCallback(() => {
    setBgImage(null)
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('aethroxis_appearance_bg')
    }
    applyCustomBackground(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }, [])

  const handleLatinFontChange = useCallback((font: string) => {
    setLatinFont(font)
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('aethroxis_font_latin', font)
    }
    const val = font === 'default' ? '' : font
    theme.setFontFamily('text', val)
  }, [theme])

  const handleCjkFontChange = useCallback((font: string) => {
    setCjkFont(font)
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('aethroxis_font_cjk', font)
    }
  }, [])

  const handleTerminalThemeChange = useCallback((val: string) => {
    setTerminalTheme(val)
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('aethroxis_terminal_theme', val)
    }
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-terminal-theme', val)
    }
  }, [])

  const handleShortcutsToggle = useCallback(() => {
    const next = !shortcutsLauncher
    setShortcutsLauncher(next)
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('aethroxis_shortcuts_launcher', String(next))
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aethroxis:shortcuts-launcher-changed', { detail: { enabled: next } }))
    }
  }, [shortcutsLauncher])

  const handleToolShortNamesToggle = useCallback(() => {
    const next = !toolShortNames
    setToolShortNames(next)
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('aethroxis_tool_short_names', String(next))
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aethroxis:tool-short-names-changed', { detail: { enabled: next } }))
    }
  }, [toolShortNames])

  return (
    <div className={css.section}>
      <div className={css.header}>
        <h2 className={css.title}>{t('appearance.title')}</h2>
      </div>

      <div className={css.card}>
        {/* Row 1: Theme */}
        <div className={css.row}>
          <div className={css.rowLeft}>
            <span className={css.rowLabel}>{t('appearance.theme')}</span>
            <Tooltip label={t('appearance.themeDesc')}>
              <span className={css.infoIcon}><InfoIcon /></span>
            </Tooltip>
          </div>
          <div className={css.rowRight}>
            <select
              className={css.select}
              value={activeThemeId}
              onChange={e => handleThemePresetChange(e.target.value)}
              aria-label={t('appearance.theme')}
            >
              {THEME_OPTIONS.map(opt => (
                <option key={opt.id} value={opt.id}>{opt.name}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Mode */}
        <div className={css.row}>
          <div className={css.rowLeft}>
            <span className={css.rowLabel}>{t('appearance.mode')}</span>
            <Tooltip label={t('appearance.modeDesc')}>
              <span className={css.infoIcon}><InfoIcon /></span>
            </Tooltip>
          </div>
          <div className={css.rowRight}>
            <div className={css.pillGroup}>
              {(['light', 'dark', 'system'] as const).map(mode => (
                <button
                  key={mode}
                  type="button"
                  className={clsx(css.pillButton, preference === mode && css.pillButtonActive)}
                  onClick={() => handleModeChange(mode)}
                >
                  {t(`appearance.${mode}`)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Row 3: Accent */}
        <div className={css.row}>
          <div className={css.rowLeft}>
            <span className={css.rowLabel}>{t('appearance.accent')}</span>
            <Tooltip label={t('appearance.accentDesc')}>
              <span className={css.infoIcon}><InfoIcon /></span>
            </Tooltip>
          </div>
          <div className={css.rowRight}>
            <div className={css.accentGroup}>
              {ACCENT_COLORS.map(c => (
                <button
                  key={c.id}
                  type="button"
                  className={clsx(css.colorCircle, accentColor.toLowerCase() === c.hex.toLowerCase() && css.colorCircleActive)}
                  style={{ backgroundColor: c.hex }}
                  onClick={() => handleAccentChange(c.hex)}
                  aria-label={c.id}
                >
                  {accentColor.toLowerCase() === c.hex.toLowerCase() && <span className={css.innerDot} />}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Row 4: Background */}
        <div className={css.row}>
          <div className={css.rowLeft}>
            <span className={css.rowLabel}>{t('appearance.background')}</span>
            <Tooltip label={t('appearance.backgroundDesc')}>
              <span className={css.infoIcon}><InfoIcon /></span>
            </Tooltip>
          </div>
          <div className={css.rowRight}>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              style={{ display: 'none' }}
              onChange={handleFileSelect}
            />
            <div className={css.bgActions}>
              {bgImage && (
                <>
                  <img src={bgImage} alt="Preview" className={css.bgThumb} />
                  <button type="button" className={css.btnClear} onClick={handleClearBg}>
                    {t('appearance.clearImage')}
                  </button>
                </>
              )}
              <button
                type="button"
                className={css.btnSecondary}
                onClick={() => fileInputRef.current?.click()}
              >
                {bgImage ? t('appearance.changeImage') : t('appearance.chooseImage')}
              </button>
            </div>
          </div>
        </div>

        {/* Row 5: Font size */}
        <div className={css.row}>
          <div className={css.rowLeft}>
            <span className={css.rowLabel}>{t('appearance.fontSize')}</span>
            <Tooltip label={t('appearance.fontSizeDesc')}>
              <span className={css.infoIcon}><InfoIcon /></span>
            </Tooltip>
          </div>
          <div className={css.rowRight}>
            <div className={css.pillGroup}>
              {FONT_SIZES.map(f => (
                <button
                  key={f.label}
                  type="button"
                  className={clsx(css.pillButton, currentFontSize === f.px && css.pillButtonActive)}
                  onClick={() => handleFontSizeChange(f.px)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Row 6: Fonts */}
        <div className={css.row}>
          <div className={css.rowLeft}>
            <span className={css.rowLabel}>{t('appearance.fonts')}</span>
            <Tooltip label={t('appearance.fontsDesc')}>
              <span className={css.infoIcon}><InfoIcon /></span>
            </Tooltip>
          </div>
          <div className={css.rowRight}>
            <div className={css.fontRowControls}>
              <div className={css.fontSubGroup}>
                <span className={css.fontSubLabel}>{t('appearance.latinFont')}</span>
                <select
                  className={css.selectSmall}
                  value={latinFont}
                  onChange={e => handleLatinFontChange(e.target.value)}
                  aria-label={t('appearance.latinFont')}
                >
                  {LATIN_FONTS.map(f => (
                    <option key={f.value} value={f.value}>
                      {'isKey' in f ? t('appearance.themeDefault') : f.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className={css.fontSubGroup}>
                <span className={css.fontSubLabel}>{t('appearance.cjkFont')}</span>
                <select
                  className={css.selectSmall}
                  value={cjkFont}
                  onChange={e => handleCjkFontChange(e.target.value)}
                  aria-label={t('appearance.cjkFont')}
                >
                  {CJK_FONTS.map(f => (
                    <option key={f.value} value={f.value}>
                      {'isKey' in f ? t('appearance.themeDefault') : f.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Row 7: Terminal theme */}
        <div className={css.row}>
          <div className={css.rowLeft}>
            <span className={css.rowLabel}>{t('appearance.terminalTheme')}</span>
            <Tooltip label={t('appearance.terminalThemeDesc')}>
              <span className={css.infoIcon}><InfoIcon /></span>
            </Tooltip>
          </div>
          <div className={css.rowRight}>
            <div className={css.pillGroup}>
              <button
                type="button"
                className={clsx(css.pillButton, terminalTheme === 'app' && css.pillButtonActive)}
                onClick={() => handleTerminalThemeChange('app')}
              >
                {t('appearance.terminalApp')}
              </button>
              <button
                type="button"
                className={clsx(css.pillButton, terminalTheme === 'light' && css.pillButtonActive)}
                onClick={() => handleTerminalThemeChange('light')}
              >
                {t('appearance.terminalLight')}
              </button>
              <button
                type="button"
                className={clsx(css.pillButton, terminalTheme === 'dark' && css.pillButtonActive)}
                onClick={() => handleTerminalThemeChange('dark')}
              >
                {t('appearance.terminalDark')}
              </button>
            </div>
          </div>
        </div>

        {/* Row 8: Shortcuts launcher */}
        <div className={css.row}>
          <div className={css.rowLeft}>
            <span className={css.rowLabel}>{t('appearance.shortcutsLauncher')}</span>
            <Tooltip label={t('appearance.shortcutsLauncherDesc')}>
              <span className={css.infoIcon}><InfoIcon /></span>
            </Tooltip>
          </div>
          <div className={css.rowRight}>
            <button
              type="button"
              role="switch"
              aria-checked={shortcutsLauncher}
              className={clsx(css.switch, shortcutsLauncher && css.switchChecked)}
              onClick={handleShortcutsToggle}
              aria-label={t('appearance.shortcutsLauncher')}
            >
              <span className={css.switchThumb} />
            </button>
          </div>
        </div>

        {/* Row 9: Tool short names */}
        <div className={css.row}>
          <div className={css.rowLeft}>
            <span className={css.rowLabel}>{t('appearance.toolShortNames')}</span>
            <Tooltip label={t('appearance.toolShortNamesDesc')}>
              <span className={css.infoIcon}><InfoIcon /></span>
            </Tooltip>
          </div>
          <div className={css.rowRight}>
            <button
              type="button"
              role="switch"
              aria-checked={toolShortNames}
              className={clsx(css.switch, toolShortNames && css.switchChecked)}
              onClick={handleToolShortNamesToggle}
              aria-label={t('appearance.toolShortNames')}
            >
              <span className={css.switchThumb} />
            </button>
          </div>
        </div>
      </div>

      {/* Theme packs */}
      <div className={css.themePacksSection}>
        <div className={css.themePacksTitle}>{t('appearance.themePacks')}</div>
        <div className={css.themePacksDesc}>{t('appearance.themePacksDesc')}</div>

        <div className={css.packsGrid}>
          {THEME_PACKS.map((pack) => {
            const isActive = activeThemeId === pack.id
            return (
              <div
                key={pack.id}
                className={clsx(css.packCard, isActive && css.packCardActive)}
                onClick={() => handleThemePresetChange(pack.id)}
              >
                <div className={css.packSwatches}>
                  {pack.swatches.map((color, i) => (
                    <div key={i} className={css.packSwatch} style={{ backgroundColor: color }} />
                  ))}
                </div>
                <div className={css.packName}>{t(pack.titleKey)}</div>
                <div className={css.packDesc}>{t(pack.descKey)}</div>
                <div className={css.packFooter}>
                  <button
                    type="button"
                    className={clsx(css.packBtn, isActive && css.packBtnActive)}
                  >
                    {isActive ? t('appearance.active') : t('appearance.apply')}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
