/**
 * Shared platform integration state, catalog cards, detail wrapper, and
 * credential modal used by both Plugins and Settings Tools views.
 */

import { useEffect, useState, type ReactNode } from 'react'
import {
  IconChevronRightOutlineRegular,
  IconNewChatOutlineRegular,
  IconPlusOutlineMedium,
  IconSettingsOutlineRegular,
  IconTrashOutlineRegular,
} from '@aethroxis/client-ui-primitives'
import type {
  PlatformIntegrationsSnapshot,
  RedactedPlatformState,
  SyncPlatformStateInput,
} from '../shared/platform-integrations-types.ts'
import type { CustomMcpServerConfig } from './custom-mcp-store.ts'
import { ConnectPlatformModal } from './ConnectPlatformModal.tsx'
import { PlatformDetail } from './PlatformDetail.tsx'
import type { PlatformIntegrationsFace } from './platform-integrations-bridge.ts'
import {
  loadPlatformCredentials,
  removePlatformCredential,
  savePlatformCredential,
  type PlatformCredentialRecord,
} from './platform-credentials-store.ts'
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

/** Hook options for managing platform integrations, Host sync, and category expansion. */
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
  readonly platformCredentials: Record<string, PlatformCredentialRecord>
  readonly disabledPlatformIds: string[]
  readonly hostPlatformStates: Readonly<Record<string, RedactedPlatformState>>
  readonly connectModalPlatform: PlatformCatalogItem | null
  readonly setConnectModalPlatform: (platform: PlatformCatalogItem | null) => void
  readonly openMenuId: string | null
  readonly setOpenMenuId: (updater: string | null | ((prev: string | null) => string | null)) => void
  readonly expandedCategories: Record<string, boolean>
  readonly toggleCategory: (categoryKey: string) => void
  readonly togglePlatformEnabled: (platformId: string, enabled?: boolean) => void
  readonly toggleInstallPlatform: (platformId: string) => void
  readonly disconnectPlatform: (platformId: string) => void
  readonly uninstallPlatform: (platformId: string) => void
  readonly savePlatformCredentials: (platformId: string, cred: {
    apiKey?: string | undefined
    secondaryKey?: string | undefined
    fields: Record<string, string>
  }) => void
  readonly syncPlatformToHost: (input: SyncPlatformStateInput) => void
  readonly applyHostSnapshot: (snap: PlatformIntegrationsSnapshot) => void
  readonly handleLaunchPlatform: (item: PlatformCatalogItem, customPrompt?: string) => void
}

/**
 * Manages connected platform state, local persistence, Host snapshot sync,
 * credential updates, and catalog category expansion.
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
    return readStoredIds(STORAGE_INSTALLED_PLATFORMS) ?? Object.keys(loadPlatformCredentials())
  })
  const [platformCredentials, setPlatformCredentials] = useState<Record<string, PlatformCredentialRecord>>(() => {
    return loadPlatformCredentials()
  })
  const [disabledPlatformIds, setDisabledPlatformIds] = useState<string[]>(() => {
    return readStoredIds(STORAGE_DISABLED_PLATFORMS) ?? []
  })
  const [hostPlatformStates, setHostPlatformStates] = useState<Readonly<Record<string, RedactedPlatformState>>>({})
  const [connectModalPlatform, setConnectModalPlatform] = useState<PlatformCatalogItem | null>(null)
  const [openMenuId, setOpenMenuId] = useState<string | null>(null)
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({})

  const toggleCategory = (categoryKey: string): void => {
    setExpandedCategories(prev => ({
      ...prev,
      [categoryKey]: !prev[categoryKey],
    }))
  }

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
        writeStoredIds(STORAGE_INSTALLED_PLATFORMS, merged)
        return merged
      })
      setDisabledPlatformIds((prev) => {
        const next = prev.filter(id => !(id in map))
        for (const id of hostDisabled) {
          if (!next.includes(id)) next.push(id)
        }
        writeStoredIds(STORAGE_DISABLED_PLATFORMS, next)
        return next
      })
    }
    if (snap.customMcps.length > 0) {
      onCustomMcpsSnapshot?.(snap.customMcps.map(m => m.config))
    }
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
        installed: installedPlatformIds.includes(platformId) || platformCredentials[platformId] !== undefined,
        enabled: !shouldBeDisabled,
      })
      return next
    })
  }

  const uninstallPlatform = (platformId: string): void => {
    removePlatformCredential(platformId)
    setPlatformCredentials((curr) => {
      if (!curr[platformId]) return curr
      const { [platformId]: _, ...remaining } = curr
      return remaining
    })
    setInstalledPlatformIds((prev) => {
      const next = prev.filter(id => id !== platformId)
      writeStoredIds(STORAGE_INSTALLED_PLATFORMS, next)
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
    setInstalledPlatformIds((prev) => {
      if (prev.includes(platformId)) return prev
      const next = [...prev, platformId]
      writeStoredIds(STORAGE_INSTALLED_PLATFORMS, next)
      return next
    })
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
    onToast(t('platformConnectionSuccess'))
  }

  const disconnectPlatform = (platformId: string): void => {
    removePlatformCredential(platformId)
    setPlatformCredentials((prev) => {
      if (!prev[platformId]) return prev
      const { [platformId]: _, ...remaining } = prev
      return remaining
    })
    if (hostIntegrations) {
      syncPlatformToHost({
        platformId,
        installed: installedPlatformIds.includes(platformId),
        enabled: !disabledPlatformIds.includes(platformId),
      })
    }
    onToast(t('platformDisconnectBtn'))
  }

  const savePlatformCredentials = (
    platformId: string,
    cred: {
      apiKey?: string | undefined
      secondaryKey?: string | undefined
      fields: Record<string, string>
    },
  ): void => {
    savePlatformCredential(platformId, cred)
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
      [platformId]: {
        apiKey: resolvedApiKey,
        ...(resolvedSecondary ? { secondaryKey: resolvedSecondary } : {}),
        fields: cred.fields,
        connectedAt: Date.now(),
      },
    }))
    if (!installedPlatformIds.includes(platformId)) {
      setInstalledPlatformIds((prev) => {
        const next = [...prev, platformId]
        writeStoredIds(STORAGE_INSTALLED_PLATFORMS, next)
        return next
      })
    }
    syncPlatformToHost({
      platformId,
      installed: true,
      enabled: !disabledPlatformIds.includes(platformId),
      credential: {
        apiKey: resolvedApiKey,
        ...(resolvedSecondary ? { secondaryKey: resolvedSecondary } : {}),
        fields: cred.fields,
      },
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
    if (typeof startSession === 'function') {
      startSession({ prompt: draft, clearPreviousDraft: true })
      return
    }
    if (typeof selectPanel === 'function') {
      selectPanel(null)
    }
  }

  const installedPlatforms = installedPlatformIds
    .map(id => PLATFORMS_CATALOG.find(p => p.id === id))
    .filter((p): p is PlatformCatalogItem => p !== undefined)

  return {
    installedPlatformIds,
    installedPlatforms,
    platformCredentials,
    disabledPlatformIds,
    hostPlatformStates,
    connectModalPlatform,
    setConnectModalPlatform,
    openMenuId,
    setOpenMenuId,
    expandedCategories,
    toggleCategory,
    togglePlatformEnabled,
    toggleInstallPlatform,
    disconnectPlatform,
    uninstallPlatform,
    savePlatformCredentials,
    syncPlatformToHost,
    applyHostSnapshot,
    handleLaunchPlatform,
  }
}

/** Single catalog platform card with logo icon, name/description, and connect/options actions. */
export function PlatformCard({
  item,
  isInstalled,
  menuOpen,
  t,
  onOpen,
  onToggleMenu,
  onTryNow,
  onConnect,
  onUninstall,
}: {
  readonly item: PlatformCatalogItem
  readonly isInstalled: boolean
  readonly menuOpen: boolean
  readonly t: Translate
  readonly onOpen: () => void
  readonly onToggleMenu: () => void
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
            <button
              type="button"
              className={css.platformDotsBtn}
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
          </>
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
  leadingSearchCards,
  leadingCategorySection,
  t,
  onOpenPlatform,
}: {
  readonly platforms: PlatformIntegrationsState
  readonly searchQuery: string
  readonly hideEmpty?: boolean | undefined
  readonly leadingSearchCards?: readonly ReactNode[] | undefined
  readonly leadingCategorySection?: ReactNode | undefined
  readonly t: Translate
  readonly onOpenPlatform: (platformId: string) => void
}): ReactNode {
  const renderCard = (item: PlatformCatalogItem): ReactNode => (
    <PlatformCard
      key={item.id}
      item={item}
      isInstalled={platforms.installedPlatformIds.includes(item.id)}
      menuOpen={platforms.openMenuId === item.id}
      t={t}
      onOpen={() => {
        platforms.setOpenMenuId(null)
        onOpenPlatform(item.id)
      }}
      onToggleMenu={() => {
        platforms.setOpenMenuId(prev => prev === item.id ? null : item.id)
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
          const filteredPlatforms = filterPlatformCatalog(searchQuery)
          const extraCount = leadingSearchCards?.length ?? 0
          if (filteredPlatforms.length === 0 && extraCount === 0) {
            return hideEmpty ? null : <p className={css.empty}>{t('partsFilterEmpty')}</p>
          }
          return (
            <div className={css.platformCategorySection}>
              <div className={css.platformCategoryHead}>
                <h3 className={css.platformCategoryTitle}>
                  {t('platformResultsHeading', { count: filteredPlatforms.length + extraCount })}
                </h3>
              </div>
              <div className={css.platformGrid}>
                {leadingSearchCards}
                {filteredPlatforms.map(renderCard)}
              </div>
            </div>
          )
        })()
      ) : (
        <>
          {leadingCategorySection}
          {PLATFORM_CATEGORIES.map((category) => {
            const items = PLATFORMS_CATALOG.filter(p => p.category === category)
            if (items.length === 0) return null
            const isExpanded = !!platforms.expandedCategories[category]
            const visibleItems = isExpanded ? items : items.slice(0, INITIAL_CATEGORY_LIMIT)
            return (
              <div key={category} className={css.platformCategorySection}>
                <button
                  type="button"
                  className={css.platformCategoryHead}
                  onClick={() => { platforms.toggleCategory(category) }}
                  aria-expanded={isExpanded}
                >
                  <h3 className={css.platformCategoryTitle}>{category}</h3>
                  <IconChevronRightOutlineRegular
                    className={`${css.platformCategoryChevron}${isExpanded ? ` ${css.platformCategoryChevronExpanded}` : ''}`}
                    aria-hidden="true"
                  />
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
  hostIntegrations,
  t,
  onBack,
  onUninstalled,
}: {
  readonly platform: PlatformCatalogItem
  readonly platforms: PlatformIntegrationsState
  readonly hostIntegrations?: PlatformIntegrationsFace | undefined
  readonly t: Translate
  readonly onBack: () => void
  readonly onUninstalled: () => void
}): ReactNode {
  return (
    <PlatformDetail
      platform={platform}
      credential={platforms.platformCredentials[platform.id] ?? null}
      isEnabled={!platforms.disabledPlatformIds.includes(platform.id)}
      isInstalled={platforms.installedPlatformIds.includes(platform.id)}
      liveState={platforms.hostPlatformStates[platform.id]}
      t={t}
      onBack={onBack}
      onToggleEnabled={(enabled) => {
        platforms.togglePlatformEnabled(platform.id, enabled)
      }}
      onToggleMcp={(mcpEnabled) => {
        platforms.syncPlatformToHost({
          platformId: platform.id,
          installed: true,
          enabled: !platforms.disabledPlatformIds.includes(platform.id),
          mcpEnabled,
        })
      }}
      onOpenSettings={() => {
        platforms.setConnectModalPlatform(platform)
      }}
      onInstall={() => {
        if (!platforms.installedPlatformIds.includes(platform.id)) {
          platforms.toggleInstallPlatform(platform.id)
        }
      }}
      onTryNow={(promptText) => {
        platforms.handleLaunchPlatform(platform, promptText)
      }}
      onDisconnect={() => {
        platforms.disconnectPlatform(platform.id)
      }}
      onTestConnection={hostIntegrations ? () => hostIntegrations.testPlatformConnection(platform.id) : undefined}
      onUninstall={() => {
        platforms.uninstallPlatform(platform.id)
        onUninstalled()
      }}
    />
  )
}

/** Credential modal wired to `PlatformIntegrationsState`. */
export function ConnectedPlatformModal({
  platforms,
  t,
}: {
  readonly platforms: PlatformIntegrationsState
  readonly t: Translate
}): ReactNode {
  const target = platforms.connectModalPlatform
  return (
    <ConnectPlatformModal
      open={target !== null}
      platform={target}
      existingCredential={target ? (platforms.platformCredentials[target.id] ?? null) : null}
      onClose={() => { platforms.setConnectModalPlatform(null) }}
      onSave={(cred) => {
        if (target) platforms.savePlatformCredentials(target.id, cred)
        platforms.setConnectModalPlatform(null)
      }}
      onDisconnect={() => {
        if (target) platforms.uninstallPlatform(target.id)
        platforms.setConnectModalPlatform(null)
      }}
      t={t}
    />
  )
}
