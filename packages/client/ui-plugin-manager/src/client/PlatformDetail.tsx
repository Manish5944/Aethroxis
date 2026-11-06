/**
 * Detailed management page for a connected third-party platform.
 * Mirrors the native PackageDetail layout with crumb navigation, integration status,
 * credential management, component toggles, and official documentation links.
 */

import { type ReactNode } from 'react'
import {
  Button,
  IconChevronDownOutlineRegular,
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
  readonly onToggleEnabled: (enabled: boolean) => void
  /** Callback to launch the credential configuration modal. */
  readonly onReconfigureCredentials: () => void
  /** Callback to disconnect and uninstall the platform. */
  readonly onUninstall: () => void
}

/**
 * Renders the detail management screen for a connected platform.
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
  onReconfigureCredentials,
  onUninstall,
}: PlatformDetailProps): ReactNode {
  const isPlugin = isPluginCategory(platform.category)
  const crumbText = isPlugin ? 'Plugins' : 'Apps'
  const docInfo = resolvePlatformDocInfo(platform)
  const maskedKey = credential?.apiKey
    ? (credential.apiKey.length > 8
      ? `${credential.apiKey.slice(0, 4)}••••••••${credential.apiKey.slice(-4)}`
      : '••••••••')
    : 'Not configured'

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
            <Button
              variant="outline"
              size="sm"
              className={css.danger}
              icon={<IconTrashOutlineRegular size={13} />}
              onClick={onUninstall}
            >
              {t('uninstall')}
            </Button>
            <Switch
              checked={isEnabled}
              label={platform.name}
              onChange={onToggleEnabled}
            />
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
            <h4 className={css.sectionTitle}>{t('partsLabel')}</h4>
            <span className={css.sectionCount}>
              {isEnabled ? '2 active' : 'disabled'}
            </span>
          </div>
          <ul className={css.rows}>
            <li className={css.row}>
              <div className={css.rowHead}>
                <div className={css.rowMain}>
                  <div className={css.titleRow}>
                    <span className={css.rowTitle}>Platform API Integration</span>
                    <span className={css.phase} data-phase={isEnabled ? 'active' : 'dormant'}>
                      {isEnabled ? '• Running' : '• Disabled'}
                    </span>
                  </div>
                  <p className={css.rowName}><code>{platform.id}:api-client</code></p>
                  <p className={css.rowDesc}>{docInfo.primaryHelp}</p>
                </div>
                <div className={css.rowEnd}>
                  <Switch
                    checked={isEnabled}
                    label="API Integration"
                    onChange={onToggleEnabled}
                  />
                </div>
              </div>
            </li>

            <li className={css.row}>
              <div className={css.rowHead}>
                <div className={css.rowMain}>
                  <div className={css.titleRow}>
                    <span className={css.rowTitle}>Credentials &amp; Authentication</span>
                    <span className={css.phase} data-phase={credential ? 'active' : 'dormant'}>
                      {credential ? '• Configured' : '• Missing'}
                    </span>
                  </div>
                  <p className={css.rowName}>
                    <code>{docInfo.primaryLabel}: {maskedKey}</code>
                  </p>
                  {credential?.secondaryKey && (
                    <p className={css.rowDesc}>
                      {docInfo.secondaryLabel ?? 'Endpoint'}: {credential.secondaryKey}
                    </p>
                  )}
                </div>
                <div className={css.rowEnd}>
                  <Button
                    variant="outline"
                    size="sm"
                    icon={<IconSettingsOutlineRegular size={13} />}
                    onClick={onReconfigureCredentials}
                  >
                    {t('platformConfigureCredentials')}
                  </Button>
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
