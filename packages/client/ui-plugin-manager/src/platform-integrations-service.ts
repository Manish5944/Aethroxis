/**
 * Host service backing catalog platform installed/enabled state persistence
 * and live user-configured custom MCP server supervision via @aethroxis/mcp-client.
 */

import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import type { Context, Fiber } from '@aethroxis/cordis'
import * as mcpClient from '@aethroxis/mcp-client'
import type { Config as McpClientConfig } from '@aethroxis/mcp-client'
import type { Domain } from '@aethroxis/storage-domain'
import { defineDomain, domainTable, type KvTable } from '@aethroxis/storage-domain'
import { Remote, RemoteError, TypertRemoteService } from '@aethroxis/typert-protocol'
import { z } from 'zod'
import {
  COMMUNITY_APPS_CATALOG,
  COMMUNITY_APP_BY_ID,
  parseValidSemverTag,
  type CommunityAppSpec,
} from './shared/community-apps-catalog.ts'
import {
  registerBuiltinVectorCraftMcp,
  type BuiltinMcpRegistration,
} from './vectorcraft-mcp-provider.ts'
import type {
  CommunityAppVersionInfo,
  CommunityInstallProgress,
  CustomMcpServerConfig,
  McpLiveStatus,
  PlatformIntegrationsSnapshot,
  RedactedCustomMcpState,
  RedactedPlatformState,
  SyncPlatformStateInput,
} from './shared/platform-integrations-types.ts'

declare module '@aethroxis/cordis' {
  interface Context {
    /** Host service managing persisted platform toggle states and custom MCP servers. */
    platformIntegrations: PlatformIntegrationsService
  }
}

const SERVER_NAME_PATTERN = /^[A-Za-z0-9_-]{1,32}$/
const REPO_SLUG_PATTERN = /^storytold\/[a-z0-9-]+$/
const CLI_BASENAME_PATTERN = /^[a-z0-9-]+$/
const VERSION_CACHE_TTL_MS = 15 * 60 * 1000
const RELEASE_FETCH_TIMEOUT_MS = 10_000
const RUNTIME_DOWNLOAD_TIMEOUT_MS = 180_000
const RELEASE_FETCH_CONCURRENCY = 4
const execFileAsync = promisify(execFile)

const storedPlatformSchema = z.object({
  platformId: z.string().min(1),
  installed: z.boolean(),
  enabled: z.boolean(),
})

const customMcpSchema = z.object({
  id: z.string().min(1),
  serverName: z.string().regex(SERVER_NAME_PATTERN),
  transport: z.enum(['stdio', 'streamable-http']),
  command: z.string().optional(),
  args: z.array(z.string()).optional(),
  env: z.record(z.string(), z.string()).optional(),
  cwd: z.string().optional(),
  url: z.string().optional(),
  headers: z.record(z.string(), z.string()).optional(),
  toolCallTimeoutMs: z.number().int().min(100).max(600_000).optional(),
  failOnStartupError: z.boolean().optional(),
  maxInstructionBytes: z.number().int().min(1).optional(),
  reconnect: z.object({
    enabled: z.boolean().optional(),
    initialDelayMs: z.number().int().min(1).optional(),
    maxDelayMs: z.number().int().min(1).optional(),
    maxAttempts: z.number().int().min(1).optional(),
  }).optional(),
  enabled: z.boolean(),
  createdAt: z.number(),
}).strict()

const syncInputSchema = z.object({
  platformId: z.string().min(1),
  installed: z.boolean(),
  enabled: z.boolean(),
}).strict()

const idInputSchema = z.object({ id: z.string().min(1) }).strict()
const toggleInputSchema = z.object({ id: z.string().min(1), enabled: z.boolean() }).strict()

type StoredPlatformRecord = z.infer<typeof storedPlatformSchema>

/** Durable storage domain specification for platform toggle state and custom MCPs. */
export const platformIntegrationsDomainSpec = defineDomain({
  name: 'platform_integrations',
  version: 1,
  tables: {
    platforms: domainTable<string, StoredPlatformRecord>(storedPlatformSchema),
    mcps: domainTable<string, CustomMcpServerConfig>(customMcpSchema),
  },
})

function parseWire<T>(method: string, schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    throw new RemoteError('gateway/bad-request', `invalid payload for ${method}`, { issues: parsed.error.issues })
  }
  return parsed.data
}

function sanitizeCustomMcpForClient(server: CustomMcpServerConfig): CustomMcpServerConfig {
  const redactMap = (record?: Readonly<Record<string, string>>): Record<string, string> | undefined => {
    if (!record) return undefined
    const out: Record<string, string> = {}
    for (const [k, v] of Object.entries(record)) {
      out[k] = v ? '••••••••' : ''
    }
    return out
  }
  return {
    ...server,
    ...(server.env ? { env: redactMap(server.env) } : {}),
    ...(server.headers ? { headers: redactMap(server.headers) } : {}),
  }
}

/**
 * Host Remote & runtime supervisor managing durable platform toggles
 * and user-configured custom MCP connections.
 */
export class PlatformIntegrationsService extends TypertRemoteService {
  private readonly records = new Map<string, StoredPlatformRecord>()
  private readonly customMcps = new Map<string, CustomMcpServerConfig>()
  private platformsTable: KvTable<string, StoredPlatformRecord> | undefined
  private mcpsTable: KvTable<string, CustomMcpServerConfig> | undefined
  private readonly loadReady: Promise<void>
  private toolsScope: Context | undefined
  private readonly mcpForks = new Map<string, { serverName: string; configHash: string; fork: Fiber; status: McpLiveStatus }>()
  private readonly builtinMcpRegistrations = new Map<string, BuiltinMcpRegistration>()
  private readonly communityVersions = new Map<string, CommunityAppVersionInfo>()
  private readonly communityInstallProgress = new Map<string, CommunityInstallProgress>()
  private readonly inflightInstalls = new Map<string, Promise<PlatformIntegrationsSnapshot>>()
  private lastVersionRefreshMs = 0
  private inflightVersionRefresh: Promise<void> | undefined
  private readonly lifetime = new AbortController()

  /** @param ctx - Host Cordis context supplying optional storageDomain and tools services. */
  constructor(ctx: Context) {
    super(ctx, 'platformIntegrations', { namespace: 'platformIntegrations' })

    this.loadReady = new Promise<void>((resolveReady) => {
      let resolved = false
      const finish = (): void => {
        if (!resolved) {
          resolved = true
          resolveReady()
        }
      }

      ctx.inject(['storageDomain'], (scope) => {
        void scope.storageDomain.open(platformIntegrationsDomainSpec).then((domain: Domain<typeof platformIntegrationsDomainSpec>) => {
          const platformsTable = domain.table('platforms')
          const mcpsTable = domain.table('mcps')
          this.platformsTable = platformsTable
          this.mcpsTable = mcpsTable
          for (const [k, v] of platformsTable.entries()) {
            const communitySpec = COMMUNITY_APP_BY_ID.get(v.platformId)
            if (communitySpec !== undefined && !hasInstalledCommunityRuntime(communitySpec)) {
              void platformsTable.delete(k)
              continue
            }
            this.records.set(k, {
              platformId: v.platformId,
              installed: v.installed,
              enabled: v.enabled,
            })
          }
          for (const [k, v] of mcpsTable.entries()) {
            this.customMcps.set(k, v)
          }
          this.syncMcpConnections()
          finish()
        }).catch(() => {
          finish()
        })
      })

      // Allow reads immediately even when mounted in minimal test harnesses without storageDomain.
      if (!ctx.get('storageDomain')) {
        queueMicrotask(finish)
      }
    })

    ctx.inject(['tools'], (scope) => {
      this.toolsScope = scope
      this.syncMcpConnections()
      return () => {
        void this.clearMcpConnections()
        this.toolsScope = undefined
      }
    })

    ctx.effect(() => async () => {
      this.lifetime.abort()
      await this.clearMcpConnections()
    }, 'platformIntegrations: lifetime')
  }

  /**
   * Read the persisted platform state and live custom MCP telemetry.
   * @returns Installed platforms, enabled state, custom MCPs, and live status.
   */
  @Remote
  async getState(): Promise<PlatformIntegrationsSnapshot> {
    await this.loadReady
    return this.buildSnapshot()
  }

  /**
   * Persist installation and toggle state for one catalog platform.
   * @param raw - Platform state update payload.
   * @returns Updated integration snapshot.
   */
  @Remote
  async syncPlatformState(raw: SyncPlatformStateInput): Promise<PlatformIntegrationsSnapshot> {
    await this.loadReady
    const input = parseWire('platformIntegrations.syncPlatformState', syncInputSchema, raw)
    const next: StoredPlatformRecord = {
      platformId: input.platformId,
      installed: input.installed,
      enabled: input.enabled,
    }

    if (!next.installed) {
      this.records.delete(input.platformId)
      await this.platformsTable?.delete(input.platformId)
      if (COMMUNITY_APP_BY_ID.has(input.platformId)) {
        await removeCommunityRuntimeDir(input.platformId)
      }
    } else {
      this.records.set(input.platformId, next)
      await this.platformsTable?.put(input.platformId, next)
    }

    if (COMMUNITY_APP_BY_ID.has(input.platformId)) {
      this.syncMcpConnections()
    }
    return this.buildSnapshot()
  }

  /**
   * Remove a catalog platform entry from the Host store.
   * @param platformId - Catalog platform identifier.
   * @returns Updated integration snapshot.
   */
  @Remote
  async removePlatform(platformId: string): Promise<PlatformIntegrationsSnapshot> {
    await this.loadReady
    const { id } = parseWire('platformIntegrations.removePlatform', idInputSchema, { id: platformId })
    this.records.delete(id)
    await this.platformsTable?.delete(id)
    if (COMMUNITY_APP_BY_ID.has(id)) {
      await removeCommunityRuntimeDir(id)
      this.syncMcpConnections()
    }
    return this.buildSnapshot()
  }

  /**
   * Download, verify against SHA-256, and extract an allowlisted Community runtime from GitHub releases,
   * then mark it installed and mount its live MCP tools.
   * @param platformId - Allowlisted Community platform id (e.g. `artcraft-vectorcraft`).
   * @returns Updated integration snapshot after installation completes.
   */
  @Remote
  async installCommunityPlatform(platformId: string): Promise<PlatformIntegrationsSnapshot> {
    await this.loadReady
    const { id } = parseWire('platformIntegrations.installCommunityPlatform', idInputSchema, { id: platformId })
    const app = COMMUNITY_APP_BY_ID.get(id)
    if (!app || !REPO_SLUG_PATTERN.test(app.repo)) {
      throw new RemoteError('gateway/bad-request', `unknown community platform: ${id}`, {})
    }
    const existingInstall = this.inflightInstalls.get(id)
    if (existingInstall) return existingInstall

    const task = this.performCommunityInstall(app).finally(() => {
      this.inflightInstalls.delete(id)
      this.communityInstallProgress.delete(id)
    })
    this.inflightInstalls.set(id, task)
    return task
  }

  /**
   * Fetch latest GitHub release tags for allowlisted `storytold/*` Community ArtCraft apps.
   * @param force - Bypass the 15-minute cache TTL when explicitly refreshed.
   * @returns Integration snapshot containing updated `communityVersions`.
   */
  @Remote
  async refreshCommunityVersions(force?: boolean): Promise<PlatformIntegrationsSnapshot> {
    await this.loadReady
    const now = Date.now()
    const fresh = force !== true && this.communityVersions.size > 0 && now - this.lastVersionRefreshMs < VERSION_CACHE_TTL_MS
    if (!fresh) {
      if (!this.inflightVersionRefresh) {
        this.inflightVersionRefresh = this.fetchAllCommunityReleases().finally(() => {
          this.inflightVersionRefresh = undefined
        })
      }
      await this.inflightVersionRefresh
    }
    return this.buildSnapshot()
  }

  /**
   * Persist and immediately start or update a user-configured custom MCP server.
   * @param raw - Custom MCP server specification (stdio or streamable-http).
   * @returns Updated integration snapshot.
   */
  @Remote
  async saveCustomMcp(raw: CustomMcpServerConfig): Promise<PlatformIntegrationsSnapshot> {
    await this.loadReady
    const server = parseWire('platformIntegrations.saveCustomMcp', customMcpSchema, raw)
    this.customMcps.set(server.id, server)
    await this.mcpsTable?.put(server.id, server)
    this.syncMcpConnections()
    return this.buildSnapshot()
  }

  /**
   * Enable or disable a custom MCP server at runtime without deleting its config.
   * @param id - Custom MCP server id.
   * @param enabled - Whether the bridge should remain connected.
   * @returns Updated integration snapshot.
   */
  @Remote
  async toggleCustomMcp(id: string, enabled: boolean): Promise<PlatformIntegrationsSnapshot> {
    await this.loadReady
    const parsed = parseWire('platformIntegrations.toggleCustomMcp', toggleInputSchema, { id, enabled })
    const existing = this.customMcps.get(parsed.id)
    if (existing !== undefined) {
      const next: CustomMcpServerConfig = { ...existing, enabled: parsed.enabled }
      this.customMcps.set(parsed.id, next)
      await this.mcpsTable?.put(parsed.id, next)
      this.syncMcpConnections()
    }
    return this.buildSnapshot()
  }

  /**
   * Disconnect and permanently remove a custom MCP server from the Host.
   * @param id - Custom MCP server id.
   * @returns Updated integration snapshot.
   */
  @Remote
  async deleteCustomMcp(id: string): Promise<PlatformIntegrationsSnapshot> {
    await this.loadReady
    const parsed = parseWire('platformIntegrations.deleteCustomMcp', idInputSchema, { id })
    this.customMcps.delete(parsed.id)
    await this.mcpsTable?.delete(parsed.id)
    this.syncMcpConnections()
    return this.buildSnapshot()
  }

  private buildSnapshot(): PlatformIntegrationsSnapshot {
    const platforms: RedactedPlatformState[] = []
    for (const record of this.records.values()) {
      platforms.push({
        platformId: record.platformId,
        installed: record.installed,
        enabled: record.enabled,
      })
    }

    const customMcps: RedactedCustomMcpState[] = []
    for (const server of this.customMcps.values()) {
      const mcpEntry = this.mcpForks.get(`custom:${server.id}`)
      const liveTools = mcpEntry ? this.listServerTools(server.serverName) : []
      customMcps.push({
        config: sanitizeCustomMcpForClient(server),
        ...(mcpEntry ? {
          status: {
            ...mcpEntry.status,
            phase: liveTools.length > 0 ? 'connected' : mcpEntry.status.phase,
            toolCount: liveTools.length,
            toolNames: liveTools,
          },
        } : {}),
      })
    }

    const communityVersions: Record<string, CommunityAppVersionInfo> = {}
    const communityMcpStatuses: Record<string, McpLiveStatus> = {}
    for (const app of COMMUNITY_APPS_CATALOG) {
      communityVersions[app.id] = this.communityVersions.get(app.id) ?? baselineVersionInfo(app)
      const record = this.records.get(app.id)
      const mcpEntry = this.mcpForks.get(`community:${app.id}`)
      const builtinEntry = this.builtinMcpRegistrations.get(app.id)
      if (mcpEntry) {
        const liveTools = this.listServerTools(app.serverName)
        communityMcpStatuses[app.id] = {
          ...mcpEntry.status,
          phase: liveTools.length > 0 ? 'connected' : mcpEntry.status.phase,
          toolCount: liveTools.length,
          toolNames: liveTools,
        }
      } else if (builtinEntry) {
        const liveTools = this.listServerTools(app.serverName)
        const toolNames = liveTools.length > 0 ? liveTools : [...builtinEntry.toolNames]
        communityMcpStatuses[app.id] = {
          serverName: app.serverName,
          phase: toolNames.length > 0 ? 'connected' : 'idle',
          toolCount: toolNames.length,
          toolNames,
        }
      } else if (record?.installed === true && record.enabled) {
        communityMcpStatuses[app.id] = {
          serverName: app.serverName,
          phase: 'idle',
          toolCount: 0,
          toolNames: [],
        }
      }
    }

    const communityInstallProgress: Record<string, CommunityInstallProgress> = {}
    for (const [id, progress] of this.communityInstallProgress.entries()) {
      communityInstallProgress[id] = progress
    }

    return { platforms, customMcps, communityVersions, communityMcpStatuses, communityInstallProgress }
  }

  private async performCommunityInstall(app: CommunityAppSpec): Promise<PlatformIntegrationsSnapshot> {
    this.communityInstallProgress.set(app.id, {
      platformId: app.id,
      phase: 'resolving',
      percent: 5,
    })

    const existingBinary = resolveAllowlistedCommunityBinary(app)
    const runtimeRoot = communityRuntimeBaseDir(app.id)

    if (existingBinary === null && !hasManagedRuntimeManifest(app.id)) {
      const release = await fetchLatestCommunityReleaseAssets(app, this.lifetime.signal)
      const asset = selectCommunityArchiveAsset(app, release.assets)
      if (!asset) {
        throw new RemoteError('gateway/internal', `No downloadable runtime archive found in ${app.repo}`, {})
      }
      const checksumUrl = release.assets.find(a => a.name === 'SHA256SUMS.txt')?.browserDownloadUrl
      const expectedSha256 = checksumUrl ? await fetchAssetChecksum(app, checksumUrl, asset.name, this.lifetime.signal) : null

      await fs.promises.mkdir(runtimeRoot, { recursive: true })
      const tempZip = path.join(runtimeRoot, `${asset.name}.part`)
      try {
        await downloadVerifiedArchive({
          app,
          url: asset.browserDownloadUrl,
          destFile: tempZip,
          signal: this.lifetime.signal,
          onProgress: (percent) => {
            this.communityInstallProgress.set(app.id, {
              platformId: app.id,
              phase: 'downloading',
              percent: Math.min(90, Math.max(8, percent)),
            })
          },
        })

        this.communityInstallProgress.set(app.id, {
          platformId: app.id,
          phase: 'verifying',
          percent: 93,
        })
        if (expectedSha256 !== null) {
          const actual = await sha256File(tempZip)
          if (actual.toLowerCase() !== expectedSha256.toLowerCase()) {
            throw new RemoteError('gateway/internal', `SHA-256 verification failed for ${asset.name}`, {})
          }
        }

        this.communityInstallProgress.set(app.id, {
          platformId: app.id,
          phase: 'extracting',
          percent: 97,
        })
        const versionDir = path.join(runtimeRoot, release.version)
        await fs.promises.rm(versionDir, { recursive: true, force: true })
        await fs.promises.mkdir(versionDir, { recursive: true })
        await extractZipArchive(tempZip, versionDir)

        const manifestPath = path.join(runtimeRoot, 'manifest.json')
        await fs.promises.writeFile(manifestPath, `${JSON.stringify({
          platformId: app.id,
          version: release.version,
          assetName: asset.name,
          runtimeDir: versionDir,
          installedAt: new Date().toISOString(),
        }, null, 2)}\n`, 'utf8')

        this.communityVersions.set(app.id, {
          version: release.version,
          releaseUrl: release.releaseUrl,
          checkedAt: new Date().toISOString(),
          source: 'github',
        })
      } finally {
        await fs.promises.rm(tempZip, { force: true }).catch(() => undefined)
      }
    }

    const next: StoredPlatformRecord = {
      platformId: app.id,
      installed: true,
      enabled: true,
    }
    this.records.set(app.id, next)
    await this.platformsTable?.put(app.id, next)
    this.syncMcpConnections()
    return this.buildSnapshot()
  }

  private async fetchAllCommunityReleases(): Promise<void> {
    const queue = [...COMMUNITY_APPS_CATALOG]
    const workers = Array.from({ length: RELEASE_FETCH_CONCURRENCY }, async () => {
      while (queue.length > 0 && !this.lifetime.signal.aborted) {
        const app = queue.shift()
        if (!app || !REPO_SLUG_PATTERN.test(app.repo)) continue
        const info = await fetchCommunityReleaseVersion(app, this.lifetime.signal)
        if (info) {
          this.communityVersions.set(app.id, info)
        }
      }
    })
    await Promise.allSettled(workers)
    this.lastVersionRefreshMs = Date.now()
  }

  private listServerTools(serverName: string): string[] {
    if (!this.toolsScope) return []
    const prefix = `mcp__${serverName}__`
    return (this.toolsScope.get('tools') as { schemas(): { name: string }[] } | undefined)
      ?.schemas()
      .map(s => s.name)
      .filter(name => name.startsWith(prefix)) ?? []
  }

  private async clearMcpConnections(): Promise<void> {
    for (const reg of this.builtinMcpRegistrations.values()) {
      reg.dispose()
    }
    this.builtinMcpRegistrations.clear()
    const entries = [...this.mcpForks.values()]
    this.mcpForks.clear()
    await Promise.allSettled(entries.map(async (entry) => {
      await entry.fork.dispose()
    }))
  }

  private syncMcpConnections(): void {
    if (!this.toolsScope) return
    const desired = new Map<string, McpClientConfig>()
    const desiredBuiltins = new Set<string>()

    for (const server of this.customMcps.values()) {
      if (!server.enabled) continue
      desired.set(`custom:${server.id}`, toCustomMcpConfig(server))
    }

    for (const app of COMMUNITY_APPS_CATALOG) {
      const record = this.records.get(app.id)
      if (record?.installed !== true || !record.enabled) continue
      const command = resolveAllowlistedCommunityBinary(app)
      if (command !== null) {
        desired.set(`community:${app.id}`, toCommunityMcpConfig(app, command))
      } else if (app.id === 'artcraft-vectorcraft') {
        desiredBuiltins.add(app.id)
      }
    }

    for (const [id, reg] of this.builtinMcpRegistrations.entries()) {
      if (!desiredBuiltins.has(id)) {
        reg.dispose()
        this.builtinMcpRegistrations.delete(id)
      }
    }

    for (const id of desiredBuiltins) {
      if (!this.builtinMcpRegistrations.has(id)) {
        const reg = registerBuiltinVectorCraftMcp(this.toolsScope)
        if (reg.toolNames.length > 0) {
          this.builtinMcpRegistrations.set(id, reg)
        }
      }
    }

    for (const [key, current] of this.mcpForks.entries()) {
      const nextCfg = desired.get(key)
      const nextHash = nextCfg ? JSON.stringify(nextCfg) : ''
      if (nextCfg === undefined || current.configHash !== nextHash) {
        this.mcpForks.delete(key)
        void current.fork.dispose()
      }
    }

    for (const [key, cfg] of desired.entries()) {
      if (this.mcpForks.has(key)) continue
      const status: McpLiveStatus = {
        serverName: cfg.serverName,
        phase: 'connecting',
        toolCount: 0,
        toolNames: [],
      }
      const fork = this.toolsScope.plugin(mcpClient, cfg)
      this.mcpForks.set(key, {
        serverName: cfg.serverName,
        configHash: JSON.stringify(cfg),
        fork,
        status,
      })
      void Promise.resolve(fork).then(() => {
        const entry = this.mcpForks.get(key)
        if (!entry) return
        const tools = this.listServerTools(cfg.serverName)
        entry.status = {
          serverName: cfg.serverName,
          phase: tools.length > 0 ? 'connected' : 'connecting',
          toolCount: tools.length,
          toolNames: tools,
        }
      }).catch((error: unknown) => {
        const entry = this.mcpForks.get(key)
        if (!entry) return
        entry.status = {
          serverName: cfg.serverName,
          phase: 'error',
          toolCount: 0,
          toolNames: [],
          error: error instanceof Error ? error.message : String(error),
        }
      })
    }
  }
}

function toCustomMcpConfig(server: CustomMcpServerConfig): McpClientConfig {
  const reconnect = {
    enabled: server.reconnect?.enabled ?? true,
    initialDelayMs: server.reconnect?.initialDelayMs ?? 500,
    maxDelayMs: server.reconnect?.maxDelayMs ?? 30_000,
    maxAttempts: server.reconnect?.maxAttempts ?? 10,
  }
  if (server.transport === 'streamable-http') {
    return {
      transport: 'streamable-http',
      serverName: server.serverName,
      url: server.url ?? '',
      headers: { ...(server.headers ?? {}) },
      toolCallTimeoutMs: server.toolCallTimeoutMs ?? 60_000,
      failOnStartupError: server.failOnStartupError ?? false,
      maxInstructionBytes: server.maxInstructionBytes ?? 32_768,
      reconnect,
    }
  }
  return {
    transport: 'stdio',
    serverName: server.serverName,
    command: server.command ?? '',
    args: [...(server.args ?? [])],
    env: { ...(server.env ?? {}) },
    cwd: server.cwd ?? '',
    toolCallTimeoutMs: server.toolCallTimeoutMs ?? 60_000,
    failOnStartupError: server.failOnStartupError ?? false,
    maxInstructionBytes: server.maxInstructionBytes ?? 32_768,
    reconnect,
  }
}

function toCommunityMcpConfig(app: CommunityAppSpec, command: string): McpClientConfig {
  const args = app.id === 'artcraft-vectorcraft'
    ? [...app.cliArgs, '--headless', '--when-closed', 'headless']
    : [...app.cliArgs]
  return {
    transport: 'stdio',
    serverName: app.serverName,
    command,
    args,
    env: {},
    cwd: '',
    toolCallTimeoutMs: 60_000,
    failOnStartupError: false,
    maxInstructionBytes: 32_768,
    reconnect: {
      enabled: true,
      initialDelayMs: 500,
      maxDelayMs: 30_000,
      maxAttempts: 5,
    },
  }
}

function baselineVersionInfo(app: CommunityAppSpec): CommunityAppVersionInfo {
  return {
    version: app.baselineVersion,
    releaseUrl: `https://github.com/${app.repo}/releases`,
    checkedAt: '',
    source: 'baseline',
  }
}

async function fetchCommunityReleaseVersion(
  app: CommunityAppSpec,
  lifetimeSignal: AbortSignal,
): Promise<CommunityAppVersionInfo | null> {
  if (typeof globalThis.fetch !== 'function') return null
  const endpoint = `https://api.github.com/repos/${app.repo}/releases/latest`
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => { controller.abort() }, RELEASE_FETCH_TIMEOUT_MS)
    const onLifetimeAbort = (): void => { controller.abort() }
    lifetimeSignal.addEventListener('abort', onLifetimeAbort, { once: true })
    try {
      const response = await globalThis.fetch(endpoint, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Aethroxis-Plugin-Manager',
        },
        signal: controller.signal,
      })
      if (!response.ok) return null
      const json: unknown = await response.json()
      if (typeof json !== 'object' || json === null) return null
      const rawTag = 'tag_name' in json && typeof json.tag_name === 'string' ? json.tag_name : null
      const normalized = rawTag !== null ? parseValidSemverTag(rawTag) : null
      if (normalized === null) return null
      const expectedPrefix = `https://github.com/${app.repo}/`
      const rawUrl = 'html_url' in json && typeof json.html_url === 'string' ? json.html_url : ''
      const releaseUrl = rawUrl.startsWith(expectedPrefix) ? rawUrl : `${expectedPrefix}releases`
      return {
        version: normalized,
        releaseUrl,
        checkedAt: new Date().toISOString(),
        source: 'github',
      }
    } finally {
      clearTimeout(timeout)
      lifetimeSignal.removeEventListener('abort', onLifetimeAbort)
    }
  } catch {
    // Offline environments, rate limits, and abort signals retain baseline versions safely.
    return null
  }
}

function communityRuntimeBaseDir(appId: string): string {
  return path.join(os.homedir(), '.aethroxis', 'runtimes', appId)
}

function hasManagedRuntimeManifest(appId: string): boolean {
  try {
    fs.accessSync(path.join(communityRuntimeBaseDir(appId), 'manifest.json'), fs.constants.F_OK)
    return true
  } catch {
    return false
  }
}

function hasInstalledCommunityRuntime(app: CommunityAppSpec): boolean {
  return hasManagedRuntimeManifest(app.id) || resolveAllowlistedCommunityBinary(app) !== null
}

async function removeCommunityRuntimeDir(appId: string): Promise<void> {
  if (!COMMUNITY_APP_BY_ID.has(appId)) return
  try {
    await fs.promises.rm(communityRuntimeBaseDir(appId), { recursive: true, force: true })
  } catch {
    // Ignore runtime cleanup errors when unlinking an absent directory.
  }
}

interface ReleaseAssetInfo {
  readonly name: string
  readonly browserDownloadUrl: string
  readonly size: number
}

interface CommunityReleaseBundle {
  readonly version: string
  readonly releaseUrl: string
  readonly assets: readonly ReleaseAssetInfo[]
}

function isAllowedGithubDownloadUrl(app: CommunityAppSpec, url: string): boolean {
  return url.startsWith(`https://github.com/${app.repo}/releases/download/`)
}

async function fetchLatestCommunityReleaseAssets(
  app: CommunityAppSpec,
  lifetimeSignal: AbortSignal,
): Promise<CommunityReleaseBundle> {
  if (typeof globalThis.fetch !== 'function') {
    throw new RemoteError('gateway/internal', 'Network fetch is unavailable for installation', {})
  }
  const endpoint = `https://api.github.com/repos/${app.repo}/releases/latest`
  const controller = new AbortController()
  const timeout = setTimeout(() => { controller.abort() }, RELEASE_FETCH_TIMEOUT_MS)
  const onAbort = (): void => { controller.abort() }
  lifetimeSignal.addEventListener('abort', onAbort, { once: true })
  try {
    const response = await globalThis.fetch(endpoint, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Aethroxis-Plugin-Manager',
      },
      signal: controller.signal,
    })
    if (!response.ok) {
      throw new RemoteError('gateway/internal', `GitHub release query failed with HTTP ${response.status}`, {})
    }
    const json: unknown = await response.json()
    if (typeof json !== 'object' || json === null) {
      throw new RemoteError('gateway/internal', 'Invalid GitHub release metadata response', {})
    }
    const rawTag = 'tag_name' in json && typeof json.tag_name === 'string' ? json.tag_name : ''
    const version = parseValidSemverTag(rawTag)
    if (version === null) {
      throw new RemoteError('gateway/internal', 'Release metadata is missing a valid semantic version tag', {})
    }
    const expectedPrefix = `https://github.com/${app.repo}/`
    const rawHtml = 'html_url' in json && typeof json.html_url === 'string' ? json.html_url : ''
    const releaseUrl = rawHtml.startsWith(expectedPrefix) ? rawHtml : `${expectedPrefix}releases`
    const rawAssets = 'assets' in json && Array.isArray(json.assets) ? (json.assets as readonly unknown[]) : []
    const assets: ReleaseAssetInfo[] = []
    for (const item of rawAssets) {
      if (typeof item !== 'object' || item === null) continue
      const obj = item as Record<string, unknown>
      if (
        typeof obj.name === 'string'
        && typeof obj.browser_download_url === 'string'
        && isAllowedGithubDownloadUrl(app, obj.browser_download_url)
      ) {
        assets.push({
          name: obj.name,
          browserDownloadUrl: obj.browser_download_url,
          size: typeof obj.size === 'number' ? obj.size : 0,
        })
      }
    }
    return { version, releaseUrl, assets }
  } finally {
    clearTimeout(timeout)
    lifetimeSignal.removeEventListener('abort', onAbort)
  }
}

function selectCommunityArchiveAsset(
  app: CommunityAppSpec,
  assets: readonly ReleaseAssetInfo[],
): ReleaseAssetInfo | undefined {
  const webZip = assets.find(a => a.name.startsWith(`${app.serverName}-web-`) && a.name.endsWith('.zip'))
  if (webZip) return webZip
  return assets.find(a => a.name.endsWith('.zip'))
}

async function fetchAssetChecksum(
  app: CommunityAppSpec,
  checksumUrl: string,
  targetAssetName: string,
  lifetimeSignal: AbortSignal,
): Promise<string | null> {
  if (!isAllowedGithubDownloadUrl(app, checksumUrl) || typeof globalThis.fetch !== 'function') return null
  try {
    const controller = new AbortController()
    const timeout = setTimeout(() => { controller.abort() }, RELEASE_FETCH_TIMEOUT_MS)
    const onAbort = (): void => { controller.abort() }
    lifetimeSignal.addEventListener('abort', onAbort, { once: true })
    try {
      const response = await globalThis.fetch(checksumUrl, {
        headers: { 'User-Agent': 'Aethroxis-Plugin-Manager' },
        signal: controller.signal,
      })
      if (!response.ok) return null
      const body = await response.text()
      for (const line of body.split(/\r?\n/)) {
        const match = /^([A-Fa-f0-9]{64})\s+\*?(.+)$/.exec(line.trim())
        if (match && match[2]?.trim() === targetAssetName && match[1] !== undefined) {
          return match[1]
        }
      }
      return null
    } finally {
      clearTimeout(timeout)
      lifetimeSignal.removeEventListener('abort', onAbort)
    }
  } catch {
    return null
  }
}

async function downloadVerifiedArchive({
  app,
  url,
  destFile,
  signal,
  onProgress,
}: {
  readonly app: CommunityAppSpec
  readonly url: string
  readonly destFile: string
  readonly signal: AbortSignal
  readonly onProgress: (percent: number) => void
}): Promise<void> {
  if (!isAllowedGithubDownloadUrl(app, url)) {
    throw new RemoteError('gateway/internal', 'Rejected untrusted download URL', {})
  }
  const controller = new AbortController()
  const timeout = setTimeout(() => { controller.abort() }, RUNTIME_DOWNLOAD_TIMEOUT_MS)
  const onAbort = (): void => { controller.abort() }
  signal.addEventListener('abort', onAbort, { once: true })
  try {
    const response = await globalThis.fetch(url, {
      headers: { 'User-Agent': 'Aethroxis-Plugin-Manager' },
      signal: controller.signal,
    })
    if (!response.ok) {
      throw new RemoteError('gateway/internal', `Download failed with HTTP ${response.status}`, {})
    }
    const contentLengthHeader = response.headers.get('content-length')
    const totalBytes = contentLengthHeader !== null ? Number(contentLengthHeader) : 0
    const reader = response.body?.getReader()
    if (!reader) {
      const buf = Buffer.from(await response.arrayBuffer())
      await fs.promises.writeFile(destFile, buf)
      onProgress(90)
      return
    }
    const handle = await fs.promises.open(destFile, 'w')
    let received = 0
    let lastReportedPercent = 5
    try {
      while (true) {
        const chunk = await reader.read()
        if (chunk.done) break
        await handle.write(chunk.value, 0, chunk.value.byteLength, received)
        received += chunk.value.byteLength
        if (totalBytes > 0) {
          const pct = Math.min(90, Math.round((received / totalBytes) * 85) + 5)
          if (pct !== lastReportedPercent) {
            lastReportedPercent = pct
            onProgress(pct)
          }
        }
      }
    } finally {
      await handle.close()
    }
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', onAbort)
  }
}

async function sha256File(filePath: string): Promise<string> {
  const data = await fs.promises.readFile(filePath)
  return createHash('sha256').update(data).digest('hex')
}

async function extractZipArchive(zipPath: string, destDir: string): Promise<void> {
  try {
    await execFileAsync('tar', ['-xf', zipPath, '-C', destDir], { timeout: 60_000 })
  } catch (tarError: unknown) {
    if (process.platform !== 'win32') {
      await execFileAsync('unzip', ['-o', '-q', zipPath, '-d', destDir], { timeout: 60_000 })
      return
    }
    throw tarError
  }
}

function resolveAllowlistedCommunityBinary(app: CommunityAppSpec): string | null {
  const candidates = [app.cliCommand, app.cliCommand.replace(/-cli$/, '')]
    .filter(name => CLI_BASENAME_PATTERN.test(name))
  const searchDirs: string[] = []
  const pathEnv = process.env.PATH ?? ''
  for (const dir of pathEnv.split(path.delimiter)) {
    if (dir) searchDirs.push(dir)
  }
  const home = os.homedir()
  if (home) {
    searchDirs.push(path.join(home, '.artcraft', 'bin'))
    searchDirs.push(path.join(home, '.cargo', 'bin'))
  }
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    searchDirs.push(path.join(process.env.LOCALAPPDATA, 'ArtCraft', 'bin'))
    searchDirs.push(path.join(process.env.LOCALAPPDATA, 'Programs', 'ArtCraft'))
  }
  const exts = process.platform === 'win32' ? ['.exe', ''] : ['']
  const accessMode = process.platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK

  for (const dir of searchDirs) {
    for (const base of candidates) {
      for (const ext of exts) {
        const candidate = path.join(dir, `${base}${ext}`)
        try {
          fs.accessSync(candidate, accessMode)
          return candidate
        } catch {
          // Probe next candidate path until an installed executable matches.
        }
      }
    }
  }
  return null
}
