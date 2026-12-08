/**
 * Wire contracts and shared MCP status types for Host-backed platform state and custom MCP servers.
 */

/** Static descriptor for a catalog platform or Community MCP app card. */
export interface PlatformCatalogItem {
  readonly id: string
  readonly name: string
  readonly category: string
  readonly url: string
  readonly description: string
  readonly iconUri: string
}

/** User-configured custom MCP server transport configuration. */
export interface CustomMcpServerConfig {
  readonly id: string
  readonly serverName: string
  readonly transport: 'stdio' | 'streamable-http'
  readonly command?: string | undefined
  readonly args?: readonly string[] | undefined
  readonly env?: Readonly<Record<string, string>> | undefined
  readonly cwd?: string | undefined
  readonly url?: string | undefined
  readonly headers?: Readonly<Record<string, string>> | undefined
  readonly toolCallTimeoutMs?: number | undefined
  readonly failOnStartupError?: boolean | undefined
  readonly maxInstructionBytes?: number | undefined
  readonly reconnect?: {
    readonly enabled?: boolean | undefined
    readonly initialDelayMs?: number | undefined
    readonly maxDelayMs?: number | undefined
    readonly maxAttempts?: number | undefined
  } | undefined
  readonly enabled: boolean
  readonly createdAt: number
}

/** Live runtime connection telemetry for one custom MCP server. */
export interface McpLiveStatus {
  readonly serverName: string
  readonly phase: 'idle' | 'connecting' | 'connected' | 'error'
  readonly toolCount: number
  readonly toolNames: readonly string[]
  readonly error?: string | undefined
}

/** Persisted platform toggle snapshot returned by the Host. */
export interface RedactedPlatformState {
  readonly platformId: string
  readonly installed: boolean
  readonly enabled: boolean
}

/** Redacted custom MCP view (secret header/env values replaced by presence keys). */
export interface RedactedCustomMcpState {
  readonly config: CustomMcpServerConfig
  readonly status?: McpLiveStatus | undefined
}

/** Live version metadata for one allowlisted Community ArtCraft app. */
export interface CommunityAppVersionInfo {
  /** Validated semantic version without leading `v`. */
  readonly version: string
  /** Canonical GitHub release URL under `https://github.com/storytold/`. */
  readonly releaseUrl: string
  /** ISO-8601 timestamp when version metadata was resolved. */
  readonly checkedAt: string
  /** Whether the version came from GitHub releases API or bundled baseline fallback. */
  readonly source: 'github' | 'baseline'
}

/** Live installation progress reported by Host while downloading/extracting a Community runtime. */
export interface CommunityInstallProgress {
  readonly platformId: string
  readonly phase: 'resolving' | 'downloading' | 'verifying' | 'extracting'
  readonly percent: number
}

/** Complete integration snapshot exposed over Typert Remote. */
export interface PlatformIntegrationsSnapshot {
  readonly platforms: readonly RedactedPlatformState[]
  readonly customMcps: readonly RedactedCustomMcpState[]
  readonly communityVersions?: Readonly<Record<string, CommunityAppVersionInfo>> | undefined
  readonly communityMcpStatuses?: Readonly<Record<string, McpLiveStatus>> | undefined
  readonly communityInstallProgress?: Readonly<Record<string, CommunityInstallProgress>> | undefined
}

/** Request payload to create, enable, or disable a platform entry. */
export interface SyncPlatformStateInput {
  readonly platformId: string
  readonly installed: boolean
  readonly enabled: boolean
}
