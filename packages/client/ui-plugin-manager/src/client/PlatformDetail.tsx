/**
 * Detailed management page for a third-party catalog platform.
 * Mirrors the pre-Codex PackageDetail layout with crumb navigation,
 * 3-dots menu (Copy link / Connect or Uninstall), Settings button, Try now pill,
 * Overview enable/disable Switch, and Source facts with official documentation link.
 */

import { useEffect, useState, type ReactNode } from 'react'
import {
  Button,
  IconChevronDownOutlineRegular,
  IconLinkOutlineRegular,
  IconNewChatOutlineRegular,
  IconPlusOutlineMedium,
  IconSettingsOutlineRegular,
  IconTrashOutlineRegular,
  Switch,
  Tag,
} from '@aethroxis/client-ui-primitives'
import {
  isPluginCategory,
  type PlatformCatalogItem,
} from './platforms-catalog.ts'
import type { Translate } from './presentation.ts'
import css from './PluginManagerPage.module.css'

/** Properties for the PlatformDetail component. */
export interface PlatformDetailProps {
  /** The catalog platform item being managed. */
  readonly platform: PlatformCatalogItem
  /** Whether this platform integration is actively enabled. */
  readonly isEnabled: boolean
  /** Whether the platform is currently added to the Installed list. */
  readonly isInstalled?: boolean | undefined
  /** Localization dictionary translate function. */
  readonly t: Translate
  /** Callback to return to the parent directory or settings view. */
  readonly onBack: () => void
  /** Callback to toggle enable/disable state. */
  readonly onToggleEnabled?: ((enabled: boolean) => void) | undefined
  /** Callback to open Settings view for platforms and MCPs. */
  readonly onSettings?: (() => void) | undefined
  /** Callback to add this platform to the Installed list. */
  readonly onInstall?: (() => void) | undefined
  /** Callback to disconnect and uninstall the platform. */
  readonly onUninstall?: (() => void) | undefined
  /** Callback to launch Try now chat session for this platform. */
  readonly onTryNow?: (() => void) | undefined
  /** Callback for notification toasts. */
  readonly onToast?: ((message: string) => void) | undefined
}

function DetailDotsIcon(): ReactNode {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <circle cx="3" cy="8" r="1.5" />
      <circle cx="8" cy="8" r="1.5" />
      <circle cx="13" cy="8" r="1.5" />
    </svg>
  )
}

/**
 * Renders the clean detail management screen for a catalog platform without API key prompts or starter banners.
 * @param props - Platform catalog item metadata, installed/enabled status, and action callbacks.
 * @returns React node for the platform detail page.
 */
export function PlatformDetail({
  platform,
  isEnabled,
  isInstalled = true,
  t,
  onBack,
  onToggleEnabled,
  onSettings,
  onInstall,
  onUninstall,
  onTryNow,
  onToast,
}: PlatformDetailProps): ReactNode {
  const [openMenu, setOpenMenu] = useState(false)
  const isPlugin = isPluginCategory(platform.category)
  const crumbText = isPlugin ? t('platformPluginsCrumb') : t('platformAppsCrumb')

  useEffect(() => {
    if (!openMenu) return
    const close = (): void => { setOpenMenu(false) }
    const timer = setTimeout(() => { window.addEventListener('click', close) }, 0)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('click', close)
    }
  }, [openMenu])

  const handleCopyLink = (): void => {
    setOpenMenu(false)
    const url = platform.url || window.location.href
    try {
      void navigator.clipboard.writeText(url)
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
    onToast?.(t('platformCopyLinkSuccess'))
  }

  return (
    <div className={css.detail} data-plugin-platform-detail={platform.id}>
      <div className={css.detailTop} data-window-drag>
        <button type="button" className={css.crumb} aria-label={t('backToList')} onClick={onBack}>
          <IconChevronDownOutlineRegular className={css.crumbIcon} aria-hidden="true" />
          <span>{crumbText}</span>
        </button>
        <div className={css.detailHead}>
          <span className={css.cardIcon} aria-hidden="true">
            <img
              src={platform.iconUri}
              alt=""
              style={{ width: 36, height: 36, objectFit: 'contain' }}
            />
          </span>
          <div className={css.detailActions}>
            <div className={css.platformDetailMenuAnchor}>
              <button
                type="button"
                className={css.platformDotsBtn}
                aria-label={t('platformOptionsAria', { name: platform.name })}
                aria-haspopup="menu"
                aria-expanded={openMenu}
                onClick={(e) => {
                  e.stopPropagation()
                  setOpenMenu(prev => !prev)
                }}
              >
                <DetailDotsIcon />
              </button>

              {openMenu && (
                <div
                  className={css.platformContextMenu}
                  role="menu"
                  onClick={(e) => { e.stopPropagation() }}
                >
                  <button
                    type="button"
                    className={css.contextMenuItem}
                    role="menuitem"
                    onClick={handleCopyLink}
                  >
                    <IconLinkOutlineRegular size={16} className={css.contextMenuIcon} />
                    <span>{t('platformCopyLinkAction')}</span>
                  </button>

                  {isInstalled && onUninstall !== undefined && (
                    <>
                      <div className={css.contextMenuDivider} />
                      <button
                        type="button"
                        className={`${css.contextMenuItem} ${css.contextMenuItemDanger}`}
                        role="menuitem"
                        onClick={() => {
                          setOpenMenu(false)
                          onUninstall()
                        }}
                      >
                        <IconTrashOutlineRegular size={16} className={css.contextMenuIcon} />
                        <span>{t('platformUninstallAction')}</span>
                      </button>
                    </>
                  )}

                  {!isInstalled && onInstall !== undefined && (
                    <>
                      <div className={css.contextMenuDivider} />
                      <button
                        type="button"
                        className={css.contextMenuItem}
                        role="menuitem"
                        onClick={() => {
                          setOpenMenu(false)
                          onInstall()
                        }}
                      >
                        <IconPlusOutlineMedium size={16} className={css.contextMenuIcon} />
                        <span>{t('platformConnectBtn')}</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              className={css.platformSettingsBtn}
              onClick={onSettings}
            >
              <IconSettingsOutlineRegular size={16} />
              <span>{t('platformSettingsAction')}</span>
            </button>

            <button
              type="button"
              className={css.tryNowPillButton}
              onClick={onTryNow}
            >
              <IconNewChatOutlineRegular size={15} />
              <span>{t('platformTryNowAction')}</span>
            </button>
          </div>
        </div>
      </div>

      <div className={css.detailMain}>
        <div className={css.titleRow}>
          <h3 className={css.detailTitle}>{platform.name}</h3>
          {isInstalled ? (
            <Tag className={css.statusTag} tone={isEnabled ? 'info' : 'neutral'}>
              {isEnabled ? t('platformConnected') : t('platformDisabledBadge')}
            </Tag>
          ) : (
            <Tag className={css.statusTag} tone="neutral">
              {t('platformNotInstalledBadge')}
            </Tag>
          )}
          <Tag className={css.versionTag} tone="neutral">{platform.category}</Tag>
        </div>
        <p className={css.detailName}><code>{platform.id}</code></p>
        <p className={css.detailDesc}>{platform.description}</p>
      </div>

      <div className={css.detailSections}>
        <section className={css.detailSection}>
          <div className={css.sectionHead}>
            <h4 className={css.sectionTitle}>Overview</h4>
            <span className={css.sectionCount}>
              {!isInstalled ? t('platformNotInstalledBadge') : (isEnabled ? 'Active' : t('platformDisabledBadge'))}
            </span>
          </div>
          <ul className={css.rows}>
            <li className={css.row}>
              <div className={css.rowHead}>
                <div className={css.rowMain}>
                  <div className={css.titleRow}>
                    <span className={css.rowTitle}>{platform.name} Integration</span>
                    <span className={css.phase} data-phase={isInstalled && isEnabled ? 'active' : 'dormant'}>
                      {!isInstalled
                        ? `• ${t('platformNotInstalledBadge')}`
                        : (isEnabled ? `• ${t('platformConnected')}` : `• ${t('platformDisabledBadge')}`)}
                    </span>
                  </div>
                  <p className={css.rowName}><code>{platform.id}</code></p>
                  <p className={css.rowDesc}>{platform.description}</p>
                </div>
                <div className={css.rowEnd}>
                  {isInstalled && onToggleEnabled !== undefined && (
                    <Switch
                      checked={isEnabled}
                      label={platform.name}
                      onChange={onToggleEnabled}
                    />
                  )}
                  {!isInstalled && onInstall !== undefined && (
                    <Button
                      variant="outline"
                      size="sm"
                      icon={<IconPlusOutlineMedium size={14} />}
                      onClick={onInstall}
                    >
                      {t('platformConnectBtn')}
                    </Button>
                  )}
                </div>
              </div>
            </li>
          </ul>
        </section>

        <section className={css.detailSection}>
          <h4 className={css.sectionTitle}>{t('sourceTitle')}</h4>
          <dl className={css.facts}>
            <div>
              <dt>Catalog</dt>
              <dd>Public Marketplace</dd>
            </div>
            <div>
              <dt>{t('platformCategoryLabel')}</dt>
              <dd>{platform.category}</dd>
            </div>
            <div>
              <dt>{t('platformStatusLabel')}</dt>
              <dd>
                {!isInstalled
                  ? t('platformNotInstalledBadge')
                  : (isEnabled ? 'Connected & Ready' : t('platformDisabledBadge'))}
              </dd>
            </div>
            <div>
              <dt>{t('platformDocsLabel')}</dt>
              <dd>
                <a
                  href={platform.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--dsw-alias-brand-primary, #0066cc)', textDecoration: 'none' }}
                >
                  {platform.name} ↗
                </a>
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  )
}
