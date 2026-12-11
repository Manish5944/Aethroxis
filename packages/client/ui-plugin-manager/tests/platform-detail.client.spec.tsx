// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlatformDetail } from '../src/client/PlatformDetail.tsx'
import type { PluginManagerPageProps } from '../src/client/index.ts'
import { en, type PluginManagerLocaleKey } from '../src/client/locales.ts'
import { PLATFORMS_CATALOG } from '../src/client/platforms-catalog.ts'
import { findCommunityApp } from '../src/shared/community-apps-catalog.ts'

afterEach(cleanup)

const t: PluginManagerPageProps['t'] = ((key: PluginManagerLocaleKey, params?: Record<string, string | number>): string =>
  Object.entries(params ?? {}).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    en[key],
  )) as PluginManagerPageProps['t']

describe('PlatformDetail', () => {
  it('renders clean header actions, Overview Switch, Source facts, and omits starter banner and API connect UI', () => {
    const github = PLATFORMS_CATALOG.find(p => p.id === 'github')!
    expect(github).toBeDefined()

    const onSettings = vi.fn()
    const onTryNow = vi.fn()
    const onToggleEnabled = vi.fn()
    const onUninstall = vi.fn()
    const onToast = vi.fn()

    render(
      <PlatformDetail
        platform={github}
        isEnabled
        isInstalled
        t={t}
        onBack={vi.fn()}
        onToggleEnabled={onToggleEnabled}
        onSettings={onSettings}
        onTryNow={onTryNow}
        onUninstall={onUninstall}
        onToast={onToast}
      />,
    )

    expect(screen.getByText('Overview')).toBeTruthy()
    expect(screen.getByText(en.sourceTitle)).toBeTruthy()
    expect(screen.getByRole('button', { name: en.platformSettingsAction })).toBeTruthy()
    expect(screen.getByRole('button', { name: en.platformTryNowAction })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Test live connection' })).toBeNull()
    expect(screen.queryByText(en.platformConfigureCredentials)).toBeNull()
    expect(screen.queryByText('Synced to Agent')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: en.platformSettingsAction }))
    expect(onSettings).toHaveBeenCalledOnce()

    fireEvent.click(screen.getByRole('button', { name: en.platformTryNowAction }))
    expect(onTryNow).toHaveBeenCalledOnce()

    expect(screen.queryByRole('switch')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: en.platformOptionsAria.replace('{name}', github.name) }))
    expect(screen.getByRole('menuitem', { name: en.platformCopyLinkAction })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: en.platformUninstallAction })).toBeTruthy()
    fireEvent.click(screen.getByRole('menuitem', { name: en.platformCopyLinkAction }))
    expect(onToast).toHaveBeenCalledWith(en.platformCopyLinkSuccess)

    fireEvent.click(screen.getByRole('button', { name: en.platformOptionsAria.replace('{name}', github.name) }))
    fireEvent.click(screen.getByRole('menuitem', { name: en.platformUninstallAction }))
    expect(onUninstall).toHaveBeenCalledOnce()
  })

  it('shows header Install plugin pill and Copy-link-only menu when uninstalled, without lower Connect button', () => {
    const supabase = PLATFORMS_CATALOG.find(p => p.id === 'supabase')
    expect(supabase).toBeDefined()
    if (!supabase) return
    const onInstall = vi.fn()
    const onToast = vi.fn()

    render(
      <PlatformDetail
        platform={supabase}
        isEnabled
        isInstalled={false}
        t={t}
        onBack={vi.fn()}
        onSettings={vi.fn()}
        onInstall={onInstall}
        onTryNow={vi.fn()}
        onToast={onToast}
      />,
    )

    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.queryByRole('button', { name: en.platformConnectBtn })).toBeNull()
    expect(screen.queryByRole('button', { name: en.platformSettingsAction })).toBeNull()
    expect(screen.queryByRole('button', { name: en.platformTryNowAction })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: en.platformOptionsAria.replace('{name}', supabase.name) }))
    expect(screen.getByRole('menuitem', { name: en.platformCopyLinkAction })).toBeTruthy()
    expect(screen.queryByRole('menuitem', { name: en.platformUninstallAction })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: en.platformConnectBtn })).toBeNull()

    const installBtn = screen.getByRole('button', { name: en.platformInstallPluginAction })
    fireEvent.click(installBtn)
    expect(onInstall).toHaveBeenCalledOnce()
  })

  it('renders Community ArtCraft app MCP servers, Commands, and Information sections', () => {
    const vectorCraft = findCommunityApp('artcraft-vectorcraft')
    expect(vectorCraft).toBeDefined()
    if (!vectorCraft) return
    const onTryNow = vi.fn()

    render(
      <PlatformDetail
        platform={vectorCraft}
        versionInfo={{
          version: '0.3.1',
          releaseUrl: 'https://github.com/storytold/vectorcraft/releases/tag/v0.3.1',
          checkedAt: '2026-12-08T00:00:00Z',
          source: 'github',
        }}
        mcpStatus={{
          serverName: 'vectorcraft',
          phase: 'connected',
          toolCount: 6,
          toolNames: ['mcp__vectorcraft__open'],
        }}
        isEnabled
        isInstalled
        t={t}
        onBack={vi.fn()}
        onSettings={vi.fn()}
        onTryNow={onTryNow}
      />,
    )

    expect(screen.getByText(en.communityTab)).toBeTruthy()
    expect(screen.getByText(en.platformMcpServersHeading)).toBeTruthy()
    expect(screen.getByText('vectorcraft')).toBeTruthy()
    expect(screen.getByText('Connected (6 tools)')).toBeTruthy()
    expect(screen.getByText(en.platformCommandsHeading)).toBeTruthy()
    expect(screen.getByText('open')).toBeTruthy()
    expect(screen.getByText('Open VectorCraft and optionally a workspace file')).toBeTruthy()
    expect(screen.getByText(en.platformInfoHeading)).toBeTruthy()
    expect(screen.getByText(vectorCraft.developer)).toBeTruthy()
    expect(screen.getByText('0.3.1')).toBeTruthy()

    expect(document.querySelector('[data-community-command="open"] button')).toBeNull()
    fireEvent.click(screen.getByText('open'))
    expect(onTryNow).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: en.platformTryNowAction }))
    expect(onTryNow).toHaveBeenCalledOnce()
  })
})
