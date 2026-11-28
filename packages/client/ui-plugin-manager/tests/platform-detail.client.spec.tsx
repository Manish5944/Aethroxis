// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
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

describe('PlatformDetail Codex-style System View', () => {
  it('renders starter prompts, Apps connectors, inspectable Skills playbook, Information table, and fires actions', async () => {
    const github = PLATFORMS_CATALOG.find(p => p.id === 'github')!
    expect(github).toBeDefined()

    const onTryNow = vi.fn()
    const onTestConnection = vi.fn(async () => ({
      ok: true,
      statusCode: 200,
      endpoint: 'https://api.github.com/user',
      summary: 'Connected to GitHub API (HTTP 200)',
    }))

    render(
      <PlatformDetail
        platform={github}
        credential={{ apiKey: 'ghp_test', fields: { token: 'ghp_test' }, connectedAt: Date.now() }}
        isEnabled
        isInstalled
        liveState={{
          platformId: 'github',
          installed: true,
          enabled: true,
          mcpEnabled: true,
          hasCredential: true,
          configuredFields: ['token'],
          registeredSkills: ['github'],
          mcpStatus: {
            serverName: 'platform_github',
            phase: 'connected',
            toolCount: 4,
            toolNames: ['search_code', 'get_issue', 'create_pr', 'list_runs'],
          },
        }}
        t={t}
        onBack={vi.fn()}
        onToggleEnabled={vi.fn()}
        onToggleMcp={vi.fn()}
        onOpenSettings={vi.fn()}
        onTryNow={onTryNow}
        onTestConnection={onTestConnection}
      />,
    )

    // Codex Apps & Skills headings + Information metadata
    expect(screen.getByText('Apps')).toBeTruthy()
    expect(screen.getByText('Skills')).toBeTruthy()
    expect(screen.getByText('Information')).toBeTruthy()
    expect(screen.getByText('GitHub Enterprise')).toBeTruthy()
    expect(screen.getByText('Synced to Agent')).toBeTruthy()

    // Click one of the 3 starter prompt cards in the gradient banner
    const promptBtn = screen.getByText(/Summarize open pull requests like a senior reviewer/i).closest('button')!
    fireEvent.click(promptBtn)
    expect(onTryNow).toHaveBeenCalledWith(expect.stringContaining('Summarize open pull requests'))

    // Expand Skill markdown instructions playbook
    fireEvent.click(screen.getAllByRole('button', { name: 'View instructions' })[0]!)
    expect(screen.getByText(/GET \/user\/repos\?sort=updated/i)).toBeTruthy()

    // Trigger live Host connection probe
    fireEvent.click(screen.getByRole('button', { name: 'Test live connection' }))
    await waitFor(() => {
      expect(screen.getByText('Connected to GitHub API (HTTP 200)')).toBeTruthy()
    })
  })

  it('shows Install plugin CTA when viewing an uninstalled platform like Supabase', () => {
    const supabase = PLATFORMS_CATALOG.find(p => p.id === 'supabase')!
    expect(supabase).toBeDefined()
    const onInstall = vi.fn()

    render(
      <PlatformDetail
        platform={supabase}
        credential={null}
        isEnabled
        isInstalled={false}
        t={t}
        onBack={vi.fn()}
        onToggleEnabled={vi.fn()}
        onOpenSettings={vi.fn()}
        onInstall={onInstall}
        onTryNow={vi.fn()}
      />,
    )

    expect(screen.getByText('Supabase Postgres Best Practices')).toBeTruthy()
    const installBtn = screen.getByRole('button', { name: /\+ Install plugin/i })
    fireEvent.click(installBtn)
    expect(onInstall).toHaveBeenCalledOnce()
  })
})
