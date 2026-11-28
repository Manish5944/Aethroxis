/**
 * Codex-inspired full system detail view for one catalog platform:
 * gradient starter-prompt banner, overview & active toggle, live MCP & API connector
 * rows under Apps, inspectable Agent Skills under Skills, Information metadata table,
 * live Host connection probing, and disclosure footer.
 */

import { useState, type ReactNode } from 'react'
import {
  IconChevronLeftOutlineMedium,
  IconChevronRightOutlineRegular,
  IconSettingsOutlineRegular,
  Switch,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type {
  PlatformConnectionTestResult,
  RedactedPlatformState,
} from '../shared/platform-integrations-types.ts'
import { resolvePlatformSystemSpec } from '../shared/platform-system-specs.ts'
import type { PlatformCredentialRecord } from './platform-credentials-store.ts'
import { isPluginCategory, type PlatformCatalogItem } from './platforms-catalog.ts'
import css from './PluginManagerPage.module.css'

/** Translate callback typed to plugin-manager locale keys. */
export type PlatformTranslate = PropsLocale<'pluginManager'>['t']

/** Props for rendering a Codex-style system detail page for a catalog platform. */
export interface PlatformDetailProps {
  /** Catalog metadata for the selected platform. */
  readonly platform: PlatformCatalogItem
  /** Local browser credential snapshot, if configured. */
  readonly credential: PlatformCredentialRecord | null
  /** Whether the platform integration is enabled for the agent. */
  readonly isEnabled: boolean
  /** Whether the platform is currently installed (defaults to true for installed view). */
  readonly isInstalled?: boolean | undefined
  /** Live Host integration status synced over Typert Remote. */
  readonly liveState?: RedactedPlatformState | undefined
  /** Locale translation helper. */
  readonly t: PlatformTranslate
  /** Return to the main Plugins / catalog list. */
  readonly onBack: () => void
  /** Toggle whether the platform's tools and skills are active. */
  readonly onToggleEnabled: (enabled: boolean) => void
  /** Toggle automatic live MCP bridge startup for this platform. */
  readonly onToggleMcp?: ((enabled: boolean) => void) | undefined
  /** Open the platform credential/configuration dialog. */
  readonly onOpenSettings: () => void
  /** Remove credentials while keeping the plugin entry. */
  readonly onDisconnect?: (() => void) | undefined
  /** Uninstall the platform integration from the Installed list. */
  readonly onUninstall?: (() => void) | undefined
  /** Install and open configuration when viewing an uninstalled platform. */
  readonly onInstall?: (() => void) | undefined
  /** Launch a new agent session referencing this platform and an optional starter prompt. */
  readonly onTryNow: (prompt?: string) => void
  /** Probe the live platform API / MCP endpoint from the Host. */
  readonly onTestConnection?: (() => Promise<PlatformConnectionTestResult>) | undefined
}

function DotsIcon(): ReactNode {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <circle cx="3.5" cy="8" r="1.35" />
      <circle cx="8" cy="8" r="1.35" />
      <circle cx="12.5" cy="8" r="1.35" />
    </svg>
  )
}

function ExternalArrowIcon(): ReactNode {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M6.25 3.75H3.75C3.2 3.75 2.75 4.2 2.75 4.75V12.25C2.75 12.8 3.2 13.25 3.75 13.25H11.25C11.8 13.25 12.25 12.8 12.25 12.25V9.75M9.5 2.75H13.25M13.25 2.75V6.5M13.25 2.75L7.25 8.75"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function TryPlayIcon(): ReactNode {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeWidth="1.4" />
      <path d="M6.6 5.6L10.4 8L6.6 10.4V5.6Z" fill="currentColor" />
    </svg>
  )
}

function RightArrowIcon(): ReactNode {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M3.5 8H12.5M12.5 8L8.75 4.25M12.5 8L8.75 11.75"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function SkillCubeIcon(): ReactNode {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 2.5L20 7.1V16.9L12 21.5L4 16.9V7.1L12 2.5Z" fill="#6366F1" fillOpacity="0.16" />
      <path d="M12 2.5L20 7.1L12 11.7L4 7.1L12 2.5Z" fill="#3B82F6" />
      <path d="M20 7.1V16.9L12 21.5V11.7L20 7.1Z" fill="#8B5CF6" />
      <path d="M4 7.1L12 11.7V21.5L4 16.9V7.1Z" fill="#F59E0B" />
    </svg>
  )
}

function LockKeyIcon(): ReactNode {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M4.5 7V5.25C4.5 3.45 5.95 2 7.75 2C9.55 2 11 3.45 11 5.25V7M3.75 7H11.75C12.3 7 12.75 7.45 12.75 8V12.5C12.75 13.05 12.3 13.5 11.75 13.5H3.75C3.2 13.5 2.75 13.05 2.75 12.5V8C2.75 7.45 3.2 7 3.75 7Z"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function formatTransportTag(transport: string): string {
  switch (transport) {
    case 'streamable-http':
      return 'mcp-http'
    case 'stdio':
      return 'mcp-stdio'
    case 'database-sql':
      return 'sql-api'
    case 'cli':
      return 'cli-api'
    default:
      return 'rest-api'
  }
}

/**
 * Render the Codex-style system detail page for a platform integration, connecting
 * starter prompts, Apps/MCP bridges, inspectable Skills, metadata, and live Host tests.
 * @param props - platform catalog item, credentials, live telemetry, and action handlers.
 * @returns detail page element.
 */
export function PlatformDetail(props: PlatformDetailProps): ReactNode {
  const {
    platform,
    credential,
    isEnabled,
    isInstalled = true,
    liveState,
    t,
    onBack,
    onToggleEnabled,
    onToggleMcp,
    onOpenSettings,
    onDisconnect,
    onUninstall,
    onInstall,
    onTryNow,
    onTestConnection,
  } = props

  const [menuOpen, setMenuOpen] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [expandedSkills, setExpandedSkills] = useState<Readonly<Record<string, boolean>>>({})
  const [testingConn, setTestingConn] = useState(false)
  const [testResult, setTestResult] = useState<PlatformConnectionTestResult | null>(null)

  const spec = resolvePlatformSystemSpec(platform)
  const isConnected = (credential !== null || liveState?.hasCredential === true)
  const crumbLabel = isPluginCategory(platform.category)
    ? t('platformPluginsCrumb')
    : t('platformAppsCrumb')

  const statusText = !isInstalled
    ? t('platformNotInstalledBadge')
    : !isEnabled
      ? t('platformDisabledBadge')
      : isConnected
        ? t('platformConnected')
        : t('installedTitle')

  const statusClass = !isInstalled
    ? css.platformStatusPillIdle
    : !isEnabled
      ? css.platformStatusPillDisabled
      : isConnected
        ? css.platformStatusPillConnected
        : css.platformStatusPillIdle

  const connectedTimestamp = liveState?.connectedAt ?? credential?.connectedAt
  const mcpStatus = liveState?.mcpStatus
  const mcpEnabled = liveState?.mcpEnabled ?? false

  const mcpStatusLabel = mcpStatus === undefined || mcpStatus.phase === 'idle'
    ? t('platformLiveMcpIdle')
    : mcpStatus.phase === 'connecting'
      ? t('platformLiveMcpConnecting')
      : mcpStatus.phase === 'error'
        ? t('platformLiveMcpError', { error: mcpStatus.error ?? 'error' })
        : t('platformLiveMcpActive', { count: mcpStatus.toolCount })

  const handleCopyLink = (): void => {
    setMenuOpen(false)
    const shareText = `${platform.name} (${platform.url})`
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(platform.url).catch(() => undefined)
    } else if (typeof document !== 'undefined') {
      const textarea = document.createElement('textarea')
      textarea.value = shareText
      document.body.appendChild(textarea)
      textarea.select()
      try {
        document.execCommand('copy')
      } catch {
        // Ignore clipboard fallback failures in sandboxed views
      }
      document.body.removeChild(textarea)
    }
    setCopiedLink(true)
    window.setTimeout(() => setCopiedLink(false), 1800)
  }

  const toggleSkillPlaybook = (slug: string): void => {
    setExpandedSkills(prev => ({ ...prev, [slug]: !prev[slug] }))
  }

  const handleTestLive = async (): Promise<void> => {
    if (!onTestConnection || testingConn) return
    setTestingConn(true)
    setTestResult(null)
    try {
      const res = await onTestConnection()
      setTestResult(res)
    } catch (error) {
      setTestResult({
        ok: false,
        summary: error instanceof Error ? error.message : String(error),
      })
    } finally {
      setTestingConn(false)
    }
  }

  return (
    <div className={css.platformDetailShell}>
      {/* Top breadcrumb matching Codex Plugins > Platform */}
      <nav className={css.platformBreadcrumb} aria-label={crumbLabel}>
        <button type="button" className={css.platformBreadcrumbBtn} onClick={onBack}>
          <IconChevronLeftOutlineMedium size={14} />
          <span>{crumbLabel}</span>
        </button>
        <IconChevronRightOutlineRegular size={12} />
        <span className={css.platformBreadcrumbCurrent}>{platform.name}</span>
      </nav>

      {/* Hero Row: Icon, Title + By Developer, Actions (..., Settings, Try now / Install) */}
      <header className={css.platformHeroRow}>
        <div className={css.platformHeroIdentity}>
          <div className={css.platformHeroIconWrap}>
            <img
              src={platform.iconUri}
              alt=""
              className={css.platformHeroIcon}
              loading="lazy"
            />
          </div>
          <div className={css.platformHeroMeta}>
            <div className={css.platformHeroTitleRow}>
              <h1 className={css.platformHeroTitle}>{platform.name}</h1>
              <span className={`${css.platformStatusPill} ${statusClass}`}>{statusText}</span>
              <code className={css.platformIdPill}>{platform.id}</code>
            </div>
            <p className={css.platformHeroSubtitle}>
              {t('platformByDeveloper', { developer: spec.developer })}
              {' \u2022 '}
              {platform.description}
            </p>
          </div>
        </div>

        <div className={css.platformHeroActions}>
          <div className={css.platformActionMenuWrap}>
            <button
              type="button"
              className={css.platformActionMenuBtn}
              aria-label={t('platformOptionsAria', { name: platform.name })}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(open => !open)}
            >
              <DotsIcon />
            </button>
            {menuOpen
              ? (
                <div className={css.platformActionMenu} role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    className={css.platformActionMenuItem}
                    onClick={handleCopyLink}
                  >
                    <span>{copiedLink ? t('platformCopyLinkSuccess') : t('platformCopyLinkAction')}</span>
                  </button>
                  <a
                    role="menuitem"
                    href={spec.api.docsUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className={css.platformActionMenuItem}
                    onClick={() => setMenuOpen(false)}
                  >
                    <span>{t('platformDocsLabel')}</span>
                    <ExternalArrowIcon />
                  </a>
                  {isConnected && onDisconnect
                    ? (
                      <button
                        type="button"
                        role="menuitem"
                        className={css.platformActionMenuDanger}
                        onClick={() => {
                          setMenuOpen(false)
                          onDisconnect()
                        }}
                      >
                        <span>{t('platformDisconnectBtn')}</span>
                      </button>
                    )
                    : null}
                  {isInstalled && onUninstall
                    ? (
                      <button
                        type="button"
                        role="menuitem"
                        className={css.platformActionMenuDanger}
                        onClick={() => {
                          setMenuOpen(false)
                          onUninstall()
                        }}
                      >
                        <span>{t('uninstall')}</span>
                      </button>
                    )
                    : null}
                </div>
              )
              : null}
          </div>

          <button
            type="button"
            className={css.platformSecondaryBtn}
            onClick={onOpenSettings}
          >
            <IconSettingsOutlineRegular size={14} />
            <span>{t('platformSettingsAction')}</span>
          </button>

          {isInstalled
            ? (
              <button
                type="button"
                className={css.platformPrimaryBtn}
                onClick={() => onTryNow()}
              >
                <TryPlayIcon />
                <span>{t('platformTryNowAction')}</span>
              </button>
            )
            : (
              <button
                type="button"
                className={css.platformPrimaryBtn}
                onClick={onInstall ?? onOpenSettings}
              >
                <span>+ {t('platformInstallPluginAction')}</span>
              </button>
            )}
        </div>
      </header>

      {/* Codex-style pastel iridescent Starter Prompts banner */}
      <section className={css.platformStarterBanner}>
        {spec.starterPrompts.map((promptText, index) => {
          const displayPrompt = promptText.startsWith(`${platform.name}: `)
            ? promptText.slice(platform.name.length + 2)
            : promptText
          return (
            <button
              key={index}
              type="button"
              className={css.platformStarterCard}
              aria-label={t('platformStarterPromptAria', { prompt: displayPrompt })}
              onClick={() => onTryNow(displayPrompt)}
            >
              <span className={css.platformStarterCardLead}>
                <img src={platform.iconUri} alt="" className={css.platformStarterCardIcon} />
                <span className={css.platformStarterCardBrand}>{platform.name}</span>
                <span className={css.platformStarterCardText}>{displayPrompt}</span>
              </span>
              <span className={css.platformStarterCardArrow} aria-hidden="true">
                <RightArrowIcon />
              </span>
            </button>
          )
        })}
      </section>

      {/* Rich Overview + Runtime Enablement Bar */}
      <section className={css.platformOverviewBlock}>
        <p className={css.platformOverviewText}>{spec.overview}</p>

        {isInstalled
          ? (
            <div className={css.platformRuntimeCard}>
              <div className={css.platformRuntimeRow}>
                <div className={css.platformRuntimeMeta}>
                  <span className={css.platformRuntimeLabel}>
                    {isEnabled ? t('installedTitle') : t('platformDisabledBadge')}
                  </span>
                  <span className={css.platformRuntimeHint}>
                    {isConnected ? t('platformConnected') : t('platformConfigureCredentials')}
                  </span>
                </div>
                <div className={css.platformRuntimeControls}>
                  {onTestConnection
                    ? (
                      <button
                        type="button"
                        className={css.platformSecondaryBtn}
                        disabled={testingConn}
                        onClick={() => { void handleTestLive() }}
                      >
                        <span>
                          {testingConn ? t('platformTestingConnAction') : t('platformTestConnAction')}
                        </span>
                      </button>
                    )
                    : null}
                  <Switch
                    checked={isEnabled}
                    onChange={onToggleEnabled}
                    label={platform.name}
                  />
                </div>
              </div>

              {testResult !== null
                ? (
                  <div
                    className={`${css.platformTestResultBanner} ${
                      testResult.ok ? css.platformTestResultOk : css.platformTestResultErr
                    }`}
                  >
                    <span>{testResult.summary}</span>
                    {testResult.endpoint
                      ? <code className={css.platformIdPill}>{testResult.endpoint}</code>
                      : null}
                  </div>
                )
                : null}
            </div>
          )
          : null}
      </section>

      {/* Apps & Connectors Section */}
      <section className={css.platformSection}>
        <div className={css.platformSectionHeader}>
          <h2 className={css.platformSectionHeading}>{t('platformAppsHeading')}</h2>
          <span className={css.platformSectionCount}>{spec.apps.length}</span>
        </div>

        <div className={css.platformAppsList}>
          {spec.apps.map(app => (
            <div key={app.id} className={css.platformAppRow}>
              <div className={css.platformAppMain}>
                <div className={css.platformAppIconWrap}>
                  <img src={platform.iconUri} alt="" className={css.platformAppIcon} />
                </div>
                <div className={css.platformAppInfo}>
                  <div className={css.platformAppTitleRow}>
                    <span className={css.platformAppName}>{app.name}</span>
                    <span className={css.platformAppTransportPill}>
                      {formatTransportTag(app.transport)}
                    </span>
                    <code className={css.platformAppEndpoint}>{app.endpointLabel}</code>
                  </div>
                  <p className={css.platformAppDesc}>{app.description}</p>
                </div>
              </div>

              <div className={css.platformAppControls}>
                {app.mcp !== undefined
                  ? (
                    <div className={css.platformMcpControlGroup}>
                      <span className={css.platformMcpStatusText} title={t('platformLiveMcpTitle')}>
                        {mcpStatusLabel}
                      </span>
                      {isInstalled && onToggleMcp
                        ? (
                          <Switch
                            checked={mcpEnabled}
                            disabled={!isEnabled}
                            onChange={onToggleMcp}
                            label={`${app.name} ${t('platformLiveMcpTitle')}`}
                          />
                        )
                        : null}
                    </div>
                  )
                  : app.enterpriseOnly
                    ? (
                      <span className={css.platformLockBadge} title={app.endpointLabel}>
                        <LockKeyIcon />
                      </span>
                    )
                    : null}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Skills Section */}
      <section className={css.platformSection}>
        <div className={css.platformSectionHeader}>
          <h2 className={css.platformSectionHeading}>{t('platformSkillsHeading')}</h2>
          <span className={css.platformSectionCount}>{spec.skills.length}</span>
        </div>

        <div className={css.platformSkillsList}>
          {spec.skills.map((skill) => {
            const isSyncedToAgent = liveState?.registeredSkills.includes(skill.slug) ?? (isInstalled && isEnabled)
            const isExpanded = expandedSkills[skill.slug] === true
            return (
              <div key={skill.slug} className={css.platformSkillCard}>
                <div className={css.platformSkillTopRow}>
                  <div className={css.platformSkillIconWrap}>
                    <SkillCubeIcon />
                  </div>
                  <div className={css.platformSkillContent}>
                    <div className={css.platformSkillTitleRow}>
                      <span className={css.platformSkillTitle}>{skill.title}</span>
                      <code className={css.platformIdPill}>{skill.slug}</code>
                      {isSyncedToAgent
                        ? (
                          <span className={css.platformSyncedBadge}>
                            {t('platformSyncedToAgentBadge')}
                          </span>
                        )
                        : null}
                    </div>
                    <p className={css.platformSkillSummary}>
                      {skill.summary} {skill.triggers}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={css.platformSkillPlaybookBtn}
                    onClick={() => toggleSkillPlaybook(skill.slug)}
                  >
                    {isExpanded ? t('platformSkillHidePlaybook') : t('platformSkillShowPlaybook')}
                  </button>
                </div>

                {isExpanded
                  ? (
                    <pre className={css.platformSkillPre}>{skill.instructions}</pre>
                  )
                  : null}
              </div>
            )
          })}
        </div>
      </section>

      {/* Information Metadata Table */}
      <section className={css.platformSection}>
        <div className={css.platformSectionHeader}>
          <h2 className={css.platformSectionHeading}>{t('platformInfoHeading')}</h2>
        </div>

        <dl className={css.platformInfoGrid}>
          <dt className={css.platformInfoTerm}>{t('platformCapabilitiesLabel')}</dt>
          <dd className={css.platformInfoDef}>{spec.capabilities.join(', ')}</dd>

          <dt className={css.platformInfoTerm}>{t('platformDeveloperLabel')}</dt>
          <dd className={css.platformInfoDef}>{spec.developer}</dd>

          <dt className={css.platformInfoTerm}>{t('platformCategoryLabel')}</dt>
          <dd className={css.platformInfoDef}>{platform.category}</dd>

          <dt className={css.platformInfoTerm}>{t('platformVersionLabel')}</dt>
          <dd className={css.platformInfoDef}>{spec.version}</dd>

          <dt className={css.platformInfoTerm}>{t('platformWebsiteLabel')}</dt>
          <dd className={css.platformInfoDef}>
            <a
              href={platform.url}
              target="_blank"
              rel="noreferrer noopener"
              className={css.platformExternalLink}
              aria-label={`${platform.name} ${t('platformWebsiteLabel')}`}
            >
              <span>{platform.url}</span>
              <ExternalArrowIcon />
            </a>
          </dd>

          <dt className={css.platformInfoTerm}>{t('platformDocsLabel')}</dt>
          <dd className={css.platformInfoDef}>
            <a
              href={spec.api.docsUrl}
              target="_blank"
              rel="noreferrer noopener"
              className={css.platformExternalLink}
            >
              <span>{spec.api.docsUrl}</span>
              <ExternalArrowIcon />
            </a>
          </dd>

          <dt className={css.platformInfoTerm}>{t('platformPrivacyLabel')}</dt>
          <dd className={css.platformInfoDef}>
            <a
              href={spec.api.privacyUrl}
              target="_blank"
              rel="noreferrer noopener"
              className={css.platformExternalLink}
            >
              <ExternalArrowIcon />
            </a>
          </dd>

          <dt className={css.platformInfoTerm}>{t('platformTermsLabel')}</dt>
          <dd className={css.platformInfoDef}>
            <a
              href={spec.api.termsUrl}
              target="_blank"
              rel="noreferrer noopener"
              className={css.platformExternalLink}
            >
              <ExternalArrowIcon />
            </a>
          </dd>

          <dt className={css.platformInfoTerm}>{t('platformStatusLabel')}</dt>
          <dd className={css.platformInfoDef}>{statusText}</dd>

          {connectedTimestamp !== undefined
            ? (
              <>
                <dt className={css.platformInfoTerm}>{t('platformConnectedDateLabel')}</dt>
                <dd className={css.platformInfoDef}>
                  {new Date(connectedTimestamp).toLocaleString()}
                </dd>
              </>
            )
            : null}
        </dl>
      </section>

      <footer className={css.platformLegalFooter}>
        <p>{t('platformLegalNotice', { name: platform.name })}</p>
      </footer>
    </div>
  )
}
