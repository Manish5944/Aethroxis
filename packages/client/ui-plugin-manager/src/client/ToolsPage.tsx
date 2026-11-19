/**
 * Global tools management: grouped cards for built-in capabilities,
 * extensions, and bundles, with on/off toggle switches, search filtering,
 * and individual detail pages.
 */

import { Fragment, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import {
  Button, IconChevronDownOutlineRegular, IconChevronRightOutlineRegular,
  IconSearchOutlineRegular, StateDot, Toast,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime, PropsStore, StoredEntry } from '@deepseek-ai/dsh-client-ui-slots'
import type { createNavigationStore } from './navigation-store.ts'
import { rowConfigKey, type OfficialItem } from './config-ledger.ts'
import {
  isInstallPending, rowKey,
  type PackageRow, type PackageView, type PluginManagerFace,
} from './manager-store.ts'
import {
  noticeText, packageText,
} from './presentation.ts'
import type { ConfigPageForm } from './slot-contract.ts'
import {
  BUILTIN_PLATFORMS, BUILTIN_PROFILE_BUNDLES, ConfirmDialog, ItemCard,
  ItemDetail, ListSkeleton, PackageCard, PackageDetail, RowDetail,
  orderOptionalBundles, pinnedToMainList, type RenderConfig, type RowConfigure,
} from './PluginManagerPage.tsx'
import css from './PluginManagerPage.module.css'

function toastHoldMs(text: string): number {
  return Math.min(8_000, Math.max(3_000, text.length * 80))
}

type StoreSubscriber = { subscribe: (fn: () => void) => () => void; getSnapshot: () => unknown }
type StoreHook = (selector?: (s: unknown) => unknown) => unknown

const storeHookCache = new WeakMap<object, StoreHook>()

function getStoreHook(store: StoreSubscriber): StoreHook {
  let hook = storeHookCache.get(store)
  if (!hook) {
    const subscribe = (fn: () => void) => store.subscribe(fn)
    const getSnapshot = () => store.getSnapshot()
    hook = (selector?: (s: unknown) => unknown) => {
      const snapshot = useSyncExternalStore(subscribe, getSnapshot)
      return typeof selector === 'function' ? selector(snapshot) : snapshot
    }
    storeHookCache.set(store, hook)
  }
  return hook
}

function SlotEntryRenderer({
  entry,
  ownerProps,
  locale,
}: {
  readonly entry: StoredEntry
  readonly ownerProps?: unknown
  readonly locale?: ClientContext['locale'] | undefined
}): ReactNode {
  const rawInject = typeof entry.inject === 'function' ? entry.inject() : entry.inject
  const injected = (rawInject && typeof rawInject === 'object') ? rawInject : {}
  const t = (entry.locale && locale) ? locale.bind(entry.locale as never) : (k: string) => k
  const hookProps: Record<string, unknown> = {}
  if ('hooks' in injected && injected.hooks && typeof injected.hooks === 'object') {
    type StoreWithSub = { subscribe: (fn: () => void) => () => void; getSnapshot: () => unknown }
    const hookEntries = Object.entries(injected.hooks as Record<string, StoreWithSub>)
    for (const [name, store] of hookEntries) {
      if (store && typeof store.subscribe === 'function' && typeof store.getSnapshot === 'function') {
        const hookName = `use${name.charAt(0).toUpperCase()}${name.slice(1)}`
        hookProps[hookName] = getStoreHook(store)
      }
    }
  }
  const Component = entry.component as (props: Record<string, unknown>) => ReactNode
  return (
    <Component
      key={entry.options.id ?? entry.options.key ?? 'entry'}
      t={t}
      {...injected}
      {...hookProps}
      {...(typeof ownerProps === 'object' && ownerProps !== null ? ownerProps : {})}
    />
  )
}

/** Full component props for the Tools page. */
export type ToolsPageProps =
  PropsLocale<'pluginManager'>
  & InjectFace<PluginManagerFace>
  & PropsStore<ReturnType<typeof createNavigationStore>>
  & {
    readonly renderSlot?: RenderConfig | undefined
    readonly slots?: ClientContext['slots'] | undefined
    readonly locale?: ClientContext['locale'] | undefined
  }

/** Render the Tools page: built-in capabilities, extensions, bundles, on/off switches, and details. */
export function ToolsPage(props: ToolsPageProps): ReactNode {
  const { t, ensure, resolveText } = props
  const state = props.usePluginManager(snapshot => snapshot)
  const ledger = props.useConfigLedger(snapshot => snapshot)
  const view = props.useStore(s => s.view)
  const { setView } = props.actions
  const [, setActivation] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')

  useEffect(() => { ensure() }, [ensure])

  const configurations = props.useConfigurations(snapshot => snapshot.view?.namespaces)
  const formFor = (id: string): ConfigPageForm | undefined => {
    if (!configurations?.some(nsView => nsView.ns === id)) return undefined
    const form = props.configForm<Record<string, unknown>>(id)
    return { state: form.getSnapshot(), mutate: (ops, revision) => form.mutate(ops, revision) }
  }

  const renderSlot: RenderConfig = (key, owner, filter): ReactNode => {
    if (props.renderSlot) {
      const res = props.renderSlot(key, owner as never, filter as never)
      if (res !== null && res !== undefined) return res
    }
    if (!props.slots) return null
    const entries = props.slots.entries(key)
    if (!entries || entries.length === 0) return null
    let matching = entries
    if (filter && typeof filter === 'object') {
      const f = filter as { only?: string; entryKey?: string }
      if (f.only !== undefined) {
        matching = entries.filter(e => e.options.id === f.only)
      } else if (f.entryKey !== undefined) {
        matching = entries.filter(e => e.options.key === f.entryKey)
      }
    }
    if (matching.length === 0) return null
    if (matching.length === 1 && matching[0]) {
      const entry = matching[0]
      return (
        <SlotEntryRenderer
          key={entry.options.id ?? entry.options.key ?? 'entry'}
          entry={entry}
          ownerProps={owner}
          locale={props.locale}
        />
      )
    }
    return (
      <Fragment>
        {matching.map(entry => (
          <SlotEntryRenderer
            key={entry.options.id ?? entry.options.key ?? 'entry'}
            entry={entry}
            ownerProps={owner}
            locale={props.locale}
          />
        ))}
      </Fragment>
    )
  }

  useSyncExternalStore(
    (fn) => {
      if (!props.slots) return () => {}
      const disposers = [
        props.slots.subscribe('plugins.item', fn),
        props.slots.subscribe('plugins.row.config', fn),
        props.slots.subscribe('plugins.bundle.config', fn),
        props.slots.subscribe('plugins.detail.actions', fn),
        props.slots.subscribe('plugins.detail.badge', fn),
        props.slots.subscribe('plugins.detail.section', fn),
      ]
      return () => {
        for (const d of disposers) d()
      }
    },
    () => {
      if (!props.slots) return 0
      return (
        props.slots.getVersion('plugins.item')
        + props.slots.getVersion('plugins.row.config')
        + props.slots.getVersion('plugins.bundle.config')
        + props.slots.getVersion('plugins.detail.actions')
        + props.slots.getVersion('plugins.detail.badge')
        + props.slots.getVersion('plugins.detail.section')
      )
    },
  )
  const noticeLine = state.notice === null || state.notice.kind === 'refresh-failed' ? null : noticeText(state.notice, t)

  const listed = state.packages.filter(pkg => !BUILTIN_PROFILE_BUNDLES.has(pkg.name)
    && (pkg.installed || pkg.official || pkg.error !== undefined))
  const mine = listed.filter(pkg => !pkg.official)
  const official = listed.filter(pkg => pkg.official)
  const ordered = orderOptionalBundles(official)
  const pinned = new Set(official.filter(pinnedToMainList).map(pkg => pkg.name))
  const extensions = ordered.filter(pkg => pinned.has(pkg.name))
  const more = ordered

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
  const itemMatches = (item: OfficialItem): boolean => {
    return matchesQuery(item.id, item.label)
  }

  const visibleExtensions = extensions.filter(packageMatches)
  const visibleMine = mine.filter(packageMatches)
  const visibleMore = more.filter(packageMatches)

  const [disabledBuiltinTools, setDisabledBuiltinTools] = useState<readonly string[]>(() => {
    try {
      const saved = typeof window !== 'undefined' ? localStorage.getItem('dsh_disabled_builtin_tools') : null
      if (saved) {
        const parsed: unknown = JSON.parse(saved)
        if (Array.isArray(parsed)) {
          return parsed.filter((x): x is string => typeof x === 'string')
        }
      }
    } catch { /* ignore */ }
    return []
  })

  const handleToggleBuiltinTool = (id: string, enabled: boolean): void => {
    setDisabledBuiltinTools((prev) => {
      const next = enabled ? prev.filter(x => x !== id) : [...prev, id]
      try {
        localStorage.setItem('dsh_disabled_builtin_tools', JSON.stringify(next))
      } catch { /* ignore */ }
      return next
    })
  }

  const allItems = ledger.items.length > 0 ? ledger.items : BUILTIN_PLATFORMS
  const basicCards = allItems.filter(itemMatches).map(item => (
    <ItemCard
      key={`item:${item.id}`}
      item={item}
      t={t}
      renderSlot={renderSlot}
      enabled={!disabledBuiltinTools.includes(item.id)}
      onSetEnabled={(enabled) => { handleToggleBuiltinTool(item.id, enabled) }}
      onOpen={() => { setView({ kind: 'item', id: item.id }) }}
    />
  ))

  const packageBusy = (pkg: PackageView): boolean => state.busy.includes(pkg.name)
    || (state.install.subject?.name === pkg.name && (isInstallPending(state.install.phase) || state.install.phase === 'checking'))

  const setRowEnabled = (row: PackageRow, enabled: boolean): void => {
    if (row.entryId !== undefined) props.setRowEnabled(row.entryId, enabled)
  }

  const configure = (pkg: PackageView): RowConfigure => ({
    has: row => ledger.rows.has(rowConfigKey(pkg.name, row.rowId)),
    open: (row) => { setView({ kind: 'row', name: pkg.name, rowId: row.rowId, ...view.kind === 'more' ? { from: 'more' } : {} }) },
  })

  const packageCard = (pkg: PackageView): ReactNode => (
    <PackageCard
      key={pkg.name}
      pkg={pkg}
      t={t}
      resolveText={resolveText}
      busy={packageBusy(pkg)}
      highlighted={state.highlight === pkg.name}
      onOpen={() => { setActivation(null); setView({ kind: 'package', name: pkg.name, ...view.kind === 'more' ? { from: 'more' } : {} }) }}
      onSetEnabled={(enabled) => { setActivation(enabled ? pkg.name : null); props.setEnabled(pkg.name, enabled) }}
    />
  )

  const refreshing = state.refreshStatus === 'refreshing'

  const openPkg = view.kind === 'package' || view.kind === 'row'
    ? (listed.find(pkg => pkg.name === view.name) ?? more.find(pkg => pkg.name === view.name))
    : undefined
  const openItem = view.kind === 'item'
    ? (ledger.items.find(item => item.id === view.id) ?? BUILTIN_PLATFORMS.find(item => item.id === view.id))
    : undefined
  const openRow = view.kind === 'row' && openPkg !== undefined
    ? openPkg.rows.find(row => row.rowId === view.rowId)
    : undefined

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

  return (
    <section className={`${css.page} ${css.inSettings}`} data-plugin-panel aria-busy={state.status === 'loading' || refreshing}>
      {openPkg !== undefined && openRow === undefined ? (
        <PackageDetail
          pkg={openPkg}
          t={t}
          crumbText={t('toolsTab')}
          resolveText={resolveText}
          busy={packageBusy(openPkg)}
          rowBusy={row => row.entryId !== undefined && state.busy.includes(rowKey(row.entryId))}
          configured={ledger.bundles.has(openPkg.name)}
          configure={configure(openPkg)}
          renderSlot={renderSlot}
          inMore={view.kind === 'more' || ('from' in view && view.from === 'more')}
          onBack={() => { setView({ kind: 'list' }) }}
          onSetEnabled={(enabled) => { props.setEnabled(openPkg.name, enabled) }}
          onUninstall={() => { props.uninstall(openPkg.name) }}
          onUpdate={() => { props.update(openPkg.name) }}
          onSetRowEnabled={setRowEnabled}
        />
      ) : null}

      {openItem !== undefined ? (
        <ItemDetail
          form={formFor(openItem.id)}
          item={openItem}
          t={t}
          crumbText={t('toolsTab')}
          renderSlot={renderSlot}
          onBack={() => { setView({ kind: 'list' }) }}
        />
      ) : null}

      {openPkg !== undefined && openRow !== undefined ? (
        <RowDetail
          pkg={openPkg}
          row={openRow}
          form={formFor(openRow.rowId)}
          t={t}
          resolveText={resolveText}
          renderSlot={renderSlot}
          onBack={() => { setView({ kind: 'package', name: openPkg.name }) }}
        />
      ) : null}

      {view.kind === 'more' ? (
        <div className={css.installedPanel}>
          <div className={css.detailTop} data-window-drag>
            <button type="button" className={css.crumb} aria-label={t('backToList')} onClick={() => { setView({ kind: 'list' }) }}>
              <IconChevronDownOutlineRegular className={css.crumbIcon} aria-hidden="true" />
              <span>{t('toolsTab')}</span>
            </button>
          </div>
          <section className={css.group} data-plugin-scope="global" data-plugin-group="more">
            <div className={css.groupHead}>
              <h3 className={css.groupTitle}>{t('moreTitle')}</h3>
            </div>
            <ul className={css.cards}>{visibleMore.map(packageCard)}</ul>
          </section>
        </div>
      ) : null}

      {openPkg === undefined && openItem === undefined && view.kind !== 'more' ? (
        <>
          <header className={css.pageHead} data-window-drag>
            <div className={css.pageHeading}>
              <h1 className={css.pageTitle}>{t('toolsTab')}</h1>
              <div className={css.pageIntro}>
                <span>{t('toolsIntro')}</span>
              </div>
            </div>
            <div className={css.toolsSearchWrapper}>
              <IconSearchOutlineRegular className={css.toolsSearchIcon} size={16} aria-hidden="true" />
              <input
                type="search"
                className={css.toolsSearchInput}
                placeholder={t('toolsSearchPlaceholder')}
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value) }}
                aria-label={t('toolsSearchPlaceholder')}
              />
            </div>
          </header>

          <div className={css.installedPanel}>
            {state.status === 'loading' ? (
              <ListSkeleton label={t('toolsTab')} />
            ) : (
              <>
                {renderGroup('basic', t('basicTitle'), basicCards)}
                {basicCards.length > 0 && visibleExtensions.length > 0 ? (
                  <div className={css.groupDivider} />
                ) : null}
                {renderGroup('extensions', t('extensionsTitle'), visibleExtensions.map(packageCard))}
                {(basicCards.length > 0 || visibleExtensions.length > 0) && visibleMine.length > 0 ? (
                  <div className={css.groupDivider} />
                ) : null}
                {renderGroup('bundles', t('bundlesTitle'), visibleMine.map(packageCard))}
                {basicCards.length === 0 && visibleExtensions.length === 0 && visibleMine.length === 0 ? (
                  <p className={css.empty}>{searchQuery ? t('partsFilterEmpty') : t('toolsEmpty')}</p>
                ) : null}
              </>
            )}
          </div>
        </>
      ) : null}

      {state.status === 'error' && !refreshing ? (
        <div className={css.failure}>
          <p className={css.statusWithDot} role="alert">
            <StateDot state="error" />{t(state.refreshStatus === 'failed' ? 'refreshError' : 'error')}
          </p>
          <Button variant="outline" size="sm" onClick={props.refresh}>{t('retry')}</Button>
        </div>
      ) : null}

      {state.confirm === null ? null : (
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

      {noticeLine !== null ? (
        <Toast
          text={noticeLine}
          holdMs={toastHoldMs(noticeLine)}
          onDone={props.dismissNotice}
        />
      ) : null}
    </section>
  )
}

/** Props passed by the settings.section slot engine to Tools. */
export type ToolsSectionProps =
  PropsRuntime<'settings.section'>
  & PropsLocale<'pluginManager'>
  & InjectFace<PluginManagerFace & {
    slots?: ClientContext['slots']
    locale?: ClientContext['locale']
  }>
  & PropsStore<ReturnType<typeof createNavigationStore>>

/** Section component mounted in settings.section for Tools. */
export function ToolsSection(props: ToolsSectionProps): ReactNode {
  return <ToolsPage {...props} slots={props.slots} locale={props.locale} />
}
