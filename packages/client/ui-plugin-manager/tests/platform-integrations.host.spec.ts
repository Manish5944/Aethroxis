import { Context } from '@aethroxis/cordis'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { PlatformIntegrationsService } from '../src/platform-integrations-service.ts'
import { COMMUNITY_APPS_CATALOG } from '../src/shared/community-apps-catalog.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

async function mountHostIntegrations() {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  await ctx.plugin(PlatformIntegrationsService)
  return {
    ctx,
    service: ctx.platformIntegrations,
  }
}

describe('PlatformIntegrationsService Host bridge', () => {
  it('persists installed and enabled platform states and removes them cleanly', async () => {
    const { service } = await mountHostIntegrations()

    const snap = await service.syncPlatformState({
      platformId: 'github',
      installed: true,
      enabled: true,
    })

    expect(snap.platforms).toEqual([
      { platformId: 'github', installed: true, enabled: true },
    ])

    const disabledSnap = await service.syncPlatformState({
      platformId: 'github',
      installed: true,
      enabled: false,
    })
    expect(disabledSnap.platforms).toEqual([
      { platformId: 'github', installed: true, enabled: false },
    ])

    const afterRemove = await service.removePlatform('github')
    expect(afterRemove.platforms).toEqual([])
  })

  it('persists custom MCP configs and redacts secret headers/env in snapshots', async () => {
    const { service } = await mountHostIntegrations()

    const saved = await service.saveCustomMcp({
      id: 'mcp-custom-1',
      serverName: 'custom_docs',
      transport: 'streamable-http',
      url: 'https://mcp.example.com/mcp',
      headers: { Authorization: 'Bearer secret-token' },
      enabled: true,
      createdAt: 1_700_000_000_000,
    })

    expect(saved.customMcps).toHaveLength(1)
    expect(saved.customMcps[0]?.config.headers?.Authorization).toBe('••••••••')
    expect(JSON.stringify(saved)).not.toContain('secret-token')

    const toggled = await service.toggleCustomMcp('mcp-custom-1', false)
    expect(toggled.customMcps[0]?.config.enabled).toBe(false)

    const deleted = await service.deleteCustomMcp('mcp-custom-1')
    expect(deleted.customMcps).toHaveLength(0)
  })

  it('tracks allowlisted ArtCraft Community apps and refreshes validated GitHub release versions', async () => {
    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = String(input)
      if (url === 'https://api.github.com/repos/storytold/vectorcraft/releases/latest') {
        return new Response(JSON.stringify({
          tag_name: 'v0.3.1',
          html_url: 'https://github.com/storytold/vectorcraft/releases/tag/v0.3.1',
        }), { status: 200 })
      }
      if (url === 'https://api.github.com/repos/storytold/photocraft/releases/latest') {
        return new Response(JSON.stringify({
          tag_name: 'not-semver',
          html_url: 'https://evil.example.com/override',
        }), { status: 200 })
      }
      return new Response('{}', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { service } = await mountHostIntegrations()
    const installedSnap = await service.syncPlatformState({
      platformId: 'artcraft-vectorcraft',
      installed: true,
      enabled: true,
    })

    expect(installedSnap.communityMcpStatuses?.['artcraft-vectorcraft']).toEqual({
      serverName: 'vectorcraft',
      phase: 'idle',
      toolCount: 0,
      toolNames: [],
    })
    expect(installedSnap.communityVersions?.['artcraft-vectorcraft']?.version).toBe('0.2.4')

    const refreshed = await service.refreshCommunityVersions(true)
    expect(Object.keys(refreshed.communityVersions ?? {})).toHaveLength(COMMUNITY_APPS_CATALOG.length)
    expect(refreshed.communityVersions?.['artcraft-vectorcraft']).toMatchObject({
      version: '0.3.1',
      releaseUrl: 'https://github.com/storytold/vectorcraft/releases/tag/v0.3.1',
      source: 'github',
    })
    expect(refreshed.communityVersions?.['artcraft-photocraft']?.version).toBe('0.2.4')
    expect(refreshed.communityVersions?.['artcraft-photocraft']?.source).toBe('baseline')

    for (const [callUrl] of fetchMock.mock.calls) {
      expect(String(callUrl)).toMatch(/^https:\/\/api\.github\.com\/repos\/storytold\/[a-z0-9-]+\/releases\/latest$/)
    }
  })
})
