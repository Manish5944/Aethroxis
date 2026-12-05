/**
 * Wire contracts and shared MCP status types for Host-backed platform state and custom MCP servers.
 */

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

/** Complete integration snapshot exposed over Typert Remote. */
export interface PlatformIntegrationsSnapshot {
  readonly platforms: readonly RedactedPlatformState[]
  readonly customMcps: readonly RedactedCustomMcpState[]
}

/** Request payload to create, enable, or disable a platform entry. */
export interface SyncPlatformStateInput {
  readonly platformId: string
  readonly installed: boolean
  readonly enabled: boolean
}
