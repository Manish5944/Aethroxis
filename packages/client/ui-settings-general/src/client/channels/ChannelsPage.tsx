import { useMemo, useState, useSyncExternalStore, type ReactElement } from 'react'
import clsx from 'clsx'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { ChannelDefinition, ChannelId, ChannelStatus } from './types.ts'
import { CHANNEL_DEFINITIONS } from './definitions.ts'
import { channelStore } from './channelStore.ts'
import { CheckIcon, ChevronRightIcon, CloseIcon, renderChannelBrandIcon } from './channelIcons.tsx'
import { ChannelSetupModal } from './ChannelSetupModal.tsx'
import css from './ChannelsPage.module.css'

function channelIconWrapperClass(channelId: ChannelId): string {
  switch (channelId) {
    case 'telegram':
      return `${css.iconWrapper} ${css.iconTelegram}`
    case 'whatsapp':
      return `${css.iconWrapper} ${css.iconWhatsApp}`
    case 'discord':
      return `${css.iconWrapper} ${css.iconDiscord}`
    case 'imessage':
      return `${css.iconWrapper} ${css.iconIMessage}`
    case 'lark':
      return `${css.iconWrapper} ${css.iconLark}`
    case 'dingtalk':
      return `${css.iconWrapper} ${css.iconDingTalk}`
    case 'email':
      return `${css.iconWrapper} ${css.iconEmail}`
    case 'yuanbao':
      return `${css.iconWrapper} ${css.iconYuanbao}`
  }
}

function statusBadgeInfo(status: ChannelStatus): { label: string; className: string } {
  switch (status) {
    case 'connected':
      return { label: 'Connected', className: `${css.badge} ${css.badgeConnected}` }
    case 'connecting':
      return { label: 'Connecting…', className: `${css.badge} ${css.badgeConnecting}` }
    case 'error':
      return { label: 'Error', className: `${css.badge} ${css.badgeError}` }
    case 'not_configured':
    default:
      return { label: 'Not configured', className: `${css.badge} ${css.badgeNotConfigured}` }
  }
}

export type ChannelsPageProps = Partial<PropsRuntime<'main'>> & PropsLocale<'settings'>

type FilterMode = 'all' | 'connected' | 'not_configured'

export function ChannelsPage({ t }: ChannelsPageProps): ReactElement {
  const storeState = useSyncExternalStore(
    cb => channelStore.subscribe(cb),
    () => channelStore.getSnapshot(),
  )

  const [activeModalDef, setActiveModalDef] = useState<ChannelDefinition | null>(null)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<FilterMode>('all')

  const filteredDefs = useMemo(() => {
    const query = search.trim().toLowerCase()
    return CHANNEL_DEFINITIONS.filter((def) => {
      const conn = storeState.connections[def.id]
      const isConnected = conn.status === 'connected'
      if (filter === 'connected' && !isConnected) return false
      if (filter === 'not_configured' && isConnected) return false
      if (!query) return true
      return def.displayName.toLowerCase().includes(query) || def.description.toLowerCase().includes(query)
    })
  }, [search, filter, storeState.connections])

  const titleText = t('channels.title') !== 'channels.title' ? t('channels.title') : 'Messaging Channels'
  const searchPlaceholder = t('channels.search') !== 'channels.search' ? t('channels.search') : 'Search channels'
  const filterAll = t('channels.filter.all') !== 'channels.filter.all' ? t('channels.filter.all') : 'All'
  const filterConnected = t('channels.filter.connected') !== 'channels.filter.connected' ? t('channels.filter.connected') : 'Connected'
  const filterNotConfigured = t('channels.filter.notConfigured') !== 'channels.filter.notConfigured' ? t('channels.filter.notConfigured') : 'Not configured'

  return (
    <section className={css.page}>
      <div className={css.listPane}>
        <div className={css.pageScroll}>
          <div className={css.pageContent}>
            {/* Top Heading identical to Automation / Plugins first-level page */}
            <div className={css.pageHeading}>
              <h1>{titleText}</h1>
            </div>

            {/* Capsule Search Bar identical to Automation page */}
            <div className={css.searchField}>
              <span className={css.searchIcon} aria-hidden="true">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="7" cy="7" r="4.5" />
                  <path d="M10.5 10.5L14 14" />
                </svg>
              </span>
              <input
                type="search"
                className={css.searchInput}
                placeholder={searchPlaceholder}
                value={search}
                onChange={(e) => { setSearch(e.target.value) }}
                aria-label={searchPlaceholder}
              />
              {search !== '' && (
                <button
                  type="button"
                  className={css.searchClear}
                  onClick={() => { setSearch('') }}
                  aria-label="Clear search"
                >
                  <CloseIcon size={12} />
                </button>
              )}
            </div>

            {/* Filter Tabs identical to Automation page */}
            <div className={css.filters}>
              <div className={css.filterTabs} role="group" aria-label="Status filter">
                <button
                  type="button"
                  className={clsx(css.filterTab, filter === 'all' && css.filterTabActive)}
                  aria-pressed={filter === 'all'}
                  onClick={() => { setFilter('all') }}
                >
                  {filterAll}
                </button>
                <button
                  type="button"
                  className={clsx(css.filterTab, filter === 'connected' && css.filterTabActive)}
                  aria-pressed={filter === 'connected'}
                  onClick={() => { setFilter('connected') }}
                >
                  {filterConnected}
                </button>
                <button
                  type="button"
                  className={clsx(css.filterTab, filter === 'not_configured' && css.filterTabActive)}
                  aria-pressed={filter === 'not_configured'}
                  onClick={() => { setFilter('not_configured') }}
                >
                  {filterNotConfigured}
                </button>
              </div>
            </div>

            {/* Channel Cards Grid */}
            <div className={css.grid}>
              {filteredDefs.map((def) => {
                const conn = storeState.connections[def.id]
                const status = conn.status
                const isConnected = status === 'connected'
                const isDefault = storeState.defaultChannel === def.id && isConnected
                const badge = statusBadgeInfo(status)

                return (
                  <div
                    key={def.id}
                    className={clsx(css.card, isDefault && css.cardSelected)}
                  >
                    {/* Top button */}
                    <button
                      type="button"
                      className={css.topButton}
                      onClick={() => { setActiveModalDef(def) }}
                      title={`${def.displayName} — ${def.description}`}
                    >
                      <div className={channelIconWrapperClass(def.id)}>
                        {renderChannelBrandIcon(def.id, 36)}
                      </div>
                      <div className={css.infoArea}>
                        <span className={css.channelName}>{def.displayName}</span>
                        <span className={css.channelDesc}>{def.description}</span>
                      </div>
                      <ChevronRightIcon size={18} className={css.chevron} />
                    </button>

                    {/* Bottom bar */}
                    <div className={css.bottomBar}>
                      <div className={badge.className}>
                        {isConnected && <span className={css.statusDot} />}
                        <span>{badge.label}</span>
                      </div>

                      {isConnected && (
                        <div>
                          {isDefault ? (
                            <span className={clsx(css.badge, css.badgeDefault)}>
                              <CheckIcon size={12} />
                              <span>Default</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              className={css.btnDefault}
                              onClick={() => { channelStore.setDefault(def.id) }}
                            >
                              Set as default
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>

            {filteredDefs.length === 0 && (
              <div className={css.emptyState}>
                <span>No matching channels found</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Setup modal */}
      {activeModalDef && (
        <ChannelSetupModal
          definition={activeModalDef}
          onClose={() => { setActiveModalDef(null) }}
        />
      )}
    </section>
  )
}
