/**
 * Detailed management page for a connected third-party platform.
 * Mirrors the native PackageDetail layout with crumb navigation, integration status,
 * Try now action, Settings action, 3-dots menu with Copy link and Uninstall, and official documentation links.
 */

import { useState, type ReactNode } from 'react'
import {
  IconChevronDownOutlineRegular,
  IconLinkOutlineRegular,
  IconSettingsOutlineRegular,
  IconTrashOutlineRegular,
  Switch,
  Tag,
} from '@deepseek-ai/dsh-client-ui-primitives'
import {
  isPluginCategory,
  type PlatformCatalogItem,
} from './platforms-catalog.ts'
import {
  resolvePlatformDocInfo,
  type PlatformCredentialRecord,
} from './platform-credentials-store.ts'
import type { Translate } from './presentation.ts'
import { IconThreeDots, IconTryChat } from './PluginManagerPage.tsx'
import css from './PluginManagerPage.module.css'

/** Properties for the PlatformDetail component. */
export interface PlatformDetailProps {
  /** The platform item being managed. */
  readonly platform: PlatformCatalogItem
  /** Saved credentials for the platform if configured. */
  readonly credential?: PlatformCredentialRecord | null | undefined
  /** Whether this platform integration is actively enabled. */
  readonly isEnabled: boolean
  /** Localization dictionary translate function. */
  readonly t: Translate
  /** Callback to return to the parent view or settings. */
  readonly onBack: () => void
  /** Callback to toggle enable/disable state. */
  readonly onToggleEnabled?: ((enabled: boolean) => void) | undefined
  /** Callback to launch settings or configuration. */
  readonly onSettings?: (() => void) | undefined
  /** Legacy callback alias. */
  readonly onReconfigureCredentials?: (() => void) | undefined
  /** Callback to disconnect and uninstall the platform. */
  readonly onUninstall: () => void
  /** Callback to launch Try Now chat for this platform. */
  readonly onTryNow?: (() => void) | undefined
  /** Callback for notification toasts. */
  readonly onToast?: ((message: string) => void) | undefined
}

/**
 * Renders the detail management screen for a connected platform without requiring API keys.
 * @param props - Component parameters including platform metadata and action callbacks.
 * @returns React node for the detail page.
 */
export function PlatformDetail({
  platform,
  credential,
  isEnabled,
  t,
  onBack,
  onToggleEnabled,
  onSettings,
  onReconfigureCredentials,
  onUninstall,
  onTryNow,
  onToast,
}: PlatformDetailProps): ReactNode {
  const [openMenu, setOpenMenu] = useState(false)
  const isPlugin = isPluginCategory(platform.category)
  const crumbText = isPlugin ? 'Plugins' : 'Apps'
  const docInfo = resolvePlatformDocInfo(platform)

  const handleCopyLink = (): void => {
    setOpenMenu(false)
    const url = docInfo.docUrl || window.location.href
    try {
      void navigator.clipboard.writeText(url)
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
    onToast?.(t('copied') || 'Link copied to clipboard')
  }

  const handleSettingsClick = (): void => {
    if (typeof onSettings === 'function') {
      onSettings()
    } else if (typeof onReconfigureCredentials === 'function') {
      onReconfigureCredentials()
    }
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
                aria-label={`Options for ${platform.name}`}
                aria-haspopup="menu"
                aria-expanded={openMenu}
                onClick={(e) => {
                  e.stopPropagation()
                  setOpenMenu(prev => !prev)
                }}
              >
                <IconThreeDots size={16} />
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
                    <span>Copy link</span>
                  </button>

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
                    <span>Uninstall</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              className={css.platformSettingsBtn}
              onClick={handleSettingsClick}
            >
              <IconSettingsOutlineRegular size={16} />
              <span>Settings</span>
            </button>

            <button
              type="button"
              className={css.tryNowPillButton}
              onClick={onTryNow}
            >
              <IconTryChat size={15} />
              <span>Try now</span>
            </button>
          </div>
        </div>
      </div>

      <div className={css.detailMain}>
        <div className={css.titleRow}>
          <h3 className={css.detailTitle}>{platform.name}</h3>
          <Tag className={css.statusTag} tone={isEnabled ? 'info' : 'neutral'}>
            {isEnabled ? t('platformConnected') : 'Disabled'}
          </Tag>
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
              {isEnabled ? 'Active' : 'Disabled'}
            </span>
          </div>
          <ul className={css.rows}>
            <li className={css.row}>
              <div className={css.rowHead}>
                <div className={css.rowMain}>
                  <div className={css.titleRow}>
                    <span className={css.rowTitle}>{platform.name} Integration</span>
                    <span className={css.phase} data-phase={isEnabled ? 'active' : 'dormant'}>
                      {isEnabled ? '• Connected' : '• Disabled'}
                    </span>
                  </div>
                  <p className={css.rowName}><code>{platform.id}</code></p>
                  <p className={css.rowDesc}>{docInfo.primaryHelp}</p>
                </div>
                <div className={css.rowEnd}>
                  {onToggleEnabled !== undefined && (
                    <Switch
                      checked={isEnabled}
                      label={platform.name}
                      onChange={onToggleEnabled}
                    />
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
              <dt>Category</dt>
              <dd>{platform.category}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>{isEnabled ? 'Connected & Ready' : 'Disabled'}</dd>
            </div>
            {credential?.connectedAt && (
              <div>
                <dt>Connected</dt>
                <dd>{new Date(credential.connectedAt).toLocaleDateString()}</dd>
              </div>
            )}
            <div>
              <dt>Documentation</dt>
              <dd>
                <a
                  href={docInfo.docUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--dsw-alias-brand-primary, #0066cc)', textDecoration: 'none' }}
                >
                  {docInfo.docLabel} ↗
                </a>
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  )
}
