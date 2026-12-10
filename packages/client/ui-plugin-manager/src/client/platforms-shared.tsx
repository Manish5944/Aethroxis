/**
 * Shared platform integration state, catalog cards, and detail wrapper
 * used by the Plugins view and Plugins Settings view.
 */

import { useEffect, useState, type ReactNode } from 'react'
import {
  IconChevronRightOutlineRegular,
  IconNewChatOutlineRegular,
  IconPlusOutlineMedium,
  IconSettingsOutlineRegular,
  IconTrashOutlineRegular,
  StateDot,
  Switch,
} from '@aethroxis/client-ui-primitives'
import type {
  CommunityAppVersionInfo,
  CommunityInstallProgress,
  McpLiveStatus,
  PlatformIntegrationsSnapshot,
  SyncPlatformStateInput,
} from '../shared/platform-integrations-types.ts'
import {
  findCommunityApp,
  isCommunityApp,
  type CommunityAppSpec,
} from '../shared/community-apps-catalog.ts'
import type { CustomMcpServerConfig } from './custom-mcp-store.ts'
import { PlatformDetail } from './PlatformDetail.tsx'
import type { PlatformIntegrationsFace } from './platform-integrations-bridge.ts'
import {
  PLATFORM_CATEGORIES,
  PLATFORMS_CATALOG,
  createPlatformDraft,
  type PlatformCatalogItem,
} from './platforms-catalog.ts'
import type { Translate } from './presentation.ts'
import css from './PluginManagerPage.module.css'

const STORAGE_INSTALLED_PLATFORMS = 'dsh_installed_platform_ids'
const STORAGE_DISABLED_PLATFORMS = 'dsh_disabled_platform_ids'
const INITIAL_CATEGORY_LIMIT = 6

function readStoredIds(key: string): string[] | null {
  try {
    const saved = typeof window !== 'undefined' ? localStorage.getItem(key) : null
    if (saved) {
      const parsed: unknown = JSON.parse(saved)
      if (Array.isArray(parsed)) {
        return parsed.filter((x): x is string => typeof x === 'string')
      }
    }
  } catch { /* ignore storage errors */ }
  return null
}

function writeStoredIds(key: string, ids: readonly string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(ids))
  } catch { /* ignore storage errors */ }
}

/** Three horizontal dots icon for the platform card more options button. */
export function IconThreeDots({ size = 16, className }: {
  readonly size?: number
  readonly className?: string | undefined
}): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" className={className} aria-hidden="true">
      <circle cx="3" cy="8" r="1.5" />
      <circle cx="8" cy="8" r="1.5" />
      <circle cx="13" cy="8" r="1.5" />
    </svg>
  )
}

/** New chat / task icon for the "Try now" menu action. */
export function IconTryChat({ size = 16, className }: {
  readonly size?: number
  readonly className?: string | undefined
}): ReactNode {
  return <IconNewChatOutlineRegular size={size} className={className} />
}

/** Hook options for managing catalog platform toggles, Host sync, and category expansion. */
export interface PlatformIntegrationsOptions {
  /** Optional Host integration bridge over Typert Remote. */
  readonly hostIntegrations?: PlatformIntegrationsFace | undefined
  /** Launcher to start a chat session with a platform reference draft. */
  readonly startSession?: ((options?: { prompt?: unknown; clearPreviousDraft?: boolean }) => void) | undefined
  /** Fallback panel selector if startSession is absent. */
  readonly selectPanel?: ((id: string | null) => void) | undefined
  /** Localization dictionary helper. */
  readonly t: Translate
  /** Notification callback for connect/disconnect messages. */
  readonly onToast: (message: string) => void
  /** Optional listener invoked when Host returns synced custom MCP configs. */
  readonly onCustomMcpsSnapshot?: ((servers: readonly CustomMcpServerConfig[]) => void) | undefined
}

/** Interactive state and handlers returned by `usePlatformIntegrationsState`. */
export interface PlatformIntegrationsState {
  readonly installedPlatformIds: string[]
  readonly installedPlatforms: PlatformCatalogItem[]
  readonly disabledPlatformIds: string[]
  readonly openMenuId: string | null
  readonly setOpenMenuId: (updater: string | null | ((prev: string | null) => string | null)) => void
  readonly expandedCategories: Record<string, boolean>
  readonly toggleCategory: (categoryKey: string) => void
  readonly togglePlatformEnabled: (platformId: string, enabled?: boolean) => void
  readonly toggleInstallPlatform: (platformId: string) => void
  readonly uninstallPlatform: (platformId: string) => void
  readonly syncPlatformToHost: (input: SyncPlatformStateInput) => void
  readonly applyHostSnapshot: (snap: PlatformIntegrationsSnapshot) => void
  readonly refreshCommunityVersions: (force?: boolean) => void
  readonly communityVersions: Readonly<Record<string, CommunityAppVersionInfo>>
  readonly communityMcpStatuses: Readonly<Record<string, McpLiveStatus>>
  readonly installingPlatformIds: readonly string[]
  readonly communityInstallProgress: Readonly<Record<string, CommunityInstallProgress>>
  readonly handleLaunchPlatform: (item: PlatformCatalogItem, commandName?: string) => void
}

/**
 * Manages connected platform state, local persistence, Host snapshot sync,
 * and catalog category expansion without requiring API keys or credential forms.
 * @param options - Host bridge, session launcher, toast notifier, and translator.
 * @returns Shared platform integration state and callbacks.
 */
export function usePlatformIntegrationsState({
  hostIntegrations,
  startSession,
  selectPanel,
  t,
  onToast,
  onCustomMcpsSnapshot,
}: PlatformIntegrationsOptions): PlatformIntegrationsState {
  const [installedPlatformIds, setInstalledPlatformIds] = useState<string[]>(() => {
    // Community apps must reflect genuine Host runtime installation, never stale localStorage.
    return (readStoredIds(STORAGE_INSTALLED_PLATFORMS) ?? []).filter(id => !isCommunityApp(id))
  })
  const [disabledPlatformIds, setDisabledPlatformIds] = useState<string[]>(() => {
    return readStoredIds(STORAGE_DISABLED_PLATFORMS) ?? []
  })
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({})
  const [communityVersions, setCommunityVersions] = useState<Readonly<Record<string, CommunityAppVersionInfo>>>({})
  const [communityMcpStatuses, setCommunityMcpStatuses] = useState<Readonly<Record<string, McpLiveStatus>>>({})
  const [installingPlatformIds, setInstallingPlatformIds] = useState<string[]>([])
  const [communityInstallProgress, setCommunityInstallProgress] = useState<Readonly<Record<string, CommunityInstallProgress>>>({})

  const toggleCategory = (categoryKey: string): void => {
    setExpandedCategories(prev => ({
      ...prev,
      [categoryKey]: !prev[categoryKey],
    }))
  }

  const applyHostSnapshot = (snap: PlatformIntegrationsSnapshot): void => {
    const knownDisabled = new Map<string, boolean>()
    const hostInstalled: string[] = []
    const hostDisabled: string[] = []
    for (const p of snap.platforms) {
      knownDisabled.set(p.platformId, !p.enabled)
      if (p.installed) {
        hostInstalled.push(p.platformId)
        if (!p.enabled) hostDisabled.push(p.platformId)
      }
    }
    setInstalledPlatformIds((prev) => {
      const nonCommunityPrev = prev.filter(id => !isCommunityApp(id))
      const merged = [...new Set([...nonCommunityPrev, ...hostInstalled])]
      writeStoredIds(STORAGE_INSTALLED_PLATFORMS, merged)
      return merged
    })
    setDisabledPlatformIds((prev) => {
      const next = prev.filter(id => !knownDisabled.has(id) && !isCommunityApp(id))
      for (const id of hostDisabled) {
        if (!next.includes(id)) next.push(id)
      }
      writeStoredIds(STORAGE_DISABLED_PLATFORMS, next)
      return next
    })
    if (snap.customMcps.length > 0) {
      onCustomMcpsSnapshot?.(snap.customMcps.map(m => m.config))
    }
    if (snap.communityVersions !== undefined) {
      setCommunityVersions(snap.communityVersions)
    }
    if (snap.communityMcpStatuses !== undefined) {
      setCommunityMcpStatuses(snap.communityMcpStatuses)
    }
    if (snap.communityInstallProgress !== undefined) {
      setCommunityInstallProgress(snap.communityInstallProgress)
    }
  }

  const refreshCommunityVersions = (force = false): void => {
    const refreshFn = hostIntegrations?.refreshCommunityVersions
    if (!refreshFn) return
    void refreshFn(force).then(applyHostSnapshot).catch(() => undefined)
  }

  const syncPlatformToHost = (input: SyncPlatformStateInput): void => {
    if (!hostIntegrations) return
    void hostIntegrations.syncPlatformState(input).then(applyHostSnapshot).catch(() => undefined)
  }

  const togglePlatformEnabled = (platformId: string, enabled?: boolean): void => {
    setDisabledPlatformIds((prev) => {
      const isCurrentlyDisabled = prev.includes(platformId)
      const shouldBeDisabled = enabled !== undefined ? !enabled : !isCurrentlyDisabled
      const next = shouldBeDisabled
        ? (isCurrentlyDisabled ? prev : [...prev, platformId])
        : prev.filter(id => id !== platformId)
      writeStoredIds(STORAGE_DISABLED_PLATFORMS, next)
      syncPlatformToHost({
        platformId,
        installed: installedPlatformIds.includes(platformId),
        enabled: !shouldBeDisabled,
      })
      return next
    })
  }

  const uninstallPlatform = (platformId: string): void => {
    setInstalledPlatformIds((prev) => {
      const next = prev.filter(id => id !== platformId)
      writeStoredIds(STORAGE_INSTALLED_PLATFORMS, next)
      return next
    })
    setDisabledPlatformIds((prev) => {
      if (!prev.includes(platformId)) return prev
      const next = prev.filter(id => id !== platformId)
      writeStoredIds(STORAGE_DISABLED_PLATFORMS, next)
      return next
    })
    if (hostIntegrations) {
      void hostIntegrations.removePlatform(platformId).then(applyHostSnapshot).catch(() => undefined)
    }
  }

  const toggleInstallPlatform = (platformId: string): void => {
    if (installedPlatformIds.includes(platformId)) {
      uninstallPlatform(platformId)
      return
    }
    if (isCommunityApp(platformId)) {
      const communitySpec = findCommunityApp(platformId)
      if (!hostIntegrations?.installCommunityPlatform) {
        onToast(t('platformInstallFailed', {
          name: communitySpec?.name ?? platformId,
          reason: 'Host installer service is unavailable',
        }))
        return
      }
      if (installingPlatformIds.includes(platformId)) return
      setInstallingPlatformIds(prev => prev.includes(platformId) ? prev : [...prev, platformId])
      const pollTimer = setInterval(() => {
        void hostIntegrations.getState().then(applyHostSnapshot).catch(() => undefined)
      }, 350)
      const installRemote = hostIntegrations.installCommunityPlatform
      const runInstallWithReconnect = async (): Promise<PlatformIntegrationsSnapshot> => {
        try {
          return await installRemote(platformId)
        } catch (err: unknown) {
          // Node http.Server can drop long idle unary POST calls (default 5 min requestTimeout);
          // if the Host download is still active, re-attach to the same in-flight task.
          const latest = await hostIntegrations.getState().catch(() => null)
          if (latest !== null) {
            applyHostSnapshot(latest)
            if (latest.platforms.some(p => p.platformId === platformId && p.installed)) {
              return latest
            }
            if (latest.communityInstallProgress?.[platformId] !== undefined) {
              return await runInstallWithReconnect()
            }
          }
          throw err
        }
      }
      void runInstallWithReconnect()
        .then((snap) => {
          applyHostSnapshot(snap)
          onToast(t('platformConnectionSuccess'))
        })
        .catch((err: unknown) => {
          const reason = err instanceof Error ? err.message : String(err)
          onToast(t('platformInstallFailed', { name: communitySpec?.name ?? platformId, reason }))
        })
        .finally(() => {
          clearInterval(pollTimer)
          setInstallingPlatformIds(prev => prev.filter(id => id !== platformId))
          setCommunityInstallProgress((prev) => {
            if (!(platformId in prev)) return prev
            return Object.fromEntries(Object.entries(prev).filter(([k]) => k !== platformId))
          })
        })
      return
    }
    setInstalledPlatformIds((prev) => {
      if (prev.includes(platformId)) return prev
      const next = [...prev, platformId]
      writeStoredIds(STORAGE_INSTALLED_PLATFORMS, next)
      return next
    })
    setDisabledPlatformIds((prev) => {
      if (!prev.includes(platformId)) return prev
      const next = prev.filter(id => id !== platformId)
      writeStoredIds(STORAGE_DISABLED_PLATFORMS, next)
      return next
    })
    syncPlatformToHost({
      platformId,
      installed: true,
      enabled: true,
    })
    onToast(t('platformConnectionSuccess'))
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
        if (known.has(id) || isCommunityApp(id)) continue
        const nextSnap = await hostIntegrations.syncPlatformState({
          platformId: id,
          installed: true,
          enabled: !disabledPlatformIds.includes(id),
        }).catch(() => null)
        if (!isAborted() && nextSnap !== null) {
          applyHostSnapshot(nextSnap)
        }
      }
    }).catch(() => undefined)
    return () => { controller.abort() }
  }, [hostIntegrations])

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

  const handleLaunchPlatform = (item: PlatformCatalogItem, commandName?: string): void => {
    const communityApp: CommunityAppSpec | undefined = findCommunityApp(item.id)
    let draft: string | ReturnType<typeof createPlatformDraft>
    if (communityApp !== undefined) {
      const liveTools = communityMcpStatuses[communityApp.id]?.toolNames ?? []
      if (liveTools.length > 0 && communityApp.id !== 'artcraft-vectorcraft') {
        const toolList = liveTools.slice(0, 12).join(', ')
        draft = commandName === 'open'
          ? `Open ${communityApp.name} using the active MCP tools (${toolList}) and help me inspect or build a project in the workspace.`
          : `Use ${communityApp.name} (${communityApp.description}) with the active MCP tools (${toolList}) to create, edit, and export a project in the workspace.`
      } else if (communityApp.id === 'artcraft-vectorcraft') {
        const toolList = liveTools.length > 0
          ? liveTools.slice(0, 12).join(', ')
          : `mcp__${communityApp.serverName}__open, mcp__${communityApp.serverName}__new_document, mcp__${communityApp.serverName}__add_elements, mcp__${communityApp.serverName}__inspect_document, mcp__${communityApp.serverName}__export_svg`
        draft = commandName === 'open'
          ? `Open ${communityApp.name} using the active MCP tools (${toolList}) and help me inspect or build a project in the workspace.`
          : `Use ${communityApp.name} (${communityApp.description}) with the active MCP tools (${toolList}) to create and refine a vector project in the workspace.`
      } else {
        draft = commandName === 'open'
          ? `Open ${communityApp.name} using the active MCP tools (mcp__${communityApp.serverName}__open, mcp__${communityApp.serverName}__new_document, mcp__${communityApp.serverName}__add_items, mcp__${communityApp.serverName}__update_document, mcp__${communityApp.serverName}__inspect_document, mcp__${communityApp.serverName}__export_output) and help me inspect or build a project in the workspace.`
          : `Use ${communityApp.name} (${communityApp.description}) with the active MCP tools (mcp__${communityApp.serverName}__new_document, mcp__${communityApp.serverName}__add_items, mcp__${communityApp.serverName}__update_document, mcp__${communityApp.serverName}__inspect_document, mcp__${communityApp.serverName}__export_output, mcp__${communityApp.serverName}__open) to create, edit, and export a project in the workspace.`
      }
    } else {
      draft = createPlatformDraft(item)
    }
    if (typeof startSession === 'function') {
      startSession({ prompt: draft, clearPreviousDraft: true })
      return
    }
    if (typeof selectPanel === 'function') {
      selectPanel(null)
    }
  }

  const installedPlatforms = installedPlatformIds
    .map(id => PLATFORMS_CATALOG.find(p => p.id === id) ?? findCommunityApp(id))
    .filter((p): p is PlatformCatalogItem => p !== undefined)

  return {
    installedPlatformIds,
    installedPlatforms,
    disabledPlatformIds,
    openMenuId,
    setOpenMenuId,
    expandedCategories,
    toggleCategory,
    togglePlatformEnabled,
    toggleInstallPlatform,
    uninstallPlatform,
    syncPlatformToHost,
    applyHostSnapshot,
    refreshCommunityVersions,
    communityVersions,
    communityMcpStatuses,
    installingPlatformIds,
    communityInstallProgress,
    handleLaunchPlatform,
  }
}

/** Single catalog platform card with logo icon, name/description, hover options menu to the left of an on/off switch, or add button. */
export function PlatformCard({
  item,
  isInstalled,
  isInstalling = false,
  installProgress,
  isEnabled,
  menuOpen,
  t,
  onOpen,
  onToggleMenu,
  onToggleEnabled,
  onTryNow,
  onConnect,
  onUninstall,
}: {
  readonly item: PlatformCatalogItem
  readonly isInstalled: boolean
  readonly isInstalling?: boolean | undefined
  readonly installProgress?: CommunityInstallProgress | undefined
  readonly isEnabled: boolean
  readonly menuOpen: boolean
  readonly t: Translate
  readonly onOpen: () => void
  readonly onToggleMenu: () => void
  readonly onToggleEnabled: (enabled: boolean) => void
  readonly onTryNow: () => void
  readonly onConnect: () => void
  readonly onUninstall: () => void
}): ReactNode {
  return (
    <div
      className={css.platformCard}
      data-platform-card={item.id}
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onOpen()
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
            <div className={css.platformCardMenuWrap}>
              <button
                type="button"
                className={css.platformDotsBtn}
                data-menu-open={menuOpen ? 'true' : undefined}
                aria-label={t('platformOptionsAria', { name: item.name })}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                onClick={(e) => {
                  e.stopPropagation()
                  onToggleMenu()
                }}
              >
                <IconThreeDots size={16} />
              </button>

              {menuOpen && (
                <div
                  className={css.platformContextMenu}
                  role="menu"
                  onClick={(e) => { e.stopPropagation() }}
                >
                  <button
                    type="button"
                    className={css.contextMenuItem}
                    role="menuitem"
                    onClick={onTryNow}
                  >
                    <IconTryChat size={16} className={css.contextMenuIcon} />
                    <span>{t('platformTryNowAction')}</span>
                  </button>

                  <button
                    type="button"
                    className={css.contextMenuItem}
                    role="menuitem"
                    onClick={onOpen}
                  >
                    <IconSettingsOutlineRegular size={16} className={css.contextMenuIcon} />
                    <span>{t('platformConfigureAction')}</span>
                  </button>

                  <div className={css.contextMenuDivider} />

                  <button
                    type="button"
                    className={`${css.contextMenuItem} ${css.contextMenuItemDanger}`}
                    role="menuitem"
                    onClick={onUninstall}
                  >
                    <IconTrashOutlineRegular size={16} className={css.contextMenuIcon} />
                    <span>{t('platformUninstallAction')}</span>
                  </button>
                </div>
              )}
            </div>

            <Switch
              checked={isEnabled}
              label={item.name}
              onChange={onToggleEnabled}
            />
          </>
        ) : isInstalling ? (
          <span className={css.platformInstallingBadge} data-platform-installing={item.id}>
            <StateDot state="ongoing" size={12} />
            <span>{installProgress ? `${installProgress.percent}%` : '…'}</span>
          </span>
        ) : (
          <button
            type="button"
            className={css.platformPlusBtn}
            aria-label={t('platformConnectAria', { name: item.name })}
            title={t('platformConnectAria', { name: item.name })}
            onClick={(e) => {
              e.stopPropagation()
              onConnect()
            }}
          >
            <IconPlusOutlineMedium size={18} className={css.platformPlusIcon} />
          </button>
        )}
      </div>
    </div>
  )
}

/**
 * Filter `PLATFORMS_CATALOG` by a user search query.
 * @param query - Raw search string from the search input.
 * @returns Matching platform catalog items.
 */
export function filterPlatformCatalog(query: string): PlatformCatalogItem[] {
  const normalized = query.trim().toLowerCase()
  if (!normalized) return [...PLATFORMS_CATALOG]
  return PLATFORMS_CATALOG.filter(item =>
    item.name.toLowerCase().includes(normalized) ||
    item.category.toLowerCase().includes(normalized) ||
    item.description.toLowerCase().includes(normalized),
  )
}

/** Collapsible category grid and search results for all catalog platforms. */
export function PlatformCatalogSections({
  platforms,
  searchQuery,
  hideEmpty = false,
  leadingSearchSection,
  leadingCategorySection,
  catalog = PLATFORMS_CATALOG,
  categories = PLATFORM_CATEGORIES,
  filterItems = filterPlatformCatalog,
  initialLimit = INITIAL_CATEGORY_LIMIT,
  t,
  onOpenPlatform,
}: {
  readonly platforms: PlatformIntegrationsState
  readonly searchQuery: string
  readonly hideEmpty?: boolean | undefined
  readonly leadingSearchSection?: ReactNode | undefined
  readonly leadingCategorySection?: ReactNode | undefined
  readonly catalog?: readonly PlatformCatalogItem[] | undefined
  readonly categories?: readonly string[] | undefined
  readonly filterItems?: ((query: string) => readonly PlatformCatalogItem[]) | undefined
  readonly initialLimit?: number | undefined
  readonly t: Translate
  readonly onOpenPlatform: (platformId: string) => void
}): ReactNode {
  const renderCard = (item: PlatformCatalogItem): ReactNode => (
    <PlatformCard
      key={item.id}
      item={item}
      isInstalled={platforms.installedPlatformIds.includes(item.id)}
      isInstalling={platforms.installingPlatformIds.includes(item.id)}
      installProgress={platforms.communityInstallProgress[item.id]}
      isEnabled={!platforms.disabledPlatformIds.includes(item.id)}
      menuOpen={platforms.openMenuId === item.id}
      t={t}
      onOpen={() => {
        platforms.setOpenMenuId(null)
        onOpenPlatform(item.id)
      }}
      onToggleMenu={() => {
        platforms.setOpenMenuId(prev => prev === item.id ? null : item.id)
      }}
      onToggleEnabled={(enabled) => {
        platforms.togglePlatformEnabled(item.id, enabled)
      }}
      onTryNow={() => {
        platforms.setOpenMenuId(null)
        platforms.handleLaunchPlatform(item)
      }}
      onConnect={() => {
        platforms.toggleInstallPlatform(item.id)
      }}
      onUninstall={() => {
        platforms.toggleInstallPlatform(item.id)
        platforms.setOpenMenuId(null)
      }}
    />
  )

  return (
    <div className={css.platformsCatalogWrapper}>
      {searchQuery ? (
        (() => {
          const q = searchQuery.trim().toLowerCase()
          const filteredPlatforms = filterItems === filterPlatformCatalog && catalog !== PLATFORMS_CATALOG
            ? catalog.filter(item =>
              item.name.toLowerCase().includes(q)
              || item.description.toLowerCase().includes(q)
              || item.category.toLowerCase().includes(q))
            : filterItems(searchQuery)
          return (
            <>
              {leadingSearchSection}
              {filteredPlatforms.length === 0 ? (
                hideEmpty ? null : <p className={css.empty}>{t('partsFilterEmpty')}</p>
              ) : (
                <div className={css.platformCategorySection}>
                  <div className={css.platformCategoryHead}>
                    <h3 className={css.platformCategoryTitle}>
                      {t('platformResultsHeading', { count: filteredPlatforms.length })}
                    </h3>
                  </div>
                  <div className={css.platformGrid}>
                    {filteredPlatforms.map(renderCard)}
                  </div>
                </div>
              )}
            </>
          )
        })()
      ) : (
        <>
          {leadingCategorySection}
          {categories.map((category) => {
            const items = catalog.filter(p => p.category === category)
            if (items.length === 0) return null
            const isExpanded = !!platforms.expandedCategories[category] || initialLimit >= items.length
            const visibleItems = isExpanded ? items : items.slice(0, initialLimit)
            return (
              <div key={category} className={css.platformCategorySection}>
                <button
                  type="button"
                  className={css.platformCategoryHead}
                  onClick={() => { platforms.toggleCategory(category) }}
                  aria-expanded={isExpanded}
                >
                  <h3 className={css.platformCategoryTitle}>{category}</h3>
                  {initialLimit >= items.length ? null : (
                    <IconChevronRightOutlineRegular
                      className={`${css.platformCategoryChevron}${isExpanded ? ` ${css.platformCategoryChevronExpanded}` : ''}`}
                      aria-hidden="true"
                    />
                  )}
                </button>
                <div className={css.platformGrid}>
                  {visibleItems.map(renderCard)}
                </div>
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}

/** Connected platform detail page wired to `PlatformIntegrationsState`. */
export function ConnectedPlatformDetail({
  platform,
  platforms,
  crumbText,
  t,
  onBack,
  onOpenSettings,
  onToast,
  onUninstalled,
}: {
  readonly platform: PlatformCatalogItem
  readonly platforms: PlatformIntegrationsState
  readonly crumbText?: string | undefined
  readonly t: Translate
  readonly onBack: () => void
  readonly onOpenSettings: () => void
  readonly onToast: (message: string) => void
  readonly onUninstalled: () => void
}): ReactNode {
  return (
    <PlatformDetail
      platform={platform}
      crumbText={crumbText}
      versionInfo={platforms.communityVersions[platform.id]}
      mcpStatus={platforms.communityMcpStatuses[platform.id]}
      isEnabled={!platforms.disabledPlatformIds.includes(platform.id)}
      isInstalled={platforms.installedPlatformIds.includes(platform.id)}
      isInstalling={platforms.installingPlatformIds.includes(platform.id)}
      installProgress={platforms.communityInstallProgress[platform.id]}
      t={t}
      onBack={onBack}
      onToggleEnabled={(enabled) => {
        platforms.togglePlatformEnabled(platform.id, enabled)
      }}
      onSettings={onOpenSettings}
      onInstall={() => {
        if (!platforms.installedPlatformIds.includes(platform.id)) {
          platforms.toggleInstallPlatform(platform.id)
        }
      }}
      onTryNow={(commandName) => {
        platforms.handleLaunchPlatform(platform, commandName)
      }}
      onToast={onToast}
      onUninstall={() => {
        platforms.uninstallPlatform(platform.id)
        onUninstalled()
      }}
    />
  )
}
