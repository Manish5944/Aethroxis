/**
 * Global plugin management: grouped cards for official configuration and
 * optional bundles, the Installed group's cards for the profile's bundles,
 * their row switches, the install dialog with its guide and folded pnpm
 * output, the uninstall confirmation, and the toasts an action's outcome
 * becomes. A bundle's page lists the rows it contributes as the Host runs
 * them; a plugin's configuration renders on its own page through the slots
 * the page declares.
 */

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { PluginInstallFailureKind, Registry } from '@deepseek-ai/dsh-api-remotes/client'
import {
  Button, IconCheckCircleFillRegular, IconChevronDownOutlineRegular, IconChevronLeftOutlineMedium,
  IconChevronRightOutlineRegular, IconCloseOutlineMedium,
  IconDownloadOutlineRegular, IconInfoOutlineRegular, IconNewChatOutlineRegular,
  IconPlusOutlineMedium, IconPlusOutlineRegular, IconRefreshOutlineRegular,
  IconSearchOutlineRegular, IconSettingsOutlineRegular, IconTrashOutlineRegular,
  IconWarningOutlineRegular, Input, Menu, MenuItemButton, Modal, pointerModality,
  PluginArtworkDefault, PluginArtworkLoop, PluginArtworkSubagent,
  SegmentedTabs, StateDot, Switch, Tag, TerminalBlock, Toast, Tooltip, useAnchoredPosition, useDismissOnOutsidePointer,
  type IconProps, type StateDotState, type TerminalBlockLabels,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRenderSlots, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots'
import type { createNavigationStore } from './navigation-store.ts'
import { rowConfigKey, type OfficialItem } from './config-ledger.ts'
import { INSTALL_GIT_EXAMPLE, INSTALL_PATH_EXAMPLE, type PluginManagerLocaleKey } from './locales.ts'
import {
  asksMirror, githubRecoveryRegistry, isInstallPending, offeredRegistries, rowKey,
  type InstallInputError, type InstallState, type InstallSubject, type PackageRow, type PackageView,
  type PluginManagerFace, type RegistryChoice,
} from './manager-store.ts'
import {
  managementText,
  noticeText,
  packageText,
  registryText,
  restartText,
  rowText,
  type Translate,
} from './presentation.ts'
import type { PluginPackageRef, PluginRowRef, PluginsSubject } from './slot-contract.ts'
import type { ConfigPageForm } from './slot-contract.ts'
import css from './PluginManagerPage.module.css'
import badgeSkillPreview from './assets/badge-skill-preview.svg'
import badgeSkillPreviewZh from './assets/badge-skill-preview.zh.svg'
import voiceInputPreview from './assets/voice-input-preview.svg'
import voiceInputPreviewZh from './assets/voice-input-preview.zh.svg'
import {
  PLATFORMS_CATALOG,
  PLATFORM_CATEGORIES,
  createPlatformDraft,
  isPluginCategory,
  type PlatformCatalogItem,
} from './platforms-catalog.ts'
import { CustomMcpModal } from './CustomMcpModal.tsx'
import { ConnectPlatformModal } from './ConnectPlatformModal.tsx'
import { PlatformDetail } from './PlatformDetail.tsx'
import type {
  PlatformIntegrationsSnapshot,
  RedactedPlatformState,
  SyncPlatformStateInput,
} from '../shared/platform-integrations-types.ts'
import {
  loadPlatformCredentials,
  removePlatformCredential,
  savePlatformCredential,
  type PlatformCredentialRecord,
} from './platform-credentials-store.ts'
import {
  deleteCustomMcpServer,
  loadCustomMcpServers,
  saveCustomMcpServer,
  toggleCustomMcpServer,
} from './custom-mcp-store.ts'
import type { CustomMcpServerConfig } from './custom-mcp-store.ts'

/** Full component props assembled by the main slot renderer. */
export type PluginManagerPageProps =
  PropsRuntime<'main'>
  & PropsLocale<'pluginManager'>
  & PropsRenderSlots<
    | 'plugins.item' | 'plugins.bundle.config' | 'plugins.row.config' | 'plugins.bundle.activation'
    | 'plugins.add.actions' | 'plugins.tab'
    | 'plugins.detail.actions' | 'plugins.detail.badge' | 'plugins.detail.section'
  >
  & InjectFace<PluginManagerFace & { initialSettingsView?: boolean }>
  & PropsStore<ReturnType<typeof createNavigationStore>>
  & {
    onBrowseDirectory?: () => void
  }


/** The page's slot renderer, narrowed to the configuration slots. */
export type RenderConfig = PluginManagerPageProps['renderSlot']
type ResolveText = PluginManagerFace['resolveText']

type RowPhase = NonNullable<PackageRow['phase']>

/** Model Context Protocol logo icon for the MCP menu item and dialog. */
export function IconMcpOutlineRegular({ size = 16 }: { readonly size?: number }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M13.85 0a4.16 4.16 0 0 0-2.95 1.217L1.456 10.66a.835.835 0 0 0 0 1.18.835.835 0 0 0 1.18 0l9.442-9.442a2.49 2.49 0 0 1 3.541 0a2.49 2.49 0 0 1 0 3.541L8.59 12.97l-.1.1a.835.835 0 0 0 0 1.18.835.835 0 0 0 1.18 0l.1-.098l7.03-7.034a2.49 2.49 0 0 1 3.542 0l.049.05a2.49 2.49 0 0 1 0 3.54l-8.54 8.54a1.96 1.96 0 0 0 0 2.755l1.753 1.753a.835.835 0 0 0 1.18 0a.835.835 0 0 0 0-1.18l-1.753-1.753a.266.266 0 0 1 0-.394l8.54-8.54a4.185 4.185 0 0 0 0-5.9l-.05-.05a4.16 4.16 0 0 0-2.95-1.218c-.2 0-.401.02-.6.048a4.17 4.17 0 0 0-1.17-3.552A4.16 4.16 0 0 0 13.85 0m0 3.333a.84.84 0 0 0-.59.245L6.275 10.56a4.186 4.186 0 0 0 0 5.902a4.186 4.186 0 0 0 5.902 0L19.16 9.48a.835.835 0 0 0 0-1.18.835.835 0 0 0-1.18 0l-6.985 6.984a2.49 2.49 0 0 1-3.54 0a2.49 2.49 0 0 1 0-3.54l6.983-6.985a.835.835 0 0 0 0-1.18.84.84 0 0 0-.59-.245" />
    </svg>
  )
}

/** Three horizontal dots icon for the platform card more options button. */
export function IconThreeDots({ size = 16, className }: { readonly size?: number; readonly className?: string | undefined }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
      <circle cx="3" cy="8" r="1.5" />
      <circle cx="8" cy="8" r="1.5" />
      <circle cx="13" cy="8" r="1.5" />
    </svg>
  )
}

/** New chat / task icon for the "Try now" menu action. */
export function IconTryChat({ size = 16, className }: { readonly size?: number; readonly className?: string | undefined }): ReactNode {
  return <IconNewChatOutlineRegular size={size} className={className} />
}

/** The primary action installs; the adjacent menu offers every add-plugin path. */
function AddPluginMenu({ t, disabled, openInstall, renderSlot, onAddCustomMcp }: {
  readonly t: Translate
  readonly disabled: boolean
  readonly openInstall: () => void
  readonly renderSlot: RenderConfig
  readonly onAddCustomMcp?: () => void
}): ReactNode {
  const [open, setOpen] = useState(false)
  const onDismiss = (): void => { setOpen(false) }
  return (
    <span className={css.addGroup} role="group" aria-label={t('addPlugin')}>
      <Button variant="primary" size="sm" className={css.addPrimary}
        disabled={disabled} onClick={() => { onDismiss(); openInstall() }}>
        {t('addPlugin')}
      </Button>
      <Menu open={open} onClose={onDismiss} align="end" portal autoFocus listClassName={css.addMenu}
        anchor={(
          <Button variant="primary" size="sm" className={css.addMore}
            disabled={disabled} aria-label={t('chooseAddMethod')} aria-haspopup="menu" aria-expanded={open}
            onClick={() => { setOpen(value => !value) }}
            onKeyDown={(event) => {
              if (!open && event.key === 'ArrowDown') { event.preventDefault(); setOpen(true) }
            }}>
            <IconChevronDownOutlineRegular size={12} aria-hidden="true" />
          </Button>
        )}>
        {renderSlot('plugins.add.actions', { onDismiss })}
        <MenuItemButton icon={<IconDownloadOutlineRegular size={17} />} onSelect={() => { onDismiss(); openInstall() }}>
          <span>{t('installExisting')}</span>
        </MenuItemButton>
        <MenuItemButton icon={<IconMcpOutlineRegular size={17} />} onSelect={() => { onDismiss(); onAddCustomMcp?.() }}>
          <span>{t('addCustomMcpServer')}</span>
        </MenuItemButton>
      </Menu>
    </span>
  )
}

/** How long the list marks a package an install just enabled. */
const HIGHLIGHT_MS = 2_400

/** Built-in profile bundles stay out of this page even when the profile declares them as dependencies. */
export const BUILTIN_PROFILE_BUNDLES = new Set([
  '@deepseek-ai/dsh-base',
  '@deepseek-ai/dsh-web-app',
  '@deepseek-ai/dsh-headless',
  '@deepseek-ai/dsh-sdk-app',
  '@deepseek-ai/dsh-acp-app',
  '@deepseek-ai/dsh-sdk-minimal',
])

/** The optional bundles the main list always holds, in this order; new bundles join the main list. */
const EXTENSION_BUNDLES = [
  '@deepseek-ai/dsh-experimental-agent-team-profile',
  '@deepseek-ai/dsh-experimental-voice-input-bundle',
  '@deepseek-ai/dsh-experimental-auto-review',
  '@deepseek-ai/dsh-experimental-inspector-profile',
]
/** The optional bundles the main list holds back until the profile picks them; the More list shows them from the start. */
export const MORE_BUNDLES = [
  '@deepseek-ai/dsh-experimental-tool-worktree',
  '@deepseek-ai/dsh-experimental-cot-translation-bundle',
  '@deepseek-ai/dsh-experimental-terminal-bundle',
  '@deepseek-ai/dsh-experimental-session-search',
  '@deepseek-ai/dsh-experimental-session-titles-bundle',
  '@deepseek-ai/dsh-experimental-badge-skill-bundle',
  '@deepseek-ai/dsh-experimental-ralph-bundle',
  '@deepseek-ai/dsh-subagent-codex',
  '@deepseek-ai/dsh-subagent-claude-code',
]
/**
 * Whether the main list shows an official optional bundle: the always-held ones, and any held-back one the profile enabled.
 * @param pkg - the official bundle as the Host reports it.
 * @returns whether the main list shows it.
 */
export function pinnedToMainList(pkg: PackageView): boolean {
  return !MORE_BUNDLES.includes(pkg.name) || pkg.enabled
}

/**
 * Where an optional bundle sits on both lists: the always-held ones in their order, then the bundles neither list
 * ranks, then the held-back ones in theirs, so Codex and Claude Code stay last on the More list.
 * @param name - the bundle's package name.
 * @returns the rank; bundles of equal rank keep the order the Host reported.
 */
function optionalBundleRank(name: string): number {
  const alwaysHeld = EXTENSION_BUNDLES.indexOf(name)
  if (alwaysHeld >= 0) return alwaysHeld
  const heldBack = MORE_BUNDLES.indexOf(name)
  return heldBack < 0 ? EXTENSION_BUNDLES.length : EXTENSION_BUNDLES.length + 1 + heldBack
}

/**
 * Order the official optional bundles as both lists show them, so a bundle the profile picks from the More list
 * keeps its place among the neighbours the main list already holds.
 * @param packages - the official bundles the Host offers.
 * @returns the bundles in display order.
 */
export function orderOptionalBundles(packages: readonly PackageView[]): PackageView[] {
  return [...packages].sort((a, b) => optionalBundleRank(a.name) - optionalBundleRank(b.name))
}

/** Feature previews of official bundles, shown on their detail pages and selected by UI language. */
const BUNDLE_PREVIEWS = new Map<string, Readonly<Record<'en' | 'zh', string>>>([
  ['@deepseek-ai/dsh-experimental-badge-skill-bundle', { en: badgeSkillPreview, zh: badgeSkillPreviewZh }],
  ['@deepseek-ai/dsh-experimental-voice-input-bundle', { en: voiceInputPreview, zh: voiceInputPreviewZh }],
])

/** How long a toast holds: long enough to read a failure that names what broke. */
function toastHoldMs(text: string): number {
  return Math.min(8_000, Math.max(3_000, text.length * 80))
}

const PHASE_KEYS = {
  pending: 'rowPhasePending',
  loading: 'rowPhaseLoading',
  active: 'rowPhaseActive',
  failed: 'rowPhaseFailed',
  unloading: 'rowPhaseUnloading',
} satisfies Record<RowPhase, PluginManagerLocaleKey>

/** Status dot naming a root-fiber phase; loading and unloading are live transitions. */
const PHASE_STATES = {
  pending: 'idle',
  loading: 'ongoing',
  active: 'done',
  failed: 'error',
  unloading: 'ongoing',
} satisfies Record<RowPhase, StateDotState>

/** The count line over a pack's components: the total, then only the states that occur. */
function partsSummary(rows: readonly PackageRow[], t: Translate): string {
  const failed = rows.filter(row => row.phase === 'failed').length
  const off = rows.filter(row => !row.enabled).length
  const running = rows.filter(row => row.enabled && row.phase === 'active').length
  return [
    t('partsCountTotal', { count: String(rows.length) }),
    ...running > 0 ? [t('partsCountRunning', { count: String(running) })] : [],
    ...off > 0 ? [t('partsCountOff', { count: String(off) })] : [],
    ...failed > 0 ? [t('partsCountFailed', { count: String(failed) })] : [],
  ].join(' · ')
}

/** Switching for a pack's rows: which rows have a write in flight, and the write. */
interface RowToggles {
  readonly busy: (row: PackageRow) => boolean
  readonly onSetEnabled: (row: PackageRow, enabled: boolean) => void
}

/** Configuration for a pack's rows: which rows registered a page of their own, and opening it. */
export interface RowConfigure {
  readonly has: (row: PackageRow) => boolean
  readonly open: (row: PackageRow) => void
}

/** Rows beyond this count get a filter box above the list. */
const ROW_FILTER_THRESHOLD = 10

import {
  ToolArtworkShell,
  ToolArtworkSubagent,
  ToolArtworkSearch,
  ToolArtworkVoice,
  ToolArtworkSessionSearch,
  ToolArtworkWorktree,
  ToolArtworkPersistentTerminal,
  ToolArtworkAgentTeam,
} from './ToolArtworks.tsx'

/** The size the 36-viewBox plugin artwork renders at inside a card's 48px frame. */
const CARD_ARTWORK_SIZE = 36

/** The size the artwork renders at inside a row's 40px frame. */
const ROW_ARTWORK_SIZE = 30

/** The artwork of the official plugins that registered their configuration, by registration id. */
const ITEM_ARTWORK = new Map<string, (props: IconProps) => ReactNode>([
  ['shell', ToolArtworkShell],
  ['agent-loop', PluginArtworkLoop],
  ['subagent', ToolArtworkSubagent],
  ['web-search', ToolArtworkSearch],
])

/** Custom vector artwork for official bundles. */
export const PACKAGE_ARTWORK: Record<string, (props: IconProps) => ReactNode> = {
  '@deepseek-ai/dsh-experimental-voice-input-bundle': ToolArtworkVoice,
  '@deepseek-ai/dsh-experimental-session-search': ToolArtworkSessionSearch,
  '@deepseek-ai/dsh-experimental-tool-worktree': ToolArtworkWorktree,
  '@deepseek-ai/dsh-experimental-terminal-bundle': ToolArtworkPersistentTerminal,
  '@deepseek-ai/dsh-experimental-agent-team-profile': ToolArtworkAgentTeam,
}

/** An official plugin's card and page artwork; plugins without their own get the default. */
export function itemArtwork(id: string, size = CARD_ARTWORK_SIZE): ReactNode {
  const Artwork = ITEM_ARTWORK.get(id) ?? PluginArtworkDefault
  return <Artwork size={size} />
}

/** Built-in platform items to ensure the platform icon strip always has full representation. */
export const BUILTIN_PLATFORMS: readonly OfficialItem[] = [
  { id: 'shell', label: 'Shell' },
  { id: 'agent-loop', label: 'Agent loop' },
  { id: 'subagent', label: 'Subagents' },
  { id: 'web-search', label: 'Web search' },
]


/** Manifest images remain isolated from the page DOM; a failed decode keeps the position's default artwork. */
function PackageArtwork({ pkgName, src, row = false, size = row ? ROW_ARTWORK_SIZE : CARD_ARTWORK_SIZE }: {
  readonly pkgName?: string | undefined
  readonly src: string | undefined
  readonly row?: boolean
  readonly size?: number
}): ReactNode {
  if (pkgName && PACKAGE_ARTWORK[pkgName]) {
    const CustomArt = PACKAGE_ARTWORK[pkgName]
    return <CustomArt size={size} />
  }
  const [failedSource, setFailedSource] = useState<string>()
  const Fallback = row ? PluginArtworkSubagent : PluginArtworkDefault
  return src === undefined || src === failedSource
    ? <Fallback size={size} />
    : <img className={css.packageImage} src={src} width={size} height={size} alt="" onError={() => { setFailedSource(src) }} />
}

/** A bundle's feature preview; a failed decode is reported in place without blocking management. */
function PackagePreview({ src, title, t }: { readonly src: string; readonly title: string; readonly t: Translate }): ReactNode {
  const [failedSource, setFailedSource] = useState<string>()
  return src === failedSource
    ? <p className={css.reason} role="status">{t('previewUnavailable')}</p>
    : <img className={css.packagePreview} src={src} alt={t('previewAlt', { name: title })} onError={() => { setFailedSource(src) }} />
}

/** A row's switch: locked, saying why, when the Host refuses to address the row through the profile patch. */
function RowSwitch({ row, title, t, busy, onChange }: {
  readonly row: PackageRow
  readonly title: string
  readonly t: Translate
  readonly busy: boolean
  readonly onChange: (enabled: boolean) => void
}): ReactNode {
  const locked = row.readOnlyReason !== undefined || row.entryId === undefined
  return (
    <Switch
      checked={row.enabled}
      label={t('partToggle', { name: title })}
      disabled={busy || locked}
      {...row.readOnlyReason === undefined ? {} : { title: managementText({ code: row.readOnlyReason }, t) }}
      onChange={onChange}
    />
  )
}

/** What a row's state line says: off, or the phase its fiber is in. */
function rowStateText(row: PackageRow, t: Translate): string {
  if (!row.enabled) return t('partOff')
  return row.phase === null ? t('rowStateIdle') : t(PHASE_KEYS[row.phase])
}

/** The dot beside a row: its fiber phase, or idle. */
function rowDotState(row: PackageRow): StateDotState {
  if (!row.enabled || row.phase === null) return 'idle'
  return PHASE_STATES[row.phase]
}

/** A Host metadata diagnostic does not change the package's management permissions. */
function MetadataError({ error, t }: { readonly error: string | undefined; readonly t: Translate }): ReactNode {
  return error === undefined ? null : <p className={css.reason} role="status" data-package-meta-error>{t('metadataError', { error })}</p>
}

/**
 * A pack's rows as a list in the order the pack declares them: a state dot,
 * the row id, one line saying its state, a configure control for a row that
 * registered a page, and, when the pack is on, a switch. A pack like base
 * carries close to a hundred rows, so a long list gets a filter.
 */
function RowsSection({ rows, t, resolveText, toggle, configure }: {
  readonly rows: readonly PackageRow[]
  readonly t: Translate
  readonly resolveText: ResolveText
  readonly toggle?: RowToggles | undefined
  readonly configure?: RowConfigure | undefined
}): ReactNode {
  const [filter, setFilter] = useState('')
  const query = filter.trim().toLowerCase()
  const localized = rows.map(row => ({ row, ...rowText(row, resolveText) }))
  const shown = query === '' ? localized : localized.filter(({ row, title, description }) =>
    [title, description, row.rowId, row.moduleName].some(value => value?.toLowerCase().includes(query)))
  return (
    <section className={css.detailSection} data-plugin-rows>
      <div className={css.sectionHead}>
        <h4 className={css.sectionTitle}>{t('partsLabel')}</h4>
        {rows.length === 0 ? null : <span className={css.sectionCount}>{partsSummary(rows, t)}</span>}
      </div>
      {rows.length === 0 ? <p className={css.status}>{t('partsEmpty')}</p> : null}
      {rows.length > ROW_FILTER_THRESHOLD
        ? (
          <Input
            type="search"
            className={css.partsFilter as string}
            placeholder={t('partsFilter')}
            aria-label={t('partsFilter')}
            value={filter}
            onChange={(event) => { setFilter(event.target.value) }}
          />
        )
        : null}
      {rows.length > 0 && shown.length === 0 ? <p className={css.status}>{t('partsFilterEmpty')}</p> : null}
      {shown.length === 0
        ? null
        : (
          <ul className={css.rows}>
            {shown.map(({ row, title, description }) => (
              <li
                key={row.rowId}
                className={css.row}
                data-plugin-row={row.entryId ?? row.rowId}
                {...row.phase === 'failed' ? { 'data-state': 'failed' } : row.enabled ? {} : { 'data-state': 'off' }}
              >
                <div className={css.rowLine}>
                  <span className={css.rowIcon} aria-hidden="true"><PackageArtwork key={row.meta?.icon} src={row.meta?.icon} row /></span>
                  <div className={css.rowMain}>
                    {configure?.has(row) === true
                      ? (
                        <button type="button" className={css.rowOpen} aria-label={t('configureRow', { name: title })} onClick={() => { configure.open(row) }}>
                          <span className={css.rowId}>{title}</span>
                          <IconChevronRightOutlineRegular className={css.rowOpenIcon} aria-hidden="true" />
                        </button>
                      )
                      : <span className={css.rowId}>{title}</span>}
                    {description === undefined ? null : <span className={css.rowModule}>{description}</span>}
                    {title === row.rowId ? null : <code className={css.rowModule}>{row.rowId}</code>}
                    {title === row.moduleName ? null : <code className={css.rowModule}>{row.moduleName}</code>}
                  </div>
                  <span className={css.rowState}>
                    <StateDot state={rowDotState(row)} />
                    {rowStateText(row, t)}
                  </span>
                  {toggle === undefined
                    ? null
                    : <RowSwitch
                      row={row} title={title} t={t} busy={toggle.busy(row)}
                      onChange={(enabled) => { toggle.onSetEnabled(row, enabled) }}
                    />}
                </div>
                <MetadataError error={row.meta?.error} t={t} />
              </li>
            ))}
          </ul>
        )}
    </section>
  )
}

/** Declared install source and versions; unavailable files retain their recorded dependency spec. */
function SourceSection({ pkg, t }: { readonly pkg: PackageView; readonly t: Translate }): ReactNode {
  if (pkg.source === undefined && !pkg.installed && pkg.availability === 'installation' && !pkg.optional) return null
  return (
    <section className={css.detailSection} data-plugin-source>
      <h4 className={css.sectionTitle}>{t('sourceTitle')}</h4>
      <dl className={css.facts}>
        <div>
          <dt>{t('sourceSpec')}</dt>
          <dd>{pkg.source !== undefined ? <code>{pkg.source}</code> : pkg.availability === 'missing'
            ? t(pkg.installed ? 'statusMissingFiles' : 'sourceNotInstalled') : t('sourceBuiltIn')}</dd>
        </div>
        {pkg.version === undefined
          ? null
          : (
            <div>
              <dt>{t('sourceVersion')}</dt>
              <dd>{pkg.version}</dd>
            </div>
          )}
        {pkg.installTarget === undefined ? null : (
          <>
            <div>
              <dt>{t('sourceTargetSpec')}</dt>
              <dd><code>{pkg.installTarget.spec}</code></dd>
            </div>
            <div>
              <dt>{t('sourceTargetVersion')}</dt>
              <dd>{pkg.installTarget.version}</dd>
            </div>
          </>
        )}
      </dl>
    </section>
  )
}

/**
 * A bundle's enable switch on its card and its page: locked, saying why, for
 * one the Host protects; off and locked for one it cannot read.
 */
export function EnableSwitch({ pkg, title, t, busy, onSetEnabled }: {
  readonly pkg: PackageView
  readonly title: string
  readonly t: Translate
  readonly busy: boolean
  readonly onSetEnabled: (enabled: boolean) => void
}): ReactNode {
  return (
    <Switch
      checked={pkg.enabled}
      label={t('enableToggle', { name: title })}
      disabled={busy || pkg.readOnlyReason !== undefined || (!pkg.enabled && pkg.error !== undefined && !(pkg.availability === 'missing' && pkg.installTarget !== undefined))}
      {...pkg.readOnlyReason === undefined ? {} : { title: managementText({ code: pkg.readOnlyReason }, t) }}
      onChange={onSetEnabled}
    />
  )
}

/** The status one card carries: running, off, or a problem the Host reported. */
function packageStatus(pkg: PackageView): 'running' | 'disabled' | 'problem' {
  if (pkg.error !== undefined) return 'problem'
  return pkg.enabled ? 'running' : 'disabled'
}

/** The head every card shares: the artwork, the name that opens the page beside its tags, its one-liner, and what sits at the end. */
function CardHead({ title, t, onOpen, icon, tags, description, end }: {
  readonly title: string
  readonly t: Translate
  readonly onOpen: () => void
  readonly icon: ReactNode
  readonly tags?: ReactNode
  readonly description: ReactNode
  readonly end?: ReactNode
}): ReactNode {
  const descriptionId = useId()
  return (
    <div className={css.cardHead}>
      <span className={css.cardIcon} aria-hidden="true">{icon}</span>
      <div className={css.cardMain}>
        <div className={css.titleRow}>
          <button type="button" className={`${css.cardTitle} ${css.cardOpen}`} aria-label={t('openDetail', { name: title })} aria-describedby={description === undefined ? undefined : descriptionId} onClick={onOpen}>{title}</button>
          {tags}
        </div>
        {description === undefined ? null : <span className={css.cardDesc} id={descriptionId}>{description}</span>}
      </div>
      {end === undefined ? null : <div className={css.cardEnd}>{end}</div>}
    </div>
  )
}


/** The top every page shares: the crumb that leads back, then the icon with the page's actions at its right. */
function DetailTop({ crumbLabel, crumbText, onBack, icon, actions }: {
  readonly crumbLabel: string
  readonly crumbText: string
  readonly onBack: () => void
  readonly icon: ReactNode
  readonly actions?: ReactNode
}): ReactNode {
  return (
    <div className={css.detailTop} data-window-drag>
      <button type="button" className={css.crumb} aria-label={crumbLabel} onClick={onBack}>
        <IconChevronDownOutlineRegular className={css.crumbIcon} aria-hidden="true" />
        <span>{crumbText}</span>
      </button>
      <div className={css.detailHead}>
        <span className={css.cardIcon} aria-hidden="true">{icon}</span>
        {actions}
      </div>
    </div>
  )
}

function updateAvailable(pkg: PackageView): boolean {
  const target = pkg.installTarget
  // An update removes the installed package first, so a package that cannot be removed offers none.
  if (!pkg.installed || !pkg.removable || pkg.availability === 'installation' || target === undefined) return false
  return pkg.version !== target.version
    || ((target.spec.startsWith('link:') || pkg.source?.startsWith('link:') === true) && pkg.source !== target.spec)
}

/** One package as a card that opens its page: its name, its one-liner, its tags, and its bundle switch. */
export function PackageCard({ pkg, t, resolveText, busy, highlighted, onOpen, onSetEnabled }: {
  readonly pkg: PackageView
  readonly t: Translate
  readonly resolveText: ResolveText
  readonly busy: boolean
  readonly highlighted: boolean
  readonly onOpen: () => void
  readonly onSetEnabled: (enabled: boolean) => void
}): ReactNode {
  const { title, description, beta } = packageText(pkg, resolveText)
  const status = packageStatus(pkg)
  return (
    <li
      className={`${css.card} ${css.cardLink}`}
      data-plugin-package={pkg.name}
      data-plugin-status={status}
      {...highlighted ? { 'data-plugin-highlight': '' } : {}}
    >
      <CardHead
        title={title}
        t={t}
        onOpen={onOpen}
        icon={<PackageArtwork pkgName={pkg.name} key={pkg.meta?.icon} src={pkg.meta?.icon} />}
        tags={(
          <>
            {beta ? <Tag className={css.statusTag} tone="info">{t('statusBeta')}</Tag> : null}
            {status === 'problem' ? <Tag className={css.statusTag} tone="danger">{t('statusProblem')}</Tag> : null}
            {pkg.availability === 'missing' ? <Tag className={css.statusTag}>{t(pkg.installed ? 'statusMissingFiles' : 'statusNotInstalled')}</Tag> : null}
            {updateAvailable(pkg) ? <Tag className={css.statusTag} tone="info">{t('statusUpdateAvailable')}</Tag> : null}
          </>
        )}
        description={description}
        end={<EnableSwitch pkg={pkg} title={title} t={t} busy={busy} onSetEnabled={onSetEnabled} />}
      />
      <MetadataError error={pkg.meta?.error} t={t} />
    </li>
  )
}

/** A built-in platform or basic item card. */
export function ItemCard({
  item, t, onOpen, renderSlot, enabled, onSetEnabled,
}: {
  readonly item: OfficialItem
  readonly t: Translate
  readonly onOpen: () => void
  readonly renderSlot: RenderConfig
  readonly enabled?: boolean | undefined
  readonly onSetEnabled?: ((enabled: boolean) => void) | undefined
}): ReactNode {
  return (
    <li className={`${css.card} ${css.cardLink}`} data-plugin-item={item.id}>
      <CardHead
        title={item.label}
        t={t}
        onOpen={onOpen}
        icon={itemArtwork(item.id)}
        description={renderSlot('plugins.item', { view: 'summary' }, { only: item.id })}
        end={onSetEnabled !== undefined ? (
          <Switch
            checked={enabled ?? true}
            label={item.label}
            onChange={onSetEnabled}
          />
        ) : undefined}
      />
    </li>
  )
}

/** First-read placeholders share the core configuration group's card and text-line layout. */
export function ListSkeleton({ label }: { readonly label: string }): ReactNode {
  return (
    <section className={css.group} role="status" aria-label={label} data-plugin-loading>
      <div className={css.groupHead} aria-hidden="true">
        <span className={`${css.groupTitle} ${css.skeletonText} ${css.skeletonHeading}`}>
          <span className={`${css.skeletonFill} ${css.skeletonBar}`} />
        </span>
      </div>
      <ul className={css.cards} aria-hidden="true">
        {[0, 1, 2, 3].map(index => (
          <li key={index} className={css.card}>
            <div className={css.cardHead}>
              <span className={`${css.cardIcon} ${css.skeletonFill} ${css.skeletonIcon}`} />
              <div className={css.cardMain}>
                <div className={css.titleRow}>
                  <span className={`${css.cardTitle} ${css.skeletonText} ${css.skeletonTitle}`}>
                    <span className={`${css.skeletonFill} ${css.skeletonBar}`} />
                  </span>
                </div>
                <span className={`${css.cardDesc} ${css.skeletonText} ${css.skeletonDescription}`}>
                  <span className={`${css.skeletonFill} ${css.skeletonBar}`} />
                </span>
              </div>
              <div className={`${css.cardEnd} ${css.skeletonActions}`} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** One row as the detail slots see it. */
function rowRef(row: PackageRow): PluginRowRef {
  return { rowId: row.rowId, moduleName: row.moduleName, enabled: row.enabled }
}

/** One bundle as the detail slots see it. */
function packageRef(pkg: PackageView): PluginPackageRef {
  return {
    name: pkg.name,
    ...pkg.version === undefined ? {} : { version: pkg.version },
    installed: pkg.installed,
    availability: pkg.availability,
    official: pkg.official,
    enabled: pkg.enabled,
    rows: pkg.rows.map(rowRef),
  }
}

/**
 * An official plugin's page: the crumb back to the cards, its icon with the
 * contributed actions, its title with the contributed badges over its
 * one-liner, the form the entry renders, and the contributed sections.
 */
export function ItemDetail({ item, t, onBack, renderSlot, form, crumbText }: {
  readonly item: OfficialItem
  readonly t: Translate
  readonly onBack: () => void
  readonly renderSlot: RenderConfig
  readonly form: ConfigPageForm | undefined
  readonly crumbText?: string | undefined
}): ReactNode {
  const subject: PluginsSubject = { kind: 'item', id: item.id }
  return (
    <div className={css.detail} data-plugin-item-detail={item.id}>
      <DetailTop
        crumbLabel={t('backToList')}
        crumbText={crumbText ?? t('crumbRoot')}
        onBack={onBack}
        icon={itemArtwork(item.id)}
        actions={<div className={css.detailActions}>{renderSlot('plugins.detail.actions', { subject })}</div>}
      />
      <div className={css.detailMain}>
        <div className={css.titleRow}>
          <h3 className={css.detailTitle}>{item.label}</h3>
          {renderSlot('plugins.detail.badge', { subject })}
        </div>
        <p className={css.detailDesc}>{renderSlot('plugins.item', { view: 'summary' }, { only: item.id })}</p>
      </div>
      <div className={css.detailSections}>
        <section className={css.detailSection} data-plugin-config>
          {renderSlot('plugins.item', { view: 'page', form }, { only: item.id })}
        </section>
        {renderSlot('plugins.detail.section', { subject })}
      </div>
    </div>
  )
}

/**
 * A row's configuration page keeps its technical identity beside local package
 * text and the form supplied by its configuration entry.
 */
export function RowDetail({ pkg, row, t, resolveText, onBack, renderSlot, form }: {
  readonly pkg: PackageView
  readonly row: PackageRow
  readonly t: Translate
  readonly resolveText: ResolveText
  readonly onBack: () => void
  readonly renderSlot: RenderConfig
  readonly form: ConfigPageForm | undefined
}): ReactNode {
  const { title } = packageText(pkg, resolveText)
  const { title: rowTitle, description } = rowText(row, resolveText)
  const key = rowConfigKey(pkg.name, row.rowId)
  const subject: PluginsSubject = { kind: 'row', pkg: packageRef(pkg), row: rowRef(row) }
  return (
    <div className={css.detail} data-plugin-row-detail={key}>
      <DetailTop
        crumbLabel={t('backToPackage', { name: title })}
        crumbText={title}
        onBack={onBack}
        icon={<PackageArtwork pkgName={pkg.name} key={row.meta?.icon} src={row.meta?.icon} row size={CARD_ARTWORK_SIZE} />}
        actions={<div className={css.detailActions}>{renderSlot('plugins.detail.actions', { subject })}</div>}
      />
      <div className={css.detailMain}>
        <div className={css.titleRow}>
          <h3 className={css.detailTitle}>{rowTitle}</h3>
          {renderSlot('plugins.detail.badge', { subject })}
        </div>
        {rowTitle === row.rowId ? null : <p className={css.detailName}><code>{row.rowId}</code></p>}
        <p className={css.detailName}><code>{row.moduleName}</code></p>
        <p className={css.detailDesc}>{description ?? renderSlot('plugins.row.config', { view: 'summary' }, { entryKey: key })}</p>
      </div>
      <MetadataError error={row.meta?.error} t={t} />
      <div className={css.detailSections} data-plugin-config>
        {renderSlot('plugins.row.config', { view: 'page', form }, { entryKey: key })}
        {renderSlot('plugins.detail.section', { subject })}
      </div>
    </div>
  )
}

/**
 * One package's page: the crumb back to the list; its icon with its switch
 * and, for a package the profile installed or a selection the Host can remove, uninstall; its title beside its
 * version tag, its beta tag, and its problem tag; the package name the title
 * stands for; its one-liner; the Host's problem when it reports one; the
 * configuration the bundle registered for itself; its rows with their switches
 * and configure controls; and where it comes from.
 */
export function PackageDetail({
  pkg, t, resolveText, busy, rowBusy, configured, configure, renderSlot, inMore,
  onBack, onSetEnabled, onUninstall, onUpdate, onSetRowEnabled, crumbText,
}: {
  readonly pkg: PackageView
  readonly t: Translate
  readonly resolveText: ResolveText
  readonly busy: boolean
  /** Whether a row has a write in flight. */
  readonly rowBusy: (row: PackageRow) => boolean
  /** Whether the bundle registered a configuration of its own. */
  readonly configured: boolean
  readonly configure: RowConfigure
  readonly renderSlot: RenderConfig
  readonly inMore: boolean
  readonly onBack: () => void
  readonly onSetEnabled: (enabled: boolean) => void
  readonly onUninstall: () => void
  readonly onUpdate: () => void
  readonly onSetRowEnabled: (row: PackageRow, enabled: boolean) => void
  readonly crumbText?: string | undefined
}): ReactNode {
  const { title, description, beta } = packageText(pkg, resolveText)
  const status = packageStatus(pkg)
  const previews = BUNDLE_PREVIEWS.get(pkg.name)
  const preview = previews === undefined ? undefined : resolveText(previews)
  const subject: PluginsSubject = { kind: 'bundle', pkg: packageRef(pkg) }
  return (
    <div className={css.detail} data-plugin-detail={pkg.name}>
      <DetailTop
        crumbLabel={inMore ? t('backToPackage', { name: t('moreTitle') }) : t('backToList')}
        crumbText={inMore ? t('moreTitle') : (crumbText ?? t('crumbRoot'))}
        onBack={onBack}
        icon={<PackageArtwork pkgName={pkg.name} key={pkg.meta?.icon} src={pkg.meta?.icon} />}
        actions={(
          <div className={css.detailActions}>
            {renderSlot('plugins.detail.actions', { subject })}
            {updateAvailable(pkg) ? (
              <Button variant="outline" size="sm" icon={<IconRefreshOutlineRegular size={13} />}
                disabled={busy} aria-label={t('updateLabel', { name: title })} onClick={onUpdate}>
                {t('update')}
              </Button>
            ) : null}
            {pkg.installed || pkg.removable
              ? (
                <Button
                  variant="outline"
                  size="sm"
                  className={css.danger}
                  icon={<IconTrashOutlineRegular size={13} />}
                  aria-label={t('uninstallLabel', { name: title })}
                  disabled={busy || !pkg.removable || pkg.readOnlyReason !== undefined}
                  onClick={onUninstall}
                >
                  {t('uninstall')}
                </Button>
              )
              : null}
            <EnableSwitch pkg={pkg} title={title} t={t} busy={busy} onSetEnabled={onSetEnabled} />
          </div>
        )}
      />
      <div className={css.detailMain}>
        <div className={css.titleRow}>
          <h3 className={css.detailTitle}>{title}</h3>
          {pkg.version === undefined ? null : <Tag className={css.versionTag} tone="neutral">{t('versionTag', { version: pkg.version })}</Tag>}
          {beta ? <Tag className={css.statusTag} tone="info">{t('statusBeta')}</Tag> : null}
          {status === 'problem' ? <Tag className={css.statusTag} tone="danger">{t('statusProblem')}</Tag> : null}
          {pkg.availability === 'missing' ? <Tag className={css.statusTag}>{t(pkg.installed ? 'statusMissingFiles' : 'statusNotInstalled')}</Tag> : null}
          {updateAvailable(pkg) ? <Tag className={css.statusTag} tone="info">{t('statusUpdateAvailable')}</Tag> : null}
          {renderSlot('plugins.detail.badge', { subject })}
        </div>
        <p className={css.detailName}><code data-plugin-name>{pkg.name}</code></p>
        {description === undefined ? null : <p className={css.detailDesc}>{description}</p>}
      </div>
      <MetadataError error={pkg.meta?.error} t={t} />
      {pkg.error === undefined ? null : <p className={css.reason} role="status">{t('reasonLabel')}: {managementText(pkg.error, t)}</p>}
      {pkg.readOnlyReason === undefined ? null : <p className={css.reason} role="status">{managementText({ code: pkg.readOnlyReason }, t)}</p>}
      {preview === undefined ? null : <PackagePreview src={preview} title={title} t={t} />}
      <div className={css.detailSections}>
        {configured
          ? (
            <section className={css.detailSection} data-plugin-config>
              {renderSlot('plugins.bundle.config', { view: 'page' }, { entryKey: pkg.name })}
            </section>
          )
          : null}
        {pkg.availability === 'missing' ? null : (<RowsSection
          rows={pkg.rows}
          t={t}
          resolveText={resolveText}
          toggle={pkg.enabled ? { busy: row => busy || rowBusy(row), onSetEnabled: onSetRowEnabled } : undefined}
          configure={configure}
        />)}
        <SourceSection pkg={pkg} t={t} />
        {renderSlot('plugins.detail.section', { subject })}
      </div>
    </div>
  )
}

/** Output lines an install run's terminal shows before its middle folds: the first and last six of a long pnpm log. */
const INSTALL_TERMINAL_LINES = 12

/** The install terminal's display copy, from the tab's dictionary. */
function terminalLabels(t: Translate): TerminalBlockLabels {
  return {
    commandLine: line => t('terminalCommandLine', { n: String(line) }),
    /* v8 ignore next -- the Host reports a killed pnpm as a null exit code, never a signal name; the label interface needs one */
    signal: signal => t('terminalSignal', { signal }),
    exitCode: code => t('terminalExitCode', { code: String(code) }),
    noExitCode: t('terminalNoExitCode'),
    running: t('terminalRunning'),
    failed: t('terminalFailed'),
    done: t('terminalDone'),
    copy: t('terminalCopy'),
    copied: t('terminalCopied'),
    noOutput: t('terminalNoOutput'),
    collapseAria: t('terminalCollapseAria'),
    collapse: t('terminalCollapse'),
    expandAria: hidden => t('terminalExpandAria', { n: String(hidden) }),
    expand: hidden => t('terminalExpand', { n: String(hidden) }),
  }
}

/** The sentence under the field for a spec the check refused. */
const INPUT_PROBLEM_KEYS = {
  'invalid-spec': 'installProblemInvalid',
  'already-installed': 'installProblemInstalled',
  'shipped': 'installProblemShipped',
  'not-found': 'installProblemNotFound',
  'not-a-package': 'installProblemNotPackage',
  'not-a-bundle': 'installProblemNotBundle',
  'network': 'installProblemNetwork',
  'unknown': 'installProblemUnknown',
} satisfies Record<InstallInputError['problem'], PluginManagerLocaleKey>

/** One row of the install guide: a spec form's title, its example, and where the person finds it. */
interface GuideExample {
  readonly key: string
  readonly titleKey: PluginManagerLocaleKey
  readonly exampleKey: PluginManagerLocaleKey
  readonly hintKey: PluginManagerLocaleKey
}

/** The spec form the install guide shows, with an example the person can drop into the field. */
const GUIDE_EXAMPLES = [
  { key: 'id', titleKey: 'installGuideIdTitle', exampleKey: 'installGuideIdExample', hintKey: 'installGuideIdHint' },
] as const satisfies readonly GuideExample[]

/** The one-line reading of a classified pnpm failure. */
const FAILURE_KIND_KEYS = {
  'pnpm-missing': 'installFailurePnpmMissing',
  'timeout': 'installFailureTimeout',
  'not-found': 'installFailureNotFound',
  'no-matching-version': 'installFailureNoMatchingVersion',
  'network': 'installFailureNetwork',
  'disk-full': 'installFailureDiskFull',
  'permission': 'installFailurePermission',
  'build-blocked': 'installFailureBuildBlocked',
  'integrity': 'installFailureIntegrity',
  'unknown': 'installFailureGeneric',
} satisfies Record<PluginInstallFailureKind, PluginManagerLocaleKey>

/** The navigation value of the page's own tab; contributed tabs use their registration ids. */
const INSTALLED_TAB = 'installed'

/** The heading of each screen past the spec. */
const SCREEN_TITLE_KEYS = {
  starting: 'installStarting',
  running: 'installingTitle',
  cancelling: 'installCancelling',
  applying: 'installApplying',
  unconfirmed: 'installUnconfirmedTitle',
  unknown: 'installUnknownTitle',
  done: 'installedTitle',
  failed: 'installFailedTitle',
} satisfies Record<Exclude<InstallState['phase'], 'idle' | 'checking'>, PluginManagerLocaleKey>

/** What the spec's kind reads as when the package carries no description of its own. */
const SUBJECT_KIND_KEYS = {
  registry: undefined,
  path: 'installSubjectPath',
  git: 'installSubjectGit',
  tarball: 'installSubjectTarball',
} satisfies Record<InstallSubject['kind'], PluginManagerLocaleKey | undefined>

/** A check no registry answered names every registry asked; any other refusal reads by its problem. */
function inputProblemSentence(problem: InstallInputError, t: Translate, resolved: string | null): string {
  const asked = problem.registries ?? []
  return problem.problem === 'network' && asked.length > 1
    ? t('installProblemNetworkAll', { registries: registryList(asked, t, resolved) })
    : t(INPUT_PROBLEM_KEYS[problem.problem], { reason: problem.reason })
}

/** The registries asked, by name, in the dictionary's list form. */
function registryList(registries: readonly Registry[], t: Translate, resolved: string | null): string {
  return registries.map(registry => registryText(registry, t, resolved).name).join(t('registryListSeparator'))
}

/** An option's name with its host in tertiary text, unless the host is the name. */
function registryOption(registry: Registry, t: Translate, resolved: string | null): ReactNode {
  const { name, host } = registryText(registry, t, resolved)
  return name === host ? name : <>{name}{' '}<span className={css.registryHint}>{host}</span></>
}

/**
 * The failed screen's one line: a pnpm failure by its kind, a refusal by its
 * code, any other failure in the Host's words; the run's output stays behind the details.
 * A run the Host laid at the spec's own host says so; one it laid at a registry
 * names every registry asked when there were several.
 */
function failureText(failure: InstallState['failure'], t: Translate, install?: Pick<InstallState, 'attempts' | 'subject' | 'registries'>): string {
  if (failure === null) return t('installFailureGeneric')
  // A compatibility refusal is the package's own answer, whatever pnpm's exit classified the run as.
  if (failure.code === 'incompatible-version') {
    const incompatible = failure.incompatible === undefined ? {} : { incompatible: failure.incompatible }
    return managementText({ code: failure.code, installing: true, ...incompatible }, t)
  }
  // Blocked scripts the Host could not name leave the person to allow them in the profile's pnpm settings by hand.
  if (failure.kind === 'build-blocked' && !failure.pendingBuilds?.length) return t('installFailureBuildBlockedManual')
  const host = install?.subject?.host
  if (failure.failedAt === 'spec-host' && host !== undefined) return t('installFailureNetworkHost', { host })
  const asked = install?.attempts?.registries ?? []
  if (failure.failedAt === 'registry' && (failure.kind === 'network' || failure.kind === 'timeout') && asked.length > 1) {
    return t('installFailureNetworkAll', { registries: registryList(asked, t, install?.registries?.resolved ?? null) })
  }
  if (failure.kind !== undefined) return t(FAILURE_KIND_KEYS[failure.kind])
  if (failure.code !== undefined) return managementText({ code: failure.code, diagnostic: failure.reason }, t)
  return failure.reason === '' ? t('installFailureGeneric') : failure.reason
}

interface SubjectLines {
  readonly spec: string
  readonly title: string
  readonly description?: string | undefined
  readonly version?: string | undefined
  /** A confirmed version is named by its tab, so the spec follows as reference text. */
  readonly showSpec: boolean
}

/** The package an install is about: its name, one-liner, version, and, when `showSpec` is set, its spec. */
function SubjectBlock({ lines, t }: { readonly lines: SubjectLines; readonly t: Translate }): ReactNode {
  return (
    <div className={css.subject} data-install-subject={lines.spec}>
      <p className={css.subjectName}>{lines.title}</p>
      {lines.description === undefined ? null : <p className={css.subjectDesc}>{lines.description}</p>}
      {lines.version === undefined ? null : <p className={css.subjectMeta}>{t('installVersion', { version: lines.version })}</p>}
      {lines.showSpec ? <p className={css.subjectSpec}>{lines.spec}</p> : null}
    </div>
  )
}

/** The checked package as the Host read it before installing; a confirmed version keeps its tab's name and version. */
function SubjectCard({ subject, confirmed, t }: {
  readonly subject: InstallSubject
  readonly confirmed: InstallState['confirmed']
  readonly t: Translate
}): ReactNode {
  const kindKey = SUBJECT_KIND_KEYS[subject.kind]
  return (
    <SubjectBlock t={t} lines={{
      spec: subject.spec,
      title: confirmed?.title ?? subject.name ?? subject.spec,
      description: subject.description ?? (kindKey === undefined ? undefined : t(kindKey)),
      version: subject.version ?? confirmed?.version,
      showSpec: confirmed !== undefined,
    }} />
  )
}

/** Track one install field's composition, including Safari's 10ms post-composition Enter window. */
function useInstallComposition(active: boolean) {
  const composition = useRef({ active: false, until: 0 })
  useEffect(() => { composition.current = { active: false, until: 0 } }, [active])
  return {
    onCompositionStart: () => { composition.current.active = true },
    onCompositionEnd: () => { composition.current = { active: false, until: Date.now() + 10 } },
    onBlur: () => { composition.current = { active: false, until: 0 } },
    isComposing: (event: KeyboardEvent) => event.isComposing || Reflect.get(event, 'keyCode') === 229
      || composition.current.active || Date.now() < composition.current.until,
  }
}

/**
 * The install dialog: the spec and its check, then the installing, installed,
 * and failed screens over the same subject card. A failed run that left
 * install scripts undecided shows them for approval in place of plain retry.
 */
function InstallDialog({
  install, t, onClose, onEditSpec, onRun, onCancel, onReconcile, onToggleDetails, onEnableNow, onApproveBuilds,
  onToggleRegistry, onChooseRegistry, onChangeRegistry, onUseGithubMirror,
}: {
  readonly install: InstallState
  readonly t: Translate
  readonly onClose: () => void
  readonly onEditSpec: (text: string) => void
  readonly onRun: () => void
  readonly onCancel: () => void
  readonly onReconcile: () => void
  readonly onToggleDetails: () => void
  readonly onEnableNow: () => void
  readonly onApproveBuilds: () => void
  readonly onToggleRegistry: () => void
  readonly onChooseRegistry: (choice: RegistryChoice) => void
  /** From the failed screen: back to the spec with the registry options unfolded. */
  readonly onChangeRegistry: () => void
  readonly onUseGithubMirror: () => void
}): ReactNode {
  const errorId = useId()
  const templateHintId = useId()
  const guideId = useId()
  const approvalId = useId()
  const registryId = useId()
  const registryErrorId = useId()
  const [guideOpen, setGuideOpen] = useState(false)
  const [customRegistryDraft, setCustomRegistryDraft] = useState('')
  const { phase } = install
  // The registry options float over the dialog from their toggle, so unfolding them never adds to its height;
  // the store folds them when a run starts, so they show at the spec only.
  const registryToggleRef = useRef<HTMLButtonElement | null>(null)
  const registryPanelRef = useRef<HTMLFieldSetElement | null>(null)
  const registryCustomRef = useRef<HTMLInputElement | null>(null)
  const registryShown = install.registryOpen && phase === 'idle'
  const specComposition = useInstallComposition(install.open && phase === 'idle')
  const registryComposition = useInstallComposition(install.open && registryShown)
  const registryPosition = useAnchoredPosition({
    open: registryShown, anchorRef: registryToggleRef, panelRef: registryPanelRef, align: 'end', gap: 6, margin: 12,
  })
  const registryReady = registryShown && registryPosition !== null
  useEffect(() => {
    if (registryReady && install.registryError) registryCustomRef.current?.focus()
  }, [registryReady, install.registryError])
  // The hook only ever asks to close.
  useDismissOnOutsidePointer(registryToggleRef, registryShown, onToggleRegistry, registryPanelRef)
  useEffect(() => {
    if (!registryShown) return
    // Escape folds the options and goes no further: the dialog under them listens for the same key.
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      onToggleRegistry()
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => { document.removeEventListener('keydown', onKeyDown, true) }
  }, [registryShown, onToggleRegistry])
  if (githubRecoveryRegistry(install) !== undefined) {
    const anotherWay = asksMirror(install)
    return (
      <Modal
        open={install.open}
        onClose={onClose}
        title={t(install.failure?.kind === 'timeout' ? 'installGithubTimeoutTitle' : 'installGithubFailedTitle')}
        closeLabel={t('close')}
        description={t('installGithubFailedDescription')}
        footer={(
          <>
            <Button variant="outline" onClick={onClose}>{t('cancel')}</Button>
            <Button
              variant="primary"
              autoFocus
              onClick={() => {
                // The mirror is already asked, so the form opens with the package-name guide.
                if (anotherWay) setGuideOpen(true)
                onUseGithubMirror()
              }}
            >
              {t(anotherWay ? 'installTryAnotherWay' : 'installUseGithubMirror')}
            </Button>
          </>
        )}
      />
    )
  }
  if ((phase === 'idle' || phase === 'checking') && install.confirmed !== undefined) {
    // A confirmed spec has no form to return to: the dialog names the plugin and version above the spec, with its
    // check, a refusal with a retry, or, after a cancelled run, Install.
    const checking = phase === 'checking'
    const problem = install.inputError
    return (
      <Modal
        open={install.open}
        onClose={onClose}
        title={t(problem === null ? 'installConfirmedTitle' : 'installConfirmedRefused')}
        closeLabel={t('close')}
        className={css.installDialog as string}
        footer={checking ? undefined : (
          <>
            <Button variant="outline" onClick={onClose}>{t('close')}</Button>
            <Button variant="primary" autoFocus onClick={onRun}>{t(problem === null ? 'installRun' : 'retry')}</Button>
          </>
        )}
      >
        <div className={css.installBody} data-install-phase={phase}>
          <SubjectBlock t={t} lines={{ spec: install.spec, ...install.confirmed, showSpec: true }} />
          {checking
            ? <p className={`${css.status} ${css.statusWithDot}`} role="status"><StateDot state="ongoing" />{t('installChecking')}</p>
            : problem === null
              ? null
              : (
                <p className={css.inputError} role="alert">{inputProblemSentence(problem, t, install.registries?.resolved ?? null)}</p>
              )}
        </div>
      </Modal>
    )
  }
  if (phase === 'idle' || phase === 'checking') {
    const checking = phase === 'checking'
    const empty = install.spec.trim() === ''
    const choice = install.registry
    const resolved = install.registries?.resolved ?? null
    const chosenTitle = choice.kind === 'custom' ? t('registryCustom') : registryText(choice.registry, t, resolved).name
    const inputSentence = install.inputError === null ? null : inputProblemSentence(install.inputError, t, resolved)
    const templateHint = install.spec === INSTALL_GIT_EXAMPLE
      ? t('installGitTemplateHint')
      : install.spec === INSTALL_PATH_EXAMPLE ? t('installPathTemplateHint') : null
    return (
      <Modal
        open={install.open}
        onClose={onClose}
        title={t('installTitle')}
        closeLabel={t('close')}
        {...install.mirrorRecovery ? {} : { description: t('installDescription') }}
        className={css.installDialog as string}
        contentClassName={css.installContent as string}
        footer={(
          <div className={css.installFooter}>
            <p className={css.installSafety} role="note">
              <IconWarningOutlineRegular size={14} aria-hidden="true" />
              <span className={css.installSafetyText}>
                <span>{t('installGuideSafety')}</span>
                <span>{t('installUpgradeNotice')}</span>
              </span>
            </p>
            <Button variant="primary" className={css.wide} disabled={checking || empty} aria-busy={checking} onClick={onRun}>
              {checking ? <StateDot state="ongoing" /> : null}
              {t(checking ? 'installChecking' : 'installRun')}
            </Button>
          </div>
        )}
      >
        <div className={css.installBody}>
          <div className={css.installField}>
            <input
              type="text"
              autoFocus={install.mirrorRecovery === true}
              data-modal-autofocus
              value={install.spec}
              placeholder={t('installSpecPlaceholder')}
              disabled={checking}
              aria-label={t(install.mirrorRecovery ? 'installPackageLabel' : 'installSpecLabel')}
              aria-invalid={install.inputError !== null}
              aria-describedby={inputSentence !== null ? errorId : templateHint !== null ? templateHintId : undefined}
              onChange={(event) => { onEditSpec(event.currentTarget.value) }}
              onCompositionStart={specComposition.onCompositionStart}
              onCompositionEnd={specComposition.onCompositionEnd}
              onBlur={specComposition.onBlur}
              onKeyDown={(event) => {
                if (specComposition.isComposing(event.nativeEvent)) return
                if (event.key === 'Enter' && !empty && !checking) onRun()
              }}
            />
          </div>
          {inputSentence === null
            ? null
            : <p id={errorId} className={css.inputError} role="alert">{inputSentence}</p>}
          {inputSentence === null && templateHint !== null
            ? <p id={templateHintId} className={css.templateHint} role="status">{templateHint}</p>
            : null}
          <div className={css.optionsRow}>
            <button
              type="button"
              className={css.guideToggle}
              aria-expanded={guideOpen}
              aria-controls={guideId}
              onClick={() => { setGuideOpen(open => !open) }}
            >
              <IconChevronDownOutlineRegular className={css.guideChevron} aria-hidden="true" />
              <span>{t(guideOpen ? 'installGuideHide' : 'installGuideToggle')}</span>
            </button>
            <button
              ref={registryToggleRef}
              type="button"
              className={css.registryToggle}
              aria-expanded={install.registryOpen}
              aria-controls={registryId}
              aria-haspopup="dialog"
              disabled={checking}
              onClick={onToggleRegistry}
            >
              <span>{t('registryToggle')}</span>
              {' '}
              <span className={css.registryChosen}>{chosenTitle}</span>
              <IconChevronDownOutlineRegular className={css.guideChevron} aria-hidden="true" />
            </button>
          </div>
          {guideOpen
            ? (
              <div id={guideId} className={css.guide} data-install-guide>
                <ol className={css.guideList}>
                  {GUIDE_EXAMPLES.map(({ key, titleKey, exampleKey, hintKey }) => (
                    <li key={key} className={css.guideItem}>
                      <div className={css.guideMain}>
                        <span className={css.guideTitle}>{t(titleKey)}</span>
                        <span className={css.guideHint}>{t(hintKey)}</span>
                        <span className={css.guideExample}>
                          <span className={css.guideExampleLabel}>{t('installGuideExampleLabel')}</span>
                          <code>{t(exampleKey)}</code>
                        </span>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label={t('installGuideFillAria', { example: t(exampleKey) })}
                        disabled={checking}
                        onClick={() => { onEditSpec(t(exampleKey)) }}
                      >
                        {t('installGuideFill')}
                      </Button>
                    </li>
                  ))}
                </ol>
              </div>
            )
            : null}
          {registryShown
            ? createPortal(
              <fieldset
                ref={registryPanelRef}
                id={registryId}
                className={css.registry}
                style={registryPosition ?? { visibility: 'hidden', left: 0, top: 0 }}
                data-install-registry
                aria-label={t('registryLegend')}
                onKeyDown={(event) => {
                  if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey || event.nativeEvent.isComposing) return
                  event.preventDefault()
                  event.stopPropagation()
                  const radio = event.currentTarget.querySelector<HTMLInputElement>('input[type="radio"]:checked')
                  const field = registryCustomRef.current
                  if (event.shiftKey && event.target === field) radio?.focus()
                  else if (!event.shiftKey && event.target !== field) field?.focus()
                  else {
                    onToggleRegistry()
                    registryToggleRef.current?.focus()
                  }
                }}
              >
                {offeredRegistries(install.registries).map((registry) => {
                  const checked = choice.kind === 'offered' && choice.registry === registry
                  return (
                    <label key={registry ?? ''} className={css.registryOption} data-checked={checked}>
                      <input type="radio" name={registryId} checked={checked} onChange={() => {
                        if (choice.kind === 'custom') setCustomRegistryDraft(choice.url)
                        onChooseRegistry({ kind: 'offered', registry })
                      }} />
                      <span className={css.registryTitle}>{registryOption(registry, t, resolved)}</span>
                    </label>
                  )
                })}
                <div className={css.registryOption} data-checked={choice.kind === 'custom'}
                  onClick={(event) => {
                    // Keep label activation from moving focus back to the radio.
                    if (!(event.target instanceof HTMLInputElement)) event.preventDefault()
                    registryCustomRef.current?.focus()
                  }}>
                  <label className={css.registryCustomPick}>
                    <input
                      type="radio"
                      name={registryId}
                      checked={choice.kind === 'custom'}
                      onChange={() => {
                        onChooseRegistry({ kind: 'custom', url: customRegistryDraft })
                        registryCustomRef.current?.focus()
                      }}
                    />
                    <span className={css.registryTitle}><span>{t('registryCustom')}</span></span>
                  </label>
                  <input
                    ref={registryCustomRef}
                    type="text"
                    className={css.registryCustomField}
                    aria-label={t('registryCustom')}
                    placeholder={t('registryCustomPlaceholder')}
                    value={choice.kind === 'custom' ? choice.url : customRegistryDraft}
                    aria-invalid={install.registryError}
                    aria-describedby={install.registryError ? registryErrorId : undefined}
                    onFocus={() => {
                      if (pointerModality() && choice.kind !== 'custom') onChooseRegistry({ kind: 'custom', url: customRegistryDraft })
                    }}
                    onChange={(event) => { onChooseRegistry({ kind: 'custom', url: event.currentTarget.value }) }}
                    onCompositionStart={registryComposition.onCompositionStart}
                    onCompositionEnd={registryComposition.onCompositionEnd}
                    onBlur={registryComposition.onBlur}
                    onKeyDown={(event) => {
                      if (registryComposition.isComposing(event.nativeEvent)) return
                      if (event.key === 'Enter' && !empty) onRun()
                    }}
                  />
                  {install.registryError
                    ? <p id={registryErrorId} className={css.inputError} role="alert">{t('registryCustomInvalid')}</p>
                    : null}
                  <span className={css.registryHint}>{t('registryCustomHint')}</span>
                </div>
              </fieldset>,
              document.body,
            )
            : null}
        </div>
      </Modal>
    )
  }
  const heading = t(SCREEN_TITLE_KEYS[phase])
  const pending = isInstallPending(phase)
  const cancellable = phase === 'starting' || phase === 'running' || phase === 'unconfirmed'
  const stoppable = cancellable || phase === 'failed' || phase === 'unknown'
  const failure = install.failure
  const uncertainty = failure?.uncertainty
  const uncertaintyText = failure?.uncertainty === undefined ? null : t(({
    result: 'installResultUnconfirmed',
    cancellation: phase === 'applying' ? 'installApplyingCancellationError' : 'installCancelUnconfirmed',
    acceptance: 'installAwaitingAcceptance',
  } as const)[failure.uncertainty], { reason: failure.reason })
  const pendingBuilds = phase === 'failed' ? install.failure?.pendingBuilds ?? [] : []
  const approvable = pendingBuilds.length > 0
  const firstRun = install.runs[0]
  // The registries the Host asked, once there is more than one: the attempt under way while it runs, a badge on each run.
  const asked = install.attempts !== null && install.attempts.registries.length > 1 ? install.attempts : null
  const current = asked === null ? undefined : asked.registries.at(-1)
  const previous = asked === null ? undefined : asked.registries.at(-2)
  const resolved = install.registries?.resolved ?? null
  const attemptLine = pending && asked !== null && current !== undefined && previous !== undefined
    ? t('installAttempt', {
      previous: registryText(previous, t, resolved).name, registry: registryText(current, t, resolved).name,
      index: String(asked.registries.length), total: String(asked.total),
    })
    : null
  // Another registry is worth offering only for a failure the Host laid at the one it asked.
  const changeable = phase === 'failed' && !approvable && install.failure?.failedAt === 'registry' && install.confirmed === undefined
  const subject = install.subject
  return (
    <Modal open={install.open} onClose={onClose} title={heading} headless className={css.installDialog as string}>
      <div className={css.wizard} data-install-phase={phase}>
        <div className={css.wizardHead}>
          {phase === 'done' || (install.confirmed !== undefined && !pending)
            ? <span />
            : (
              <button type="button" className={css.wizardBack} aria-label={t(install.confirmed !== undefined ? 'cancel' : pending ? 'installCancelAndEdit' : 'installEditAria')}
                disabled={!stoppable} onClick={onCancel}>
                <IconChevronLeftOutlineMedium aria-hidden="true" />
                <span>{t(install.confirmed !== undefined ? 'cancel' : pending ? 'installCancelAndEdit' : 'installEdit')}</span>
              </button>
            )}
          <button
            type="button"
            className={css.wizardClose}
            aria-label={t(cancellable ? 'installCloseCancels' : 'close')}
            onClick={onClose}
          >
            <IconCloseOutlineMedium size={14} />
          </button>
        </div>
        <div className={css.wizardScroll}>
          <div className={css.wizardHero}>
            <span className={css.wizardIcon} data-state={pending ? 'ongoing' : phase === 'done' ? 'done' : 'error'} aria-hidden="true">
              {pending
                ? <StateDot state="ongoing" size={28} />
                : phase === 'done'
                  ? <IconCheckCircleFillRegular size={28} />
                  : <IconWarningOutlineRegular size={28} />}
            </span>
            <h2 className={css.wizardTitle} role={phase === 'failed' ? 'alert' : 'status'}>{heading}</h2>
            {phase === 'failed' ? <p className={css.wizardSub}>{failureText(install.failure, t, install)}</p> : null}
            {attemptLine === null ? null : <p className={css.wizardSub}>{attemptLine}</p>}
            {uncertaintyText === null ? null : <p className={css.wizardSub} role="alert">{uncertaintyText}</p>}
            {phase === 'unknown' ? <p className={css.wizardSub}>{t('installUnknownDescription')}</p> : null}
          </div>
          {subject === null
            ? null
            : <SubjectCard subject={phase === 'done' && install.installedVersion !== null ? { ...subject, version: install.installedVersion } : subject} confirmed={install.confirmed} t={t} />}
          {approvable
            ? (
              <section className={css.approval} role="group" aria-labelledby={approvalId} data-install-approval>
                <h3 id={approvalId} className={css.approvalTitle}>{t('installApprovalTitle')}</h3>
                <p className={css.approvalText}>{t('installApprovalDescription')}</p>
                <ul className={css.approvalList}>
                  {pendingBuilds.map(name => <li key={name}><code>{name}</code></li>)}
                </ul>
                <p className={css.approvalText}>{t('installApprovalConsequence')}</p>
                <p className={css.approvalCaution}>{t('installApprovalCaution')}</p>
                <Button variant="primary" className={css.wide} onClick={onApproveBuilds}>{t('installApproveAndRetry')}</Button>
              </section>
            )
            : null}
          {phase === 'done' && install.installed === null
            ? <p className={css.result} role="status">{t('installDoneNothing')}</p>
            : null}
          {phase === 'done' && install.restartRequired
            ? <p className={css.resultWarn} role="status">{restartText('installDoneRestart', install.restartReason, t)}</p>
            : null}
          {phase === 'done' && subject?.kind === 'registry' && subject.name !== undefined && subject.version !== undefined
            && install.installedVersion !== null && install.installedVersion !== subject.version
            // A fallback registry can serve another release than the one inspected, so only a single-registry run is explained.
            && (install.attempts?.registries.length ?? 1) === 1
            ? (
              <p className={css.resultWarn} role="status">
                {t('installDoneOtherVersion', {
                  installed: install.installedVersion, version: subject.version, exact: `${subject.name}@${subject.version}`,
                })}
              </p>
            )
            : null}
          {phase === 'done' && install.approvedBuilds.length > 0
            ? <p className={css.result} role="status">{t('installDoneApproved', { names: install.approvedBuilds.join(', ') })}</p>
            : null}
          <div className={css.wizardFoot}>
            <button type="button" className={css.detailsToggle} aria-expanded={install.detailsOpen} onClick={onToggleDetails}>
              <span>{t(install.detailsOpen ? 'installDetailsHide' : 'installDetailsShow')}</span>
              <IconChevronDownOutlineRegular className={css.detailsChevron} aria-hidden="true" />
            </button>
            {uncertainty === 'result' ? <Button variant="outline" size="sm" className={css.footAction} onClick={onReconcile}>{t('installReconcile')}</Button> : null}
            {pending
              ? (
                <Button variant="outline" size="sm" className={css.footAction} disabled={!cancellable} onClick={onCancel}>
                  {t(phase === 'cancelling' ? 'installCancelling' : 'installCancel')}
                </Button>
              )
              : null}
            {phase === 'failed' && !approvable
              ? (
                <span className={css.wizardActions}>
                  {changeable
                    ? <Button variant="outline" size="sm" className={css.footAction} onClick={onChangeRegistry}>{t('installChangeRegistry')}</Button>
                    : null}
                  <Button variant="primary" size="sm" className={css.footAction} onClick={onRun}>{t('installRetry')}</Button>
                </span>
              )
              : null}
          </div>
          {install.detailsOpen
            ? (
              <div className={css.detailsBody}>
                <p className={css.installLocation}>{firstRun === undefined ? t('terminalNoOutput') : t('installLocation', { dir: firstRun.cwd })}</p>
                {install.runs.map((run, index) => {
                  const registry = asked?.registries[index]
                  return (
                    <div key={run.jobId} className={css.run}>
                      {registry === undefined
                        ? null
                        : <p className={css.attemptBadge}>{t('installAttemptBadge', { index: String(index + 1), registry: registryText(registry, t, resolved).name })}</p>}
                      <TerminalBlock
                        command={run.command}
                        output={run.output}
                        running={run.exitCode === undefined}
                        exitCode={run.exitCode}
                        maxLines={INSTALL_TERMINAL_LINES}
                        labels={{ ...terminalLabels(t), ...phase === 'cancelling' ? { failed: t('installCancelledShort') } : {} }}
                        className={css.terminal}
                      />
                    </div>
                  )
                })}
              </div>
            )
            : null}
          {phase !== 'done'
            ? null
            : install.installed !== null && install.subject?.selection === undefined
              ? <Button variant="primary" className={css.wide} disabled={install.enabling} aria-busy={install.enabling} onClick={onEnableNow}>{t('installEnableNow')}</Button>
              : <Button variant="primary" className={css.wide} onClick={onClose}>{t('installClose')}</Button>}
        </div>
      </div>
    </Modal>
  )
}

/** The confirmation an uninstall waits on. */
export function ConfirmDialog({ name, t, onConfirm, onCancel }: {
  readonly name: string
  readonly t: Translate
  readonly onConfirm: () => void
  readonly onCancel: () => void
}): ReactNode {
  return (
    <Modal
      open
      onClose={onCancel}
      title={t('confirmUninstallTitle', { name })}
      closeLabel={t('close')}
      description={t('confirmUninstallDescription')}
      footer={(
        <>
          <Button variant="outline" onClick={onCancel}>{t('cancel')}</Button>
          <Button variant="primary" className={css.dangerButton} onClick={onConfirm}>
            {t('confirmUninstall')}
          </Button>
        </>
      )}
    />
  )
}

/** Render the plugin manager: the official plugins and installed bundles, their pages, the install dialog, and the confirmation. */
export function PluginManagerPage(props: PluginManagerPageProps): ReactNode {
  const { t, ensure, renderSlot, resolveText } = props
  const configurations = props.useConfigurations(snapshot => snapshot.view?.namespaces)
  const formFor = (id: string): ConfigPageForm | undefined => {
    if (!configurations?.some(view => view.ns === id)) return undefined
    const form = props.configForm<Record<string, unknown>>(id)
    return { state: form.getSnapshot(), mutate: (ops, revision) => form.mutate(ops, revision) }
  }
  const state = props.usePluginManager(snapshot => snapshot)
  const ledger = props.useConfigLedger(snapshot => snapshot)
  // What is open; a package that leaves the list (uninstalled) drops back to the cards.
  const view = props.useStore(state => state.view), { setView, setTab } = props.actions
  const tabs = props.usePluginTabs(snapshot => snapshot)
  const selectedTab = props.useStore(state => state.tab)
  // A contributed tab that left the ledger falls back to Installed, and stays there when it returns.
  const tab = tabs.some(item => item.id === selectedTab) ? selectedTab : INSTALLED_TAB
  useEffect(() => { if (tab !== selectedTab) setTab(tab) }, [tab, selectedTab, setTab])
  // A bundle an install just enabled is shown where its card is.
  useEffect(() => { if (state.highlight !== null) setTab(INSTALLED_TAB) }, [state.highlight, setTab])
  const tabsId = useId()
  const [activation, setActivation] = useState<string | null>(null)
  useEffect(() => { ensure() }, [ensure])
  // Installation highlights visible cards without changing the user's current page.
  const { highlight, clearHighlight } = { highlight: state.highlight, clearHighlight: props.clearHighlight }
  useEffect(() => {
    if (highlight === null) return
    const card = document.querySelector(`[data-plugin-package="${highlight}"]`)
    if (card !== null && typeof card.scrollIntoView === 'function') card.scrollIntoView({ block: 'center', behavior: 'smooth' })
    const timer = setTimeout(clearHighlight, HIGHLIGHT_MS)
    return () => { clearTimeout(timer) }
  }, [highlight, clearHighlight])
  const noticeLine = state.notice === null || state.notice.kind === 'refresh-failed' ? null : noticeText(state.notice, t)

  // The page manages what the person installed, what the installation ships for them to switch on, and a
  // selected name the Host cannot read; the installation's other bundles are inspected in the Settings
  // Plugins section's Plugin list tab.
  const listed = state.packages.filter(pkg => !BUILTIN_PROFILE_BUNDLES.has(pkg.name)
    && (pkg.installed || pkg.official || pkg.error !== undefined))
  const mine = listed.filter(pkg => !pkg.official)
  const userInstalled = mine.filter(pkg => pkg.installed)
  const official = listed.filter(pkg => pkg.official)
  // Both lists read one order over every offered bundle: the main list holds the always-held ones plus the held-back
  // ones the profile enabled, and the More list holds all of them, so enabling a bundle from the More list pins it
  // to the main list without moving it among its neighbours there.
  const ordered = orderOptionalBundles(official)
  const pinned = new Set(official.filter(pinnedToMainList).map(pkg => pkg.name))
  const extensions = ordered.filter(pkg => pinned.has(pkg.name))
  const more = ordered
  const allBundles = more
  const loaded = state.status === 'ready' || state.status === 'error'
  const refreshing = state.refreshStatus === 'refreshing'
  const openPkg = view.kind === 'package' || view.kind === 'row' ? (listed.find(pkg => pkg.name === view.name) ?? allBundles.find(pkg => pkg.name === view.name)) : undefined
  const openItem = view.kind === 'item' ? (ledger.items.find(item => item.id === view.id) ?? BUILTIN_PLATFORMS.find(item => item.id === view.id)) : undefined
  const openRow = view.kind === 'row' && openPkg !== undefined ? openPkg.rows.find(row => row.rowId === view.rowId) : undefined
  const openPlatform = view.kind === 'platform' ? PLATFORMS_CATALOG.find(p => p.id === view.id) : undefined
  const onInstalled = tab === INSTALLED_TAB
  const showsCards = !onInstalled || (openPkg === undefined && openItem === undefined && openPlatform === undefined)
  const detailFromMore = (view.kind === 'package' || view.kind === 'row')
    && (view.from === 'more' || (MORE_BUNDLES.includes(view.name) && !pinned.has(view.name)))
  const [inSettingsView, setInSettingsView] = useState(props.initialSettingsView ?? false)
  const [settingsPillTab, setSettingsPillTab] = useState<'plugins' | 'apps' | 'mcps'>('plugins')
  const [settingsSearchQuery, setSettingsSearchQuery] = useState('')
  const [customMcpOpen, setCustomMcpOpen] = useState(false)
  const [customMcpServers, setCustomMcpServers] = useState<readonly CustomMcpServerConfig[]>(() => loadCustomMcpServers())
  const [mcpToast, setMcpToast] = useState<string | null>(null)
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({})

  const toggleCategory = (categoryKey: string): void => {
    setExpandedCategories(prev => ({
      ...prev,
      [categoryKey]: !prev[categoryKey],
    }))
  }

  const [hostPlatformStates, setHostPlatformStates] = useState<Readonly<Record<string, RedactedPlatformState>>>({})
  const hostIntegrations = props.platformIntegrations

  const applyHostSnapshot = (snap: PlatformIntegrationsSnapshot): void => {
    const map: Record<string, RedactedPlatformState> = {}
    const hostInstalled: string[] = []
    const hostDisabled: string[] = []
    for (const p of snap.platforms) {
      map[p.platformId] = p
      if (p.installed) {
        hostInstalled.push(p.platformId)
        if (!p.enabled) hostDisabled.push(p.platformId)
      }
    }
    setHostPlatformStates(map)
    if (hostInstalled.length > 0) {
      setInstalledPlatformIds((prev) => {
        const merged = [...new Set([...prev, ...hostInstalled])]
        try { localStorage.setItem('dsh_installed_platform_ids', JSON.stringify(merged)) } catch { /* ignore */ }
        return merged
      })
      setDisabledPlatformIds((prev) => {
        const next = prev.filter(id => !(id in map))
        for (const id of hostDisabled) {
          if (!next.includes(id)) next.push(id)
        }
        try { localStorage.setItem('dsh_disabled_platform_ids', JSON.stringify(next)) } catch { /* ignore */ }
        return next
      })
    }
    if (snap.customMcps.length > 0) {
      setCustomMcpServers(snap.customMcps.map(m => m.config))
    }
  }

  const syncPlatformToHost = (input: SyncPlatformStateInput): void => {
    if (!hostIntegrations) return
    void hostIntegrations.syncPlatformState(input).then(applyHostSnapshot).catch(() => undefined)
  }

  const handleSaveCustomMcp = (newServer: CustomMcpServerConfig): void => {
    const updated = saveCustomMcpServer(newServer)
    setCustomMcpServers(updated)
    setMcpToast(t('mcpServerAddedToast', { name: newServer.serverName }))
    if (hostIntegrations) {
      void hostIntegrations.saveCustomMcp(newServer).then(applyHostSnapshot).catch(() => undefined)
    }
  }

  const handleDeleteCustomMcp = (id: string): void => {
    const updated = deleteCustomMcpServer(id)
    setCustomMcpServers(updated)
    if (hostIntegrations) {
      void hostIntegrations.deleteCustomMcp(id).then(applyHostSnapshot).catch(() => undefined)
    }
  }

  const handleToggleCustomMcp = (id: string, enabled: boolean): void => {
    const updated = toggleCustomMcpServer(id, enabled)
    setCustomMcpServers(updated)
    if (hostIntegrations) {
      void hostIntegrations.toggleCustomMcp(id, enabled).then(applyHostSnapshot).catch(() => undefined)
    }
  }

  const showsMoreList = onInstalled && showsCards && (view.kind === 'more' || detailFromMore)
  const showsMainList = showsCards && !showsMoreList && !inSettingsView
  const showsSettingsView = onInstalled && showsCards && inSettingsView
  const installedCards = onInstalled && showsCards
  const openPkgInMore = openPkg !== undefined && openPkg.official && detailFromMore
  // The Installed tab's panel, whatever it currently shows; the More list is not a tab panel.
  const installedPanel = tabs.length === 0 || showsMoreList
    ? {}
    : { role: 'tabpanel', id: `${tabsId}-${INSTALLED_TAB}-panel`, 'aria-labelledby': `${tabsId}-${INSTALLED_TAB}` }
  const activated = listed.find(pkg => pkg.name === activation && pkg.enabled && !state.busy.includes(pkg.name))
  const setRowEnabled = (row: PackageRow, enabled: boolean): void => {
    /* v8 ignore next -- a row without a live entry has its switch disabled */
    if (row.entryId !== undefined) props.setRowEnabled(row.entryId, enabled)
  }
  const configure = (pkg: PackageView): RowConfigure => ({
    has: row => ledger.rows.has(rowConfigKey(pkg.name, row.rowId)),
    open: (row) => { setView({ kind: 'row', name: pkg.name, rowId: row.rowId, ...openPkgInMore ? { from: 'more' } : {} }) },
  })
  const packageBusy = (pkg: PackageView): boolean => state.busy.includes(pkg.name)
    || (state.install.subject?.name === pkg.name && (isInstallPending(state.install.phase) || state.install.phase === 'checking'))
  const packageCard = (pkg: PackageView): ReactNode => (
    <PackageCard
      key={pkg.name}
      pkg={pkg}
      t={t}
      resolveText={resolveText}
      busy={packageBusy(pkg)}
      highlighted={state.highlight === pkg.name}
      onOpen={() => { setActivation(null); setView({ kind: 'package', name: pkg.name, ...showsMoreList ? { from: 'more' } : {} }) }}
      onSetEnabled={(enabled) => { setActivation(enabled ? pkg.name : null); props.setEnabled(pkg.name, enabled) }}
    />
  )
  const openSettings = (): void => {
    setInSettingsView(true)
  }

  const [installedPlatformIds, setInstalledPlatformIds] = useState<string[]>(() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('dsh_installed_platform_ids') : null
      if (saved) {
        const parsed: unknown = JSON.parse(saved)
        if (Array.isArray(parsed)) {
          return parsed.filter((x): x is string => typeof x === 'string')
        }
      }
    } catch { /* ignore */ }
    const creds = loadPlatformCredentials()
    return Object.keys(creds)
  })

  const [platformCredentials, setPlatformCredentials] = useState<Record<string, PlatformCredentialRecord>>(() => {
    return loadPlatformCredentials()
  })

  const [disabledPlatformIds, setDisabledPlatformIds] = useState<string[]>(() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('dsh_disabled_platform_ids') : null
      if (saved) {
        const parsed: unknown = JSON.parse(saved)
        if (Array.isArray(parsed)) {
          return parsed.filter((x): x is string => typeof x === 'string')
        }
      }
    } catch { /* ignore */ }
    return []
  })

  const togglePlatformEnabled = (platformId: string, enabled?: boolean): void => {
    setDisabledPlatformIds((prev) => {
      const isCurrentlyDisabled = prev.includes(platformId)
      const shouldBeDisabled = enabled !== undefined ? !enabled : !isCurrentlyDisabled
      const next = shouldBeDisabled
        ? (isCurrentlyDisabled ? prev : [...prev, platformId])
        : prev.filter(id => id !== platformId)
      try {
        localStorage.setItem('dsh_disabled_platform_ids', JSON.stringify(next))
      } catch { /* ignore */ }
      syncPlatformToHost({
        platformId,
        installed: installedPlatformIds.includes(platformId) || platformCredentials[platformId] !== undefined,
        enabled: !shouldBeDisabled,
      })
      return next
    })
  }

  const [connectModalPlatform, setConnectModalPlatform] = useState<PlatformCatalogItem | null>(null)

  const toggleInstallPlatform = (platformId: string): void => {
    setInstalledPlatformIds((prev) => {
      const isCurrentlyInstalled = prev.includes(platformId)
      const next = isCurrentlyInstalled
        ? prev.filter(id => id !== platformId)
        : [...prev, platformId]
      try {
        localStorage.setItem('dsh_installed_platform_ids', JSON.stringify(next))
      } catch { /* ignore */ }
      if (isCurrentlyInstalled) {
        removePlatformCredential(platformId)
        setPlatformCredentials((curr) => {
          if (!curr[platformId]) return curr
          const { [platformId]: _, ...remaining } = curr
          return remaining
        })
        if (hostIntegrations) {
          void hostIntegrations.removePlatform(platformId).then(applyHostSnapshot).catch(() => undefined)
        }
      } else {
        const existingCred = platformCredentials[platformId]
        syncPlatformToHost({
          platformId,
          installed: true,
          enabled: !disabledPlatformIds.includes(platformId),
          ...(existingCred ? {
            credential: {
              apiKey: existingCred.apiKey,
              secondaryKey: existingCred.secondaryKey,
              fields: existingCred.fields ?? {},
            },
          } : {}),
        })
      }
      return next
    })
  }

  useEffect(() => {
    if (!hostIntegrations) return
    const controller = new AbortController()
    const isAborted = (): boolean => controller.signal.aborted
    void hostIntegrations.getState().then(async (snap) => {
      if (isAborted()) return
      applyHostSnapshot(snap)
      const known = new Set(snap.platforms.map(p => p.platformId))
      for (const id of installedPlatformIds) {
        if (known.has(id)) continue
        const cred = platformCredentials[id]
        const nextSnap = await hostIntegrations.syncPlatformState({
          platformId: id,
          installed: true,
          enabled: !disabledPlatformIds.includes(id),
          ...(cred ? {
            credential: {
              apiKey: cred.apiKey,
              secondaryKey: cred.secondaryKey,
              fields: cred.fields ?? {},
            },
          } : {}),
        }).catch(() => null)
        if (!isAborted() && nextSnap !== null) {
          applyHostSnapshot(nextSnap)
        }
      }
    }).catch(() => undefined)
    return () => { controller.abort() }
  }, [hostIntegrations])

  const installedPlatforms = installedPlatformIds
    .map(id => PLATFORMS_CATALOG.find(p => p.id === id))
    .filter((p): p is PlatformCatalogItem => p !== undefined)

  const iconsRowRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)
  const [hasOverflow, setHasOverflow] = useState(false)
  const [thumbLeftPct, setThumbLeftPct] = useState(0)
  const [thumbWidthPct, setThumbWidthPct] = useState(100)

  const updateScrollMetrics = (): void => {
    const el = iconsRowRef.current
    if (!el) return
    const maxScroll = el.scrollWidth - el.clientWidth
    setHasOverflow(maxScroll > 2)
    setCanScrollLeft(el.scrollLeft > 2)
    setCanScrollRight(el.scrollLeft < maxScroll - 2)
    if (maxScroll <= 0) {
      setThumbLeftPct(0)
      setThumbWidthPct(100)
    } else {
      const visibleRatio = el.clientWidth / el.scrollWidth
      const thumbW = Math.max(15, Math.min(100, visibleRatio * 100))
      const scrollRatio = el.scrollLeft / maxScroll
      const thumbL = scrollRatio * (100 - thumbW)
      setThumbLeftPct(thumbL)
      setThumbWidthPct(thumbW)
    }
  }

  useEffect(() => {
    updateScrollMetrics()
    const el = iconsRowRef.current
    if (!el) return
    const observer = new ResizeObserver(updateScrollMetrics)
    observer.observe(el)
    return () => { observer.disconnect() }
  }, [installedPlatforms.length, userInstalled.length])

  const scrollCarousel = (offset: number): void => {
    iconsRowRef.current?.scrollBy({ left: offset, behavior: 'smooth' })
  }

  const handleTrackClick = (e: React.MouseEvent<HTMLDivElement>): void => {
    const track = trackRef.current
    const row = iconsRowRef.current
    if (!track || !row) return
    const rect = track.getBoundingClientRect()
    const clickX = e.clientX - rect.left
    const clickRatio = Math.max(0, Math.min(1, clickX / rect.width))
    const maxScroll = row.scrollWidth - row.clientWidth
    row.scrollTo({ left: clickRatio * maxScroll, behavior: 'smooth' })
  }

  const handleThumbMouseDown = (e: React.MouseEvent<HTMLDivElement>): void => {
    e.preventDefault()
    e.stopPropagation()
    const startX = e.clientX
    const row = iconsRowRef.current
    const track = trackRef.current
    if (!row || !track) return
    const startScrollLeft = row.scrollLeft
    const maxScroll = row.scrollWidth - row.clientWidth
    const trackWidth = track.clientWidth

    const onMouseMove = (moveEvent: MouseEvent): void => {
      const deltaX = moveEvent.clientX - startX
      const scrollDelta = (deltaX / trackWidth) * maxScroll
      row.scrollLeft = startScrollLeft + scrollDelta
    }
    const onMouseUp = (): void => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
  }

  const [openMenuId, setOpenMenuId] = useState<string | null>(null)

  useEffect(() => {
    if (openMenuId === null) return
    const handleOutsideClick = (): void => {
      setOpenMenuId(null)
    }
    const timer = setTimeout(() => {
      window.addEventListener('click', handleOutsideClick)
    }, 0)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('click', handleOutsideClick)
    }
  }, [openMenuId])

  const handleLaunchPlatform = (item: PlatformCatalogItem, customPrompt?: string): void => {
    const draft = createPlatformDraft(item, customPrompt)
    if (typeof props.startSession === 'function') {
      props.startSession({ prompt: draft, clearPreviousDraft: true })
      return
    }

    const anyProps = props as { selectPanel?: ((id: string | null) => void) | undefined }
    if (typeof anyProps.selectPanel === 'function') {
      anyProps.selectPanel(null)
    }
  }

  const handleLaunchPackage = (pkg: PackageView): void => {
    const { title } = packageText(pkg, resolveText)
    const starterPrompt = `help me use ${title}`
    const clipboardText = `@${title}`
    const text = `${clipboardText} ${starterPrompt}`
    const iconUri = pkg.meta?.icon || 'data:image/svg+xml;utf8,<svg viewBox="0 0 24 24" fill="none" stroke="%232563eb" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>'
    const draft = {
      text,
      references: [
        {
          source: 'platform',
          ref: `@${pkg.name}`,
          offset: 0,
          length: clipboardText.length,
          label: title,
          appearance: 'platform' as const,
          iconUri,
          clipboardText,
        },
      ],
    }
    if (typeof props.startSession === 'function') {
      props.startSession({ prompt: draft, clearPreviousDraft: true })
      return
    }

    const anyProps = props as { selectPanel?: ((id: string | null) => void) | undefined }
    if (typeof anyProps.selectPanel === 'function') {
      anyProps.selectPanel(null)
    }
  }

  const renderPlatformCard = (item: PlatformCatalogItem): ReactNode => {
    const isInstalled = installedPlatformIds.includes(item.id)
    return (
      <div
        key={item.id}
        className={css.platformCard}
        onClick={() => {
          setView({ kind: 'platform', id: item.id, from: 'public' })
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            setView({ kind: 'platform', id: item.id, from: 'public' })
          }
        }}
        title={item.name}
      >
        <div className={css.platformCardLeft}>
          <div className={css.platformLogoWrap}>
            <img
              src={item.iconUri}
              alt=""
              className={css.platformLogoImg}
            />
          </div>
          <div className={css.platformCardMeta}>
            <div className={css.platformNameRow}>
              <span className={css.platformName}>{item.name}</span>
            </div>
            <span className={css.platformDesc}>{item.description}</span>
          </div>
        </div>
        <div className={css.platformCardRight} onClick={(e) => { e.stopPropagation() }}>
          {isInstalled ? (
            <>
              <button
                type="button"
                className={css.platformDotsBtn}
                aria-label={`Options for ${item.name}`}
                aria-haspopup="menu"
                aria-expanded={openMenuId === item.id}
                onClick={(e) => {
                  e.stopPropagation()
                  setOpenMenuId(prev => prev === item.id ? null : item.id)
                }}
              >
                <IconThreeDots size={16} />
              </button>

              {openMenuId === item.id && (
                <div
                  className={css.platformContextMenu}
                  role="menu"
                  onClick={(e) => { e.stopPropagation() }}
                >
                  <button
                    type="button"
                    className={css.contextMenuItem}
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuId(null)
                      handleLaunchPlatform(item)
                    }}
                  >
                    <IconTryChat size={16} className={css.contextMenuIcon} />
                    <span>Try now</span>
                  </button>

                  <button
                    type="button"
                    className={css.contextMenuItem}
                    role="menuitem"
                    onClick={() => {
                      setOpenMenuId(null)
                      setView({ kind: 'platform', id: item.id, from: 'public' })
                    }}
                  >
                    <IconSettingsOutlineRegular size={16} className={css.contextMenuIcon} />
                    <span>Configure</span>
                  </button>

                  <div className={css.contextMenuDivider} />

                  <button
                    type="button"
                    className={`${css.contextMenuItem} ${css.contextMenuItemDanger}`}
                    role="menuitem"
                    onClick={() => {
                      toggleInstallPlatform(item.id)
                      setOpenMenuId(null)
                    }}
                  >
                    <IconTrashOutlineRegular size={16} className={css.contextMenuIcon} />
                    <span>Uninstall</span>
                  </button>
                </div>
              )}
            </>
          ) : (
            <button
              type="button"
              className={css.platformPlusBtn}
              aria-label={`Connect ${item.name}`}
              title={`Connect ${item.name}`}
              onClick={(e) => {
                e.stopPropagation()
                toggleInstallPlatform(item.id)
                setMcpToast(t('platformConnectionSuccess'))
              }}
            >
              <IconPlusOutlineMedium size={18} className={css.platformPlusIcon} />
            </button>
          )}
        </div>
      </div>
    )
  }

  const renderPackageCardAsPlatform = (pkg: PackageView): ReactNode => {
    const { title, description } = packageText(pkg, resolveText)
    const desc = description ?? pkg.description ?? ''
    return (
      <div
        key={pkg.name}
        className={css.platformCard}
        onClick={() => {
          setView({ kind: 'package', name: pkg.name })
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            setView({ kind: 'package', name: pkg.name })
          }
        }}
        title={title}
      >
        <div className={css.platformCardLeft}>
          <div className={css.platformLogoWrap}>
            <PackageArtwork
              pkgName={pkg.name}
              key={pkg.meta?.icon}
              src={pkg.meta?.icon}
              size={26}
            />
          </div>
          <div className={css.platformCardMeta}>
            <div className={css.platformNameRow}>
              <span className={css.platformName}>{title}</span>
            </div>
            <span className={css.platformDesc}>{desc}</span>
          </div>
        </div>
        <div className={css.platformCardRight} onClick={(e) => { e.stopPropagation() }}>
          <button
            type="button"
            className={css.platformDotsBtn}
            aria-label={`Options for ${title}`}
            aria-haspopup="menu"
            aria-expanded={openMenuId === pkg.name}
            onClick={(e) => {
              e.stopPropagation()
              setOpenMenuId(prev => prev === pkg.name ? null : pkg.name)
            }}
          >
            <IconThreeDots size={16} />
          </button>

          {openMenuId === pkg.name && (
            <div
              className={css.platformContextMenu}
              role="menu"
              onClick={(e) => { e.stopPropagation() }}
            >
              <button
                type="button"
                className={css.contextMenuItem}
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null)
                  handleLaunchPackage(pkg)
                }}
              >
                <IconTryChat size={16} className={css.contextMenuIcon} />
                <span>Try now</span>
              </button>

              <button
                type="button"
                className={css.contextMenuItem}
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null)
                  setView({ kind: 'package', name: pkg.name })
                }}
              >
                <IconSettingsOutlineRegular size={16} className={css.contextMenuIcon} />
                <span>Configure</span>
              </button>

              <div className={css.contextMenuDivider} />

              <button
                type="button"
                className={`${css.contextMenuItem} ${css.contextMenuItemDanger}`}
                role="menuitem"
                onClick={() => {
                  setOpenMenuId(null)
                  props.uninstall(pkg.name)
                }}
              >
                <IconTrashOutlineRegular size={16} className={css.contextMenuIcon} />
                <span>Uninstall</span>
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  const [searchQuery, setSearchQuery] = useState('')
  const query = searchQuery.trim().toLowerCase()
  const matchesQuery = (name?: string, title?: string, desc?: string): boolean => {
    if (!query) return true
    return (typeof name === 'string' && name.toLowerCase().includes(query))
      || (typeof title === 'string' && title.toLowerCase().includes(query))
      || (typeof desc === 'string' && desc.toLowerCase().includes(query))
  }

  const packageMatches = (pkg: PackageView): boolean => {
    const meta = packageText(pkg, resolveText)
    return matchesQuery(pkg.name, meta.title, meta.description)
  }
  const visibleMore = more.filter(packageMatches)
  const itemMatches = (item: OfficialItem): boolean => {
    return matchesQuery(item.id, item.label)
  }

  const isAppRuntime = typeof (props as Record<string, unknown>).startSession === 'function'
  const visibleExtensions = extensions.filter(packageMatches)
  const visibleMine = mine.filter(packageMatches)

  const basicCards = ledger.items.filter(itemMatches).map(item => (
    <ItemCard
      key={`item:${item.id}`}
      item={item}
      t={t}
      renderSlot={renderSlot}
      onOpen={() => { setView({ kind: 'item', id: item.id }) }}
    />
  ))

  const renderGroup = (id: 'basic' | 'extensions' | 'bundles', heading: string, cards: readonly ReactNode[]): ReactNode => {
    const offersMore = id === 'extensions' && more.length > 0
    if (cards.length === 0 && !offersMore) return null
    return (
      <section className={css.group} data-plugin-scope="global" data-plugin-group={id}>
        <div className={css.groupHead}>
          <h3 className={css.groupTitle}>{heading}</h3>
          {offersMore ? (
            <Button size="sm" className={css.groupMore} onClick={() => { setView({ kind: 'more' }) }}>
              {t('moreAction')}<IconChevronRightOutlineRegular size={14} aria-hidden="true" />
            </Button>
          ) : null}
        </div>
        {cards.length > 0 ? <ul className={css.cards}>{cards}</ul> : null}
      </section>
    )
  }

  const connectedPlatforms = installedPlatformIds
    .map(id => PLATFORMS_CATALOG.find(p => p.id === id))
    .filter((p): p is PlatformCatalogItem => p !== undefined)

  const connectedPluginsList = connectedPlatforms.filter(p => isPluginCategory(p.category))
  const connectedAppsList = connectedPlatforms.filter(p => !isPluginCategory(p.category))

  const settingsQuery = settingsSearchQuery.trim().toLowerCase()
  const filteredConnectedPlugins = connectedPluginsList.filter((item) => {
    if (!settingsQuery) return true
    return (
      item.name.toLowerCase().includes(settingsQuery) ||
      item.category.toLowerCase().includes(settingsQuery) ||
      item.description.toLowerCase().includes(settingsQuery)
    )
  })
  const filteredConnectedApps = connectedAppsList.filter((item) => {
    if (!settingsQuery) return true
    return (
      item.name.toLowerCase().includes(settingsQuery) ||
      item.category.toLowerCase().includes(settingsQuery) ||
      item.description.toLowerCase().includes(settingsQuery)
    )
  })

  return (
    <section className={`${css.page} ${props.initialSettingsView ? css.inSettings : ''}`} data-plugin-panel aria-busy={state.status === 'loading' || refreshing}>
      {showsMainList
        ? (
          <header className={css.pageHead} data-window-drag>
            <div className={css.pageHeading}>
              <h1 className={css.pageTitle}>{t('title')}</h1>
              <div className={css.pageIntro}>
                <span>{t('intro')}</span>
                <Tooltip label={t('infoDescription')} side="bottom" delayMs={300} maxWidth={300} portal openOnClick>
                  <Button variant="ghost" size="sm" className={css.infoButton} aria-label={t('infoLabel')}>
                    <IconInfoOutlineRegular size={11} aria-hidden="true" />
                  </Button>
                </Tooltip>
              </div>
            </div>
            <div className={css.toolbar} hidden={!onInstalled}>
              <Tooltip label={t('refresh')} delayMs={500} focusDelayMs={500} side="bottom" portal disabled={!loaded || refreshing}>
                <button type="button" className={css.iconButton} aria-label={t('refresh')} aria-busy={refreshing} disabled={!loaded || refreshing} onClick={props.refresh}>
                  <span className={css.iconWrap} aria-hidden="true">
                    {refreshing ? <StateDot state="ongoing" size={18} /> : <IconRefreshOutlineRegular />}
                  </span>
                </button>
              </Tooltip>
              <Tooltip label={t('settings')} delayMs={500} focusDelayMs={500} side="bottom" portal>
                <button type="button" className={css.iconButton} aria-label={t('settings')} onClick={openSettings}>
                  <span className={css.iconWrap} aria-hidden="true">
                    <IconSettingsOutlineRegular size={16} />
                  </span>
                </button>
              </Tooltip>
              {state.install.requestId === undefined
                ? (
                  <AddPluginMenu
                    t={t}
                    disabled={!loaded}
                    openInstall={props.openInstall}
                    renderSlot={renderSlot}
                    onAddCustomMcp={() => { setCustomMcpOpen(true) }}
                  />
                )
                : (
                  <Button
                    variant="primary"
                    size="sm"
                    className={css.addButton}
                    icon={<IconPlusOutlineRegular size={13} />}
                    disabled={!loaded}
                    onClick={props.openInstall}
                  >
                    {t('installViewTask')}
                  </Button>
                )}
            </div>
          </header>
        )
        : null}
      {showsMainList && tabs.length > 0
        ? (
          <div className={css.pageTabs}>
            <SegmentedTabs
              className={css.pageTabList}
              label={t('tabsLabel')}
              value={tab}
              onChange={(next) => { setTab(next) }}
              items={[
                { value: INSTALLED_TAB, label: t('installedTab'), id: `${tabsId}-${INSTALLED_TAB}`, panelId: `${tabsId}-${INSTALLED_TAB}-panel` },
                ...tabs.map(item => ({ value: item.id, label: item.label, id: `${tabsId}-${item.id}`, panelId: `${tabsId}-${item.id}-panel` })),
              ]}
            />
          </div>
        )
        : null}
      {showsMainList && (
        <div className={css.searchWrapper}>
          <IconSearchOutlineRegular className={css.searchIcon} size={16} aria-hidden="true" />
          <input
            type="search"
            className={css.searchInput}
            placeholder={t('searchPlugins')}
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value) }}
            aria-label={t('searchPlugins')}
          />
        </div>
      )}
      {!onInstalled
        ? (
          <div role="tabpanel" id={`${tabsId}-${tab}-panel`} aria-labelledby={`${tabsId}-${tab}`} className={css.tabPanel}>
            {renderSlot('plugins.tab', {
              install: props.installFrom,
              openPackage: (name) => { setTab(INSTALLED_TAB); setView({ kind: 'package', name }) },
            }, { only: tab })}
          </div>
        )
        : null}
      {showsMoreList ? (
        <header className={css.moreHead} data-window-drag>
          <Button size="sm" className={css.moreBack} aria-label={t('backToList')} onClick={() => { setView({ kind: 'list' }) }}>
            <IconChevronLeftOutlineMedium size={20} aria-hidden="true" />
          </Button>
          <h1 className={css.pageTitle}>{t('moreTitle')}</h1>
        </header>
      ) : null}
      {installedCards && !loaded ? (
        <div className={css.installedPanel} {...installedPanel}>
          {state.status === 'loading' ? <ListSkeleton label={t('loading')} /> : null}
          {state.status === 'unavailable' ? (
            <p className={`${css.status} ${css.statusWithDot}`} role="status">
              <StateDot state="idle" />{t('unavailable')}
            </p>
          ) : null}
        </div>
      ) : null}
      {state.notice === null || noticeLine === null
        ? null
        : (
          <Toast
            key={state.notice.seq}
            text={noticeLine}
            icon={<IconWarningOutlineRegular />}
            holdMs={toastHoldMs(noticeLine)}
            onDone={props.dismissNotice}
          />
        )}
      {!showsCards && state.status === 'error' && !refreshing
        ? (
          <div className={css.failure}>
            <p className={css.statusWithDot} role="alert">
              <StateDot state="error" />{t(state.refreshStatus === 'failed' ? 'refreshError' : 'error')}
            </p>
            <Button variant="outline" size="sm" onClick={props.refresh}>{t('retry')}</Button>
          </div>
        )
        : null}
      {onInstalled && loaded && openPkg !== undefined && openRow !== undefined
        ? (
          <RowDetail
            pkg={openPkg}
            row={openRow}
            form={formFor(openRow.rowId)}
            t={t}
            resolveText={resolveText}
            renderSlot={renderSlot}
            onBack={() => { setView({ kind: 'package', name: openPkg.name, ...openPkgInMore ? { from: 'more' } : {} }) }}
          />
        )
        : null}
      {onInstalled && loaded && openPkg !== undefined && openRow === undefined
        ? (
          <PackageDetail
            pkg={openPkg}
            t={t}
            resolveText={resolveText}
            busy={packageBusy(openPkg)}
            rowBusy={row => row.entryId !== undefined && state.busy.includes(rowKey(row.entryId))}
            configured={ledger.bundles.has(openPkg.name)}
            configure={configure(openPkg)}
            renderSlot={renderSlot}
            inMore={openPkgInMore}
            onBack={() => {
              if ('from' in view && view.from === 'settings') {
                setInSettingsView(true)
              }
              setView({ kind: openPkgInMore ? 'more' : 'list' })
            }}
            onSetEnabled={(enabled) => { props.setEnabled(openPkg.name, enabled) }}
            onUninstall={() => { props.uninstall(openPkg.name) }}
            onUpdate={() => { props.update(openPkg.name) }}
            onSetRowEnabled={setRowEnabled}
          />
        )
        : null}
      {onInstalled && loaded && openItem !== undefined
        ? <ItemDetail form={formFor(openItem.id)} item={openItem} t={t} renderSlot={renderSlot} onBack={() => { setView({ kind: 'list' }) }} />
        : null}
      {onInstalled && loaded && openPlatform !== undefined
        ? (
          <PlatformDetail
            platform={openPlatform}
            credential={platformCredentials[openPlatform.id] ?? null}
            isEnabled={!disabledPlatformIds.includes(openPlatform.id)}
            isInstalled={installedPlatformIds.includes(openPlatform.id)}
            liveState={hostPlatformStates[openPlatform.id]}
            t={t}
            onBack={() => {
              if ('from' in view && view.from === 'settings') {
                setInSettingsView(true)
              }
              setView({ kind: 'list' })
            }}
            onToggleEnabled={(enabled) => {
              togglePlatformEnabled(openPlatform.id, enabled)
            }}
            onToggleMcp={(mcpEnabled) => {
              syncPlatformToHost({
                platformId: openPlatform.id,
                installed: true,
                enabled: !disabledPlatformIds.includes(openPlatform.id),
                mcpEnabled,
              })
            }}
            onOpenSettings={() => {
              setConnectModalPlatform(openPlatform)
            }}
            onInstall={() => {
              if (!installedPlatformIds.includes(openPlatform.id)) {
                toggleInstallPlatform(openPlatform.id)
              }
              setMcpToast(t('platformConnectionSuccess'))
            }}
            onTryNow={(promptText) => {
              handleLaunchPlatform(openPlatform, promptText)
            }}
            onDisconnect={() => {
              removePlatformCredential(openPlatform.id)
              setPlatformCredentials((prev) => {
                const { [openPlatform.id]: _, ...remaining } = prev
                return remaining
              })
              if (hostIntegrations) {
                syncPlatformToHost({
                  platformId: openPlatform.id,
                  installed: installedPlatformIds.includes(openPlatform.id),
                  enabled: !disabledPlatformIds.includes(openPlatform.id),
                })
              }
              setMcpToast(t('platformDisconnectBtn'))
            }}
            onTestConnection={hostIntegrations ? () => hostIntegrations.testPlatformConnection(openPlatform.id) : undefined}
            onUninstall={() => {
              removePlatformCredential(openPlatform.id)
              setPlatformCredentials((prev) => {
                const { [openPlatform.id]: _, ...remaining } = prev
                return remaining
              })
              setInstalledPlatformIds((prev) => {
                const next = prev.filter(id => id !== openPlatform.id)
                try {
                  localStorage.setItem('dsh_installed_platform_ids', JSON.stringify(next))
                } catch { /* ignore */ }
                return next
              })
              if (hostIntegrations) {
                void hostIntegrations.removePlatform(openPlatform.id).then(applyHostSnapshot).catch(() => undefined)
              }
              if ('from' in view && view.from === 'settings') {
                setInSettingsView(true)
              }
              setView({ kind: 'list' })
            }}
          />
        )
        : null}
      {showsSettingsView ? (
        <div className={css.settingsView}>
          <header className={css.settingsHead}>
            <div className={css.settingsTitleGroup}>
              <h1 className={css.settingsTitle}>{t('title')}</h1>
              <p className={css.settingsSubtitle}>{t('intro')}</p>
            </div>
            <div className={css.settingsHeadActions}>
              <button
                type="button"
                className={css.browseDirectoryButton}
                onClick={() => {
                  if (props.onBrowseDirectory) {
                    props.onBrowseDirectory()
                  } else {
                    setInSettingsView(false)
                  }
                }}
              >
                Browse directory
              </button>
              {state.install.requestId === undefined ? (
                <AddPluginMenu
                  t={t}
                  disabled={!loaded}
                  openInstall={props.openInstall}
                  renderSlot={renderSlot}
                  onAddCustomMcp={() => { setCustomMcpOpen(true) }}
                />
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  className={css.addButton}
                  icon={<IconPlusOutlineRegular size={13} />}
                  disabled={!loaded}
                  onClick={props.openInstall}
                >
                  {t('installViewTask')}
                </Button>
              )}
            </div>
          </header>

          <div className={css.settingsSubBar}>
            <div className={css.settingsPills}>
              <button
                type="button"
                className={`${css.settingsPill} ${settingsPillTab === 'plugins' ? css.settingsPillActive : ''}`}
                onClick={() => { setSettingsPillTab('plugins') }}
              >
                Plugins <span style={{ opacity: 0.7 }}>{connectedPluginsList.length}</span>
              </button>
              <button
                type="button"
                className={`${css.settingsPill} ${settingsPillTab === 'apps' ? css.settingsPillActive : ''}`}
                onClick={() => { setSettingsPillTab('apps') }}
              >
                Apps <span style={{ opacity: 0.7 }}>{connectedAppsList.length}</span>
              </button>
              <button
                type="button"
                className={`${css.settingsPill} ${settingsPillTab === 'mcps' ? css.settingsPillActive : ''}`}
                onClick={() => { setSettingsPillTab('mcps') }}
              >
                MCPs <span style={{ opacity: 0.7 }}>
                  {customMcpServers.length > 0 ? customMcpServers.length : (mine.length > 0 ? mine.length : 1)}
                </span>
              </button>
            </div>

            <div className={css.settingsSearchBox}>
              <IconSearchOutlineRegular className={css.settingsSearchGlyph} size={15} aria-hidden="true" />
              <input
                type="search"
                className={css.settingsSearchField}
                placeholder={t('searchPlugins')}
                value={settingsSearchQuery}
                onChange={(e) => { setSettingsSearchQuery(e.target.value) }}
                aria-label={t('searchPlugins')}
              />
            </div>
          </div>

          <div className={css.settingsCard}>
            <ul className={css.settingsCardList}>
              {settingsPillTab === 'plugins' && (
                filteredConnectedPlugins.length === 0 ? (
                  <li className={css.settingsEmptyRow}>
                    <p className={css.empty}>
                      {settingsQuery
                        ? t('partsFilterEmpty')
                        : 'No plugin platforms connected yet. Connect platforms from the Public directory.'}
                    </p>
                  </li>
                ) : (
                  filteredConnectedPlugins.map((item) => {
                    const isEnabled = !disabledPlatformIds.includes(item.id)
                    return (
                      <li key={`plugin:${item.id}`} className={css.settingsRow}>
                        <button
                          type="button"
                          className={css.settingsRowMain}
                          onClick={() => {
                            setInSettingsView(false)
                            setView({ kind: 'platform', id: item.id, from: 'settings' })
                          }}
                        >
                          <div className={css.settingsRowIcon}>
                            <img
                              src={item.iconUri}
                              alt=""
                              style={{ width: 26, height: 26, objectFit: 'contain' }}
                            />
                          </div>
                          <div className={css.settingsRowContent}>
                            <div className={css.settingsRowTitleWrap}>
                              <span className={css.settingsRowTitleText}>{item.name}</span>
                              <Tag tone="neutral" className={css.settingsCategoryBadge}>{item.category}</Tag>
                            </div>
                            <span className={css.settingsRowDescText}>
                              {item.description}
                            </span>
                          </div>
                        </button>

                        <div className={css.settingsRowEnd}>
                          <Switch
                            checked={isEnabled}
                            label={item.name}
                            onChange={(enabled) => {
                              togglePlatformEnabled(item.id, enabled)
                            }}
                          />
                          <button
                            type="button"
                            className={css.settingsRowChevron}
                            onClick={() => {
                              setInSettingsView(false)
                              setView({ kind: 'platform', id: item.id, from: 'settings' })
                            }}
                            aria-label={item.name}
                          >
                            <IconChevronRightOutlineRegular size={16} />
                          </button>
                        </div>
                      </li>
                    )
                  })
                )
              )}

              {settingsPillTab === 'apps' && (
                filteredConnectedApps.length === 0 ? (
                  <li className={css.settingsEmptyRow}>
                    <p className={css.empty}>
                      {settingsQuery
                        ? t('partsFilterEmpty')
                        : 'No app platforms connected yet. Connect platforms from the Public directory.'}
                    </p>
                  </li>
                ) : (
                  filteredConnectedApps.map((item) => {
                    const isEnabled = !disabledPlatformIds.includes(item.id)
                    return (
                      <li key={`app:${item.id}`} className={css.settingsRow}>
                        <button
                          type="button"
                          className={css.settingsRowMain}
                          onClick={() => {
                            setInSettingsView(false)
                            setView({ kind: 'platform', id: item.id, from: 'settings' })
                          }}
                        >
                          <div className={css.settingsRowIcon}>
                            <img
                              src={item.iconUri}
                              alt=""
                              style={{ width: 26, height: 26, objectFit: 'contain' }}
                            />
                          </div>
                          <div className={css.settingsRowContent}>
                            <div className={css.settingsRowTitleWrap}>
                              <span className={css.settingsRowTitleText}>{item.name}</span>
                              <Tag tone="neutral" className={css.settingsCategoryBadge}>{item.category}</Tag>
                            </div>
                            <span className={css.settingsRowDescText}>
                              {item.description}
                            </span>
                          </div>
                        </button>

                        <div className={css.settingsRowEnd}>
                          <Switch
                            checked={isEnabled}
                            label={item.name}
                            onChange={(enabled) => {
                              togglePlatformEnabled(item.id, enabled)
                            }}
                          />
                          <button
                            type="button"
                            className={css.settingsRowChevron}
                            onClick={() => {
                              setInSettingsView(false)
                              setView({ kind: 'platform', id: item.id, from: 'settings' })
                            }}
                            aria-label={item.name}
                          >
                            <IconChevronRightOutlineRegular size={16} />
                          </button>
                        </div>
                      </li>
                    )
                  })
                )
              )}

              {settingsPillTab === 'mcps' && (
                <>
                  {customMcpServers.map(server => (
                    <li key={server.id} className={css.settingsRow}>
                      <div className={css.settingsRowMain}>
                        <div className={css.settingsRowIcon}>
                          <IconMcpOutlineRegular size={24} />
                        </div>
                        <div className={css.settingsRowContent}>
                          <span className={css.settingsRowTitleText}>
                            {server.serverName}
                            {' '}
                            <Tag tone="info">{server.transport === 'stdio' ? 'stdio' : 'streamable-http'}</Tag>
                          </span>
                          <span className={css.settingsRowDescText}>
                            {server.transport === 'stdio'
                              ? (server.command ? `${server.command} ${(server.args ?? []).join(' ')}` : t('mcpTransportStdio'))
                              : (server.url ?? t('mcpTransportHttp'))}
                          </span>
                        </div>
                      </div>
                      <div className={css.settingsRowEnd}>
                        <Switch
                          checked={server.enabled}
                          label={server.serverName}
                          onChange={(enabled) => { handleToggleCustomMcp(server.id, enabled) }}
                        />
                        <button
                          type="button"
                          className={css.settingsRowChevron}
                          aria-label={t('mcpDeleteServer')}
                          title={t('mcpDeleteServer')}
                          onClick={() => { handleDeleteCustomMcp(server.id) }}
                        >
                          <IconTrashOutlineRegular size={16} />
                        </button>
                      </div>
                    </li>
                  ))}
                  <li className={css.settingsRow}>
                    <div className={css.settingsRowMain}>
                      <div className={css.settingsRowIcon}>
                        <IconMcpOutlineRegular size={24} />
                      </div>
                      <div className={css.settingsRowContent}>
                        <span className={css.settingsRowTitleText}>Model Context Protocol (MCP)</span>
                        <span className={css.settingsRowDescText}>Connect external MCP tools and servers to your agent</span>
                      </div>
                    </div>
                    <div className={css.settingsRowEnd}>
                      <Button variant="outline" size="sm" onClick={() => { setCustomMcpOpen(true) }}>
                        {t('addCustomMcpServer')}
                      </Button>
                    </div>
                  </li>
                </>
              )}
            </ul>
          </div>
        </div>
      ) : null}
      {loaded && installedCards && !showsSettingsView
        ? isAppRuntime
          ? (
            <div className={css.installedPanel} {...installedPanel}>
              {showsMoreList ? (
                <section className={css.group} data-plugin-scope="global" data-plugin-group="more">
                  <ul className={css.cards}>{visibleMore.map(packageCard)}</ul>
                </section>
              ) : (
                <>
                  {/* Installed Carousel Section matching original Plugins page */}
                  <div className={css.installedSectionHead}>
                    <div className={css.installedHeadRow}>
                      <h2 className={css.installedSectionTitle}>{t('installedTab')}</h2>
                      <Tooltip label={t('settings')} delayMs={500} focusDelayMs={500} side="bottom" portal>
                        <button
                          type="button"
                          className={css.sectionGearButton}
                          aria-label={t('settings')}
                          onClick={openSettings}
                        >
                          <IconSettingsOutlineRegular size={20} />
                        </button>
                      </Tooltip>
                    </div>

                    <div className={css.platformSection}>
                      <div
                        ref={iconsRowRef}
                        className={css.platformIconsRow}
                        onScroll={updateScrollMetrics}
                      >
                        {installedPlatforms.map(platform => (
                          <Tooltip key={platform.id} label={platform.name} delayMs={300} side="top" portal>
                            <button
                              type="button"
                              className={css.platformIconTile}
                              onClick={() => {
                                setView({ kind: 'platform', id: platform.id, from: 'public' })
                              }}
                              aria-label={platform.name}
                            >
                              <span className={css.platformIconInner}>
                                <img
                                  src={platform.iconUri}
                                  alt=""
                                  style={{ width: 22, height: 22, objectFit: 'contain' }}
                                />
                              </span>
                            </button>
                          </Tooltip>
                        ))}
                        {userInstalled.map((pkg) => {
                          const itemTitle = packageText(pkg, resolveText).title
                          return (
                            <Tooltip key={pkg.name} label={itemTitle} delayMs={300} side="top" portal>
                              <button
                                type="button"
                                className={css.platformIconTile}
                                onClick={() => {
                                  setView({ kind: 'package', name: pkg.name })
                                }}
                                aria-label={itemTitle}
                              >
                                <span className={css.platformIconInner}>
                                  <PackageArtwork
                                    pkgName={pkg.name}
                                    key={pkg.meta?.icon}
                                    src={pkg.meta?.icon}
                                    size={22}
                                  />
                                </span>
                              </button>
                            </Tooltip>
                          )
                        })}
                      </div>

                      {hasOverflow && (
                        <div className={css.scrollbarRow}>
                          <button
                            type="button"
                            className={css.scrollArrow}
                            disabled={!canScrollLeft}
                            onClick={() => { scrollCarousel(-220) }}
                            aria-label="Scroll left"
                          >
                            <IconChevronLeftOutlineMedium size={14} />
                          </button>

                          <div
                            ref={trackRef}
                            className={css.scrollTrack}
                            onClick={handleTrackClick}
                          >
                            <div
                              className={css.scrollThumb}
                              style={{
                                left: `${thumbLeftPct}%`,
                                width: `${thumbWidthPct}%`,
                              }}
                              onMouseDown={handleThumbMouseDown}
                            />
                          </div>

                          <button
                            type="button"
                            className={css.scrollArrow}
                            disabled={!canScrollRight}
                            onClick={() => { scrollCarousel(220) }}
                            aria-label="Scroll right"
                          >
                            <IconChevronRightOutlineRegular size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className={css.platformsCatalogWrapper}>
                    {searchQuery ? (
                      (() => {
                        const normalized = searchQuery.trim().toLowerCase()
                        const filteredPlatforms = PLATFORMS_CATALOG.filter(item =>
                          item.name.toLowerCase().includes(normalized) ||
                          item.category.toLowerCase().includes(normalized) ||
                          item.description.toLowerCase().includes(normalized),
                        )
                        const filteredPackages = userInstalled.filter((pkg) => {
                          const tInfo = packageText(pkg, resolveText)
                          return pkg.name.toLowerCase().includes(normalized) ||
                            tInfo.title.toLowerCase().includes(normalized) ||
                            (tInfo.description?.toLowerCase().includes(normalized) ?? false) ||
                            (pkg.description?.toLowerCase().includes(normalized) ?? false)
                        })
                        if (filteredPlatforms.length === 0 && filteredPackages.length === 0) {
                          return <p className={css.empty}>{t('partsFilterEmpty')}</p>
                        }
                        return (
                          <div className={css.platformCategorySection}>
                            <div className={css.platformCategoryHead}>
                              <h3 className={css.platformCategoryTitle}>
                                Results ({filteredPlatforms.length + filteredPackages.length})
                              </h3>
                            </div>
                            <div className={css.platformGrid}>
                              {filteredPackages.map(renderPackageCardAsPlatform)}
                              {filteredPlatforms.map(renderPlatformCard)}
                            </div>
                          </div>
                        )
                      })()
                    ) : (
                      <>
                        {userInstalled.length > 0 && (
                          <div className={css.platformCategorySection}>
                            <button
                              type="button"
                              className={css.platformCategoryHead}
                              onClick={() => { toggleCategory('__installed__') }}
                              aria-expanded={userInstalled.length <= 6 || !!expandedCategories['__installed__']}
                            >
                              <h3 className={css.platformCategoryTitle}>Installed Plugins ({userInstalled.length})</h3>
                              {userInstalled.length > 6 && (
                                <IconChevronRightOutlineRegular
                                  className={`${css.platformCategoryChevron}${expandedCategories['__installed__'] ? ` ${css.platformCategoryChevronExpanded}` : ''}`}
                                  aria-hidden="true"
                                />
                              )}
                            </button>
                            <div className={css.platformGrid}>
                              {(expandedCategories['__installed__'] ? userInstalled : userInstalled.slice(0, 6)).map(renderPackageCardAsPlatform)}
                            </div>
                          </div>
                        )}
                        {/* Categories */}
                        {PLATFORM_CATEGORIES.map((category) => {
                          const items = PLATFORMS_CATALOG.filter(p => p.category === category)
                          if (items.length === 0) return null
                          const isExpanded = !!expandedCategories[category]
                          const visibleItems = isExpanded ? items : items.slice(0, 6)
                          return (
                            <div key={category} className={css.platformCategorySection}>
                              <button
                                type="button"
                                className={css.platformCategoryHead}
                                onClick={() => { toggleCategory(category) }}
                                aria-expanded={isExpanded}
                              >
                                <h3 className={css.platformCategoryTitle}>{category}</h3>
                                <IconChevronRightOutlineRegular
                                  className={`${css.platformCategoryChevron}${isExpanded ? ` ${css.platformCategoryChevronExpanded}` : ''}`}
                                  aria-hidden="true"
                                />
                              </button>
                              <div className={css.platformGrid}>
                                {visibleItems.map(renderPlatformCard)}
                              </div>
                            </div>
                          )
                        })}
                      </>
                    )}
                  </div>
                </>
              )}
              {state.status === 'error' && !refreshing ? (
                <div className={css.failure}>
                  <p className={css.statusWithDot} role="alert">
                    <StateDot state="error" />{t(state.refreshStatus === 'failed' ? 'refreshError' : 'error')}
                  </p>
                  <Button variant="outline" size="sm" onClick={props.refresh}>{t('retry')}</Button>
                </div>
              ) : null}
            </div>
          )
          : (
            basicCards.length === 0 && official.length === 0 && mine.length === 0 && state.status !== 'error'
              ? <div className={css.installedPanel} {...installedPanel}><p className={css.empty}>{t('empty')}</p></div>
              : (
                <div className={css.installedPanel} {...installedPanel}>
                  {showsMoreList ? (
                    <section className={css.group} data-plugin-scope="global" data-plugin-group="more">
                      <ul className={css.cards}>{visibleMore.map(packageCard)}</ul>
                    </section>
                  ) : (
                    <>
                      {renderGroup('basic', t('basicTitle'), basicCards)}
                      {renderGroup('extensions', t('extensionsTitle'), visibleExtensions.map(packageCard))}
                      {renderGroup('bundles', t('bundlesTitle'), visibleMine.map(packageCard))}
                      {basicCards.length === 0 && visibleExtensions.length === 0 && visibleMine.length === 0 ? (
                        <p className={css.empty}>{searchQuery ? t('partsFilterEmpty') : t('empty')}</p>
                      ) : null}
                    </>
                  )}
                  {state.status === 'error' && !refreshing ? (
                    <div className={css.failure}>
                      <p className={css.statusWithDot} role="alert">
                        <StateDot state="error" />{t(state.refreshStatus === 'failed' ? 'refreshError' : 'error')}
                      </p>
                      <Button variant="outline" size="sm" onClick={props.refresh}>{t('retry')}</Button>
                    </div>
                  ) : null}
                </div>
              )
          )
        : null}
      {showsCards && activated !== undefined && !state.install.open
        ? renderSlot('plugins.bundle.activation', {
          packageName: activated.name,
          onDismiss: () => { setActivation(null) },
          onOpenDetails: () => {
            setActivation(null)
            setView({ kind: 'package', name: activated.name, ...showsMoreList ? { from: 'more' } : {} })
          },
        }, { entryKey: activated.name }) : null}
      <InstallDialog
        install={state.install}
        t={t}
        onClose={props.closeInstall}
        onEditSpec={props.editInstallSpec}
        onRun={props.runInstall}
        onCancel={props.cancelInstall}
        onReconcile={props.reconcileInstall}
        onToggleDetails={props.toggleInstallDetails}
        onEnableNow={() => { setActivation(state.install.installed); props.enableInstalled() }}
        onApproveBuilds={props.approveBuildsAndRetry}
        onToggleRegistry={props.toggleRegistryOptions}
        onChooseRegistry={props.chooseRegistry}
        onChangeRegistry={props.changeRegistry}
        onUseGithubMirror={props.useGithubMirror}
      />
      {state.confirm === null
        ? null
        : (
          <ConfirmDialog
            name={packageText(
              state.packages.find(pkg => pkg.name === state.confirm?.packageName) ?? { name: state.confirm.packageName },
              resolveText,
            ).title}
            t={t}
            onConfirm={props.confirm}
            onCancel={props.cancelConfirm}
          />
        )}
      {mcpToast !== null && (
        <Toast
          text={mcpToast}
          tone="success"
          onDone={() => { setMcpToast(null) }}
        />
      )}
      <CustomMcpModal
        open={customMcpOpen}
        onClose={() => { setCustomMcpOpen(false) }}
        t={t}
        onSave={handleSaveCustomMcp}
      />
      <ConnectPlatformModal
        open={connectModalPlatform !== null}
        platform={connectModalPlatform}
        existingCredential={connectModalPlatform ? (platformCredentials[connectModalPlatform.id] ?? null) : null}
        onClose={() => { setConnectModalPlatform(null) }}
        onSave={(cred) => {
          if (connectModalPlatform) {
            savePlatformCredential(connectModalPlatform.id, cred)
            const resolvedApiKey = cred.apiKey ||
              cred.fields['apiKey'] ||
              cred.fields['token'] ||
              cred.fields['apiToken'] ||
              cred.fields['password'] ||
              cred.fields['authToken'] ||
              Object.values(cred.fields)[0] ||
              ''
            const resolvedSecondary = cred.secondaryKey ||
              cred.fields['projectUrl'] ||
              cred.fields['host'] ||
              cred.fields['instanceUrl'] ||
              cred.fields['baseUrl'] ||
              undefined

            setPlatformCredentials(prev => ({
              ...prev,
              [connectModalPlatform.id]: {
                apiKey: resolvedApiKey,
                ...(resolvedSecondary ? { secondaryKey: resolvedSecondary } : {}),
                fields: cred.fields,
                connectedAt: Date.now(),
              },
            }))
            if (!installedPlatformIds.includes(connectModalPlatform.id)) {
              setInstalledPlatformIds((prev) => {
                const next = [...prev, connectModalPlatform.id]
                try {
                  localStorage.setItem('dsh_installed_platform_ids', JSON.stringify(next))
                } catch { /* ignore */ }
                return next
              })
            }
            syncPlatformToHost({
              platformId: connectModalPlatform.id,
              installed: true,
              enabled: !disabledPlatformIds.includes(connectModalPlatform.id),
              credential: {
                apiKey: resolvedApiKey,
                ...(resolvedSecondary ? { secondaryKey: resolvedSecondary } : {}),
                fields: cred.fields,
              },
            })
            setMcpToast(t('platformConnectionSuccess'))
          }
          setConnectModalPlatform(null)
        }}
        onDisconnect={() => {
          if (connectModalPlatform) {
            removePlatformCredential(connectModalPlatform.id)
            setPlatformCredentials((prev) => {
              const { [connectModalPlatform.id]: _, ...remaining } = prev
              return remaining
            })
            setInstalledPlatformIds((prev) => {
              const next = prev.filter(id => id !== connectModalPlatform.id)
              try {
                localStorage.setItem('dsh_installed_platform_ids', JSON.stringify(next))
              } catch { /* ignore */ }
              return next
            })
            if (hostIntegrations) {
              void hostIntegrations.removePlatform(connectModalPlatform.id).then(applyHostSnapshot).catch(() => undefined)
            }
          }
          setConnectModalPlatform(null)
        }}
        t={t}
      />
    </section>
  )
}

/** Props passed by the settings.section slot engine. */
export type PluginManagerSectionProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'pluginManager'>
  & InjectFace<PluginManagerFace & {
    initialSettingsView?: boolean
    onBrowseDirectory?: () => void
    renderAddActions?: (owner: { onDismiss: () => void }) => ReactNode
  }>
  & PropsStore<ReturnType<typeof createNavigationStore>>

/** Section component mounted in settings.section */
export function PluginManagerSection(props: PluginManagerSectionProps): ReactNode {
  const handleBrowseDirectory = (): void => {
    props.onBrowseDirectory?.()
  }
  const pageProps: PluginManagerPageProps = {
    ...props,
    onBrowseDirectory: handleBrowseDirectory,
    renderSlot: (key, owner) => {
      if (
        key === 'plugins.add.actions'
        && props.renderAddActions
        && typeof owner === 'object'
        && owner !== null
        && 'onDismiss' in owner
        && typeof owner.onDismiss === 'function'
      ) {
        return props.renderAddActions({ onDismiss: owner.onDismiss as () => void })
      }
      return null
    },
  }
  return <PluginManagerPage {...pageProps} />
}
