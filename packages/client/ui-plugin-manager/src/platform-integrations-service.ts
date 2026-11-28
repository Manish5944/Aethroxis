/**
 * Host service backing platform integrations: durable state persistence, real Agent Skills
 * registration on ctx.skills, live authenticated platform API execution tools on ctx.tools,
 * and live MCP server supervision via @deepseek-ai/dsh-mcp-client.
 */

import type { Context, Fiber } from '@deepseek-ai/cordis'
import * as mcpClient from '@deepseek-ai/dsh-mcp-client'
import type { Config as McpClientConfig } from '@deepseek-ai/dsh-mcp-client'
import type { Domain } from '@deepseek-ai/dsh-storage-domain'
import { defineDomain, domainTable, type KvTable } from '@deepseek-ai/dsh-storage-domain'
import type {} from '@deepseek-ai/dsh-skill'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { z } from 'zod'
import { PLATFORMS_CATALOG, type PlatformCatalogItem } from './client/platforms-catalog.ts'
import { resolvePlatformSystemSpec, type PlatformSystemSpec } from './shared/platform-system-specs.ts'
import type {
  CustomMcpServerConfig,
  McpLiveStatus,
  PlatformConnectionTestResult,
  PlatformIntegrationsSnapshot,
  RedactedCustomMcpState,
  RedactedPlatformState,
  StoredPlatformCredential,
  SyncPlatformStateInput,
} from './shared/platform-integrations-types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Host service managing platform credentials, live skills, MCP bridges, and API execution. */
    platformIntegrations: PlatformIntegrationsService
  }
}

const REQUEST_TIMEOUT_MS = 30_000
const MAX_RESPONSE_BYTES = 131_072
const SERVER_NAME_PATTERN = /^[A-Za-z0-9_-]{1,32}$/

const credentialSchema = z.object({
  apiKey: z.string(),
  secondaryKey: z.string().optional(),
  fields: z.record(z.string(), z.string()),
  connectedAt: z.number(),
}).strict()

const storedPlatformSchema = z.object({
  platformId: z.string().min(1),
  installed: z.boolean(),
  enabled: z.boolean(),
  mcpEnabled: z.boolean().default(false),
  credential: credentialSchema.optional(),
}).strict()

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
  mcpEnabled: z.boolean().optional(),
  credential: z.object({
    apiKey: z.string().optional(),
    secondaryKey: z.string().optional(),
    fields: z.record(z.string(), z.string()),
  }).optional(),
}).strict()

const idInputSchema = z.object({ id: z.string().min(1) }).strict()
const toggleInputSchema = z.object({ id: z.string().min(1), enabled: z.boolean() }).strict()

type StoredPlatformRecord = z.infer<typeof storedPlatformSchema>

/** Durable storage domain specification for platform integrations. */
export const platformIntegrationsDomainSpec = defineDomain({
  name: 'platform_integrations',
  version: 1,
  tables: {
    platforms: domainTable<string, StoredPlatformRecord>(storedPlatformSchema),
    mcps: domainTable<string, CustomMcpServerConfig>(customMcpSchema),
  },
})

const CATALOG_BY_ID = new Map<string, PlatformCatalogItem>(PLATFORMS_CATALOG.map(item => [item.id, item]))

function parseWire<T>(method: string, schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw)
  if (!parsed.success) {
    throw new RemoteError('gateway/bad-request', `invalid payload for ${method}`, { issues: parsed.error.issues })
  }
  return parsed.data
}

function resolveCredentialSummary(credential: SyncPlatformStateInput['credential']): StoredPlatformCredential | undefined {
  if (credential === undefined) return undefined
  const fields = { ...credential.fields }
  const primary =
    credential.apiKey ||
    fields.apiKey ||
    fields.token ||
    fields.apiToken ||
    fields.password ||
    fields.authToken ||
    fields.secretKey ||
    fields.accessToken ||
    Object.values(fields)[0] ||
    ''
  const secondary =
    credential.secondaryKey ||
    fields.projectUrl ||
    fields.enterpriseUrl ||
    fields.instanceUrl ||
    fields.baseUrl ||
    fields.host ||
    fields.domain ||
    undefined
  if (primary === '' && Object.keys(fields).length === 0) return undefined
  return {
    apiKey: primary,
    ...(secondary !== undefined && secondary !== '' ? { secondaryKey: secondary } : {}),
    fields,
    connectedAt: Date.now(),
  }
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
 * Resolve the safe base origin for a configured platform and validate a request path or URL against it.
 * @param spec - resolved platform system specification.
 * @param credential - stored platform credential supplying optional secondary enterprise/project URLs.
 * @param pathOrUrl - relative endpoint path or full URL matching the platform origin.
 * @param query - optional query-string parameters merged onto the resolved URL.
 * @returns normalized request URL validated against the configured platform origin.
 */
export function resolvePlatformTargetUrl(
  spec: PlatformSystemSpec,
  credential: StoredPlatformCredential | undefined,
  pathOrUrl: string,
  query?: Record<string, string>,
): URL {
  let baseOrigin = spec.api.baseUrl
  const secondaryField = spec.api.secondaryBaseUrlField
  const secondaryRaw =
    (secondaryField ? credential?.fields[secondaryField] : undefined) || credential?.secondaryKey
  if (secondaryRaw && /^https?:\/\//i.test(secondaryRaw.trim())) {
    try {
      const candidate = new URL(secondaryRaw.trim())
      if (candidate.protocol === 'https:' || candidate.protocol === 'http:') {
        baseOrigin = candidate.origin + (candidate.pathname !== '/' ? candidate.pathname.replace(/\/+$/, '') : '')
      }
    } catch { /* fall back to canonical spec base URL */ }
  }

  let target: URL
  if (/^https?:\/\//i.test(pathOrUrl)) {
    target = new URL(pathOrUrl)
    const allowedPrimary = new URL(spec.api.baseUrl).origin
    const allowedSecondary = new URL(baseOrigin).origin
    if (target.origin !== allowedPrimary && target.origin !== allowedSecondary) {
      throw new Error(`Refusing cross-origin platform request to ${target.origin}; expected ${allowedSecondary}`)
    }
  } else {
    const cleanBase = baseOrigin.endsWith('/') ? baseOrigin : `${baseOrigin}/`
    const rel = pathOrUrl.startsWith('/') ? pathOrUrl.slice(1) : pathOrUrl
    target = new URL(rel, cleanBase)
  }

  if (query) {
    for (const [k, v] of Object.entries(query)) {
      target.searchParams.set(k, v)
    }
  }
  return target
}

function buildAuthHeaders(
  spec: PlatformSystemSpec,
  credential: StoredPlatformCredential | undefined,
  extra?: Record<string, string>,
): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': 'Aethroxis-Agent/1.0',
    ...(spec.api.extraHeaders ?? {}),
    ...(extra ?? {}),
  }
  if (!credential) return headers

  const secret = credential.apiKey
  switch (spec.api.authType) {
    case 'bearer':
      if (secret) headers['Authorization'] = `Bearer ${secret}`
      break
    case 'apikey-header':
      if (secret) headers[spec.api.authHeaderName ?? 'Authorization'] = secret
      break
    case 'x-api-key':
      if (secret) headers[spec.api.authHeaderName ?? 'x-api-key'] = secret
      break
    case 'private-token':
      if (secret) headers[spec.api.authHeaderName ?? 'PRIVATE-TOKEN'] = secret
      break
    case 'basic': {
      const username = credential.fields.username || credential.fields.email || secret
      const password = credential.fields.password || credential.fields.appPassword || credential.fields.apiToken || secret
      const encoded = Buffer.from(`${username}:${password}`, 'utf8').toString('base64')
      headers['Authorization'] = `Basic ${encoded}`
      break
    }
    case 'query-param':
    case 'none':
      break
  }

  // Supabase PostgREST also expects apikey header when invoking projectUrl REST/RPC endpoints.
  if (credential.fields.anonKey) {
    headers['apikey'] = credential.fields.anonKey
  }
  return headers
}

/**
 * Host Remote & runtime supervisor managing durable platform credentials, live Agent Skills,
 * real MCP connections, and authenticated external API tool execution.
 */
export class PlatformIntegrationsService extends TypertRemoteService {
  private readonly records = new Map<string, StoredPlatformRecord>()
  private readonly customMcps = new Map<string, CustomMcpServerConfig>()
  private platformsTable: KvTable<string, StoredPlatformRecord> | undefined
  private mcpsTable: KvTable<string, CustomMcpServerConfig> | undefined
  private readonly loadReady: Promise<void>
  private toolsScope: Context | undefined
  private skillsScope: Context | undefined
  private readonly skillDisposers: (() => void)[] = []
  private readonly mcpForks = new Map<string, { serverName: string; configHash: string; fork: Fiber; status: McpLiveStatus }>()
  private readonly lifetime = new AbortController()

  /** @param ctx - Host Cordis context supplying optional storageDomain, tools, and skills services. */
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
            this.records.set(k, v)
          }
          for (const [k, v] of mcpsTable.entries()) {
            this.customMcps.set(k, v)
          }
          this.syncSkills()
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

    ctx.inject(['skills'], (scope) => {
      this.skillsScope = scope
      this.syncSkills()
      return () => {
        this.clearSkills()
        this.skillsScope = undefined
      }
    })

    ctx.inject(['tools'], (scope) => {
      this.toolsScope = scope
      this.registerPlatformTools(scope)
      this.syncMcpConnections()
      return () => {
        void this.clearMcpConnections()
        this.toolsScope = undefined
      }
    })

    ctx.effect(() => async () => {
      this.lifetime.abort()
      this.clearSkills()
      await this.clearMcpConnections()
    }, 'platformIntegrations: lifetime')
  }

  /**
   * Read the complete redacted integration state and live MCP telemetry.
   * @returns Installed platforms, enabled state, non-secret fields, custom MCPs, and tool telemetry.
   */
  @Remote
  async getState(): Promise<PlatformIntegrationsSnapshot> {
    await this.loadReady
    return this.buildSnapshot()
  }

  /**
   * Persist installation, toggle state, MCP enablement, or credentials for one platform,
   * and immediately synchronize Agent Skills, API tools, and live MCP connectors.
   * @param raw - Platform state update payload.
   * @returns Updated redacted integration snapshot.
   */
  @Remote
  async syncPlatformState(raw: SyncPlatformStateInput): Promise<PlatformIntegrationsSnapshot> {
    await this.loadReady
    const input = parseWire('platformIntegrations.syncPlatformState', syncInputSchema, raw)
    const prev = this.records.get(input.platformId)
    const nextCred = resolveCredentialSummary(input.credential) ?? prev?.credential

    const next: StoredPlatformRecord = {
      platformId: input.platformId,
      installed: input.installed,
      enabled: input.enabled,
      mcpEnabled: input.mcpEnabled ?? prev?.mcpEnabled ?? false,
      ...(nextCred !== undefined ? { credential: nextCred } : {}),
    }

    if (!next.installed && next.credential === undefined) {
      this.records.delete(input.platformId)
      await this.platformsTable?.delete(input.platformId)
    } else {
      this.records.set(input.platformId, next)
      await this.platformsTable?.put(input.platformId, next)
    }

    this.syncSkills()
    this.syncMcpConnections()
    return this.buildSnapshot()
  }

  /**
   * Remove a platform integration and erase its stored credentials from the Host.
   * @param platformId - Catalog platform identifier.
   * @returns Updated redacted integration snapshot.
   */
  @Remote
  async removePlatform(platformId: string): Promise<PlatformIntegrationsSnapshot> {
    await this.loadReady
    const { id } = parseWire('platformIntegrations.removePlatform', idInputSchema, { id: platformId })
    this.records.delete(id)
    await this.platformsTable?.delete(id)
    this.syncSkills()
    this.syncMcpConnections()
    return this.buildSnapshot()
  }

  /**
   * Persist and immediately start or update a user-configured custom MCP server.
   * @param raw - Custom MCP server specification (stdio or streamable-http).
   * @returns Updated redacted integration snapshot.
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
   * @returns Updated redacted integration snapshot.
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
   * @returns Updated redacted integration snapshot.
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

  /**
   * Execute a live credential/API connectivity test from the Host for one connected platform.
   * @param platformId - Catalog platform identifier.
   * @returns Verification status, HTTP code, and discovered MCP tools when connected.
   */
  @Remote
  async testPlatformConnection(platformId: string): Promise<PlatformConnectionTestResult> {
    await this.loadReady
    const { id } = parseWire('platformIntegrations.testPlatformConnection', idInputSchema, { id: platformId })
    const item = CATALOG_BY_ID.get(id)
    if (!item) {
      return { ok: false, summary: `Unknown platform id "${id}".` }
    }
    const spec = resolvePlatformSystemSpec(item)
    const record = this.records.get(id)
    const mcpKey = `platform:${id}`
    const mcpTools = this.mcpForks.get(mcpKey) ? this.listServerTools(`platform_${id}`) : []

    if (!spec.api.testPath) {
      return {
        ok: record?.credential !== undefined || mcpTools.length > 0,
        endpoint: spec.api.baseUrl,
        mcpTools,
        summary: record?.credential !== undefined
          ? `Credentials stored securely on Host (${spec.api.baseUrl}); ${mcpTools.length} live MCP tool(s) active.`
          : 'No credentials configured yet for this platform.',
      }
    }

    try {
      const targetUrl = resolvePlatformTargetUrl(spec, record?.credential, spec.api.testPath)
      const headers = buildAuthHeaders(spec, record?.credential, { 'Content-Type': 'application/json' })
      const method = spec.api.testMethod ?? 'GET'
      const response = await fetch(targetUrl, {
        method,
        headers,
        ...(method === 'POST' && spec.api.testBody !== undefined ? { body: JSON.stringify(spec.api.testBody) } : {}),
        signal: AbortSignal.any([this.lifetime.signal, AbortSignal.timeout(15_000)]),
      })
      if (response.ok) {
        return {
          ok: true,
          statusCode: response.status,
          endpoint: targetUrl.origin + targetUrl.pathname,
          mcpTools,
          summary: `Verified HTTP ${response.status} from ${targetUrl.host}${mcpTools.length > 0 ? ` · ${mcpTools.length} MCP tool(s) loaded` : ''}.`,
        }
      }
      const errText = (await response.text()).slice(0, 200)
      return {
        ok: false,
        statusCode: response.status,
        endpoint: targetUrl.origin + targetUrl.pathname,
        mcpTools,
        summary: `Remote API returned HTTP ${response.status}: ${errText || response.statusText}`,
      }
    } catch (error) {
      return {
        ok: false,
        mcpTools,
        summary: `Connection probe failed: ${error instanceof Error ? error.message : String(error)}`,
      }
    }
  }

  private buildSnapshot(): PlatformIntegrationsSnapshot {
    const platforms: RedactedPlatformState[] = []
    for (const record of this.records.values()) {
      const item = CATALOG_BY_ID.get(record.platformId)
      const spec = item ? resolvePlatformSystemSpec(item) : undefined
      const serverName = `platform_${record.platformId.replace(/[^A-Za-z0-9_-]/g, '_')}`
      const mcpEntry = this.mcpForks.get(`platform:${record.platformId}`)
      const liveTools = mcpEntry ? this.listServerTools(serverName) : []
      platforms.push({
        platformId: record.platformId,
        installed: record.installed,
        enabled: record.enabled,
        mcpEnabled: record.mcpEnabled,
        hasCredential: record.credential !== undefined && record.credential.apiKey !== '',
        configuredFields: record.credential ? Object.keys(record.credential.fields) : [],
        ...(record.credential?.secondaryKey ? { secondaryBaseUrl: record.credential.secondaryKey } : {}),
        ...(record.credential?.connectedAt ? { connectedAt: record.credential.connectedAt } : {}),
        registeredSkills: record.installed && record.enabled && spec ? spec.skills.map(s => s.slug) : [],
        ...(mcpEntry ? {
          mcpStatus: {
            ...mcpEntry.status,
            phase: liveTools.length > 0 ? 'connected' : mcpEntry.status.phase,
            toolCount: liveTools.length,
            toolNames: liveTools,
          },
        } : {}),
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
    return this.toolsScope.tools.schemas()
      .map(s => s.name)
      .filter(name => name.startsWith(prefix))
  }

  private clearSkills(): void {
    while (this.skillDisposers.length > 0) {
      const dispose = this.skillDisposers.pop()
      try {
        dispose?.()
      } catch { /* dispose best effort */ }
    }
  }

  private syncSkills(): void {
    this.clearSkills()
    if (!this.skillsScope) return
    const seen = new Set<string>()
    for (const record of this.records.values()) {
      if (!record.installed || !record.enabled) continue
      const item = CATALOG_BY_ID.get(record.platformId)
      if (!item) continue
      const spec = resolvePlatformSystemSpec(item)
      for (const skill of spec.skills) {
        if (seen.has(skill.slug)) continue
        seen.add(skill.slug)
        try {
          const dispose = this.skillsScope.skills.register({
            name: skill.slug,
            description: skill.summary,
            whenToUse: skill.triggers,
            source: 'runtime',
            content: skill.instructions,
          })
          this.skillDisposers.push(dispose)
        } catch {
          // Duplicate or reserved skill name owned by a higher-precedence provider
        }
      }
    }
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

    for (const record of this.records.values()) {
      if (!record.installed || !record.enabled || !record.mcpEnabled) continue
      const item = CATALOG_BY_ID.get(record.platformId)
      if (!item) continue
      const spec = resolvePlatformSystemSpec(item)
      const preset = spec.apps.find(a => a.mcp !== undefined)?.mcp
      if (!preset) continue
      const token = record.credential?.apiKey ?? ''
      if (preset.transport === 'streamable-http' && preset.url) {
        const headers: Record<string, string> = {}
        if (preset.authHeaderTemplate && token !== '') {
          headers['Authorization'] = preset.authHeaderTemplate.replace('{{token}}', token)
        }
        desired.set(`platform:${record.platformId}`, {
          transport: 'streamable-http',
          serverName: preset.serverName,
          url: preset.url,
          headers,
          toolCallTimeoutMs: 60_000,
          failOnStartupError: false,
          maxInstructionBytes: 32_768,
        })
      } else if (preset.transport === 'stdio' && preset.command) {
        const env: Record<string, string> = {}
        if (preset.authEnvVar && token !== '') {
          env[preset.authEnvVar] = token
        }
        desired.set(`platform:${record.platformId}`, {
          transport: 'stdio',
          serverName: preset.serverName,
          command: preset.command,
          args: [...(preset.args ?? [])],
          env,
          cwd: process.cwd(),
          toolCallTimeoutMs: 60_000,
          failOnStartupError: false,
          maxInstructionBytes: 32_768,
        })
      }
    }

    // Dispose removed or changed MCP connections
    for (const [key, current] of this.mcpForks.entries()) {
      const nextCfg = desired.get(key)
      const nextHash = nextCfg ? JSON.stringify(nextCfg) : ''
      if (nextCfg === undefined || current.configHash !== nextHash) {
        this.mcpForks.delete(key)
        void current.fork.dispose()
      }
    }

    // Start new or updated MCP connections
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

  private registerPlatformTools(scope: Context): void {
    scope.tools.register(defineTool({
      name: 'platform_list_connected',
      description: 'List third-party platforms connected & enabled in Aethroxis Plugins (e.g. GitHub, Supabase, Figma, Linear, Notion, Vercel, Stripe, Sentry), including their API base URLs, active Agent Skills, and any live MCP server tool names. Use this first when asked to interact with an external platform.',
      parameters: {
        search: { type: 'string', description: 'Optional filter by platform id, name, or category.' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      execute: async (args, exec) => {
        exec.signal.throwIfAborted()
        await this.loadReady
        const q = args.search?.trim().toLowerCase() ?? ''
        const connected: Record<string, unknown>[] = []
        for (const record of this.records.values()) {
          if (!record.installed || !record.enabled) continue
          const item = CATALOG_BY_ID.get(record.platformId)
          if (!item) continue
          if (q && !item.id.includes(q) && !item.name.toLowerCase().includes(q) && !item.category.toLowerCase().includes(q)) {
            continue
          }
          const spec = resolvePlatformSystemSpec(item)
          const mcpTools = this.listServerTools(`platform_${record.platformId}`)
          connected.push({
            id: item.id,
            name: item.name,
            category: item.category,
            apiBaseUrl: record.credential?.secondaryKey || spec.api.baseUrl,
            hasCredentials: record.credential !== undefined && record.credential.apiKey !== '',
            configuredFields: record.credential ? Object.keys(record.credential.fields) : [],
            skills: spec.skills.map(s => s.slug),
            mcpTools,
          })
        }
        return JSON.stringify({
          connectedCount: connected.length,
          connected,
          customMcps: [...this.customMcps.values()]
            .filter(m => m.enabled)
            .map(m => ({ serverName: m.serverName, transport: m.transport, tools: this.listServerTools(m.serverName) })),
        }, null, 2)
      },
    }))

    scope.tools.register(defineTool({
      name: 'platform_api_call',
      description: 'Execute an authenticated HTTP REST/GraphQL/PostgREST call against a platform installed & enabled in Aethroxis Plugins (e.g. GitHub, Supabase, Figma, Linear, Notion, Vercel, Stripe, Slack, OpenAI, Anthropic, Cloudflare, Sentry, HubSpot, etc.). The Host injects saved credentials automatically; never pass or ask for raw API keys.',
      parameters: {
        platformId: { type: 'string', required: true, description: 'Catalog platform ID (e.g. "github", "supabase", "figma", "linear", "notion", "vercel", "stripe", "sentry").' },
        method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], description: 'HTTP method (defaults to GET).' },
        path: { type: 'string', required: true, description: 'Relative API path (e.g. "/user", "/v1/projects", "/graphql") or exact URL on the configured platform origin.' },
        query: { type: 'object', additionalProperties: true, description: 'Optional query-string key/value pairs.' },
        headers: { type: 'object', additionalProperties: true, description: 'Optional extra non-secret HTTP request headers.' },
        body: { type: 'string', description: 'Optional request body (typically serialized JSON string for POST/PUT/PATCH).' },
      },
      output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }],
      },
      execute: async (args, exec) => {
        exec.signal.throwIfAborted()
        await this.loadReady
        const item = CATALOG_BY_ID.get(args.platformId)
        if (!item) {
          throw new Error(`Unknown platformId "${args.platformId}". Call platform_list_connected to inspect available platforms.`)
        }
        const record = this.records.get(args.platformId)
        if (!record || !record.installed || !record.enabled) {
          throw new Error(`Platform "${item.name}" (${args.platformId}) is not installed and enabled in Plugins. Ask the user to enable and configure it under Plugins > ${item.name}.`)
        }
        const spec = resolvePlatformSystemSpec(item)
        const queryMap: Record<string, string> = {}
        if (args.query && typeof args.query === 'object') {
          for (const [k, v] of Object.entries(args.query)) {
            if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
              queryMap[k] = String(v)
            }
          }
        }
        const headerMap: Record<string, string> = {}
        if (args.headers && typeof args.headers === 'object') {
          for (const [k, v] of Object.entries(args.headers)) {
            if (typeof v === 'string') headerMap[k] = v
          }
        }

        const targetUrl = resolvePlatformTargetUrl(spec, record.credential, args.path, queryMap)
        const headers = buildAuthHeaders(spec, record.credential, headerMap)
        const method = args.method ?? 'GET'
        if (args.body !== undefined && !Object.keys(headers).some(k => k.toLowerCase() === 'content-type')) {
          headers['Content-Type'] = 'application/json'
        }

        const response = await fetch(targetUrl, {
          method,
          headers,
          ...(args.body !== undefined && method !== 'GET' ? { body: args.body } : {}),
          signal: AbortSignal.any([this.lifetime.signal, exec.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
        })
        const rawText = await response.text()
        const truncated = rawText.length > MAX_RESPONSE_BYTES
        const bodyText = truncated ? `${rawText.slice(0, MAX_RESPONSE_BYTES)}\n...[truncated]` : rawText
        return JSON.stringify({
          platform: item.id,
          ok: response.ok,
          status: response.status,
          statusText: response.statusText,
          url: targetUrl.origin + targetUrl.pathname,
          body: bodyText,
        })
      },
    }))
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
