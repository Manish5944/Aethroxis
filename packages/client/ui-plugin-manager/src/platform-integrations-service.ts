/**
 * Host service backing catalog platform installed/enabled state persistence
 * and live user-configured custom MCP server supervision via @aethroxis/mcp-client.
 */

import type { Context, Fiber } from '@aethroxis/cordis'
import * as mcpClient from '@aethroxis/mcp-client'
import type { Config as McpClientConfig } from '@aethroxis/mcp-client'
import type { Domain } from '@aethroxis/storage-domain'
import { defineDomain, domainTable, type KvTable } from '@aethroxis/storage-domain'
import { Remote, RemoteError, TypertRemoteService } from '@aethroxis/typert-protocol'
import { z } from 'zod'
import type {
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
    } else {
      this.records.set(input.platformId, next)
      await this.platformsTable?.put(input.platformId, next)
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

    return { platforms, customMcps }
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
    const entries = [...this.mcpForks.values()]
    this.mcpForks.clear()
    await Promise.allSettled(entries.map(async (entry) => {
      await entry.fork.dispose()
    }))
  }

  private syncMcpConnections(): void {
    if (!this.toolsScope) return
    const desired = new Map<string, McpClientConfig>()

    for (const server of this.customMcps.values()) {
      if (!server.enabled) continue
      desired.set(`custom:${server.id}`, toCustomMcpConfig(server))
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
