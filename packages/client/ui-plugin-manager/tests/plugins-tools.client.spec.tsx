// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { allowAllAccess, bindSnapshotSelector } from '@aethroxis/client-test-runtime'
import type { GlobalStandardProps } from '@aethroxis/client-ui-slots'
import { PluginManagerPage, PACKAGE_ARTWORK, type PluginManagerPageProps } from '../src/client/PluginManagerPage.tsx'
import { ToolArtworkCube } from '../src/client/ToolArtworks.tsx'
import { createNavigationStore } from '../src/client/navigation-store.ts'
import type { ConfigLedger } from '../src/client/config-ledger.ts'
import type { InstallState, PackageView, PluginManagerState } from '../src/client/manager-store.ts'
import type { PluginTab } from '../src/client/tab-ledger.ts'
import { en, type PluginManagerLocaleKey } from '../src/client/locales.ts'

const unusedStandardHook = (): never => {
  throw new Error('Plugin manager tools fixture does not provide layout/session state')
}

const t: PluginManagerPageProps['t'] = ((key: PluginManagerLocaleKey, params?: Record<string, string | number>): string =>
  Object.entries(params ?? {}).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    en[key],
  )) as PluginManagerPageProps['t']

function makeStore<T>(value: T) {
  return {
    getSnapshot: () => value,
    subscribe: () => () => {},
  }
}

const IDLE_INSTALL: InstallState = {
  open: false,
  spec: '',
  registries: null,
  registry: { kind: 'offered', registry: null },
  registryOpen: false,
  registryError: false,
  attempts: null,
  phase: 'idle',
  inputError: null,
  subject: null,
  runs: [],
  detailsOpen: false,
  installed: null,
  installedVersion: null,
  restartRequired: false,
  failure: null,
  approvedBuilds: [],
  enabling: false,
}

function makePkg(name: string, overrides: Partial<PackageView> = {}): PackageView {
  return {
    name,
    installed: true,
    enabled: true,
    official: true,
    optional: true,
    availability: 'installation',
    removable: false,
    rows: [],
    ...overrides,
  }
}

type ConfigurationsSnapshot = Parameters<Parameters<PluginManagerPageProps['useConfigurations']>[0]>[0]

function renderPluginsWithTools(overridePackages?: readonly PackageView[]) {
  const nav = createNavigationStore().create()
  const basePackages: PackageView[] = [
    makePkg('@aethroxis/experimental-agent-team-profile'),
    makePkg('@aethroxis/experimental-voice-input-bundle'),
    makePkg('@aethroxis/experimental-auto-review'),
    makePkg('@aethroxis/experimental-inspector-profile'),
    makePkg('@aethroxis/experimental-tool-worktree'),
    makePkg('@aethroxis/experimental-terminal-bundle'),
    makePkg('@aethroxis/experimental-session-search'),
    makePkg('@aethroxis/subagent-codex', { enabled: false }),
    makePkg('@aethroxis/subagent-claude-code', { enabled: false }),
    makePkg('custom-user-tool', { official: false, optional: false, removable: true }),
  ]
  const packages = overridePackages
    ? basePackages.map(pkg => overridePackages.find(o => o.name === pkg.name) ?? pkg)
    : basePackages
  const pluginManagerState: PluginManagerState = {
    status: 'ready',
    refreshStatus: 'idle',
    packages,
    busy: [],
    notice: null,
    install: IDLE_INSTALL,
    confirm: null,
    highlight: null,
  }
  const ledger: ConfigLedger = {
    items: [
      { id: 'shell', label: 'Shell' },
      { id: 'agent-loop', label: 'Agent loop' },
      { id: 'subagent', label: 'Subagents' },
      { id: 'web-search', label: 'Web search' },
    ],
    bundles: new Set(),
    rows: new Set(),
  }
  const configSnapshot: ConfigurationsSnapshot = {
    status: 'ready',
    error: null,
    view: { writable: true, hasDocument: true, namespaces: [] },
  }
  const standard: Pick<
    GlobalStandardProps,
    'useResource' | 'usePanelInfo' | 'useSessionStatus' | 'useSessionRetainInfo' | 'useSessions' | 'useWorkspaces'
  > = {
    useResource: unusedStandardHook,
    usePanelInfo: unusedStandardHook,
    useSessionStatus: unusedStandardHook,
    useSessionRetainInfo: unusedStandardHook,
    useSessions: unusedStandardHook,
    useWorkspaces: unusedStandardHook,
  }

  return render(
    <PluginManagerPage
      t={t}
      resolveText={text => typeof text === 'string' ? text : (text.en ?? text.zh ?? '')}
      ensure={vi.fn()}
      refresh={vi.fn()}
      dismissNotice={vi.fn()}
      setEnabled={vi.fn()}
      setRowEnabled={vi.fn()}
      uninstall={vi.fn()}
      update={vi.fn()}
      openInstall={vi.fn()}
      closeInstall={vi.fn()}
      editInstallSpec={vi.fn()}
      runInstall={vi.fn()}
      cancelInstall={vi.fn()}
      reconcileInstall={vi.fn()}
      toggleInstallDetails={vi.fn()}
      enableInstalled={vi.fn()}
      approveBuildsAndRetry={vi.fn()}
      installFrom={vi.fn()}
      installLocalDirectory={vi.fn()}
      toggleRegistryOptions={vi.fn()}
      chooseRegistry={vi.fn()}
      changeRegistry={vi.fn()}
      useGithubMirror={vi.fn()}
      clearHighlight={vi.fn()}
      confirm={vi.fn()}
      cancelConfirm={vi.fn()}
      configForm={unusedStandardHook}
      renderSlot={() => null}
      usePluginManager={bindSnapshotSelector(makeStore(pluginManagerState))}
      useConfigLedger={bindSnapshotSelector(makeStore(ledger))}
      useConfigurations={bindSnapshotSelector(makeStore(configSnapshot))}
      usePluginTabs={bindSnapshotSelector(makeStore([] as readonly PluginTab[]))}
      useStore={bindSnapshotSelector(nav)}
      actions={nav.actions}
      startSession={vi.fn()}
      {...standard}
      {...allowAllAccess}
    />,
  )
}

describe('Plugins page collapsible Tools section', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    cleanup()
  })

  it('shows 6 tools by default under the top Tools toggle with on/off switches, keeps single Settings button, and separates Personal bundles', () => {
    renderPluginsWithTools()

    expect(screen.getByRole('tab', { name: en.publicTab }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tab', { name: en.communityTab }).getAttribute('aria-selected')).toBe('false')
    expect(screen.getByRole('tab', { name: en.personalTab }).getAttribute('aria-selected')).toBe('false')
    expect(screen.getAllByRole('button', { name: en.settings })).toHaveLength(1)

    const toolsSection = document.querySelector<HTMLElement>('[data-plugins-tools-section]')!
    expect(toolsSection).toBeTruthy()
    const toolsGrid = toolsSection.querySelector<HTMLElement>('[data-plugins-tools-grid]')!
    expect(toolsGrid.children).toHaveLength(6)
    expect(within(toolsGrid).getByRole('switch', { name: 'Shell' })).toBeTruthy()
    expect(screen.queryByText(/Installed Plugins/)).toBeNull()

    const toggleButton = within(toolsSection).getByRole('button', { name: en.toolsHeading })
    expect(toggleButton.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggleButton)

    expect(toggleButton.getAttribute('aria-expanded')).toBe('true')
    expect(toolsGrid.children).toHaveLength(13)
    expect(within(toolsGrid).queryByRole('button', { name: en.openDetail.replace('{name}', 'custom-user-tool') })).toBeNull()

    fireEvent.click(screen.getByRole('tab', { name: en.personalTab }))
    const personalGrid = document.querySelector<HTMLElement>('[data-plugins-personal-grid]')!
    expect(personalGrid).toBeTruthy()
    expect(within(personalGrid).getByRole('button', { name: en.openDetail.replace('{name}', 'custom-user-tool') })).toBeTruthy()

    fireEvent.click(screen.getByRole('tab', { name: en.communityTab }))
    expect(document.querySelector('[data-plugins-community-panel]')).toBeTruthy()
    expect(screen.getByText('VectorCraft')).toBeTruthy()
  })

  it('filters both tools with switches and platform results when searching', () => {
    renderPluginsWithTools()

    const search = screen.getByRole('searchbox', { name: en.searchPlugins })
    fireEvent.change(search, { target: { value: 'codex' } })

    const toolsSection = document.querySelector<HTMLElement>('[data-plugins-tools-section]')!
    const toolsGrid = toolsSection.querySelector<HTMLElement>('[data-plugins-tools-grid]')!
    expect(within(toolsGrid).getByRole('button', { name: en.openDetail.replace('{name}', '@aethroxis/subagent-codex') })).toBeTruthy()

    fireEvent.change(search, { target: { value: 'GitHub' } })
    expect(document.querySelector('[data-platform-card="github"]')).toBeTruthy()
  })

  it('adds on/off Switch and left-aligned options menu on connected platform cards without opening API dialogs', () => {
    renderPluginsWithTools()

    const githubCard = document.querySelector<HTMLElement>('[data-platform-card="github"]')!
    expect(githubCard).toBeTruthy()

    // Disconnected platform starts with + add button and no Switch.
    const connectBtn = within(githubCard).getByRole('button', { name: en.platformConnectAria.replace('{name}', 'GitHub') })
    fireEvent.click(connectBtn)

    // After connecting via +, card has both the 3-dot options button (to the left) and the Switch (to the right, checked).
    const dotsBtn = within(githubCard).getByRole('button', { name: en.platformOptionsAria.replace('{name}', 'GitHub') })
    const switchEl = within(githubCard).getByRole('switch', { name: 'GitHub' })
    expect(switchEl.getAttribute('aria-checked')).toBe('true')
    expect(dotsBtn.compareDocumentPosition(switchEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    // Toggling the Switch turns the platform off without navigating away.
    fireEvent.click(switchEl)
    expect(switchEl.getAttribute('aria-checked')).toBe('false')
    expect(document.querySelector('[data-plugin-platform-detail="github"]')).toBeNull()

    // No API-connect dialog is ever mounted.
    expect(screen.queryByText(en.connectPlatformTitle)).toBeNull()
  })

  it('shows horizontal scrollbar controls under Installed icons when the strip overflows after load', () => {
    localStorage.setItem('dsh_installed_platform_ids', JSON.stringify(['github', 'gitlab', 'bitbucket', 'openai', 'anthropic', 'sentry', 'vercel', 'supabase']))
    const origScrollWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollWidth')
    const origClientWidth = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get(this: HTMLElement) { return typeof this.className === 'string' && this.className.includes('platformIconsRow') ? 900 : 100 } })
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get(this: HTMLElement) { return typeof this.className === 'string' && this.className.includes('platformIconsRow') ? 400 : 100 } })
    try {
      renderPluginsWithTools()
      expect(screen.getByRole('button', { name: 'Scroll left' })).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Scroll right' })).toBeTruthy()
    } finally {
      if (origScrollWidth) Object.defineProperty(HTMLElement.prototype, 'scrollWidth', origScrollWidth)
      else delete (HTMLElement.prototype as { scrollWidth?: unknown }).scrollWidth
      if (origClientWidth) Object.defineProperty(HTMLElement.prototype, 'clientWidth', origClientWidth)
      else delete (HTMLElement.prototype as { clientWidth?: unknown }).clientWidth
    }
  })

  it('renders monochrome wireframe cube fallback for bundle components and background-free vector logos for official tools', () => {
    const toolKeys = Object.keys(PACKAGE_ARTWORK)
    expect(toolKeys.length).toBeGreaterThanOrEqual(14)

    for (const [name, Artwork] of Object.entries(PACKAGE_ARTWORK)) {
      const rendered = render(<Artwork size={25} />)
      const artSvg = rendered.container.querySelector('svg')
      expect(artSvg?.getAttribute('viewBox'), name).toBe('0 0 36 36')
      const fullBg = artSvg?.querySelector('rect[width="36"][height="36"]')
      expect(fullBg, name).toBeNull()
      rendered.unmount()
    }

    const { container } = render(<ToolArtworkCube size={30} />)
    const svg = container.querySelector('svg')
    expect(svg?.getAttribute('viewBox')).toBe('0 0 36 36')
    expect(svg?.querySelectorAll('path[stroke="currentColor"]')).toHaveLength(2)

    renderPluginsWithTools()
    fireEvent.click(screen.getByRole('tab', { name: en.personalTab }))
    const personalSection = document.querySelector<HTMLElement>('[data-plugins-personal-section]')!
    const customToolBtn = within(personalSection).getByRole('button', { name: en.openDetail.replace('{name}', 'custom-user-tool') })
    const customCard = customToolBtn.closest('li')!
    expect(customCard.querySelector('svg path[stroke="currentColor"]')).toBeTruthy()
  })

  it('handles Personal empty/filter states and Community market activation or contributed tab', () => {
    const nav = createNavigationStore().create()
    const setEnabled = vi.fn()
    const pluginManagerState: PluginManagerState = {
      status: 'ready',
      refreshStatus: 'idle',
      packages: [makePkg('@aethroxis/experimental-plugin-market-bundle', { enabled: false })],
      busy: [],
      notice: null,
      install: IDLE_INSTALL,
      confirm: null,
      highlight: null,
    }
    const ledger: ConfigLedger = { items: [], bundles: new Set(), rows: new Set() }
    const configSnapshot: ConfigurationsSnapshot = { status: 'ready', error: null, view: { writable: true, hasDocument: true, namespaces: [] } }
    const standard: Pick<GlobalStandardProps, 'useResource' | 'usePanelInfo' | 'useSessionStatus' | 'useSessionRetainInfo' | 'useSessions' | 'useWorkspaces'> = {
      useResource: unusedStandardHook,
      usePanelInfo: unusedStandardHook,
      useSessionStatus: unusedStandardHook,
      useSessionRetainInfo: unusedStandardHook,
      useSessions: unusedStandardHook,
      useWorkspaces: unusedStandardHook,
    }
    const { rerender } = render(
      <PluginManagerPage
        t={t}
        resolveText={text => typeof text === 'string' ? text : (text.en ?? text.zh ?? '')}
        ensure={vi.fn()}
        refresh={vi.fn()}
        dismissNotice={vi.fn()}
        setEnabled={setEnabled}
        setRowEnabled={vi.fn()}
        uninstall={vi.fn()}
        update={vi.fn()}
        openInstall={vi.fn()}
        closeInstall={vi.fn()}
        editInstallSpec={vi.fn()}
        runInstall={vi.fn()}
        cancelInstall={vi.fn()}
        reconcileInstall={vi.fn()}
        toggleInstallDetails={vi.fn()}
        enableInstalled={vi.fn()}
        approveBuildsAndRetry={vi.fn()}
        installFrom={vi.fn()}
        installLocalDirectory={vi.fn()}
        toggleRegistryOptions={vi.fn()}
        chooseRegistry={vi.fn()}
        changeRegistry={vi.fn()}
        useGithubMirror={vi.fn()}
        clearHighlight={vi.fn()}
        confirm={vi.fn()}
        cancelConfirm={vi.fn()}
        configForm={unusedStandardHook}
        renderSlot={() => null}
        usePluginManager={bindSnapshotSelector(makeStore(pluginManagerState))}
        useConfigLedger={bindSnapshotSelector(makeStore(ledger))}
        useConfigurations={bindSnapshotSelector(makeStore(configSnapshot))}
        usePluginTabs={bindSnapshotSelector(makeStore([] as readonly PluginTab[]))}
        useStore={bindSnapshotSelector(nav)}
        actions={nav.actions}
        startSession={vi.fn()}
        {...standard}
        {...allowAllAccess}
      />,
    )

    fireEvent.click(screen.getByRole('tab', { name: en.communityTab }))
    fireEvent.click(screen.getByRole('button', { name: en.communityEnableMarkets }))
    expect(setEnabled).toHaveBeenCalledWith('@aethroxis/experimental-plugin-market-bundle', true)

    fireEvent.click(screen.getByRole('tab', { name: en.personalTab }))
    expect(screen.getByText(en.personalEmptyTitle)).toBeTruthy()
    fireEvent.change(screen.getByRole('searchbox', { name: en.searchPlugins }), { target: { value: 'missing' } })
    expect(screen.getByText(en.partsFilterEmpty)).toBeTruthy()

    rerender(
      <PluginManagerPage
        t={t}
        resolveText={text => typeof text === 'string' ? text : (text.en ?? text.zh ?? '')}
        ensure={vi.fn()}
        refresh={vi.fn()}
        dismissNotice={vi.fn()}
        setEnabled={setEnabled}
        setRowEnabled={vi.fn()}
        uninstall={vi.fn()}
        update={vi.fn()}
        openInstall={vi.fn()}
        closeInstall={vi.fn()}
        editInstallSpec={vi.fn()}
        runInstall={vi.fn()}
        cancelInstall={vi.fn()}
        reconcileInstall={vi.fn()}
        toggleInstallDetails={vi.fn()}
        enableInstalled={vi.fn()}
        approveBuildsAndRetry={vi.fn()}
        installFrom={vi.fn()}
        installLocalDirectory={vi.fn()}
        toggleRegistryOptions={vi.fn()}
        chooseRegistry={vi.fn()}
        changeRegistry={vi.fn()}
        useGithubMirror={vi.fn()}
        clearHighlight={vi.fn()}
        confirm={vi.fn()}
        cancelConfirm={vi.fn()}
        configForm={unusedStandardHook}
        renderSlot={name => name === 'plugins.tab' ? <div>Discover feed</div> : null}
        usePluginManager={bindSnapshotSelector(makeStore(pluginManagerState))}
        useConfigLedger={bindSnapshotSelector(makeStore(ledger))}
        useConfigurations={bindSnapshotSelector(makeStore(configSnapshot))}
        usePluginTabs={bindSnapshotSelector(makeStore([{ id: 'discover', label: 'Discover' }]))}
        useStore={bindSnapshotSelector(nav)}
        actions={nav.actions}
        startSession={vi.fn()}
        {...standard}
        {...allowAllAccess}
      />,
    )
    fireEvent.click(screen.getByRole('tab', { name: en.communityTab }))
    expect(screen.getByText('Discover feed')).toBeTruthy()
  })

  it('renders twin opposing arrows on Refresh, circular icon hover controls, and persistent active tab pill styles without blue search focus rings', () => {
    renderPluginsWithTools()

    const refreshBtn = screen.getByRole('button', { name: en.refresh })
    const refreshSvg = refreshBtn.querySelector('svg')
    expect(refreshSvg?.getAttribute('viewBox')).toBe('0 0 16 16')
    expect(refreshSvg?.querySelectorAll('path')).toHaveLength(2)

    const publicTab = screen.getByRole('tab', { name: en.publicTab })
    const personalTab = screen.getByRole('tab', { name: en.personalTab })
    expect(publicTab.getAttribute('aria-selected')).toBe('true')
    expect(personalTab.getAttribute('aria-selected')).toBe('false')
    fireEvent.click(personalTab)
    expect(personalTab.getAttribute('aria-selected')).toBe('true')
    expect(publicTab.getAttribute('aria-selected')).toBe('false')

    const stylesheet = readFileSync(
      resolve(import.meta.dirname, '../src/client/PluginManagerPage.module.css'),
      'utf8',
    )
    expect(stylesheet).toMatch(/\.iconButton\s*\{[^}]*border-radius:\s*9999px;/)
    expect(stylesheet).toMatch(/\.scopeTab\[aria-selected='true'\]\s*\{[^}]*rgba\(0,\s*0,\s*0,\s*0\.06\)/)
    expect(stylesheet).toMatch(/\.scopeTab\[aria-selected='true'\]\s*\{[^}]*rgba\(0,\s*0,\s*0,\s*0\.12\)/)
    expect(stylesheet).not.toMatch(/\.headerSearchInput:focus[^{]*\{[^}]*--dsw-focus-ring-color/)
    expect(stylesheet).not.toMatch(/\.toolsSearchInput:focus[^{]*\{[^}]*--dsw-focus-ring-color/)
    expect(stylesheet).not.toMatch(/\.searchInput:focus[^{]*\{[^}]*--dsw-focus-ring-color/)
    expect(stylesheet).not.toMatch(/\.settingsSearchField:focus[^{]*\{[^}]*--dsw-focus-ring-color/)
    expect(stylesheet).not.toMatch(/\.iconButton:focus[^{]*\{[^}]*--dsw-focus-ring-color/)
  })

  it('uses vector ToolArtwork inside official package Components rows and omits Source section on Tools detail pages', () => {
    const devTools = makePkg('@aethroxis/experimental-inspector-profile', {
      official: true,
      enabled: true,
      version: '0.2.1-rc.2',
      meta: { title: 'Developer Tools' },
      rows: [
        {
          rowId: 'experimental-inspector',
          moduleName: '@aethroxis/experimental-inspector',
          meta: { title: 'NodeJS Inspector', icon: '/old-legacy-icon.svg' },
          enabled: true,
          phase: 'active',
        },
        {
          rowId: 'session-inspector',
          moduleName: '@aethroxis/experimental-session-inspector',
          meta: { title: 'Session Log' },
          enabled: true,
          phase: 'active',
        },
      ],
    })
    renderPluginsWithTools([devTools])

    const toolsSection = document.querySelector<HTMLElement>('[data-plugins-tools-section]')
    expect(toolsSection).toBeTruthy()
    if (toolsSection) {
      fireEvent.click(within(toolsSection).getByRole('button', { name: en.toolsHeading }))
      const toolsGrid = toolsSection.querySelector<HTMLElement>('[data-plugins-tools-grid]')
      expect(toolsGrid).toBeTruthy()
      if (toolsGrid) {
        fireEvent.click(within(toolsGrid).getByRole('button', { name: en.openDetail.replace('{name}', 'Developer Tools') }))
      }
    }

    const detail = document.querySelector('[data-plugin-detail="@aethroxis/experimental-inspector-profile"]')
    expect(detail).toBeTruthy()
    expect(detail?.querySelector('[data-plugin-source]')).toBeNull()

    const nodeRow = detail?.querySelector('[data-plugin-row="experimental-inspector"]')
    const sessionRow = detail?.querySelector('[data-plugin-row="session-inspector"]')
    expect(nodeRow?.querySelector('svg[viewBox="0 0 36 36"]')).toBeTruthy()
    expect(nodeRow?.querySelector('path[stroke="currentColor"]')).toBeNull()
    expect(sessionRow?.querySelector('svg[viewBox="0 0 36 36"]')).toBeTruthy()
    expect(sessionRow?.querySelector('path[stroke="currentColor"]')).toBeNull()
    expect(nodeRow?.querySelector('img')).toBeNull()
  })

  it('lists all 20 Community MCP platforms with authentic PNG icons and opens detail pages', () => {
    renderPluginsWithTools()

    fireEvent.click(screen.getByRole('tab', { name: en.communityTab }))
    const cards = document.querySelectorAll('[data-plugins-community-panel] [data-platform-card]')
    expect(cards.length).toBe(20)
    for (const expectedName of [
      'VectorCraft', 'PhotoCraft', 'FigCraft', 'DesignCraft', 'AniCraft', 'TextureCraft',
      'LightCraft', 'MaterialCraft',
      'EffectCraft', 'FilmCraft', 'SoundCraft', 'CADCraft', 'SolidCraft',
      'WordCraft', 'PdfCraft', 'DeckCraft', 'GridCraft', 'NoteCraft', 'MailCraft', 'Craft Anything',
    ]) {
      expect(screen.getByText(expectedName)).toBeTruthy()
    }
    const imgs = document.querySelectorAll<HTMLImageElement>('[data-plugins-community-panel] [data-platform-card] img')
    expect(imgs.length).toBe(20)
    for (const img of imgs) {
      expect(img.getAttribute('src')?.startsWith('data:image/png;base64,')).toBe(true)
    }

    const vectorCard = document.querySelector('[data-platform-card="artcraft-vectorcraft"]')
    expect(vectorCard).toBeTruthy()
    expect(vectorCard?.querySelector('button[aria-label="Connect VectorCraft"]')).toBeTruthy()
    expect(vectorCard?.querySelector('[role="switch"]')).toBeNull()
    if (vectorCard) {
      fireEvent.click(vectorCard)
    }
    expect(document.querySelector('[data-community-mcp-servers]')).toBeTruthy()
    expect(screen.getByText('vectorcraft')).toBeTruthy()
    expect(document.querySelector('[data-community-commands]')).toBeTruthy()
    expect(document.querySelector('[data-community-information]')).toBeTruthy()
  })

  it('never leaves Community VectorCraft pre-installed from stale localStorage and installs via Host installCommunityPlatform', async () => {
    localStorage.setItem('dsh_installed_platform_ids', JSON.stringify(['artcraft-vectorcraft']))
    let resolveInstall: ((snap: import('../src/shared/platform-integrations-types.ts').PlatformIntegrationsSnapshot) => void) | undefined
    const installPromise = new Promise<import('../src/shared/platform-integrations-types.ts').PlatformIntegrationsSnapshot>((resolve) => {
      resolveInstall = resolve
    })
    let installedPlatformsState: Array<{ platformId: string; installed: boolean; enabled: boolean }> = []
    const installCommunityPlatform = vi.fn(() => installPromise.then((snap) => {
      installedPlatformsState = snap.platforms.map(p => ({ ...p }))
      return snap
    }))
    const syncPlatformState = vi.fn()
    const hostFace: import('../src/client/platform-integrations-bridge.ts').PlatformIntegrationsFace = {
      getState: vi.fn(async () => ({
        platforms: installedPlatformsState,
        customMcps: [],
        communityInstallProgress: installedPlatformsState.length > 0
          ? {}
          : { 'artcraft-vectorcraft': { platformId: 'artcraft-vectorcraft', phase: 'downloading' as const, percent: 45 } },
      })),
      syncPlatformState,
      removePlatform: vi.fn(),
      saveCustomMcp: vi.fn(),
      toggleCustomMcp: vi.fn(),
      deleteCustomMcp: vi.fn(),
      refreshCommunityVersions: vi.fn(async () => ({ platforms: installedPlatformsState, customMcps: [] })),
      installCommunityPlatform,
    }

    const nav = createNavigationStore().create()
    const pluginManagerState: PluginManagerState = {
      status: 'ready',
      refreshStatus: 'idle',
      packages: [],
      busy: [],
      notice: null,
      install: IDLE_INSTALL,
      confirm: null,
      highlight: null,
    }
    const ledger: ConfigLedger = { items: [], bundles: new Set(), rows: new Set() }
    const configSnapshot: ConfigurationsSnapshot = { status: 'ready', error: null, view: { writable: true, hasDocument: true, namespaces: [] } }
    const standard: Pick<GlobalStandardProps, 'useResource' | 'usePanelInfo' | 'useSessionStatus' | 'useSessionRetainInfo' | 'useSessions' | 'useWorkspaces'> = {
      useResource: unusedStandardHook,
      usePanelInfo: unusedStandardHook,
      useSessionStatus: unusedStandardHook,
      useSessionRetainInfo: unusedStandardHook,
      useSessions: unusedStandardHook,
      useWorkspaces: unusedStandardHook,
    }

    const startSession = vi.fn()
    render(
      <PluginManagerPage
        t={t}
        resolveText={text => typeof text === 'string' ? text : (text.en ?? text.zh ?? '')}
        ensure={vi.fn()}
        refresh={vi.fn()}
        dismissNotice={vi.fn()}
        setEnabled={vi.fn()}
        setRowEnabled={vi.fn()}
        uninstall={vi.fn()}
        update={vi.fn()}
        openInstall={vi.fn()}
        closeInstall={vi.fn()}
        editInstallSpec={vi.fn()}
        runInstall={vi.fn()}
        cancelInstall={vi.fn()}
        reconcileInstall={vi.fn()}
        toggleInstallDetails={vi.fn()}
        enableInstalled={vi.fn()}
        approveBuildsAndRetry={vi.fn()}
        installFrom={vi.fn()}
        installLocalDirectory={vi.fn()}
        toggleRegistryOptions={vi.fn()}
        chooseRegistry={vi.fn()}
        changeRegistry={vi.fn()}
        useGithubMirror={vi.fn()}
        clearHighlight={vi.fn()}
        confirm={vi.fn()}
        cancelConfirm={vi.fn()}
        configForm={unusedStandardHook}
        renderSlot={() => null}
        usePluginManager={bindSnapshotSelector(makeStore(pluginManagerState))}
        useConfigLedger={bindSnapshotSelector(makeStore(ledger))}
        useConfigurations={bindSnapshotSelector(makeStore(configSnapshot))}
        usePluginTabs={bindSnapshotSelector(makeStore([] as readonly PluginTab[]))}
        useStore={bindSnapshotSelector(nav)}
        actions={nav.actions}
        startSession={startSession}
        platformIntegrations={hostFace}
        {...standard}
        {...allowAllAccess}
      />,
    )

    fireEvent.click(screen.getByRole('tab', { name: en.communityTab }))
    expect(syncPlatformState).not.toHaveBeenCalled()
    const connectBtn = screen.getByRole('button', { name: 'Connect VectorCraft' })
    fireEvent.click(connectBtn)

    expect(installCommunityPlatform).toHaveBeenCalledWith('artcraft-vectorcraft')
    expect(document.querySelector('[data-platform-installing="artcraft-vectorcraft"]')).toBeTruthy()
    expect(screen.queryByRole('switch', { name: 'VectorCraft' })).toBeNull()

    resolveInstall?.({
      platforms: [{ platformId: 'artcraft-vectorcraft', installed: true, enabled: true }],
      customMcps: [],
    })
    expect(await screen.findByRole('switch', { name: 'VectorCraft' })).toBeTruthy()

    const vectorCard = document.querySelector('[data-platform-card="artcraft-vectorcraft"]')
    expect(vectorCard).toBeTruthy()
    if (vectorCard) {
      fireEvent.click(vectorCard)
    }
    expect(document.querySelector('[data-community-command="open"] button')).toBeNull()
    fireEvent.click(screen.getByText('open'))
    expect(startSession).not.toHaveBeenCalled()

    const tryNowBtn = await screen.findByRole('button', { name: en.platformTryNowAction })
    fireEvent.click(tryNowBtn)
    expect(startSession).toHaveBeenCalledOnce()
    const launchArg = startSession.mock.calls[0]?.[0] as {
      prompt?: {
        text?: string
        references?: Array<{ source?: string; appearance?: string; iconUri?: string; label?: string }>
      }
      clearPreviousDraft?: boolean
    }
    expect(launchArg.clearPreviousDraft).toBe(true)
    expect(launchArg.prompt?.text).toMatch(/^@VectorCraft Use the active MCP tools \(mcp__vectorcraft__/)
    expect(launchArg.prompt?.references?.[0]).toMatchObject({
      source: 'platform',
      appearance: 'platform',
      label: 'VectorCraft',
    })
    expect(launchArg.prompt?.references?.[0]?.iconUri?.startsWith('data:image/png;base64,')).toBe(true)
  })
})
