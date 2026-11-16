/**
 * Background controls component adapted from PenguinHarness.
 * Includes file picking, live background preview, transparency slider,
 * display mode selector, and alignment position selector.
 */
import { useRef, useState, useCallback, type ChangeEvent } from 'react'
import { Tooltip } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import {
  BACKGROUND_FILE_TYPES,
  BACKGROUND_MAX_BYTES,
  BACKGROUND_MODES,
  BACKGROUND_POSITIONS,
  backgroundImageFromFile,
  backgroundStyle,
  applyBackgroundToDom,
  saveBackground,
  type BackgroundSettings,
} from './background-state.ts'
import css from './AppearanceSection.module.css'

export interface BackgroundControlsProps {
  image: string | null
  settings: BackgroundSettings
  setImage: (image: string | null) => void
  setSettings: (settings: BackgroundSettings) => void
  t: PropsLocale<'settings.theme'>['t']
}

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

export function BackgroundControls({
  image,
  settings,
  setImage,
  setSettings,
  t,
}: BackgroundControlsProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleChoose = useCallback(
    async (file: File) => {
      if (!BACKGROUND_FILE_TYPES.includes(file.type) || file.size > BACKGROUND_MAX_BYTES) {
        setError(t('appearance.bgFileError'))
        return
      }
      setBusy(true)
      setError(null)
      try {
        const next = await backgroundImageFromFile(file)
        setImage(next)
        saveBackground(next, settings)
        applyBackgroundToDom(next, settings)
      } catch {
        setError(t('appearance.bgReadError'))
      } finally {
        setBusy(false)
      }
    },
    [setImage, settings, t],
  )

  const handleRemove = useCallback(() => {
    setImage(null)
    saveBackground(null, settings)
    applyBackgroundToDom(null, settings)
    if (inputRef.current) inputRef.current.value = ''
  }, [setImage, settings])

  const handleTransparencyChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const val = Number(e.target.value)
      const next: BackgroundSettings = { ...settings, transparency: val }
      setSettings(next)
      saveBackground(image, next)
      applyBackgroundToDom(image, next)
    },
    [image, settings, setSettings],
  )

  const handleModeChange = useCallback(
    (e: ChangeEvent<HTMLSelectElement>) => {
      const mode = BACKGROUND_MODES.find(m => m === e.target.value)
      if (mode) {
        const next: BackgroundSettings = { ...settings, mode }
        setSettings(next)
        saveBackground(image, next)
        applyBackgroundToDom(image, next)
      }
    },
    [image, settings, setSettings],
  )

  const handlePositionChange = useCallback(
    (e: ChangeEvent<HTMLSelectElement>) => {
      const position = BACKGROUND_POSITIONS.find(p => p === e.target.value)
      if (position) {
        const next: BackgroundSettings = { ...settings, position }
        setSettings(next)
        saveBackground(image, next)
        applyBackgroundToDom(image, next)
      }
    },
    [image, settings, setSettings],
  )

  const getModeLabel = (mode: string): string => {
    switch (mode) {
      case 'cover':
        return t('appearance.bgMode.cover')
      case 'contain':
        return t('appearance.bgMode.contain')
      case 'tile':
        return t('appearance.bgMode.tile')
      case 'original':
        return t('appearance.bgMode.original')
      default:
        return mode
    }
  }

  const getPositionLabel = (pos: string): string => {
    switch (pos) {
      case 'left top':
        return t('appearance.bgPos.left_top')
      case 'center top':
        return t('appearance.bgPos.center_top')
      case 'right top':
        return t('appearance.bgPos.right_top')
      case 'left center':
        return t('appearance.bgPos.left_center')
      case 'center center':
        return t('appearance.bgPos.center_center')
      case 'right center':
        return t('appearance.bgPos.right_center')
      case 'left bottom':
        return t('appearance.bgPos.left_bottom')
      case 'center bottom':
        return t('appearance.bgPos.center_bottom')
      case 'right bottom':
        return t('appearance.bgPos.right_bottom')
      default:
        return pos
    }
  }

  return (
    <>
      <div className={css.row}>
        <div className={css.rowLeft}>
          <span className={css.rowLabel}>{t('appearance.background')}</span>
          <Tooltip label={t('appearance.backgroundInfo')}>
            <span className={css.infoIcon}>
              <InfoIcon />
            </span>
          </Tooltip>
        </div>
        <div className={css.rowRight}>
          <input
            ref={inputRef}
            type="file"
            accept={BACKGROUND_FILE_TYPES.join(',')}
            className={css.hiddenInput}
            aria-label={t('appearance.chooseImage')}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void handleChoose(file)
            }}
          />
          <div className={css.bgActions}>
            <button
              type="button"
              className={css.btnSecondary}
              disabled={busy}
              onClick={() => inputRef.current?.click()}
            >
              {busy
                ? t('appearance.loadingImage')
                : image === null
                  ? t('appearance.chooseImage')
                  : t('appearance.replaceImage')}
            </button>
            {image !== null && (
              <button
                type="button"
                className={css.btnClear}
                disabled={busy}
                onClick={handleRemove}
              >
                {t('appearance.removeImage')}
              </button>
            )}
          </div>
        </div>
      </div>

      {error !== null && (
        <div className={css.alertMessage} role="alert">
          {error}
        </div>
      )}

      {image !== null && (
        <div className={css.bgExpandableContainer}>
          {/* Live Preview Box */}
          <div
            role="img"
            aria-label={t('appearance.bgPreview')}
            className={css.bgPreviewBox}
          >
            <div className={css.bgPreviewInner} style={backgroundStyle(image, settings)} />
          </div>

          {/* Transparency Slider */}
          <div className={css.row}>
            <div className={css.rowLeft}>
              <span className={css.rowLabel}>{t('appearance.bgTransparency')}</span>
            </div>
            <div className={css.rowRight}>
              <div className={css.sliderContainer}>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={settings.transparency}
                  aria-label={t('appearance.bgTransparency')}
                  aria-valuetext={`${settings.transparency}%`}
                  disabled={busy}
                  className={css.rangeInput}
                  onChange={handleTransparencyChange}
                />
                <span className={css.rangeValue}>{settings.transparency}%</span>
              </div>
            </div>
          </div>

          {/* Display Mode Selector */}
          <div className={css.row}>
            <div className={css.rowLeft}>
              <span className={css.rowLabel}>{t('appearance.bgMode')}</span>
            </div>
            <div className={css.rowRight}>
              <select
                aria-label={t('appearance.bgMode')}
                value={settings.mode}
                disabled={busy}
                className={css.select}
                onChange={handleModeChange}
              >
                {BACKGROUND_MODES.map(mode => (
                  <option key={mode} value={mode}>
                    {getModeLabel(mode)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Alignment Position Selector */}
          <div className={css.row}>
            <div className={css.rowLeft}>
              <span className={css.rowLabel}>{t('appearance.bgPosition')}</span>
            </div>
            <div className={css.rowRight}>
              <select
                aria-label={t('appearance.bgPosition')}
                value={settings.position}
                disabled={busy}
                className={css.select}
                onChange={handlePositionChange}
              >
                {BACKGROUND_POSITIONS.map(pos => (
                  <option key={pos} value={pos}>
                    {getPositionLabel(pos)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
