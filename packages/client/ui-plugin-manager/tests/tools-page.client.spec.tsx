// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector } from '@aethroxis/client-test-runtime'
import { ToolsPage, type ToolsPageProps } from '../src/client/ToolsPage.tsx'
import { createNavigationStore } from '../src/client/navigation-store.ts'
import type { ConfigLedger } from '../src/client/config-ledger.ts'
import type { InstallState, PluginManagerState } from '../src/client/manager-store.ts'
import type { PluginTab } from '../src/client/tab-ledger.ts'
import { en, type PluginManagerLocaleKey } from '../src/client/locales.ts'
import { PLATFORMS_CATALOG } from '../src/client/platforms-catalog.ts'

const unusedConfigForm = (): never => {
  throw new Error('Tools fixture does not configure namespaces')
}

const t: ToolsPageProps['t'] = ((key: PluginManagerLocaleKey, params?: Record<string, string | number>): string =>
  Object.entries(params ?? {}).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    en[key],
  )) as ToolsPageProps['t']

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

type ConfigurationsSnapshot = Parameters<Parameters<ToolsPageProps['useConfigurations']>[0]>[0]

function renderToolsPage(overrides: { startSession?: ToolsPageProps['startSession'] } = {}) {
  const nav = createNavigationStore().create()
  const pluginManagerState: PluginManagerState = {
    status: 'ready',
    refreshStatus: 'idle',
    packages: [
      {
        name: '@aethroxis/experimental-voice-input-bundle',
        installed: true,
        enabled: true,
        official: true,
        optional: true,
        availability: 'installation',
        removable: false,
        rows: [],
      },
      {
        name: '@aethroxis/experimental-badge-skill-bundle',
        installed: true,
        enabled: false,
        official: true,
        optional: true,
        availability: 'installation',
        removable: false,
        rows: [],
      },
    ],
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
  const usePluginManager = bindSnapshotSelector(makeStore(pluginManagerState))
  const useConfigLedger = bindSnapshotSelector(makeStore(ledger))
  const useConfigurations = bindSnapshotSelector(makeStore(configSnapshot))
  const usePluginTabs = bindSnapshotSelector(makeStore([] as readonly PluginTab[]))
  const useStore = bindSnapshotSelector(nav)
  const resolveText: ToolsPageProps['resolveText'] = text => typeof text === 'string' ? text : (text.en ?? text.zh ?? '')

  return render(
    <ToolsPage
      t={t}
      resolveText={resolveText}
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
      toggleRegistryOptions={vi.fn()}
      chooseRegistry={vi.fn()}
      changeRegistry={vi.fn()}
      useGithubMirror={vi.fn()}
      clearHighlight={vi.fn()}
      confirm={vi.fn()}
      cancelConfirm={vi.fn()}
      configForm={unusedConfigForm}
      usePluginManager={usePluginManager}
      useConfigLedger={useConfigLedger}
      useConfigurations={useConfigurations}
      usePluginTabs={usePluginTabs}
      useStore={useStore}
      actions={nav.actions}
      startSession={overrides.startSession}
    />,
  )
}

describe('ToolsPage with Tools and Platforms catalog', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    cleanup()
  })

  it('renders all built-in tools, extension bundles with switches, and all platform cards with logos', () => {
    renderToolsPage()

    const toolsGrid = document.querySelector<HTMLElement>('[data-tools-grid]')!
    expect(toolsGrid).toBeTruthy()
    expect(within(toolsGrid).getByRole('button', { name: en.openDetail.replace('{name}', 'Shell') })).toBeTruthy()
    expect(within(toolsGrid).getByRole('button', { name: en.openDetail.replace('{name}', 'Agent loop') })).toBeTruthy()
    expect(within(toolsGrid).getByRole('button', { name: en.openDetail.replace('{name}', 'Subagents') })).toBeTruthy()
    expect(within(toolsGrid).getByRole('button', { name: en.openDetail.replace('{name}', 'Web search') })).toBeTruthy()
    expect(within(toolsGrid).getByRole('switch', { name: 'Shell' })).toBeTruthy()
    expect(within(toolsGrid).getByRole('switch', { name: 'Agent loop' })).toBeTruthy()

    const github = PLATFORMS_CATALOG.find(p => p.id === 'github')!
    const githubCard = document.querySelector<HTMLElement>('[data-platform-card="github"]')!
    expect(githubCard).toBeTruthy()
    const githubLogo = githubCard.querySelector('img')
    expect(githubLogo?.getAttribute('src')).toBe(github.iconUri)
    expect(within(githubCard).getByRole('button', { name: `Connect ${github.name}` })).toBeTruthy()
  })

  it('filters both tools and platforms and supports connecting and opening platform details', () => {
    renderToolsPage()

    const search = screen.getByRole('searchbox', { name: en.toolsSearchPlaceholder })
    fireEvent.change(search, { target: { value: 'GitHub' } })

    expect(document.querySelector('[data-platform-card="github"]')).toBeTruthy()
    expect(screen.queryByRole('button', { name: en.openDetail.replace('{name}', 'Shell') })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Connect GitHub' }))
    expect(screen.getByRole('button', { name: 'Options for GitHub' })).toBeTruthy()

    fireEvent.click(document.querySelector('[data-platform-card="github"]')!)
    expect(screen.getByText(en.platformAppsHeading)).toBeTruthy()
    expect(screen.getByText(en.platformSkillsHeading)).toBeTruthy()
    expect(screen.getByText(en.platformInfoHeading)).toBeTruthy()

    // Breadcrumb back returns to Tools list
    fireEvent.click(screen.getByRole('button', { name: en.platformPluginsCrumb }))
    expect(screen.getByRole('searchbox', { name: en.toolsSearchPlaceholder })).toBeTruthy()
  })
})
