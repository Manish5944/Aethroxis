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
import {
  registerBuiltinCommunityMcp,
  type BuiltinCommunityMcpRegistration,
} from './community-mcp-provider.ts'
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
const REPO_SLUG_PATTERN = /^[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/
const CLI_BASENAME_PATTERN = /^[a-z0-9-]+$/
const ALLOWED_COMMUNITY_REPOS = new Set(COMMUNITY_APPS_CATALOG.map(app => app.repo))
const VERSION_CACHE_TTL_MS = 15 * 60 * 1000
const RELEASE_FETCH_TIMEOUT_MS = 30_000
const DOWNLOAD_STALL_TIMEOUT_MS = 45_000
const RUNTIME_DOWNLOAD_TIMEOUT_MS = 25 * 60_000
const MAX_DOWNLOAD_ATTEMPTS = 8
const EXTRACTION_TIMEOUT_MS = 120_000
const RELEASE_FETCH_CONCURRENCY = 4
const execFileAsync = promisify(execFile)
const CLI_MCP_HELP_CACHE = new Map<string, string>()

interface ManagedRuntimeManifest {
  readonly version: string
  readonly assetName: string
  readonly runtimeDir: string
}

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

interface McpForkEntry {
  readonly serverName: string
  readonly configHash: string
  readonly fork: { dispose(): Promise<unknown> | void }
  status: McpLiveStatus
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
  private readonly mcpForks = new Map<string, McpForkEntry>()
  private readonly builtinMcpRegistrations = new Map<string, BuiltinMcpRegistration | BuiltinCommunityMcpRegistration>()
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

    ctx.inject(['systemPrompt'], (scope) => {
      return scope.systemPrompt.section({
        name: 'platformIntegrations:communityMcp',
        order: scope.systemPrompt.getSectionOrder('MCP_SERVERS') + 1,
        interpolate: false,
        text: () => this.buildCommunityPromptInstructions(),
      })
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
    if (!app || !REPO_SLUG_PATTERN.test(app.repo) || !ALLOWED_COMMUNITY_REPOS.has(app.repo)) {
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
   * Fetch latest GitHub release tags for curated allowlisted Community MCP apps.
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
    const existingManifest = readManagedRuntimeManifest(app.id)

    if (existingBinary === null) {
      const release = await fetchLatestCommunityReleaseAssets(app, this.lifetime.signal)
      const asset = selectCommunityArchiveAsset(app, release.assets)
      if (!asset) {
        throw new RemoteError('gateway/internal', `No downloadable runtime archive found in ${app.repo}`, {})
      }
      const alreadyCurrent = existingManifest !== null
        && existingManifest.version === release.version
        && existingManifest.assetName === asset.name
      if (!alreadyCurrent) {
        const checksumUrl = release.assets.find(a => a.name.toLowerCase() === 'sha256sums.txt')?.browserDownloadUrl
        const expectedSha256 = checksumUrl ? await fetchAssetChecksum(app, checksumUrl, asset.name, this.lifetime.signal) : null

        await fs.promises.mkdir(runtimeRoot, { recursive: true })
        const tempZip = path.join(runtimeRoot, `${asset.name}.part`)
        const tempMeta = `${tempZip}.meta.json`
        let cleanupTempFiles = false
        try {
          await downloadVerifiedArchive({
            app,
            version: release.version,
            assetName: asset.name,
            url: asset.browserDownloadUrl,
            destFile: tempZip,
            metaFile: tempMeta,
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
              cleanupTempFiles = true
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
          cleanupTempFiles = true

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
          if (cleanupTempFiles) {
            await fs.promises.rm(tempZip, { force: true }).catch(() => undefined)
            await fs.promises.rm(tempMeta, { force: true }).catch(() => undefined)
          }
        }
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
        if (!app || !REPO_SLUG_PATTERN.test(app.repo) || !ALLOWED_COMMUNITY_REPOS.has(app.repo)) continue
        const info = await fetchCommunityReleaseVersion(app, this.lifetime.signal)
        if (info) {
          this.communityVersions.set(app.id, info)
        }
      }
    })
    await Promise.allSettled(workers)
    this.lastVersionRefreshMs = Date.now()
  }

  private buildCommunityPromptInstructions(): string {
    const lines: string[] = []
    for (const app of COMMUNITY_APPS_CATALOG) {
      const record = this.records.get(app.id)
      if (record?.installed !== true || !record.enabled) continue
      const liveTools = this.listServerTools(app.serverName)
      const builtinEntry = this.builtinMcpRegistrations.get(app.id)
      const tools = liveTools.length > 0 ? liveTools : (builtinEntry?.toolNames ?? [])
      const toolList = tools.length > 0
        ? tools.slice(0, 40).join(', ')
        : `mcp__${app.serverName}__* (connecting)`
      lines.push(
        `- @${app.name} (MCP server \`${app.serverName}\`, tool prefix \`mcp__${app.serverName}__*\`): ${app.description} Active tools: ${toolList}.`,
      )
    }
    if (lines.length === 0) return ''
    return [
      '### Installed Community MCP Platforms',
      '',
      'Tokens such as `@EffectCraft` or `@VectorCraft` in user messages refer to the installed Community MCP applications listed below — NOT filesystem paths and NOT Team members (never call `list_agents` or `send_message` to resolve them).',
      'When the user references `@<PlatformName>` with a task, execute it directly in the workspace using the active `mcp__<serverName>__*` tools below. If the user sends only `@<PlatformName>` without task instructions yet, inspect workspace project files if relevant or ask concisely what they want to create or edit in that application.',
      '',
      ...lines,
    ].join('\n')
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

  private ensureBuiltinRegistration(id: string): void {
    if (!this.toolsScope || this.builtinMcpRegistrations.has(id)) return
    const reg = id === 'artcraft-vectorcraft'
      ? registerBuiltinVectorCraftMcp(this.toolsScope)
      : registerBuiltinCommunityMcp(this.toolsScope, id)
    if (reg.toolNames.length > 0) {
      this.builtinMcpRegistrations.set(id, reg)
    }
  }

  private syncMcpConnections(): void {
    if (!this.toolsScope) return
    const desired = new Map<string, { readonly cfg: McpClientConfig; readonly nativeApp?: CommunityAppSpec; readonly command?: string }>()
    const desiredBuiltins = new Set<string>()
    const workspaceRoots = collectHostWorkspaceRoots(this.ctx)

    for (const server of this.customMcps.values()) {
      if (!server.enabled) continue
      desired.set(`custom:${server.id}`, { cfg: toCustomMcpConfig(server) })
    }

    for (const app of COMMUNITY_APPS_CATALOG) {
      const record = this.records.get(app.id)
      if (record?.installed !== true || !record.enabled) continue
      const command = resolveAllowlistedCommunityBinary(app)
      if (command !== null) {
        desired.set(`community:${app.id}`, {
          cfg: toCommunityMcpConfig(app, command, workspaceRoots),
          nativeApp: app,
          command,
        })
      } else {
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
      this.ensureBuiltinRegistration(id)
    }

    for (const [key, current] of this.mcpForks.entries()) {
      const nextEntry = desired.get(key)
      const nextHash = nextEntry ? JSON.stringify(nextEntry.cfg) : ''
      if (nextEntry === undefined || current.configHash !== nextHash) {
        this.mcpForks.delete(key)
        void current.fork.dispose()
      }
    }

    for (const [key, target] of desired.entries()) {
      if (this.mcpForks.has(key)) continue
      const status: McpLiveStatus = {
        serverName: target.cfg.serverName,
        phase: 'connecting',
        toolCount: 0,
        toolNames: [],
      }

      if (target.nativeApp !== undefined && target.command !== undefined) {
        const nativeApp = target.nativeApp
        const command = target.command
        const initialHash = JSON.stringify(target.cfg)
        let activeFork: Fiber | undefined
        const cancelController = new AbortController()
        const isCancelled = (): boolean => cancelController.signal.aborted
        const placeholderFork: { dispose(): Promise<unknown> } = {
          dispose: async () => {
            cancelController.abort()
            await activeFork?.dispose()
          },
        }
        this.mcpForks.set(key, {
          serverName: target.cfg.serverName,
          configHash: initialHash,
          fork: placeholderFork,
          status,
        })
        void (async () => {
          const resolvedArgs = await resolveNativeCommunityMcpArgs(nativeApp, command, workspaceRoots)
          if (isCancelled() || this.lifetime.signal.aborted || !this.toolsScope || !this.mcpForks.has(key)) return
          const rec = this.records.get(nativeApp.id)
          if (rec?.installed !== true || !rec.enabled) return

          const resolvedCfg = toCommunityMcpConfig(nativeApp, command, workspaceRoots, resolvedArgs)
          const fork = this.toolsScope.plugin(mcpClient, resolvedCfg)
          activeFork = fork
          await fork
          if (isCancelled()) return
          const entry = this.mcpForks.get(key)
          if (!entry) return
          const tools = this.listServerTools(nativeApp.serverName)
          if (tools.length > 0) {
            entry.status = {
              serverName: nativeApp.serverName,
              phase: 'connected',
              toolCount: tools.length,
              toolNames: tools,
            }
          } else {
            this.ensureBuiltinRegistration(nativeApp.id)
            const fallbackTools = this.listServerTools(nativeApp.serverName)
            entry.status = {
              serverName: nativeApp.serverName,
              phase: fallbackTools.length > 0 ? 'connected' : 'connecting',
              toolCount: fallbackTools.length,
              toolNames: fallbackTools,
            }
          }
        })().catch((error: unknown) => {
          if (isCancelled()) return
          this.ensureBuiltinRegistration(nativeApp.id)
          const entry = this.mcpForks.get(key)
          if (!entry) return
          const fallbackTools = this.listServerTools(nativeApp.serverName)
          entry.status = {
            serverName: nativeApp.serverName,
            phase: fallbackTools.length > 0 ? 'connected' : 'error',
            toolCount: fallbackTools.length,
            toolNames: fallbackTools,
            error: error instanceof Error ? error.message : String(error),
          }
        })
        continue
      }

      const fork = this.toolsScope.plugin(mcpClient, target.cfg)
      this.mcpForks.set(key, {
        serverName: target.cfg.serverName,
        configHash: JSON.stringify(target.cfg),
        fork,
        status,
      })
      void Promise.resolve(fork).then(() => {
        const entry = this.mcpForks.get(key)
        if (!entry) return
        const tools = this.listServerTools(target.cfg.serverName)
        entry.status = {
          serverName: target.cfg.serverName,
          phase: tools.length > 0 ? 'connected' : 'connecting',
          toolCount: tools.length,
          toolNames: tools,
        }
      }).catch((error: unknown) => {
        const entry = this.mcpForks.get(key)
        if (!entry) return
        entry.status = {
          serverName: target.cfg.serverName,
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

function collectHostWorkspaceRoots(ctx: Context): string[] {
  const candidates: string[] = []
  const registry = ctx.get('workspaceRegistry') as { list?: () => readonly { readonly path?: string }[] } | undefined
  if (registry && typeof registry.list === 'function') {
    for (const ws of registry.list()) {
      if (typeof ws.path === 'string' && ws.path.trim() !== '') {
        candidates.push(ws.path.trim())
      }
    }
  }
  candidates.push(process.cwd())
  const home = os.homedir()
  if (home) candidates.push(home)

  const seen = new Set<string>()
  const valid: string[] = []
  for (const dir of candidates) {
    const abs = path.resolve(dir)
    if (seen.has(abs)) continue
    try {
      if (fs.statSync(abs).isDirectory()) {
        seen.add(abs)
        valid.push(abs)
      }
    } catch {
      // Ignore absent or inaccessible directory entries.
    }
  }
  return valid.length > 0 ? valid : [path.resolve(os.tmpdir())]
}

function parseHelpFlagSet(helpText: string): Set<string> {
  const flags = new Set<string>()
  for (const match of helpText.matchAll(/--[a-z][a-z0-9-]*/g)) {
    flags.add(match[0])
  }
  return flags
}

async function resolveNativeCommunityMcpArgs(
  app: CommunityAppSpec,
  command: string,
  roots: readonly string[],
): Promise<readonly string[]> {
  let helpText = CLI_MCP_HELP_CACHE.get(command)
  if (helpText === undefined) {
    try {
      const res = await execFileAsync(command, ['mcp', '--help'], { timeout: 5_000 })
      helpText = `${res.stdout}\n${res.stderr}`
    } catch (err: unknown) {
      const holder = err as { readonly stdout?: unknown; readonly stderr?: unknown }
      const out = typeof holder.stdout === 'string' ? holder.stdout : ''
      const errOut = typeof holder.stderr === 'string' ? holder.stderr : ''
      helpText = `${out}\n${errOut}`
    }
    CLI_MCP_HELP_CACHE.set(command, helpText)
  }

  const flags = parseHelpFlagSet(helpText)
  const args: string[] = ['mcp']
  if (flags.has('--headless')) {
    args.push('--headless')
  } else if (flags.has('--when-closed')) {
    args.push('--when-closed', 'headless')
  }

  const primaryRoot = roots[0] ?? process.cwd()
  if (flags.has('--automation-read-root')) {
    for (const r of roots) {
      args.push('--automation-read-root', r)
    }
  } else if (flags.has('--read-root')) {
    args.push('--read-root', primaryRoot)
  } else if (flags.has('--allow-path')) {
    for (const r of roots) {
      args.push('--allow-path', r)
    }
  } else if (flags.has('--files')) {
    args.push('--files', primaryRoot)
  }

  if (flags.has('--automation-write-root')) {
    args.push('--automation-write-root', primaryRoot)
  } else if (flags.has('--write-root')) {
    args.push('--write-root', primaryRoot)
  }

  if (app.id === 'artcraft-mailcraft' && flags.has('--sample')) {
    args.push('--sample')
  }
  return args
}

function toCommunityMcpConfig(
  app: CommunityAppSpec,
  command: string,
  roots: readonly string[],
  resolvedArgs?: readonly string[],
): McpClientConfig {
  const args = resolvedArgs ? [...resolvedArgs] : [...app.cliArgs]
  return {
    transport: 'stdio',
    serverName: app.serverName,
    command,
    args,
    env: {},
    cwd: roots[0] ?? '',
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

async function fetchGithubWebReleaseTag(
  app: CommunityAppSpec,
  lifetimeSignal: AbortSignal,
): Promise<{ readonly tag: string; readonly version: string; readonly releaseUrl: string } | null> {
  if (typeof globalThis.fetch !== 'function') return null
  const endpoint = `https://github.com/${app.repo}/releases/latest`
  const controller = new AbortController()
  const timeout = setTimeout(() => { controller.abort() }, RELEASE_FETCH_TIMEOUT_MS)
  const onLifetimeAbort = (): void => { controller.abort() }
  lifetimeSignal.addEventListener('abort', onLifetimeAbort, { once: true })
  try {
    const response = await globalThis.fetch(endpoint, {
      redirect: 'follow',
      headers: { 'User-Agent': 'Aethroxis-Plugin-Manager' },
      signal: controller.signal,
    })
    if (!response.ok) return null
    const marker = '/releases/tag/'
    const idx = response.url.indexOf(marker)
    const expectedPrefix = `https://github.com/${app.repo}/`
    if (idx === -1 || !response.url.startsWith(expectedPrefix)) return null
    const rawTag = decodeURIComponent(response.url.slice(idx + marker.length).split(/[?#]/)[0] ?? '')
    const version = parseValidSemverTag(rawTag)
    if (version === null) return null
    return {
      tag: rawTag,
      version,
      releaseUrl: `${expectedPrefix}releases/tag/${encodeURIComponent(rawTag)}`,
    }
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
    lifetimeSignal.removeEventListener('abort', onLifetimeAbort)
  }
}

async function fetchGithubWebReleaseAssets(
  app: CommunityAppSpec,
  lifetimeSignal: AbortSignal,
): Promise<CommunityReleaseBundle | null> {
  if (typeof globalThis.fetch !== 'function') return null
  const tagInfo = await fetchGithubWebReleaseTag(app, lifetimeSignal)
  if (!tagInfo) return null

  const expandedUrl = `https://github.com/${app.repo}/releases/expanded_assets/${encodeURIComponent(tagInfo.tag)}`
  const controller = new AbortController()
  const timeout = setTimeout(() => { controller.abort() }, RELEASE_FETCH_TIMEOUT_MS)
  const onLifetimeAbort = (): void => { controller.abort() }
  lifetimeSignal.addEventListener('abort', onLifetimeAbort, { once: true })
  try {
    const response = await globalThis.fetch(expandedUrl, {
      headers: { 'User-Agent': 'Aethroxis-Plugin-Manager' },
      signal: controller.signal,
    })
    if (!response.ok) return null
    const html = await response.text()
    const seen = new Set<string>()
    const assets: ReleaseAssetInfo[] = []
    for (const match of html.matchAll(/href="([^"]*\/releases\/download\/[^"]+)"/g)) {
      const rawHref = match[1]
      if (!rawHref) continue
      const fullUrl = rawHref.startsWith('http')
        ? rawHref
        : `https://github.com${rawHref.startsWith('/') ? '' : '/'}${rawHref}`
      if (!isAllowedGithubDownloadUrl(app, fullUrl) || seen.has(fullUrl)) continue
      seen.add(fullUrl)
      const tail = fullUrl.split('/').pop()?.split('?')[0] ?? ''
      let assetName = tail
      try {
        assetName = decodeURIComponent(tail)
      } catch {
        // Keep raw filename when URI decoding is not applicable.
      }
      if (!assetName) continue
      assets.push({ name: assetName, browserDownloadUrl: fullUrl, size: 0 })
    }
    return assets.length > 0
      ? { version: tagInfo.version, releaseUrl: tagInfo.releaseUrl, assets }
      : null
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
    lifetimeSignal.removeEventListener('abort', onLifetimeAbort)
  }
}

async function fetchCommunityReleaseVersion(
  app: CommunityAppSpec,
  lifetimeSignal: AbortSignal,
): Promise<CommunityAppVersionInfo | null> {
  if (typeof globalThis.fetch !== 'function') return null
  const webTag = await fetchGithubWebReleaseTag(app, lifetimeSignal)
  if (webTag) {
    return {
      version: webTag.version,
      releaseUrl: webTag.releaseUrl,
      checkedAt: new Date().toISOString(),
      source: 'github',
    }
  }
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

function readManagedRuntimeManifest(appId: string): ManagedRuntimeManifest | null {
  try {
    const raw = fs.readFileSync(path.join(communityRuntimeBaseDir(appId), 'manifest.json'), 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (
      typeof parsed === 'object'
      && parsed !== null
      && 'version' in parsed && typeof parsed.version === 'string'
      && 'assetName' in parsed && typeof parsed.assetName === 'string'
      && 'runtimeDir' in parsed && typeof parsed.runtimeDir === 'string'
    ) {
      return {
        version: parsed.version,
        assetName: parsed.assetName,
        runtimeDir: parsed.runtimeDir,
      }
    }
    return null
  } catch {
    return null
  }
}

function hasManagedRuntimeManifest(appId: string): boolean {
  return readManagedRuntimeManifest(appId) !== null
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
  const webBundle = await fetchGithubWebReleaseAssets(app, lifetimeSignal)
  if (webBundle !== null) {
    return webBundle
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
  const isTarGzAllowed = process.platform === 'linux'
  const candidates = assets.filter(a =>
    (a.name.endsWith('.zip') || (isTarGzAllowed && a.name.endsWith('.tar.gz')))
    && !a.name.endsWith('.pdb.zip')
    && !a.name.includes('-symbols.')
    && !a.name.includes('policy-templates')
    && !a.name.endsWith('.asc')
    && !a.name.endsWith('.sig')
    && !a.name.endsWith('.zsync'),
  )
  const webZip = candidates.find(a => a.name.startsWith(`${app.serverName}-web-`))

  if (process.platform === 'win32') {
    const archTag = process.arch === 'arm64' ? 'windows-arm64' : 'windows-x64'
    const cliWinMatch = candidates.find(a => a.name.includes('-cli-') && a.name.includes(archTag))
      ?? candidates.find(a => a.name.includes('-cli-') && a.name.includes('windows-x64'))
    if (cliWinMatch) return cliWinMatch

    // NoteCraft's Windows portable zip currently ships no headless CLI binary; retain -web- fallback there.
    if (app.id !== 'artcraft-notecraft') {
      const portableMatch = candidates.find(a => a.name.includes(`${archTag}-portable`))
        ?? candidates.find(a => a.name.includes('windows-x64-portable'))
        ?? candidates.find(a => a.name.includes('windows-') && a.name.includes('portable'))
      if (portableMatch) return portableMatch
    }
    if (webZip) return webZip
    return candidates.find(a => a.name.includes('windows-')) ?? candidates[0]
  }

  if (process.platform === 'darwin') {
    const macArch = process.arch === 'arm64' ? 'aarch64' : 'x86_64'
    const cliMacMatch = candidates.find(a => a.name.includes('-cli-') && a.name.includes(`macos-${macArch}`))
      ?? candidates.find(a => a.name.includes('-cli-') && a.name.includes('macos-universal'))
      ?? candidates.find(a => a.name.includes('-cli-') && a.name.includes('macos'))
    if (cliMacMatch) return cliMacMatch
    if (webZip) return webZip
    return candidates.find(a => a.name.includes('-macos')) ?? candidates[0]
  }

  if (process.platform === 'linux') {
    const linuxArch = process.arch === 'arm64' ? 'aarch64' : 'x86_64'
    const cliLinuxMatch = candidates.find(a => a.name.includes('-cli-') && a.name.includes(`linux-${linuxArch}`))
      ?? candidates.find(a => a.name.includes('-cli-') && a.name.includes('linux-x86_64'))
    if (cliLinuxMatch) return cliLinuxMatch
    if (webZip) return webZip
    return candidates.find(a => a.name.includes(`linux-${linuxArch}`)) ?? candidates[0]
  }

  return webZip ?? candidates[0]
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

class NonRetryableDownloadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'NonRetryableDownloadError'
  }
}

interface DownloadMetaRecord {
  readonly version: string
  readonly assetName: string
  readonly url: string
  readonly totalBytes: number
}

function parseContentRangeHeader(header: string | null): { readonly start: number; readonly end: number; readonly total: number } | null {
  if (!header) return null
  const totalMatch = /^bytes\s+\*\/(\d+)$/i.exec(header.trim())
  if (totalMatch?.[1] !== undefined) {
    return { start: -1, end: -1, total: Number(totalMatch[1]) }
  }
  const rangeMatch = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec(header.trim())
  if (!rangeMatch?.[1] || !rangeMatch[2]) return null
  return {
    start: Number(rangeMatch[1]),
    end: Number(rangeMatch[2]),
    total: rangeMatch[3] && rangeMatch[3] !== '*' ? Number(rangeMatch[3]) : 0,
  }
}

async function readExistingDownloadMeta(metaFile: string): Promise<DownloadMetaRecord | null> {
  try {
    const raw = await fs.promises.readFile(metaFile, 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const rec = parsed as Record<string, unknown>
    if (
      typeof rec.version === 'string'
      && typeof rec.assetName === 'string'
      && typeof rec.url === 'string'
      && typeof rec.totalBytes === 'number'
    ) {
      return {
        version: rec.version,
        assetName: rec.assetName,
        url: rec.url,
        totalBytes: rec.totalBytes,
      }
    }
    return null
  } catch {
    return null
  }
}

async function waitRetryDelay(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) throw new RemoteError('gateway/cancelled', 'Download cancelled', {})
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(new RemoteError('gateway/cancelled', 'Download cancelled', {}))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

async function downloadVerifiedArchive({
  app,
  version,
  assetName,
  url,
  destFile,
  metaFile,
  signal,
  onProgress,
}: {
  readonly app: CommunityAppSpec
  readonly version: string
  readonly assetName: string
  readonly url: string
  readonly destFile: string
  readonly metaFile: string
  readonly signal: AbortSignal
  readonly onProgress: (percent: number) => void
}): Promise<void> {
  if (!isAllowedGithubDownloadUrl(app, url)) {
    throw new RemoteError('gateway/internal', 'Rejected untrusted download URL', {})
  }

  const deadline = Date.now() + RUNTIME_DOWNLOAD_TIMEOUT_MS
  const existingMeta = await readExistingDownloadMeta(metaFile)
  if (
    existingMeta === null
    || existingMeta.version !== version
    || existingMeta.assetName !== assetName
    || existingMeta.url !== url
  ) {
    await fs.promises.rm(destFile, { force: true }).catch(() => undefined)
    await fs.promises.writeFile(metaFile, JSON.stringify({ version, assetName, url, totalBytes: 0 }), 'utf8')
  }

  let lastReportedPercent = 5
  let lastErrorMessage = 'network timeout'

  for (let attempt = 1; attempt <= MAX_DOWNLOAD_ATTEMPTS; attempt += 1) {
    if (signal.aborted) {
      throw new RemoteError('gateway/cancelled', 'Download cancelled', {})
    }

    let resumeOffset = 0
    try {
      const stat = await fs.promises.stat(destFile)
      resumeOffset = stat.size
    } catch {
      resumeOffset = 0
    }

    const currentMeta = await readExistingDownloadMeta(metaFile)
    const knownTotal = currentMeta?.totalBytes ?? 0
    if (knownTotal > 0 && resumeOffset === knownTotal) {
      onProgress(90)
      return
    }
    if (knownTotal > 0 && resumeOffset > knownTotal) {
      await fs.promises.rm(destFile, { force: true }).catch(() => undefined)
      resumeOffset = 0
    }
    if (resumeOffset > 0 && knownTotal > 0) {
      const pct = Math.min(90, Math.round((resumeOffset / knownTotal) * 85) + 5)
      if (pct > lastReportedPercent) {
        lastReportedPercent = pct
        onProgress(pct)
      }
    }

    const controller = new AbortController()
    let stallTimer: ReturnType<typeof setTimeout> | undefined
    const resetStallTimer = (): void => {
      if (stallTimer !== undefined) clearTimeout(stallTimer)
      const remainingTotalMs = Math.max(1_000, deadline - Date.now())
      const nextMs = Math.min(DOWNLOAD_STALL_TIMEOUT_MS, remainingTotalMs)
      stallTimer = setTimeout(() => { controller.abort(new Error('Download stalled due to inactivity')) }, nextMs)
    }
    const abortState: { lifetime: boolean } = { lifetime: false }
    const onAbort = (): void => {
      abortState.lifetime = true
      controller.abort(signal.reason)
    }
    signal.addEventListener('abort', onAbort, { once: true })
    resetStallTimer()

    try {
      const response = await globalThis.fetch(url, {
        headers: {
          'User-Agent': 'Aethroxis-Plugin-Manager',
          ...(resumeOffset > 0 ? { Range: `bytes=${String(resumeOffset)}-` } : {}),
        },
        signal: controller.signal,
      })
      resetStallTimer()

      if (resumeOffset > 0 && response.status === 416) {
        const rangeInfo = parseContentRangeHeader(response.headers.get('content-range'))
        if (rangeInfo !== null && rangeInfo.total > 0 && resumeOffset === rangeInfo.total) {
          onProgress(90)
          return
        }
        await fs.promises.rm(destFile, { force: true }).catch(() => undefined)
        continue
      }

      if (!response.ok) {
        if (response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429) {
          throw new NonRetryableDownloadError(`Download failed with HTTP ${response.status}`)
        }
        throw new Error(`Download failed with HTTP ${response.status}`)
      }

      let writeOffset = 0
      let totalBytes = 0
      if (resumeOffset > 0 && response.status === 206) {
        const rangeInfo = parseContentRangeHeader(response.headers.get('content-range'))
        if (rangeInfo !== null && rangeInfo.start === resumeOffset) {
          writeOffset = resumeOffset
          if (rangeInfo.total > 0) {
            totalBytes = rangeInfo.total
          } else {
            const partLen = Number(response.headers.get('content-length') ?? '0')
            totalBytes = partLen > 0 ? resumeOffset + partLen : 0
          }
        }
      } else {
        const contentLengthHeader = response.headers.get('content-length')
        totalBytes = contentLengthHeader !== null ? Number(contentLengthHeader) : 0
      }

      if (totalBytes > 0 && totalBytes !== knownTotal) {
        await fs.promises.writeFile(metaFile, JSON.stringify({ version, assetName, url, totalBytes }), 'utf8')
      }

      const reader = response.body?.getReader()
      if (!reader) {
        const buf = Buffer.from(await response.arrayBuffer())
        if (writeOffset > 0) {
          const handle = await fs.promises.open(destFile, 'r+')
          try {
            await handle.write(buf, 0, buf.byteLength, writeOffset)
          } finally {
            await handle.close()
          }
        } else {
          await fs.promises.writeFile(destFile, buf)
        }
        onProgress(90)
        return
      }

      const handle = await fs.promises.open(destFile, writeOffset > 0 ? 'r+' : 'w')
      let currentOffset = writeOffset
      try {
        while (true) {
          resetStallTimer()
          const chunk = await new Promise<ReadableStreamReadResult<Uint8Array>>((resolve, reject) => {
            if (controller.signal.aborted) {
              reject(controller.signal.reason instanceof Error ? controller.signal.reason : new Error('Download aborted'))
              return
            }
            const onChunkAbort = (): void => {
              reject(controller.signal.reason instanceof Error ? controller.signal.reason : new Error('Download stalled'))
            }
            controller.signal.addEventListener('abort', onChunkAbort, { once: true })
            void reader.read().then(
              (result) => {
                controller.signal.removeEventListener('abort', onChunkAbort)
                resolve(result)
              },
              (readErr: unknown) => {
                controller.signal.removeEventListener('abort', onChunkAbort)
                reject(readErr instanceof Error ? readErr : new Error(String(readErr)))
              },
            )
          })
          if (chunk.done) break
          resetStallTimer()
          await handle.write(chunk.value, 0, chunk.value.byteLength, currentOffset)
          currentOffset += chunk.value.byteLength
          const effectiveTotal = totalBytes > 0 ? totalBytes : knownTotal
          if (effectiveTotal > 0) {
            const pct = Math.min(90, Math.round((currentOffset / effectiveTotal) * 85) + 5)
            if (pct > lastReportedPercent) {
              lastReportedPercent = pct
              onProgress(pct)
            }
          }
        }
      } finally {
        await handle.close()
      }

      const expectedTotal = totalBytes > 0 ? totalBytes : knownTotal
      if (expectedTotal > 0 && currentOffset < expectedTotal) {
        throw new Error(`Incomplete download (${String(currentOffset)} of ${String(expectedTotal)} bytes)`)
      }
      onProgress(90)
      return
    } catch (error: unknown) {
      if (abortState.lifetime) {
        throw new RemoteError('gateway/cancelled', 'Download cancelled', {})
      }
      if (error instanceof NonRetryableDownloadError) {
        throw new RemoteError('gateway/internal', error.message, {})
      }
      lastErrorMessage = error instanceof Error ? error.message : typeof error === 'string' ? error : 'network error'
      if (attempt < MAX_DOWNLOAD_ATTEMPTS && Date.now() < deadline) {
        await waitRetryDelay(Math.min(10_000, attempt * 1_500), signal)
        continue
      }
    } finally {
      if (stallTimer !== undefined) clearTimeout(stallTimer)
      signal.removeEventListener('abort', onAbort)
    }
  }

  throw new RemoteError('gateway/internal', `Download interrupted for ${assetName}: ${lastErrorMessage}`, {})
}

async function sha256File(filePath: string): Promise<string> {
  const data = await fs.promises.readFile(filePath)
  return createHash('sha256').update(data).digest('hex')
}

async function extractZipArchive(zipPath: string, destDir: string): Promise<void> {
  try {
    await execFileAsync('tar', ['-xf', zipPath, '-C', destDir], { timeout: EXTRACTION_TIMEOUT_MS })
  } catch (tarError: unknown) {
    if (process.platform === 'win32') {
      const archivePath = zipPath.toLowerCase().endsWith('.zip') ? zipPath : `${zipPath}.zip`
      if (archivePath !== zipPath) {
        await fs.promises.copyFile(zipPath, archivePath)
      }
      try {
        const escapedZip = archivePath.replaceAll("'", "''")
        const escapedDest = destDir.replaceAll("'", "''")
        await execFileAsync(
          'powershell.exe',
          ['-NoProfile', '-NonInteractive', '-Command', `Expand-Archive -LiteralPath '${escapedZip}' -DestinationPath '${escapedDest}' -Force`],
          { timeout: EXTRACTION_TIMEOUT_MS },
        )
        return
      } finally {
        if (archivePath !== zipPath) {
          await fs.promises.rm(archivePath, { force: true }).catch(() => undefined)
        }
      }
    }
    await execFileAsync('unzip', ['-o', '-q', zipPath, '-d', destDir], { timeout: EXTRACTION_TIMEOUT_MS })
    void tarError
  }
}

function findExactBinaryInTree(rootDir: string, cliFileName: string, accessMode: number, depth = 0): string | null {
  if (depth > 3) return null
  const direct = path.join(rootDir, cliFileName)
  try {
    fs.accessSync(direct, accessMode)
    return direct
  } catch {
    // Check immediate version or portable subdirectories next.
  }
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(rootDir, { withFileTypes: true })
  } catch {
    return null
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const found = findExactBinaryInTree(path.join(rootDir, entry.name), cliFileName, accessMode, depth + 1)
    if (found !== null) return found
  }
  return null
}

function resolveAllowlistedCommunityBinary(app: CommunityAppSpec): string | null {
  const exts = process.platform === 'win32' ? ['.exe', ''] : ['']
  const accessMode = process.platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK

  // First check managed extracted runtimes strictly for the headless `-cli` binary (never GUI .exe).
  if (CLI_BASENAME_PATTERN.test(app.cliCommand)) {
    const runtimeRoot = communityRuntimeBaseDir(app.id)
    const manifest = readManagedRuntimeManifest(app.id)
    const managedRoots = manifest ? [manifest.runtimeDir, runtimeRoot] : [runtimeRoot]
    for (const dir of managedRoots) {
      for (const ext of exts) {
        const hit = findExactBinaryInTree(dir, `${app.cliCommand}${ext}`, accessMode)
        if (hit !== null) return hit
      }
    }
  }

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
