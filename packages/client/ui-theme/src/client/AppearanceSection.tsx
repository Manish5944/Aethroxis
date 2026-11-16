/**
 * Appearance settings section.
 * Directly adapted from the PenguinHarness appearance implementation:
 * - ThemePicker with built-in and imported theme packs
 * - Color Mode (Light, Dark, System)
 * - Dynamic Theme Accent SwatchPicker (theme's own neutral + theme presets)
 * - Complete BackgroundControls (live preview, transparency slider, display mode, alignment)
 * - Font size (XS, S, M, L, XL)
 * - Dual Font Selectors (Latin and CJK)
 * - Terminal Theme (App, Light, Dark)
 * - Shortcuts launcher toggle
 * - Tool short names toggle
 * - Complete ThemePacksSection with 3-dot swatches, badges, export, and import.
 */
import { useCallback, useEffect, useState } from 'react'
import clsx from 'clsx'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { ThemeRuntime, ThemeSnapshot } from './index.ts'
import type { ThemePreference } from '../theme-settings.ts'
import {
  findTheme,
  getAllThemes,
  accentSwatches,
  effectiveAccent,
  type ThemePackManifest,
} from './theme-manifests.ts'
import {
  readBackground,
  applyBackgroundToDom,
  type BackgroundSettings,
} from './background-state.ts'
import { BackgroundControls } from './BackgroundControls.tsx'
import { ThemePacksSection } from './ThemePacksSection.tsx'
import css from './AppearanceSection.module.css'

export interface AppearanceSectionInjected {
  theme: ThemeRuntime
  getTheme: () => ThemeSnapshot
}

export type AppearanceSectionProps =
  Partial<PropsRuntime<'settings.section'>> & PropsLocale<'settings.theme'> & AppearanceSectionInjected

export const TEXT_SIZES = ['xs', 's', 'm', 'l', 'xl'] as const
export type TextSize = (typeof TEXT_SIZES)[number]

export const TEXT_SIZE_PX: Readonly<Record<TextSize, string>> = {
  xs: '14px',
  s: '15px',
  m: '16px',
  l: '18px',
  xl: '20px',
}

export const TEXT_SIZE_NUM: Readonly<Record<TextSize, number>> = {
  xs: 14,
  s: 15,
  m: 16,
  l: 18,
  xl: 20,
}

function applyTextSizeToDom(size: TextSize, theme?: ThemeRuntime): void {
  if (typeof document === 'undefined') return
  const pxStr = TEXT_SIZE_PX[size]
  const pxNum = TEXT_SIZE_NUM[size]
  document.documentElement.style.fontSize = pxStr
  document.documentElement.dataset.textSize = size
  if (document.body) {
    document.body.style.fontSize = pxStr
    document.body.style.setProperty('--dsh-content-font-size', pxStr)
  }
  if (theme) {
    try {
      theme.setFontSize('text', pxNum)
    } catch {
      // Out of bounds or already set
    }
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem('aethroxis.theme.textSize', size)
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('aethroxis:text-size-changed', { detail: { size, px: pxNum } }),
    )
  }
}

const LATIN_FONTS = [
  { value: 'theme', isKey: true },
  { value: 'system', isSystem: true },
  { value: 'Mona Sans Variable, sans-serif', name: 'Mona Sans' },
  { value: 'IBM Plex Sans Variable, sans-serif', name: 'IBM Plex Sans' },
  { value: 'Inter, -apple-system, sans-serif', name: 'Inter' },
  { value: 'Roboto, -apple-system, sans-serif', name: 'Roboto' },
  { value: "'Segoe UI', -apple-system, sans-serif", name: 'Segoe UI' },
  { value: 'Arial, sans-serif', name: 'Arial' },
] as const

const CJK_FONTS = [
  { value: 'theme', isKey: true },
  { value: 'system', isSystem: true },
  { value: 'MiSans, sans-serif', name: 'MiSans' },
  { value: "'Noto Sans SC', sans-serif", name: 'Noto Sans SC' },
  { value: "'PingFang SC', 'Hiragino Sans GB', sans-serif", name: 'PingFang SC' },
  { value: "'Microsoft YaHei', sans-serif", name: 'Microsoft YaHei' },
  { value: 'LXGW WenKai GB Screen, sans-serif', name: 'LXGW WenKai GB Screen' },
] as const

function InfoIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  )
}

function applyAccentToDom(theme: ThemeRuntime, color: string): void {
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

export function AppearanceSection({ t, theme, getTheme }: AppearanceSectionProps) {
  const initialSnapshot = getTheme()
  const [preference, setPreference] = useState<ThemePreference>(initialSnapshot.preference)
  const isDark =
    preference === 'dark' ||
    (preference === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches)

  const [textSize, setTextSize] = useState<TextSize>(() => {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('aethroxis.theme.textSize')
      if (saved && (TEXT_SIZES as readonly string[]).includes(saved)) {
        return saved as TextSize
      }
    }
    const currentPx = initialSnapshot.fontSizes.text
    const matched = (Object.entries(TEXT_SIZE_NUM) as [TextSize, number][]).find(
      ([, px]) => px === currentPx,
    )
    return matched ? matched[0] : 'm'
  })

  const [activeThemeId, setActiveThemeId] = useState<string>(() => {
    return (
      (typeof localStorage !== 'undefined' && localStorage.getItem('aethroxis_theme_preset')) ||
      'frost'
    )
  })

  const [accentColor, setAccentColor] = useState<string>(() => {
    return (typeof localStorage !== 'undefined' && localStorage.getItem('aethroxis_accent')) || ''
  })

  // Background state
  const [bgData, setBgData] = useState<{ image: string | null; settings: BackgroundSettings }>(
    readBackground,
  )

  const [latinFont, setLatinFont] = useState<string>(() => {
    return (
      (typeof localStorage !== 'undefined' && localStorage.getItem('aethroxis_font_latin')) ||
      'theme'
    )
  })
  const [cjkFont, setCjkFont] = useState<string>(() => {
    return (
      (typeof localStorage !== 'undefined' && localStorage.getItem('aethroxis_font_cjk')) ||
      'theme'
    )
  })

  const [terminalTheme, setTerminalTheme] = useState<string>(() => {
    return (
      (typeof localStorage !== 'undefined' && localStorage.getItem('aethroxis_terminal_theme')) ||
      'app'
    )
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

  // Current theme pack manifest
  const currentPack: ThemePackManifest = findTheme(activeThemeId)
  const activeAccent = effectiveAccent(currentPack, accentColor, isDark)
  const themeSwatches = accentSwatches(currentPack, isDark)

  // Sync with theme snapshot changes
  useEffect(() => {
    const snap = getTheme()
    setPreference(snap.preference)
  }, [getTheme])

  // Initial and reactive application of accent, background, terminal theme, and text size
  useEffect(() => {
    applyAccentToDom(theme, activeAccent)
    applyBackgroundToDom(bgData.image, bgData.settings)
    applyTextSizeToDom(textSize, theme)
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-terminal-theme', terminalTheme)
    }
  }, [theme, activeAccent, bgData, terminalTheme, textSize])

  const handleThemeChange = useCallback(
    (id: string) => {
      setActiveThemeId(id)
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('aethroxis_theme_preset', id)
      }
      const pack = findTheme(id)
      if (pack.defaultMode) {
        theme.setTheme(pack.defaultMode)
        setPreference(pack.defaultMode)
      }
      const defaultHex = isDark ? pack.accent.own.dark : pack.accent.own.light
      setAccentColor(defaultHex)
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('aethroxis_accent', defaultHex)
      }
      applyAccentToDom(theme, defaultHex)
    },
    [isDark, theme],
  )

  const handleModeChange = useCallback(
    (mode: ThemePreference) => {
      theme.setTheme(mode)
      setPreference(mode)
    },
    [theme],
  )

  const handleAccentChange = useCallback(
    (hex: string) => {
      setAccentColor(hex)
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('aethroxis_accent', hex)
      }
      applyAccentToDom(theme, hex)
    },
    [theme],
  )

  const handleFontSizeChange = useCallback(
    (size: TextSize) => {
      setTextSize(size)
      applyTextSizeToDom(size, theme)
    },
    [theme],
  )

  const handleLatinFontChange = useCallback(
    (val: string) => {
      setLatinFont(val)
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('aethroxis_font_latin', val)
      }
      theme.setFontFamily('text', val === 'theme' ? '' : val)
    },
    [theme],
  )

  const handleCjkFontChange = useCallback((val: string) => {
    setCjkFont(val)
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('aethroxis_font_cjk', val)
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
      window.dispatchEvent(
        new CustomEvent('aethroxis:shortcuts-launcher-changed', { detail: { enabled: next } }),
      )
    }
  }, [shortcutsLauncher])

  const handleToolShortNamesToggle = useCallback(() => {
    const next = !toolShortNames
    setToolShortNames(next)
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('aethroxis_tool_short_names', String(next))
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('aethroxis:tool-short-names-changed', { detail: { enabled: next } }),
      )
    }
  }, [toolShortNames])

  const allThemes = getAllThemes()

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
            <Tooltip label={t('appearance.themeInfo')}>
              <span className={css.infoIcon}>
                <InfoIcon />
              </span>
            </Tooltip>
          </div>
          <div className={css.rowRight}>
            <select
              className={css.select}
              value={activeThemeId}
              onChange={e => handleThemeChange(e.target.value)}
              aria-label={t('appearance.theme')}
            >
              {allThemes.map(pack => (
                <option key={pack.id} value={pack.id}>
                  {pack.names.en || pack.names.zh}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 2: Mode */}
        <div className={css.row}>
          <div className={css.rowLeft}>
            <span className={css.rowLabel}>{t('appearance.mode')}</span>
            <Tooltip label={t('appearance.colorModeInfo')}>
              <span className={css.infoIcon}>
                <InfoIcon />
              </span>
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

        {/* Row 3: Accent Swatches */}
        <div className={css.row}>
          <div className={css.rowLeft}>
            <span className={css.rowLabel}>{t('appearance.accent')}</span>
            <Tooltip label={t('appearance.accentInfo')}>
              <span className={css.infoIcon}>
                <InfoIcon />
              </span>
            </Tooltip>
          </div>
          <div className={css.rowRight}>
            <div className={css.accentGroup}>
              {themeSwatches.map((s) => {
                const isSelected = activeAccent.toLowerCase() === s.hex.toLowerCase()
                return (
                  <button
                    key={s.id}
                    type="button"
                    className={clsx(css.colorCircle, isSelected && css.colorCircleActive)}
                    style={{ backgroundColor: s.hex }}
                    onClick={() => handleAccentChange(s.hex)}
                    aria-label={s.label}
                    title={s.label}
                  >
                    {isSelected && <span className={css.innerDot} />}
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* Row 4: Background Controls */}
        <BackgroundControls
          image={bgData.image}
          settings={bgData.settings}
          setImage={image => setBgData(prev => ({ ...prev, image }))}
          setSettings={settings => setBgData(prev => ({ ...prev, settings }))}
          t={t}
        />

        {/* Row 5: Font size */}
        <div className={css.row}>
          <div className={css.rowLeft}>
            <span className={css.rowLabel}>{t('appearance.fontSize')}</span>
            <Tooltip label={t('appearance.fontSizeInfo')}>
              <span className={css.infoIcon}>
                <InfoIcon />
              </span>
            </Tooltip>
          </div>
          <div className={css.rowRight}>
            <div className={css.pillGroup}>
              {TEXT_SIZES.map(size => (
                <button
                  key={size}
                  type="button"
                  className={clsx(css.pillButton, textSize === size && css.pillButtonActive)}
                  onClick={() => handleFontSizeChange(size)}
                  aria-label={size.toUpperCase()}
                >
                  {size.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Row 6: Fonts */}
        <div className={css.row}>
          <div className={css.rowLeft}>
            <span className={css.rowLabel}>{t('appearance.fonts')}</span>
            <Tooltip label={t('appearance.fontsInfo')}>
              <span className={css.infoIcon}>
                <InfoIcon />
              </span>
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
                  aria-label={`${t('appearance.fonts')} · ${t('appearance.latinFont')}`}
                >
                  {LATIN_FONTS.map(f => (
                    <option key={f.value} value={f.value}>
                      {'isKey' in f
                        ? t('appearance.themeDefault')
                        : 'isSystem' in f
                          ? t('appearance.fontSystem')
                          : f.name}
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
                  aria-label={`${t('appearance.fonts')} · ${t('appearance.cjkFont')}`}
                >
                  {CJK_FONTS.map(f => (
                    <option key={f.value} value={f.value}>
                      {'isKey' in f
                        ? t('appearance.themeDefault')
                        : 'isSystem' in f
                          ? t('appearance.fontSystem')
                          : f.name}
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
            <Tooltip label={t('appearance.terminalThemeInfo')}>
              <span className={css.infoIcon}>
                <InfoIcon />
              </span>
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
            <Tooltip label={t('appearance.launcherInfo')}>
              <span className={css.infoIcon}>
                <InfoIcon />
              </span>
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
            <Tooltip label={t('appearance.toolAliasesInfo')}>
              <span className={css.infoIcon}>
                <InfoIcon />
              </span>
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

      {/* Theme packs section */}
      <ThemePacksSection
        dark={isDark}
        activeThemeId={activeThemeId}
        onSelectTheme={handleThemeChange}
        t={t}
      />
    </div>
  )
}
