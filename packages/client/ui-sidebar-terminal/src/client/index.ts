/** Register interactive terminal tabs and explicit process cleanup with the sidebar. */
import type { ShortcutCommandId } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { Context } from '@deepseek-ai/cordis'
import type { WebTerminalId } from '@deepseek-ai/dsh-api-terminal-controller/types'
import type { SidebarRightTabParamsMap, TabId } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-api-terminal-controller/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import type { ThemeSnapshot } from '@deepseek-ai/dsh-client-ui-theme/client'
import { PluginArtworkTerminal } from '@deepseek-ai/dsh-client-ui-primitives'
import { TerminalGuide, type TerminalGuideInjected } from './TerminalGuide.tsx'
import { LazyTerminalBody } from './LazyTerminalBody.tsx'
import { TerminalTitle } from './TerminalTitle.tsx'
// import { TerminalRecovery, type TerminalRecoveryInjected } from './TerminalRecovery.tsx'
// import { TerminalCleanup, type TerminalCleanupInjected } from './TerminalCleanup.tsx'
import type { TerminalBodyInjected, TerminalInjected } from './face.ts'
import { en, zh } from './locales.ts'

import { bottomPanelStore } from './bottom-panel-store.ts'
import { BottomTerminalSlot } from './BottomTerminalPanel.tsx'

/**
 * Services needed by the terminal's two sidebar seats and bottom panel.
 * The Session catalog is deliberately absent: it is provided late by the
 * Session Controller (which itself waits on the remotes), and naming it here
 * makes every provide/replace of `sessions` reload this whole entry — long
 * enough to trip the web boot audit. Readers resolve it lazily instead.
 */
export const inject = ['slots', 'locale', 'sidebarRight', 'sidebarRightTabs', 'webTerminals', 'theme', 'shortcuts']

/**
 * Register the terminal type, observable views and background process cleanup.
 * @param ctx - Client root Context with sidebar and terminal services.
 */
export function apply(ctx: Context): void {
  if (typeof window !== 'undefined') {
    (window as unknown as { __DSH_BOTTOM_PANEL__?: typeof bottomPanelStore }).__DSH_BOTTOM_PANEL__ = bottomPanelStore
  }
  ctx.effect(() => {
    const sync = (): void => { ctx.webTerminals.retainTabs(ctx.sidebarRight.openTabs.getSnapshot().filter(tab => tab.kind === 'terminal')) }
    const unsubscribe = ctx.sidebarRight.openTabs.subscribe(sync)
    sync()
    return () => { unsubscribe(); ctx.webTerminals.retainTabs([]) }
  }, 'ui-sidebar-terminal.window-holds')
  const target = (sessionId: SessionId, key: string): SidebarRightTabParamsMap['terminal'] | undefined =>
    ctx.sidebarRight.tabDomain.occurrence(sessionId, { id: key as TabId }).navigation.getSnapshot().params
  const terminalId = (sessionId: SessionId, key: string): WebTerminalId | undefined => {
    const params = target(sessionId, key)
    return params !== undefined && 'terminalId' in params ? params.terminalId : undefined
  }
  const view = (sessionId: SessionId, key: string) => {
    const params = target(sessionId, key)
    const contentId = ctx.sidebarRight.tabDomain.occurrence(sessionId, { id: key as TabId }).navigation.getSnapshot().address
    return ctx.webTerminals.view(sessionId, key, contentId, terminalId(sessionId, key),
      params !== undefined && 'shellPath' in params ? params.shellPath : undefined)
  }
  const namespace = 'sidebarTerminal'
  const id = '@deepseek-ai/dsh-client-ui-sidebar-terminal'
  const t = ctx.locale.bind(namespace)
  /** Session catalog, read lazily: the Session Controller provides it after this entry activates. */
  const sessions = () => ctx.get('sessions')?.list.getSnapshot()
  ctx.effect(() => ctx.shortcuts.register({
    id: 'terminal.new' as ShortcutCommandId, label: () => t('new'), aliases: ['new terminal', 'shell'],
    defaults: {
      'desktop:macos': { code: 'Backquote', modifiers: ['control'] },
      'desktop:windows': { code: 'Backquote', modifiers: ['control'] },
      'desktop:linux': { code: 'Backquote', modifiers: ['control'] },
      'web:macos': { code: 'Backquote', modifiers: ['control'] },
      'web:windows': { code: 'Backquote', modifiers: ['control'] },
    },
    regions: ['page', 'editable', 'terminal'], modals: [],
    resolve: ({ target: element }) => {
      const target = ctx.sidebarRight.commandTarget(element)
      if (target === undefined) return { status: 'blocked', reason: t('shortcut.noSession') }
      return { status: 'handled', run: () => { ctx.sidebarRight.openTabFromTarget('terminal', target) } }
    },
  }), 'ui-sidebar-terminal: shortcut')

  ctx.effect(() => ctx.shortcuts.register({
    id: 'bottom.panel.toggle' as ShortcutCommandId,
    label: () => 'Toggle Bottom Panel',
    aliases: ['bottom panel', 'toggle terminal panel'],
    defaults: {
      'desktop:macos': { code: 'KeyJ', modifiers: ['primary'] },
      'desktop:windows': { code: 'KeyJ', modifiers: ['primary'] },
      'desktop:linux': { code: 'KeyJ', modifiers: ['primary'] },
      'web:macos': { code: 'KeyJ', modifiers: ['primary', 'alt'] },
      'web:windows': { code: 'KeyJ', modifiers: ['primary', 'alt'] },
    },
    regions: ['page', 'editable', 'terminal'],
    modals: [],
    resolve: () => ({
      status: 'handled',
      run: () => {
        const byId = sessions()?.byId ?? {}
        const active = Object.values(byId).find(r => (r.retainedBy.mainView ?? 0) > 0)
          ?? Object.values(byId)[0]
        bottomPanelStore.toggle(active?.cwd)
      },
    }),
  }), 'ui-sidebar-terminal: bottom panel shortcut')

  ctx.effect(() => ctx.locale.register(namespace, { zh, en }), 'ui-sidebar-terminal.copy')
  ctx.effect(() => ctx.sidebarRightTabs.register({
    id, kind: 'terminal', multiple: true, priority: 'builtin', title: () => t('title'),
    guide: [{ id: 'new', order: 20, title: () => t('new'), description: () => t('description'), icon: PluginArtworkTerminal }],
  }), 'ui-sidebar-terminal.type')
  ctx.effect(() => ctx.sidebarRight.registerCloseHandler('terminal', (sessionId, tab) => {
    ctx.webTerminals.close(sessionId, tab.id, tab.contentId, terminalId(sessionId, tab.id))
  }), 'ui-sidebar-terminal.close')
  const makeTerminalInjected = (sessionId: SessionId): TerminalInjected => ({
    view: key => view(sessionId, key),
    keyedHooks: { terminal: key => view(sessionId, key).state },
  })
  const theme: TerminalBodyInjected['hooks']['theme'] = {
    getSnapshot: () => ctx.theme.getTheme(),
    subscribe: listener => ctx.on('theme/change', listener),
  }
  ctx.effect(() => ctx.slots.inject('sidebar.right.tab.guide.entry', () => ctx.slots.register({
    name: 'sidebar.right.tab.guide.entry', key: id, locale: namespace,
    inject: (sessionId): TerminalGuideInjected => ({
      hooks: { shortcuts: ctx.shortcuts.catalog },
      loadShells: signal => ctx.webTerminals.launchShells(sessionId, signal),
      selectShell: (path) => { ctx.webTerminals.selectShell(path) },
    }),
  }, TerminalGuide)), 'ui-sidebar-terminal.guide')
  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register(
    { name: 'sidebar.right.pane.tab', key: id, locale: namespace,
      inject: (sessionId): TerminalBodyInjected => ({ ...makeTerminalInjected(sessionId), hooks: { theme } }),
    }, LazyTerminalBody,
  )), 'ui-sidebar-terminal.body')
  ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register(
    { name: 'sidebar.right.pane.tab.title', key: id, locale: namespace, inject: makeTerminalInjected }, TerminalTitle,
  )), 'ui-sidebar-terminal.title')
  ctx.effect(() => ctx.slots.inject('shell.bottom.terminal', () => ctx.slots.register(
    {
      name: 'shell.bottom.terminal',
      locale: namespace,
      inject: () => ({
        webTerminals: ctx.webTerminals,
        theme: ctx.theme.getTheme(),
        getSessionId: () => {
          const byId = sessions()?.byId ?? {}
          return Object.values(byId).find(r => (r.retainedBy.mainView ?? 0) > 0)?.id
            ?? (Object.keys(byId)[0] as SessionId | undefined)
        },
        getCwd: () => {
          const byId = sessions()?.byId ?? {}
          const active = Object.values(byId).find(r => (r.retainedBy.mainView ?? 0) > 0)
            ?? Object.values(byId)[0]
          return active?.cwd
        },
        getTheme: () => ctx.theme.getTheme(),
        subscribeTheme: (l: (theme: ThemeSnapshot) => void) => ctx.on('theme/change', l),
      }),
    },
    BottomTerminalSlot,
  )), 'ui-sidebar-terminal.bottom-terminal')
  // ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register({
  //   name: 'conversation.session.header.actions', id, locale: namespace,
  //   inject: (sessionId): TerminalRecoveryInjected => ({
  //     restore: () => {
  //       let pending = recovered.get(sessionId)
  //       if (pending === undefined) {
  //         for (const tab of ctx.sidebarRight.tabsIn(sessionId)) {
  //           if (tab.kind === 'terminal') view(sessionId, tab.id)
  //         }
  //         pending = ctx.webTerminals.recover(sessionId).then((terminals) => {
  //           if (disposed) return
  //           for (const info of terminals) ctx.sidebarRight.openTabIn(sessionId, 'terminal', {
  //             params: { terminalId: info.id },
  //           })
  //         }).catch((error: unknown) => { recovered.delete(sessionId); throw error })
  //         recovered.set(sessionId, pending)
  //       }
  //       return pending
  //     },
  //   }),
  // }, TerminalRecovery)), 'ui-sidebar-terminal.recovery')
  // ctx.effect(() => ctx.slots.inject('shell.overlay', () => ctx.slots.register({
  //   name: 'shell.overlay', id, locale: namespace,
  //   inject: (): TerminalCleanupInjected => ({
  //     hooks: { closeFailures: ctx.webTerminals.closeFailures },
  //     retryClose: (terminalId) => { ctx.webTerminals.retryClose(terminalId) },
  //   }),
  // }, TerminalCleanup)), 'ui-sidebar-terminal.cleanup')
}
