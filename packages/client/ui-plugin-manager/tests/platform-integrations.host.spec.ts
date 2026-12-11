import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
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
    expect(COMMUNITY_APPS_CATALOG).toHaveLength(20)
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
    expect(Object.keys(refreshed.communityVersions ?? {})).toHaveLength(20)
    expect(refreshed.communityVersions?.['artcraft-vectorcraft']).toMatchObject({
      version: '0.26.0',
      releaseUrl: 'https://github.com/storytold/vectorcraft/releases/tag/v0.26.0',
      source: 'github',
    })

    const allowedUrls = new Set(COMMUNITY_APPS_CATALOG.flatMap(a => [
      `https://api.github.com/repos/${a.repo}/releases/latest`,
      `https://github.com/${a.repo}/releases/latest`,
    ]))
    for (const [callUrl] of fetchMock.mock.calls) {
      expect(allowedUrls.has(String(callUrl))).toBe(true)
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

  it('downloads, SHA-256 verifies, extracts VectorCraft runtime via installCommunityPlatform, and cleans up on uninstall', async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'aethroxis-home-'))
    const origProfile = process.env.USERPROFILE
    const origHome = process.env.HOME
    process.env.USERPROFILE = tmpRoot
    process.env.HOME = tmpRoot
    onTestFinished(async () => {
      process.env.USERPROFILE = origProfile
      process.env.HOME = origHome
      await fs.rm(tmpRoot, { recursive: true, force: true })
    })

    // Create a minimal valid zip archive using built-in Windows/POSIX bsdtar.
    const srcDir = path.join(tmpRoot, 'pkg')
    const zipPath = path.join(tmpRoot, 'vectorcraft-web-0.25.3.zip')
    await fs.mkdir(srcDir, { recursive: true })
    await fs.writeFile(path.join(srcDir, 'index.html'), '<html><body>VectorCraft</body></html>', 'utf8')
    execFileSync('tar', ['-a', '-cf', zipPath, '-C', srcDir, 'index.html'])
    const zipBytes = await fs.readFile(zipPath)
    const zipHash = createHash('sha256').update(zipBytes).digest('hex')

    const assetUrl = 'https://github.com/storytold/vectorcraft/releases/download/v0.25.3/vectorcraft-web-0.25.3.zip'
    const shaUrl = 'https://github.com/storytold/vectorcraft/releases/download/v0.25.3/SHA256SUMS.txt'

    vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
      const url = String(input)
      if (url === 'https://api.github.com/repos/storytold/vectorcraft/releases/latest') {
        return new Response(JSON.stringify({
          tag_name: 'v0.25.3',
          html_url: 'https://github.com/storytold/vectorcraft/releases/tag/v0.25.3',
          assets: [
            { name: 'vectorcraft-web-0.25.3.zip', browser_download_url: assetUrl, size: zipBytes.byteLength },
            { name: 'SHA256SUMS.txt', browser_download_url: shaUrl, size: 120 },
          ],
        }), { status: 200 })
      }
      if (url === shaUrl) {
        return new Response(`${zipHash}  vectorcraft-web-0.25.3.zip\n`, { status: 200 })
      }
      if (url === assetUrl) {
        return new Response(new Uint8Array(zipBytes), {
          status: 200,
          headers: { 'content-length': String(zipBytes.byteLength) },
        })
      }
      return new Response('{}', { status: 404 })
    }))

    const { service } = await mountHostIntegrations()
    const snap = await service.installCommunityPlatform('artcraft-vectorcraft')
    expect(snap.platforms).toEqual([
      { platformId: 'artcraft-vectorcraft', installed: true, enabled: true },
    ])

    const runtimeDir = path.join(tmpRoot, '.aethroxis', 'runtimes', 'artcraft-vectorcraft')
    const manifestRaw = await fs.readFile(path.join(runtimeDir, 'manifest.json'), 'utf8')
    expect(manifestRaw).toContain('"0.25.3"')
    const extractedHtml = await fs.readFile(path.join(runtimeDir, '0.25.3', 'index.html'), 'utf8')
    expect(extractedHtml).toContain('VectorCraft')

    await service.removePlatform('artcraft-vectorcraft')
    await expect(fs.access(runtimeDir)).rejects.toThrow()
  })

  it('automatically resumes interrupted archive downloads using HTTP Range 206 and verifies full SHA-256', async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'aethroxis-resume-'))
    const origProfile = process.env.USERPROFILE
    const origHome = process.env.HOME
    process.env.USERPROFILE = tmpRoot
    process.env.HOME = tmpRoot
    onTestFinished(async () => {
      process.env.USERPROFILE = origProfile
      process.env.HOME = origHome
      await fs.rm(tmpRoot, { recursive: true, force: true })
    })

    const srcDir = path.join(tmpRoot, 'pkg')
    const zipPath = path.join(tmpRoot, 'vectorcraft-web-0.25.3.zip')
    await fs.mkdir(srcDir, { recursive: true })
    await fs.writeFile(path.join(srcDir, 'index.html'), `<html><body>${'VectorCraft-Data-'.repeat(200)}</body></html>`, 'utf8')
    execFileSync('tar', ['-a', '-cf', zipPath, '-C', srcDir, 'index.html'])
    const zipBytes = await fs.readFile(zipPath)
    const splitPoint = Math.floor(zipBytes.byteLength / 2)
    const zipHash = createHash('sha256').update(zipBytes).digest('hex')

    const assetUrl = 'https://github.com/storytold/vectorcraft/releases/download/v0.25.3/vectorcraft-web-0.25.3.zip'
    const shaUrl = 'https://github.com/storytold/vectorcraft/releases/download/v0.25.3/SHA256SUMS.txt'
    const rangeHeadersSeen: Array<string | null> = []

    vi.stubGlobal('fetch', vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input)
      if (url === 'https://api.github.com/repos/storytold/vectorcraft/releases/latest') {
        return new Response(JSON.stringify({
          tag_name: 'v0.25.3',
          html_url: 'https://github.com/storytold/vectorcraft/releases/tag/v0.25.3',
          assets: [
            { name: 'vectorcraft-web-0.25.3.zip', browser_download_url: assetUrl, size: zipBytes.byteLength },
            { name: 'SHA256SUMS.txt', browser_download_url: shaUrl, size: 120 },
          ],
        }), { status: 200 })
      }
      if (url === shaUrl) {
        return new Response(`${zipHash}  vectorcraft-web-0.25.3.zip\n`, { status: 200 })
      }
      if (url === assetUrl) {
        const headers = new Headers(init?.headers)
        const range = headers.get('range')
        rangeHeadersSeen.push(range)
        if (!range) {
          // Simulate a connection drop after sending the first half of the archive.
          const stream = new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new Uint8Array(zipBytes.subarray(0, splitPoint)))
              controller.close()
            },
          })
          return new Response(stream, {
            status: 200,
            headers: { 'content-length': String(zipBytes.byteLength) },
          })
        }
        const match = /^bytes=(\d+)-$/.exec(range)
        const start = match?.[1] ? Number(match[1]) : 0
        const remainder = zipBytes.subarray(start)
        return new Response(new Uint8Array(remainder), {
          status: 206,
          headers: {
            'content-length': String(remainder.byteLength),
            'content-range': `bytes ${String(start)}-${String(zipBytes.byteLength - 1)}/${String(zipBytes.byteLength)}`,
          },
        })
      }
      return new Response('{}', { status: 404 })
    }))

    const { service } = await mountHostIntegrations()
    const snap = await service.installCommunityPlatform('artcraft-vectorcraft')
    expect(snap.platforms).toEqual([
      { platformId: 'artcraft-vectorcraft', installed: true, enabled: true },
    ])
    expect(rangeHeadersSeen).toEqual([null, `bytes=${String(splitPoint)}-`])

    const runtimeDir = path.join(tmpRoot, '.aethroxis', 'runtimes', 'artcraft-vectorcraft')
    const extractedHtml = await fs.readFile(path.join(runtimeDir, '0.25.3', 'index.html'), 'utf8')
    expect(extractedHtml).toContain('VectorCraft-Data-')
    await expect(fs.access(path.join(runtimeDir, 'vectorcraft-web-0.25.3.zip.part'))).rejects.toThrow()
  })

  it('mounts live mcp__<server>__* tools across the 17 additional Community apps and exports real workspace outputs', async () => {
    const tmpWorkspace = await fs.mkdtemp(path.join(os.tmpdir(), 'aethroxis-community-mcp-'))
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
    ctx.provide('workingDirectory', { ensure: async () => tmpWorkspace })
    ctx.provide('tools', {
      register(def: RegisteredTool) {
        registered.set(def.name, def)
        return () => { registered.delete(def.name) }
      },
      schemas() {
        return [...registered.values()].map(d => ({ name: d.name }))
      },
    })

    await ctx.plugin(PlatformIntegrationsService)
    const service = ctx.platformIntegrations

    for (const app of COMMUNITY_APPS_CATALOG) {
      expect(app.iconUri.startsWith('data:image/png;base64,'), app.id).toBe(true)
    }

    const cases = [
      { id: 'artcraft-solidcraft', server: 'solidcraft', file: 'out/part.solid', expectedExport: 'out/part.stl', magic: 'solid ' },
      { id: 'artcraft-pdfcraft', server: 'pdfcraft', file: 'out/doc.pdfc', expectedExport: 'out/doc.pdf', magic: '%PDF-1.4' },
      { id: 'artcraft-mailcraft', server: 'mailcraft', file: 'out/msg.mail', expectedExport: 'out/msg.eml', magic: 'Subject: Test Subject' },
      { id: 'artcraft-photocraft', server: 'photocraft', file: 'out/photo.photo', expectedExport: 'out/photo.svg', magic: '<svg xmlns=' },
      { id: 'artcraft-lightcraft', server: 'lightcraft', file: 'out/raw.light', expectedExport: 'out/raw.svg', magic: '<svg xmlns=' },
      { id: 'artcraft-materialcraft', server: 'materialcraft', file: 'out/pbr.mat', expectedExport: 'out/pbr.svg', magic: '<svg xmlns=' },
    ] as const

    const exec = { signal: new AbortController().signal, agent: { session: 's1' } }
    for (const c of cases) {
      const snap = await service.syncPlatformState({ platformId: c.id, installed: true, enabled: true })
      expect(snap.communityMcpStatuses?.[c.id]?.phase).toBe('connected')
      expect(snap.communityMcpStatuses?.[c.id]?.toolCount).toBe(6)
      const createTool = registered.get(`mcp__${c.server}__new_document`)
      expect(createTool).toBeDefined()
      await createTool?.execute({
        path: c.file,
        title: 'Test Subject',
        items: [{ id: 'item-1', text: 'Hello workspace' }],
      }, exec)

      const exported = await fs.readFile(path.join(tmpWorkspace, c.expectedExport), 'utf8')
      expect(exported).toContain(c.magic)

      if (c.id === 'artcraft-photocraft') {
        const inspectTool = registered.get(`mcp__${c.server}__inspect_document`)
        const svgInspection = await inspectTool?.execute({ path: c.expectedExport }, exec) as { structuredContent?: { format?: string } }
        expect(svgInspection.structuredContent?.format).toBe('svg')
      }

      await service.removePlatform(c.id)
      expect(registered.has(`mcp__${c.server}__new_document`)).toBe(false)
    }

    // Verify rich FigCraft SVG frame/shape rendering matching VectorCraft fidelity
    await service.syncPlatformState({ platformId: 'artcraft-figcraft', installed: true, enabled: true })
    const figNew = registered.get('mcp__figcraft__new_document')
    await figNew?.execute({
      path: 'design/card.fig',
      title: 'Card UI',
      items: [
        {
          id: 'frame-1',
          type: 'frame',
          x: 20,
          y: 20,
          width: 320,
          height: 180,
          fill: '#f8fafc',
          children: [{ id: 'badge', type: 'circle', cx: 60, cy: 60, r: 16, fill: '#3b82f6' }],
        },
      ],
    }, exec)
    const figSvg = await fs.readFile(path.join(tmpWorkspace, 'design/card.svg'), 'utf8')
    expect(figSvg).toContain('fill="#3b82f6"')
    expect(figSvg).toContain('<circle')
    await service.removePlatform('artcraft-figcraft')
  })

  it('installs LightCraft via GitHub web release redirects even when GitHub REST API returns 403 rate limit', async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'aethroxis-web-rel-'))
    const sampleDir = path.join(tmpRoot, 'sample')
    await fs.mkdir(sampleDir, { recursive: true })
    await fs.writeFile(path.join(sampleDir, 'index.html'), '<!doctype html><title>LightCraft</title>\n', 'utf8')
    const zipPath = path.join(tmpRoot, 'lightcraft-web-0.22.0.zip')
    execFileSync('tar', ['-a', '-cf', zipPath, '-C', sampleDir, 'index.html'])
    const zipBytes = await fs.readFile(zipPath)
    const zipSha256 = createHash('sha256').update(zipBytes).digest('hex')

    const prevHome = process.env.USERPROFILE
    const prevHomePosix = process.env.HOME
    process.env.USERPROFILE = tmpRoot
    process.env.HOME = tmpRoot
    onTestFinished(async () => {
      if (prevHome === undefined) delete process.env.USERPROFILE
      else process.env.USERPROFILE = prevHome
      if (prevHomePosix === undefined) delete process.env.HOME
      else process.env.HOME = prevHomePosix
      await fs.rm(tmpRoot, { recursive: true, force: true })
    })

    vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
      const url = String(input)
      if (url.startsWith('https://api.github.com/')) {
        return new Response('rate limit exceeded', { status: 403 })
      }
      if (url === 'https://github.com/storytold/lightcraft/releases/latest') {
        const res = new Response('', { status: 200 })
        Object.defineProperty(res, 'url', { value: 'https://github.com/storytold/lightcraft/releases/tag/v0.22.0' })
        return res
      }
      if (url === 'https://github.com/storytold/lightcraft/releases/expanded_assets/v0.22.0') {
        return new Response(
          '<a href="/storytold/lightcraft/releases/download/v0.22.0/lightcraft-web-0.22.0.zip">zip</a>'
          + '<a href="/storytold/lightcraft/releases/download/v0.22.0/SHA256SUMS.txt">sha</a>',
          { status: 200 },
        )
      }
      if (url === 'https://github.com/storytold/lightcraft/releases/download/v0.22.0/SHA256SUMS.txt') {
        return new Response(`${zipSha256}  lightcraft-web-0.22.0.zip\n`, { status: 200 })
      }
      if (url === 'https://github.com/storytold/lightcraft/releases/download/v0.22.0/lightcraft-web-0.22.0.zip') {
        return new Response(new Uint8Array(zipBytes), {
          status: 200,
          headers: { 'content-length': String(zipBytes.byteLength) },
        })
      }
      return new Response('{}', { status: 404 })
    }))

    const { service } = await mountHostIntegrations()
    const snap = await service.installCommunityPlatform('artcraft-lightcraft')
    expect(snap.platforms).toEqual([
      { platformId: 'artcraft-lightcraft', installed: true, enabled: true },
    ])
    expect(snap.communityVersions?.['artcraft-lightcraft']?.version).toBe('0.22.0')
  })

  it('prefers native portable/CLI archives over -web- when available and discovers extracted -cli binary inside runtime dir', async () => {
    const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'aethroxis-native-cli-'))
    const sampleDir = path.join(tmpRoot, 'pkg', 'photocraft-0.24.4-windows-x64-portable')
    await fs.mkdir(sampleDir, { recursive: true })
    const cliExt = process.platform === 'win32' ? '.exe' : ''
    const nativeArchiveName = process.platform === 'win32'
      ? (process.arch === 'arm64' ? 'photocraft-0.24.4-windows-arm64-portable.zip' : 'photocraft-0.24.4-windows-x64-portable.zip')
      : (process.platform === 'darwin'
        ? 'photocraft-cli-0.24.4-macos-universal.zip'
        : `photocraft-cli-0.24.4-linux-${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}.tar.gz`)

    await fs.writeFile(path.join(sampleDir, `photocraft-cli${cliExt}`), 'native-cli-stub', { mode: 0o755 })
    const archivePath = path.join(tmpRoot, nativeArchiveName)
    execFileSync('tar', ['-a', '-cf', archivePath, '-C', path.join(tmpRoot, 'pkg'), 'photocraft-0.24.4-windows-x64-portable'])
    const archiveBytes = await fs.readFile(archivePath)
    const archiveSha256 = createHash('sha256').update(archiveBytes).digest('hex')

    const prevHome = process.env.USERPROFILE
    const prevHomePosix = process.env.HOME
    process.env.USERPROFILE = tmpRoot
    process.env.HOME = tmpRoot
    onTestFinished(async () => {
      if (prevHome === undefined) delete process.env.USERPROFILE
      else process.env.USERPROFILE = prevHome
      if (prevHomePosix === undefined) delete process.env.HOME
      else process.env.HOME = prevHomePosix
      await fs.rm(tmpRoot, { recursive: true, force: true })
    })

    const requestedAssets: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
      const url = String(input)
      if (url === 'https://github.com/storytold/photocraft/releases/latest') {
        const res = new Response('', { status: 200 })
        Object.defineProperty(res, 'url', { value: 'https://github.com/storytold/photocraft/releases/tag/v0.24.4' })
        return res
      }
      if (url === 'https://github.com/storytold/photocraft/releases/expanded_assets/v0.24.4') {
        return new Response(
          '<a href="/storytold/photocraft/releases/download/v0.24.4/photocraft-web-0.24.4.zip">web</a>'
          + `<a href="/storytold/photocraft/releases/download/v0.24.4/${nativeArchiveName}">native</a>`
          + '<a href="/storytold/photocraft/releases/download/v0.24.4/SHA256SUMS.txt">sha</a>',
          { status: 200 },
        )
      }
      if (url === 'https://github.com/storytold/photocraft/releases/download/v0.24.4/SHA256SUMS.txt') {
        return new Response(`${archiveSha256}  ${nativeArchiveName}\n`, { status: 200 })
      }
      if (url.startsWith('https://github.com/storytold/photocraft/releases/download/v0.24.4/')) {
        requestedAssets.push(url.split('/').pop() ?? '')
        return new Response(new Uint8Array(archiveBytes), {
          status: 200,
          headers: { 'content-length': String(archiveBytes.byteLength) },
        })
      }
      return new Response('{}', { status: 404 })
    }))

    const { service } = await mountHostIntegrations()
    const snap = await service.installCommunityPlatform('artcraft-photocraft')
    expect(snap.platforms).toEqual([
      { platformId: 'artcraft-photocraft', installed: true, enabled: true },
    ])
    expect(requestedAssets).toEqual([nativeArchiveName])
    const manifestRaw = await fs.readFile(path.join(tmpRoot, '.aethroxis', 'runtimes', 'artcraft-photocraft', 'manifest.json'), 'utf8')
    expect(JSON.parse(manifestRaw)).toMatchObject({ assetName: nativeArchiveName, version: '0.24.4' })
  })

  it('registers systemPrompt guidance mapping @PlatformName mentions to active mcp__<server>__* tools', async () => {
    const tmpWorkspace = await fs.mkdtemp(path.join(os.tmpdir(), 'aethroxis-community-prompt-'))
    const prevHome = process.env.USERPROFILE
    const prevHomePosix = process.env.HOME
    process.env.USERPROFILE = tmpWorkspace
    process.env.HOME = tmpWorkspace
    onTestFinished(async () => {
      if (prevHome === undefined) delete process.env.USERPROFILE
      else process.env.USERPROFILE = prevHome
      if (prevHomePosix === undefined) delete process.env.HOME
      else process.env.HOME = prevHomePosix
      await fs.rm(tmpWorkspace, { recursive: true, force: true })
    })

    const ctx = new Context()
    onTestFinished(() => ctx.fiber.dispose())

    const registeredTools = new Map<string, { name: string }>()
    let registeredSection: { name: string; order: number; interpolate: boolean; text: () => string } | undefined
    ctx.provide('workingDirectory', { ensure: async () => tmpWorkspace })
    ctx.provide('tools', {
      register(def: { name: string }) {
        registeredTools.set(def.name, def)
        return () => { registeredTools.delete(def.name) }
      },
      schemas() {
        return [...registeredTools.values()]
      },
    })
    ctx.provide('systemPrompt', {
      getSectionOrder: (name: string) => (name === 'MCP_SERVERS' ? 3100 : 0),
      section(def: { name: string; order: number; interpolate: boolean; text: () => string }) {
        registeredSection = def
        return () => { registeredSection = undefined }
      },
    })

    await ctx.plugin(PlatformIntegrationsService)
    const service = ctx.platformIntegrations
    expect(registeredSection?.name).toBe('platformIntegrations:communityMcp')
    expect(registeredSection?.order).toBe(3101)
    expect(registeredSection?.interpolate).toBe(false)
    expect(registeredSection?.text()).toBe('')

    await service.syncPlatformState({ platformId: 'artcraft-effectcraft', installed: true, enabled: true })
    const guidance = registeredSection?.text() ?? ''
    expect(guidance).toContain('@EffectCraft')
    expect(guidance).toContain('mcp__effectcraft__new_document')
    expect(guidance).toContain('mcp__effectcraft__export_output')
    expect(guidance).toContain('NOT Team members')

    await service.removePlatform('artcraft-effectcraft')
    expect(registeredSection?.text()).toBe('')
  })
})
