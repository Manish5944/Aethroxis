/** Registers the sidebar shell and global panel navigation. */
import type {} from '@deepseek-ai/dsh-client-product-analytics/client'
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { resolveSlotLabel } from '@deepseek-ai/dsh-client-ui-slots'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: pulls the SlotRegistry service merge (ctx.slots).
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
// Type-only: pulls the Session root standard-props merge.
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { SidebarPanelMetadata, SidebarRootInjected } from './contract/slots.ts'
import { HeaderLeadingControls } from './HeaderLeadingControls.tsx'
import { SidebarRoot } from './SidebarRoot.tsx'
import { en, zh, type SidebarKey } from './locales.ts'

export type {
  SidebarBrandMarkOwnerProps, SidebarBrandNameOwnerProps, SidebarFooterActionOwnerProps,
  SidebarPanelIconOwnerProps, SidebarPanelMetadata,
  SidebarRootComponentProps, SidebarRootInjected, SidebarSectionOwnerProps, SidebarSettingsOwnerProps,
} from './contract/slots.ts'
export type { SidebarKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** Sidebar controls and global panel copy. */
    sidebar: SidebarKey
  }
}

/** Dictionary namespace owned by this plugin. */
const NS = 'sidebar'

interface WorkspaceNavigation {
  startSession(workspaceId?: Parameters<SidebarRootInjected['startSession']>[0]): void
  openSession?(target: string): void
}

/** Services required by the sidebar plugin. */
export const inject = ['slots', 'layout', 'uiWorkspace', 'locale', 'shortcuts']

/** Registers the sidebar shell and its service callbacks.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  const workspaceNavigation = ctx.get('uiWorkspace') as unknown as WorkspaceNavigation
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-sidebar: dictionaries')
  const panels = createSnapshotStore<readonly SidebarPanelMetadata[]>([])
  const syncPanels = (): void => {
    const next = ctx.slots.entriesOfSlot('sidebar.panellist').map(({ options }) => {
      // The list registration requires an id; StoredEntry erases the slot kind.
      const id = options.id as MainPanelId
      return { id, order: options.order ?? 0, label: resolveSlotLabel(options.label) ?? id }
    }).sort((a, b) => a.order - b.order)
    const previous = panels.getSnapshot()
    if (previous.length === next.length && previous.every((panel, index) => {
      const candidate = next[index] as SidebarPanelMetadata
      return panel.id === candidate.id && panel.order === candidate.order && panel.label === candidate.label
    })) return
    panels.set(next)
  }
  ctx.effect(() => ctx.slots.subscribe('sidebar.panellist', syncPanels), 'ui-sidebar: panel entries')
  ctx.effect(() => ctx.locale.subscribe(syncPanels), 'ui-sidebar: panel labels')

  const navigateSidebarItem = (direction: 'previous' | 'next'): void => {
    const isSettings = ctx.layout.panelInfo.getSnapshot().activePanelId === 'settings'
    if (isSettings) return
    const currentPanel = ctx.layout.panelInfo.getSnapshot().activePanelId
    const currentPanels = panels.getSnapshot()
    const sessions = (ctx.get('sessions') as {
      list?: { getSnapshot: () => { ids: readonly string[]; byId: Record<string, { archived?: boolean }> } }
    } | undefined)?.list?.getSnapshot()
    const validSessionIds: string[] = (sessions?.ids ?? []).filter(id => !sessions?.byId[id]?.archived)

    type Target = { kind: 'panel'; id: MainPanelId } | { kind: 'session'; id: string }
    const targets: Target[] = [
      ...currentPanels.map(p => ({ kind: 'panel' as const, id: p.id })),
      ...validSessionIds.map(id => ({ kind: 'session' as const, id })),
    ]
    if (targets.length === 0) return

    let currentSessionId: string | undefined
    try {
      const stored = typeof localStorage !== 'undefined' ? localStorage.getItem('dsh.sessions.current') : null
      if (stored) {
        const parsed = JSON.parse(stored) as { sessionId?: string }
        currentSessionId = parsed.sessionId
      }
    } catch {}

    let currentIndex = -1
    if (currentPanel !== null) {
      currentIndex = targets.findIndex(t => t.kind === 'panel' && t.id === currentPanel)
    } else if (currentSessionId !== undefined) {
      currentIndex = targets.findIndex(t => t.kind === 'session' && t.id === currentSessionId)
    }

    const step = direction === 'next' ? 1 : -1
    const nextIndex = currentIndex < 0
      ? (direction === 'next' ? 0 : targets.length - 1)
      : (currentIndex + step + targets.length) % targets.length

    const target = targets[nextIndex]
    if (target === undefined) return
    if (target.kind === 'panel') {
      ctx.layout.selectPanel(target.id)
    } else {
      ctx.layout.selectPanel(null)
      workspaceNavigation.openSession?.(target.id)
      try {
        localStorage.setItem('dsh.sessions.current', JSON.stringify({ sessionId: target.id }))
      } catch {}
      window.dispatchEvent(new CustomEvent('dsh:navigate-session', { detail: { sessionId: target.id } }))
    }
  }

  if (typeof ctx.shortcuts?.register === 'function') {
    ctx.effect(() => ctx.shortcuts.register({
      id: 'navigation.back' as ShortcutCommandId,
      label: () => ctx.locale.bind(NS)('nav.back'),
      aliases: ['back', 'history back'],
      defaults: {
        'desktop:macos': { code: 'BracketLeft', modifiers: ['primary'] },
        'desktop:windows': { code: 'BracketLeft', modifiers: ['primary'] },
        'desktop:linux': { code: 'BracketLeft', modifiers: ['primary'] },
        'web:macos': { code: 'BracketLeft', modifiers: ['primary'] },
        'web:windows': { code: 'BracketLeft', modifiers: ['primary'] },
      },
      regions: ['page', 'editable', 'terminal'],
      modals: [],
      resolve: () => ({
        status: 'handled',
        run: () => { window.dispatchEvent(new CustomEvent('dsh:navigate-back')) },
      }),
    }), 'ui-sidebar: navigation.back')

    ctx.effect(() => ctx.shortcuts.register({
      id: 'navigation.forward' as ShortcutCommandId,
      label: () => ctx.locale.bind(NS)('nav.forward'),
      aliases: ['forward', 'history forward'],
      defaults: {
        'desktop:macos': { code: 'BracketRight', modifiers: ['primary'] },
        'desktop:windows': { code: 'BracketRight', modifiers: ['primary'] },
        'desktop:linux': { code: 'BracketRight', modifiers: ['primary'] },
        'web:macos': { code: 'BracketRight', modifiers: ['primary'] },
        'web:windows': { code: 'BracketRight', modifiers: ['primary'] },
      },
      regions: ['page', 'editable', 'terminal'],
      modals: [],
      resolve: () => ({
        status: 'handled',
        run: () => { window.dispatchEvent(new CustomEvent('dsh:navigate-forward')) },
      }),
    }), 'ui-sidebar: navigation.forward')

    ctx.effect(() => ctx.shortcuts.register({
      id: 'sidebar.previous' as ShortcutCommandId,
      label: () => ctx.locale.bind(NS)('nav.previousSidebarItem'),
      aliases: ['previous sidebar item', 'previous session'],
      defaults: {
        'desktop:macos': { code: 'BracketLeft', modifiers: ['primary', 'alt'] },
        'desktop:windows': { code: 'BracketLeft', modifiers: ['primary', 'alt'] },
        'desktop:linux': { code: 'BracketLeft', modifiers: ['primary', 'alt'] },
        'web:macos': { code: 'BracketLeft', modifiers: ['primary', 'alt'] },
        'web:windows': { code: 'BracketLeft', modifiers: ['primary', 'alt'] },
      },
      regions: ['page', 'editable', 'terminal'],
      modals: [],
      resolve: () => ({
        status: 'handled',
        run: () => { window.dispatchEvent(new CustomEvent('dsh:sidebar-previous')) },
      }),
    }), 'ui-sidebar: sidebar.previous')

    ctx.effect(() => ctx.shortcuts.register({
      id: 'sidebar.next' as ShortcutCommandId,
      label: () => ctx.locale.bind(NS)('nav.nextSidebarItem'),
      aliases: ['next sidebar item', 'next session'],
      defaults: {
        'desktop:macos': { code: 'BracketRight', modifiers: ['primary', 'alt'] },
        'desktop:windows': { code: 'BracketRight', modifiers: ['primary', 'alt'] },
        'desktop:linux': { code: 'BracketRight', modifiers: ['primary', 'alt'] },
        'web:macos': { code: 'BracketRight', modifiers: ['primary', 'alt'] },
        'web:windows': { code: 'BracketRight', modifiers: ['primary', 'alt'] },
      },
      regions: ['page', 'editable', 'terminal'],
      modals: [],
      resolve: () => ({
        status: 'handled',
        run: () => { window.dispatchEvent(new CustomEvent('dsh:sidebar-next')) },
      }),
    }), 'ui-sidebar: sidebar.next')
  }

  if (typeof window !== 'undefined') {
    ctx.effect(() => {
      const onPrev = (): void => { navigateSidebarItem('previous') }
      const onNext = (): void => { navigateSidebarItem('next') }
      window.addEventListener('dsh:sidebar-previous', onPrev)
      window.addEventListener('dsh:sidebar-next', onNext)
      return () => {
        window.removeEventListener('dsh:sidebar-previous', onPrev)
        window.removeEventListener('dsh:sidebar-next', onNext)
      }
    }, 'ui-sidebar: sidebar navigation events')
  }

  const injectProps = (): SidebarRootInjected => ({
    // The shell's New Session button rides the Workspace UI's shared action
    // (current Session Workspace, then recent Workspace).
    startSession: (workspaceId) => { workspaceNavigation.startSession(workspaceId) },
    openSession: (sessionId) => { workspaceNavigation.openSession?.(sessionId) },
    toggleSidebar: () => { ctx.layout.toggleSidebar() },
    selectPanel: (id) => {
      if (id === 'plugins' || id === 'schedules') ctx.get('productAnalytics')?.track('sidebar_menu_click', { menu_name: id === 'plugins' ? 'plugin' : 'cron' })
      ctx.layout.selectPanel(id)
    },
    hooks: { panels, shortcuts: ctx.shortcuts.catalog },
  })
  ctx.slots.inject('sidebar', () => ctx.slots.register({
    name: 'sidebar',
    locale: NS,
    children: {
      'sidebar.brand.mark': { kind: 'single', scope: 'root' },
      'sidebar.brand.name': { kind: 'single', scope: 'root' },
      'sidebar.toggle.badge': { kind: 'single', scope: 'root' },
      'sidebar.panellist': { kind: 'list', scope: 'root' },
      'sidebar.search': { kind: 'single', scope: 'root' },
      'sidebar.workspaces': { kind: 'single', scope: 'root' },
      'sidebar.settings': { kind: 'single', scope: 'root' },
      'sidebar.footer.action': { kind: 'list', scope: 'root' },
    },
    inject: injectProps,
  }, SidebarRoot))
  // macOS desktop hides the collapsed sidebar entirely, so the open/New
  // Session controls move into the frame's window-chrome seat beside the
  // traffic lights; the occupant reuses the shell's injected actions, and
  // the AppFrame mounts the seat only while the column is fully hidden.
  ctx.slots.inject('shell.leading', () => ctx.slots.register({
    name: 'shell.leading',
    locale: NS,
    inject: injectProps,
  }, HeaderLeadingControls))
  syncPanels()
}
