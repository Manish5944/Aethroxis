/**
 * ThemePacksSection component adapted directly from PenguinHarness.
 * Displays all installed and built-in theme packs with 3-dot swatch indicators,
 * version badges, base badges, export actions, and import capabilities.
 */
import { useState, useRef, useCallback, type ChangeEvent } from 'react'
import {
  IconDownloadOutlineRegular,
  IconTrashOutlineRegular,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import {
  getAllThemes,
  saveCustomThemePacks,
  readCustomThemePacks,
  type ThemePackManifest,
} from './theme-manifests.ts'
import css from './AppearanceSection.module.css'

export interface ThemePacksSectionProps {
  dark: boolean
  activeThemeId: string
  onSelectTheme: (id: string) => void
  t: PropsLocale<'settings.theme'>['t']
}

export function ThemePacksSection({
  dark,
  activeThemeId,
  onSelectTheme,
  t,
}: ThemePacksSectionProps) {
  const [customPacks, setCustomPacks] = useState<ThemePackManifest[]>(readCustomThemePacks)
  const [replacingPack, setReplacingPack] = useState<ThemePackManifest | null>(null)
  const [removingPack, setRemovingPack] = useState<ThemePackManifest | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const allThemes = getAllThemes(customPacks)

  const handleExport = useCallback((pack: ThemePackManifest) => {
    try {
      const dataStr =
        'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(pack, null, 2))
      const downloadAnchor = document.createElement('a')
      downloadAnchor.setAttribute('href', dataStr)
      downloadAnchor.setAttribute('download', `${pack.id}-v${pack.version}.json`)
      document.body.appendChild(downloadAnchor)
      downloadAnchor.click()
      downloadAnchor.remove()
    } catch {
      // Export fallback
    }
  }, [])

  const handleImportFile = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0]
      e.target.value = ''
      if (!file) return

      if (file.size > 16 * 1024 * 1024) {
        setFeedback(t('appearance.pack.tooLarge'))
        return
      }

      const reader = new FileReader()
      reader.onload = (event) => {
        try {
          const content = event.target?.result as string
          const parsed = JSON.parse(content) as ThemePackManifest

          if (
            !parsed ||
            typeof parsed !== 'object' ||
            !parsed.id ||
            !parsed.names ||
            !parsed.swatches
          ) {
            setFeedback(t('appearance.pack.invalid'))
            return
          }

          const existingIndex = customPacks.findIndex(p => p.id === parsed.id)
          if (existingIndex >= 0) {
            setReplacingPack(parsed)
            return
          }

          const next = [...customPacks, { ...parsed, builtin: false, loadable: true }]
          setCustomPacks(next)
          saveCustomThemePacks(next)
          setFeedback(t('appearance.pack.imported'))
        } catch {
          setFeedback(t('appearance.pack.invalid'))
        }
      }
      reader.readAsText(file)
    },
    [customPacks, t],
  )

  const confirmReplace = useCallback(() => {
    if (!replacingPack) return
    const next = customPacks.map(p =>
      p.id === replacingPack.id ? { ...replacingPack, builtin: false, loadable: true } : p,
    )
    setCustomPacks(next)
    saveCustomThemePacks(next)
    setReplacingPack(null)
    setFeedback(t('appearance.pack.replaced'))
  }, [customPacks, replacingPack, t])

  const confirmRemove = useCallback(() => {
    if (!removingPack) return
    const next = customPacks.filter(p => p.id !== removingPack.id)
    setCustomPacks(next)
    saveCustomThemePacks(next)
    setRemovingPack(null)
    setFeedback(t('appearance.pack.removed'))
  }, [customPacks, removingPack, t])

  const getBaseLabel = (base: string): string => {
    switch (base) {
      case 'root':
        return t('appearance.pack.baseRoot')
      case 'modern':
        return t('appearance.pack.baseModern')
      case 'foundation':
        return t('appearance.pack.baseFoundation')
      default:
        return base
    }
  }

  return (
    <div className={css.themePacksContainer}>
      <div className={css.themePacksHeader}>
        <div className={css.themePacksTitle}>{t('appearance.themePacks')}</div>
        <div className={css.themePacksDesc}>{t('appearance.themePacksDesc')}</div>
      </div>

      {feedback && (
        <div className={css.alertMessage} role="status">
          {feedback}
        </div>
      )}

      <div className={css.themePacksCard}>
        {allThemes.map((pack) => {
          const swatch = dark ? pack.swatches.dark : pack.swatches.light
          const isBuiltin = pack.builtin === true
          const packName = pack.names.en || pack.names.zh

          const isSelected = activeThemeId === pack.id
          return (
            <div
              key={pack.id}
              className={css.packRow}
              onClick={() => onSelectTheme(pack.id)}
              style={{ cursor: 'pointer' }}
            >
              <div className={css.packRowLeft}>
                {/* 3 Swatch Dots */}
                <div className={css.packThreeDots} aria-hidden="true">
                  <span
                    className={css.packDot}
                    style={{ backgroundColor: swatch.canvas }}
                    title={`Canvas: ${swatch.canvas}`}
                  />
                  <span
                    className={css.packDot}
                    style={{ backgroundColor: swatch.ink }}
                    title={`Ink: ${swatch.ink}`}
                  />
                  <span
                    className={css.packDot}
                    style={{ backgroundColor: swatch.accent }}
                    title={`Accent: ${swatch.accent}`}
                  />
                </div>

                {/* Name */}
                <span className={css.packNameText}>{packName}</span>

                {/* Badges */}
                <span className={css.packBadge}>{`v${pack.version}`}</span>
                <span className={css.packBadge}>{getBaseLabel(pack.base)}</span>
                {isSelected && (
                  <span className={css.packBadgeActive}>{t('appearance.active')}</span>
                )}
              </div>

              <div
                className={css.packRowRight}
                onClick={e => e.stopPropagation()}
              >
                {/* Export Button */}
                <button
                  type="button"
                  className={css.packIconBtn}
                  title={t('appearance.pack.export')}
                  aria-label={`${t('appearance.pack.export')} ${packName}`}
                  onClick={() => handleExport(pack)}
                >
                  <IconDownloadOutlineRegular className={css.btnIcon} />
                </button>

                {/* Remove Button (for custom non-builtin packs) */}
                {!isBuiltin && (
                  <button
                    type="button"
                    className={css.packIconBtnDanger}
                    title={t('appearance.pack.remove')}
                    aria-label={`${t('appearance.pack.remove')} ${packName}`}
                    onClick={() => setRemovingPack(pack)}
                  >
                    <IconTrashOutlineRegular className={css.btnIcon} />
                  </button>
                )}
              </div>
            </div>
          )
        })}

        {/* Import Row */}
        <div className={css.packRow}>
          <div className={css.packRowLeft}>
            <div className={css.importCol}>
              <span className={css.importTitle}>{t('appearance.pack.importTitle')}</span>
              <span className={css.importHint}>{t('appearance.pack.importHint')}</span>
            </div>
          </div>
          <div className={css.packRowRight}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json"
              className={css.hiddenInput}
              aria-label={t('appearance.pack.importPick')}
              onChange={handleImportFile}
            />
            <button
              type="button"
              className={css.btnSecondary}
              onClick={() => fileInputRef.current?.click()}
            >
              {t('appearance.pack.importPick')}
            </button>
          </div>
        </div>
      </div>

      {/* Replace Confirmation Modal */}
      {replacingPack && (
        <div className={css.modalOverlay} role="dialog" aria-modal="true">
          <div className={css.modalBox}>
            <h3 className={css.modalTitle}>{t('appearance.pack.replaceTitle')}</h3>
            <p className={css.modalBody}>{t('appearance.pack.replaceBody')}</p>
            <div className={css.modalActions}>
              <button
                type="button"
                className={css.btnSecondary}
                onClick={() => setReplacingPack(null)}
              >
                {t('appearance.pack.cancel')}
              </button>
              <button type="button" className={css.btnPrimary} onClick={confirmReplace}>
                {t('appearance.pack.replaceConfirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Remove Confirmation Modal */}
      {removingPack && (
        <div className={css.modalOverlay} role="dialog" aria-modal="true">
          <div className={css.modalBox}>
            <h3 className={css.modalTitle}>{t('appearance.pack.removeTitle')}</h3>
            <p className={css.modalBody}>{t('appearance.pack.removeBody')}</p>
            <div className={css.modalActions}>
              <button
                type="button"
                className={css.btnSecondary}
                onClick={() => setRemovingPack(null)}
              >
                {t('appearance.pack.cancel')}
              </button>
              <button type="button" className={css.btnDanger} onClick={confirmRemove}>
                {t('appearance.pack.remove')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
