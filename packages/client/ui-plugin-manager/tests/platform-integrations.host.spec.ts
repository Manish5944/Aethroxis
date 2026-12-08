import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Context } from '@aethroxis/cordis'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { PlatformIntegrationsService } from '../src/platform-integrations-service.ts'
import { COMMUNITY_APPS_CATALOG } from '../src/shared/community-apps-catalog.ts'
import { VECTORCRAFT_ICON_URI } from '../src/shared/vectorcraft-icon-data.ts'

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

  it('tracks allowlisted VectorCraft Community app and refreshes validated GitHub release versions', async () => {
    const fetchMock = vi.fn(async (input: string | URL) => {
      const url = String(input)
      if (url === 'https://api.github.com/repos/storytold/vectorcraft/releases/latest') {
        return new Response(JSON.stringify({
          tag_name: 'v0.26.0',
          html_url: 'https://github.com/storytold/vectorcraft/releases/tag/v0.26.0',
        }), { status: 200 })
      }
      return new Response('{}', { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { service } = await mountHostIntegrations()
    expect(COMMUNITY_APPS_CATALOG).toHaveLength(1)
    expect(COMMUNITY_APPS_CATALOG[0]?.id).toBe('artcraft-vectorcraft')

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
    expect(installedSnap.communityVersions?.['artcraft-vectorcraft']?.version).toBe('0.25.3')

    const refreshed = await service.refreshCommunityVersions(true)
    expect(Object.keys(refreshed.communityVersions ?? {})).toHaveLength(1)
    expect(refreshed.communityVersions?.['artcraft-vectorcraft']).toMatchObject({
      version: '0.26.0',
      releaseUrl: 'https://github.com/storytold/vectorcraft/releases/tag/v0.26.0',
      source: 'github',
    })

    for (const [callUrl] of fetchMock.mock.calls) {
      expect(String(callUrl)).toBe('https://api.github.com/repos/storytold/vectorcraft/releases/latest')
    }
  })

  it('mounts live mcp__vectorcraft__* tools into Host tools service and creates real workspace .vec and .svg projects', async () => {
    const tmpWorkspace = await fs.mkdtemp(path.join(os.tmpdir(), 'aethroxis-vc-'))
    onTestFinished(async () => {
      await fs.rm(tmpWorkspace, { recursive: true, force: true })
    })

    const ctx = new Context()
    onTestFinished(() => ctx.fiber.dispose())

    interface RegisteredTool {
      name: string
      execute: (args: unknown, exec: { signal: AbortSignal; agent?: unknown }) => Promise<unknown>
    }
    const registered = new Map<string, RegisteredTool>()
    ctx.provide('workingDirectory', {
      ensure: async () => tmpWorkspace,
    })
    ctx.provide('tools', {
      register(def: RegisteredTool) {
        registered.set(def.name, def)
        return () => {
          registered.delete(def.name)
        }
      },
      schemas() {
        return [...registered.values()].map(d => ({ name: d.name }))
      },
    })

    await ctx.plugin(PlatformIntegrationsService)
    const service = ctx.platformIntegrations

    const snap = await service.syncPlatformState({
      platformId: 'artcraft-vectorcraft',
      installed: true,
      enabled: true,
    })

    expect(COMMUNITY_APPS_CATALOG[0]?.iconUri).toBe(VECTORCRAFT_ICON_URI)
    expect(COMMUNITY_APPS_CATALOG[0]?.iconUri.startsWith('data:image/png;base64,')).toBe(true)
    expect(snap.communityMcpStatuses?.['artcraft-vectorcraft']?.phase).toBe('connected')
    expect(snap.communityMcpStatuses?.['artcraft-vectorcraft']?.toolCount).toBe(6)
    expect(registered.has('mcp__vectorcraft__new_document')).toBe(true)
    expect(registered.has('mcp__vectorcraft__add_elements')).toBe(true)
    expect(registered.has('mcp__vectorcraft__export_svg')).toBe(true)
    expect(registered.has('mcp__vectorcraft__open')).toBe(true)

    const exec = { signal: new AbortController().signal, agent: { session: 's1' } }
    await registered.get('mcp__vectorcraft__new_document')?.execute({
      path: 'art/badge.vec',
      title: 'Aethroxis Badge',
      width: 400,
      height: 200,
      background: '#111827',
    }, exec)
    await registered.get('mcp__vectorcraft__add_elements')?.execute({
      path: 'art/badge.vec',
      layer: 'emblem',
      elements: [
        { id: 'pill', type: 'rect', attrs: { x: 20, y: 20, width: 360, height: 160, rx: 24, fill: '#E8573F' } },
        { id: 'label', type: 'text', text: 'VectorCraft Ready', attrs: { x: 200, y: 108, fill: '#FFFFFF', 'text-anchor': 'middle' } },
      ],
    }, exec)
    await registered.get('mcp__vectorcraft__export_svg')?.execute({
      path: 'art/badge.vec',
      outPath: 'art/final-badge.svg',
    }, exec)

    const vecRaw = await fs.readFile(path.join(tmpWorkspace, 'art/badge.vec'), 'utf8')
    const svgRaw = await fs.readFile(path.join(tmpWorkspace, 'art/final-badge.svg'), 'utf8')
    expect(vecRaw).toContain('"Aethroxis Badge"')
    expect(svgRaw).toContain('<rect id="pill"')
    expect(svgRaw).toContain('VectorCraft Ready')

    await expect(
      registered.get('mcp__vectorcraft__open')?.execute({ path: '../outside.vec', createIfMissing: true }, exec),
    ).rejects.toThrow(/escapes workspace directory/i)

    await service.removePlatform('artcraft-vectorcraft')
    expect(registered.has('mcp__vectorcraft__new_document')).toBe(false)
  })
})
