/**
 * Plugin manager, browser half: the **Plugins** entry of the sidebar and the
 * management page it opens in the main column. The page installs, enables,
 * disables, and removes the bundles of the Host's profile through the
 * `pluginManager` Remote and switches their rows in the profile's user layer.
 * A plugin that carries its own configuration renders it on this page through
 * the slots the page declares (`slot-contract.ts`).
 */
import type {} from '@aethroxis/client-product-analytics/client'
import type {} from '@aethroxis/client-locale/client'
import type { Context as ClientContext } from '@aethroxis/cordis'
// Type-only: the root `main` keyed slot the page registers into, declared by
// ui-layout with the panel id brand, and the `sidebar.panellist` list the
// entry registers into, declared by ui-sidebar.
import type { MainPanelId } from '@aethroxis/client-ui-layout/client'
import type {} from '@aethroxis/client-ui-sidebar/client'
import type {} from '@aethroxis/client-ui-settings/client'
import type {} from '@aethroxis/client-ui-renderer/client'
// Type-only: the ctx.remote Context merge and the forwarded-event key face.
import type {} from '@aethroxis/api-remotes/client'
// Type-only: the forwarded events' own declaration (`$on`'s key face resolves
// through the owning package's client-safe types subpath).
import type {} from '@aethroxis/plugin-manager/types'
import { createElement as h, Fragment, type ReactNode, useSyncExternalStore } from 'react'
import { PluginManagerPage, PluginManagerSection } from './PluginManagerPage.tsx'
import { PluginRefreshToast, type PluginRefreshToastFace } from './PluginRefreshToast.tsx'
import { PluginsPanelIcon } from './PluginsPanelIcon.tsx'
import { configLedgerSource } from './config-ledger.ts'
import { tabLedgerSource } from './tab-ledger.ts'
import { PluginManagerController } from './manager-store.ts'
import { en, zh, type PluginManagerLocaleKey } from './locales.ts'
import { createNavigationStore } from './navigation-store.ts'
import { createPlatformIntegrationsFace, type PlatformIntegrationsFace, type PlatformIntegrationsRemoteApi } from './platform-integrations-bridge.ts'
import type {} from './slot-contract.ts'

declare module '@aethroxis/cordis' {
  interface Context {
    /** Cross-plugin navigation to the Plugins panel. */
    pluginNavigation: {
      /**
       * Open a bundle's details without changing the current Session.
       * An absent bundle displays the plugin list after loading.
       * @param packageName - npm package name of the bundle.
       */
      openBundle(packageName: string): void
    }
  }
}

export type { PluginManagerPageProps } from './PluginManagerPage.tsx'
export type { ConfigLedger, OfficialItem } from './config-ledger.ts'
export type { PluginManagerFace } from './manager-store.ts'
export type { PluginManagerLocaleKey } from './locales.ts'
export type {
  ConfigPageForm, PluginActivationOwnerProps, PluginAddActionsProps, PluginTabInstall, PluginTabProps,
  PluginConfigViewProps, PluginDetailProps, PluginPackageRef, PluginRowRef, PluginsSubject,
} from './slot-contract.ts'

declare module '@aethroxis/client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Plugin manager tab copy. */
    'pluginManager': PluginManagerLocaleKey
  }
}

/** Dictionary namespace owned by this plugin. */
export const NS = 'pluginManager'

/** The id shared by the sidebar entry and the main panel it opens. */
export const PANEL_ID = 'plugins' as MainPanelId

/** Services required by the sidebar registration and the Remote methods; the inventory says whether the Host manages a profile. */
export const inject = ['slots', 'locale', 'remote', 'remote.pluginManager', 'remote.pluginInventory', 'remote.pluginRegistryProbe', 'configForms', 'layout']

/** Pick a local directory via Electron Desktop chooser or uiWorkspace host chooser. */
function pickLocalDirectory(ctx: ClientContext): Promise<string | null> {
  const desktop = (globalThis as typeof globalThis & {
    __AETHROXIS_DIRECTORY_PICKER__?: { pick?: () => Promise<string | null> }
  }).__AETHROXIS_DIRECTORY_PICKER__
  if (typeof desktop?.pick === 'function') return desktop.pick()
  const uiWorkspace = ctx.get('uiWorkspace') as { pickDirectory?: () => Promise<string | null> } | undefined
  if (typeof uiWorkspace?.pickDirectory === 'function') return uiWorkspace.pickDirectory()
  return Promise.reject(new Error('Directory picker unavailable'))
}

/**
 * Contribute the Plugins entry to the sidebar with the management page it
 * opens, and keep it current on the Host's change events.
 * @param ctx - the browser plugin context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-plugin-manager: dictionaries')
  const t = ctx.locale.bind(NS)
  const controller = new PluginManagerController(ctx)
  ctx.effect(() => () => { controller.dispose() }, 'ui-plugin-manager: controller')
  // The Host says when what is installed, enabled, or composed changed — from
  // this page, the CLI, or another browser — and streams install output.
  ctx.effect(() => {
    // A page never rendered holds no snapshot to refresh.
    const refresh = (): void => {
      if (controller.getSnapshot().status !== 'idle') void controller.load()
    }
    const disposers = [
      ctx.remote.$on('plugin-manager/changed', refresh),
      ctx.remote.$on('plugin-manager/install-log', (chunk) => { controller.appendLog(chunk) }),
      ctx.remote.$on('plugin-manager/install-state', (progress) => { controller.installProgress(progress) }),
      ctx.on('connection/reset', refresh),
    ]
    return () => { for (const dispose of disposers) dispose() }
  }, 'ui-plugin-manager: host invalidations')

  // The page is a global panel: it belongs to the profile, not to a Session,
  // and the sidebar's entry selects it. What is installed and switched on is
  // the page's own; a plugin's configuration arrives through the slots the
  // page declares here, so the page never names a configurable plugin.
  const configLedger = configLedgerSource(ctx)
  const face = controller.inject(configLedger, tabLedgerSource(ctx), text => ctx.locale.resolveText(text))
  const integrationListeners = new Set<() => void>()
  const notifyIntegrationListeners = (): void => {
    for (const listener of integrationListeners) listener()
  }
  const remoteHolder = ctx.remote as { readonly platformIntegrations?: PlatformIntegrationsRemoteApi } | undefined
  let platformIntegrationsFace: PlatformIntegrationsFace | undefined = createPlatformIntegrationsFace(
    remoteHolder?.platformIntegrations,
  )
  ctx.inject(['remote.platformIntegrations'], (scopedCtx) => {
    platformIntegrationsFace = createPlatformIntegrationsFace(scopedCtx.remote.platformIntegrations)
    notifyIntegrationListeners()
    return () => {
      platformIntegrationsFace = undefined
      notifyIntegrationListeners()
    }
  })
  const subscribePlatformIntegrations = (listener: () => void): (() => void) => {
    integrationListeners.add(listener)
    return () => {
      integrationListeners.delete(listener)
    }
  }
  const withLiveIntegrations = <P extends { platformIntegrations?: PlatformIntegrationsFace | undefined }>(
    Component: (props: P) => ReactNode,
  ): ((props: P) => ReactNode) => function LivePlatformIntegrationsWrapper(props: P): ReactNode {
    const liveFace = useSyncExternalStore(
      subscribePlatformIntegrations,
      () => platformIntegrationsFace,
      () => platformIntegrationsFace,
    )
    return h(Component, { ...props, platformIntegrations: props.platformIntegrations ?? liveFace })
  }
  const LivePluginManagerPage = withLiveIntegrations(PluginManagerPage)
  const LivePluginManagerSection = withLiveIntegrations(PluginManagerSection)
  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay', id: 'plugin-manager.refresh-toast', locale: NS,
    inject: (): PluginRefreshToastFace => ({
      hooks: { pluginManager: face.hooks.pluginManager },
      dismissNotice: face.dismissNotice,
    }),
  }, PluginRefreshToast))
  ctx.slots.inject('main', function* () {
    const handle = createNavigationStore(), instance = handle.create()
    const store: typeof handle = { ...handle, create: () => instance }
    yield ctx.slots.register({
      name: 'main',
      key: PANEL_ID,
      locale: NS,
      store,
      inject: () => ({
        ...face,
        platformIntegrations: platformIntegrationsFace,
        pickLocalDirectory: () => pickLocalDirectory(ctx),
        selectPanel: (id: MainPanelId | null) => { ctx.layout.selectPanel(id) },
        startSession: (options?: { prompt?: unknown; clearPreviousDraft?: boolean }) => {
          const uiWorkspace = ctx.get('uiWorkspace') as {
            startSession?: (workspaceId?: string, opts?: unknown) => void
          } | undefined
          if (uiWorkspace?.startSession) {
            uiWorkspace.startSession(undefined, options)
          } else {
            ctx.layout.selectPanel(null)
          }
        },
      }),
      children: {
        'plugins.add.actions': { kind: 'list', scope: 'root' },
        'plugins.tab': { kind: 'list', scope: 'root' },
        'plugins.item': { kind: 'list', scope: 'root' },
        'plugins.bundle.activation': { kind: 'keyed', scope: 'root' },
        'plugins.bundle.config': { kind: 'keyed', scope: 'root' },
        'plugins.row.config': { kind: 'keyed', scope: 'root' },
        'plugins.detail.actions': { kind: 'list', scope: 'root' },
        'plugins.detail.badge': { kind: 'list', scope: 'root' },
        'plugins.detail.section': { kind: 'list', scope: 'root' },
      },
    }, LivePluginManagerPage)
    yield ctx.layout.panelInfo.subscribe(() => {
      if (ctx.layout.panelInfo.getSnapshot().activePanelId !== PANEL_ID) instance.actions.setView({ kind: 'list' })
    })
    const disposeNavigation = ctx.reflect.provide('pluginNavigation', {
      openBundle: (packageName: string) => {
        ctx.layout.selectPanel(PANEL_ID)
        instance.actions.setTab('installed')
        instance.actions.setView({ kind: 'package', name: packageName })
      },
    })
    yield () => { void disposeNavigation() }
  })
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 0,
    label: () => t('panel'),
    locale: NS,
  }, PluginsPanelIcon))

  interface AddActionsWrapperProps {
    slots: ClientContext['slots']
    locale: ClientContext['locale']
    onDismiss: () => void
    closeSettings?: () => void
  }

  function AddActionsWrapper({
    slots,
    locale,
    onDismiss,
    closeSettings,
  }: AddActionsWrapperProps): ReactNode {
    useSyncExternalStore(
      fn => slots.subscribe('plugins.add.actions', fn),
      () => slots.getVersion('plugins.add.actions'),
    )
    const entries = slots.entries('plugins.add.actions')
    return h(
      Fragment,
      null,
      entries.map((entry) => {
        const rawInject = typeof entry.inject === 'function' ? entry.inject() : entry.inject
        const injected = rawInject ?? {}
        const t = entry.locale ? locale.bind(entry.locale as never) : (k: string) => k
        const hookProps: Record<string, unknown> = {}
        if (injected.hooks && typeof injected.hooks === 'object') {
          type StoreWithSub = { subscribe: (fn: () => void) => () => void; getSnapshot: () => unknown }
          const hookEntries = Object.entries(injected.hooks as Record<string, StoreWithSub>)
          for (const [name, store] of hookEntries) {
            const hookName = `use${name.charAt(0).toUpperCase()}${name.slice(1)}`
            hookProps[hookName] = (selector: (s: unknown) => unknown = (s: unknown) => s) => useSyncExternalStore(
              listener => store.subscribe(listener),
              () => selector(store.getSnapshot()),
              () => selector(store.getSnapshot()),
            )
          }
        }
        const Component = entry.component as (props: Record<string, unknown>) => ReactNode
        const handleDismiss = (): void => {
          onDismiss()
          closeSettings?.()
        }
        return h(Component, {
          key: entry.options.id ?? entry.options.key ?? 'create-plugin',
          t,
          onDismiss: handleDismiss,
          ...injected,
          ...hookProps,
        })
      }),
    )
  }

  ctx.slots.inject('settings.section', function* () {
    const handle = createNavigationStore()
    const instance = handle.create()
    const store: typeof handle = { ...handle, create: () => instance }
    yield ctx.slots.register({
      name: 'settings.section',
      id: 'plugin-manager',
      order: 35,
      label: () => t('panel'),
      locale: NS,
      store,
      inject: () => ({
        ...face,
        platformIntegrations: platformIntegrationsFace,
        initialSettingsView: true,
        pickLocalDirectory: () => pickLocalDirectory(ctx),
        onBrowseDirectory: () => {
          ctx.layout.selectPanel(PANEL_ID)
        },
        renderAddActions: (owner: { onDismiss: () => void }) => h(AddActionsWrapper, {
          slots: ctx.slots,
          locale: ctx.locale,
          onDismiss: owner.onDismiss,
          closeSettings: () => {
            if (ctx.layout.panelInfo.getSnapshot().activePanelId === 'settings') {
              ctx.layout.selectPanel(null)
            }
          },
        }),
      }),
    }, LivePluginManagerSection)
  })
}
