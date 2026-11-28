/**
 * Wire contracts and shared credential/MCP status types for Host-backed platform integrations.
 */

/** Stored credential payload held on Host disk (never returned raw to clients on read). */
export interface StoredPlatformCredential {
  readonly apiKey: string
  readonly secondaryKey?: string | undefined
  readonly fields: Readonly<Record<string, string>>
  readonly connectedAt: number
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

/** Live runtime connection telemetry for one MCP connector or custom MCP server. */
export interface McpLiveStatus {
  readonly serverName: string
  readonly phase: 'idle' | 'connecting' | 'connected' | 'error'
  readonly toolCount: number
  readonly toolNames: readonly string[]
  readonly error?: string | undefined
}

/** Non-secret platform status snapshot returned by the Host. */
export interface RedactedPlatformState {
  readonly platformId: string
  readonly installed: boolean
  readonly enabled: boolean
  readonly mcpEnabled: boolean
  readonly hasCredential: boolean
  readonly configuredFields: readonly string[]
  readonly secondaryBaseUrl?: string | undefined
  readonly connectedAt?: number | undefined
  readonly registeredSkills: readonly string[]
  readonly mcpStatus?: McpLiveStatus | undefined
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

/** Request payload to create, enable, configure, or disable a platform integration. */
export interface SyncPlatformStateInput {
  readonly platformId: string
  readonly installed: boolean
  readonly enabled: boolean
  readonly mcpEnabled?: boolean | undefined
  readonly credential?: {
    readonly apiKey?: string | undefined
    readonly secondaryKey?: string | undefined
    readonly fields: Readonly<Record<string, string>>
  } | undefined
}

/** Live HTTP/MCP probe outcome returned by testPlatformConnection. */
export interface PlatformConnectionTestResult {
  readonly ok: boolean
  readonly statusCode?: number | undefined
  readonly endpoint?: string | undefined
  readonly summary: string
  readonly mcpTools?: readonly string[] | undefined
}
