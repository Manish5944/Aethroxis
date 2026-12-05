import { Context } from '@aethroxis/cordis'
import { describe, expect, it, onTestFinished } from 'vitest'
import { PlatformIntegrationsService } from '../src/platform-integrations-service.ts'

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
})
