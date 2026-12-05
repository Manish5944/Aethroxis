// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlatformDetail } from '../src/client/PlatformDetail.tsx'
import type { PluginManagerPageProps } from '../src/client/index.ts'
import { en, type PluginManagerLocaleKey } from '../src/client/locales.ts'
import { PLATFORMS_CATALOG } from '../src/client/platforms-catalog.ts'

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

    fireEvent.click(screen.getByRole('switch', { name: github.name }))
    expect(onToggleEnabled).toHaveBeenCalledWith(false)

    fireEvent.click(screen.getByRole('button', { name: en.platformOptionsAria.replace('{name}', github.name) }))
    fireEvent.click(screen.getByRole('menuitem', { name: en.platformCopyLinkAction }))
    expect(onToast).toHaveBeenCalledWith(en.platformCopyLinkSuccess)

    fireEvent.click(screen.getByRole('button', { name: en.platformOptionsAria.replace('{name}', github.name) }))
    fireEvent.click(screen.getByRole('menuitem', { name: en.platformUninstallAction }))
    expect(onUninstall).toHaveBeenCalledOnce()
  })

  it('shows Connect button when viewing an uninstalled platform without requesting API keys', () => {
    const supabase = PLATFORMS_CATALOG.find(p => p.id === 'supabase')!
    expect(supabase).toBeDefined()
    const onInstall = vi.fn()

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
      />,
    )

    expect(screen.queryByRole('switch')).toBeNull()
    const connectBtn = screen.getByRole('button', { name: en.platformConnectBtn })
    fireEvent.click(connectBtn)
    expect(onInstall).toHaveBeenCalledOnce()
  })
})
