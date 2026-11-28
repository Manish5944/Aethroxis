/**
 * Client-side RPC wrapper and shared UI face for Host-backed platform integrations.
 * Degrades cleanly when running in an isolated viewer harness without a mounted Host bridge.
 */

import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type {
  CustomMcpServerConfig,
  PlatformConnectionTestResult,
  PlatformIntegrationsSnapshot,
  SyncPlatformStateInput,
} from '../shared/platform-integrations-types.ts'

/** Minimal Host Remote namespace surface for platform integrations. */
export interface PlatformIntegrationsRemoteApi {
  readonly getState: () => Promise<RemoteResult<PlatformIntegrationsSnapshot>>
  readonly syncPlatformState: (raw: SyncPlatformStateInput) => Promise<RemoteResult<PlatformIntegrationsSnapshot>>
  readonly removePlatform: (platformId: string) => Promise<RemoteResult<PlatformIntegrationsSnapshot>>
  readonly saveCustomMcp: (raw: CustomMcpServerConfig) => Promise<RemoteResult<PlatformIntegrationsSnapshot>>
  readonly toggleCustomMcp: (id: string, enabled: boolean) => Promise<RemoteResult<PlatformIntegrationsSnapshot>>
  readonly deleteCustomMcp: (id: string) => Promise<RemoteResult<PlatformIntegrationsSnapshot>>
  readonly testPlatformConnection: (platformId: string) => Promise<RemoteResult<PlatformConnectionTestResult>>
}

/** Injected UI face allowing PluginManagerPage to persist and verify Host platform integrations. */
export interface PlatformIntegrationsFace {
  /** Load the redacted integration snapshot held by the Host. */
  readonly getState: () => Promise<PlatformIntegrationsSnapshot>
  /** Persist credentials, enabled status, and MCP state on the Host. */
  readonly syncPlatformState: (input: SyncPlatformStateInput) => Promise<PlatformIntegrationsSnapshot>
  /** Remove credentials, live skills, and MCP bridges for a platform on the Host. */
  readonly removePlatform: (platformId: string) => Promise<PlatformIntegrationsSnapshot>
  /** Save or update a custom MCP server on the Host. */
  readonly saveCustomMcp: (server: CustomMcpServerConfig) => Promise<PlatformIntegrationsSnapshot>
  /** Enable or disable a custom MCP server on the Host. */
  readonly toggleCustomMcp: (id: string, enabled: boolean) => Promise<PlatformIntegrationsSnapshot>
  /** Remove a custom MCP server from the Host. */
  readonly deleteCustomMcp: (id: string) => Promise<PlatformIntegrationsSnapshot>
  /** Probe a platform API or live MCP endpoint from the Host. */
  readonly testPlatformConnection: (platformId: string) => Promise<PlatformConnectionTestResult>
}

function unwrapRemote<T>(result: RemoteResult<T>): T {
  if (!result.ok) {
    throw new Error(result.error.message)
  }
  return result.value
}

/**
 * Bind a Typert remote namespace into a Promise-returning UI face.
 * @param remote - optional `ctx.remote.platformIntegrations` namespace.
 * @returns bound face when mounted, or `undefined` when unavailable.
 */
export function createPlatformIntegrationsFace(
  remote: PlatformIntegrationsRemoteApi | undefined,
): PlatformIntegrationsFace | undefined {
  if (remote === undefined || typeof remote.getState !== 'function') return undefined
  return {
    getState: async () => unwrapRemote(await remote.getState()),
    syncPlatformState: async input => unwrapRemote(await remote.syncPlatformState(input)),
    removePlatform: async platformId => unwrapRemote(await remote.removePlatform(platformId)),
    saveCustomMcp: async server => unwrapRemote(await remote.saveCustomMcp(server)),
    toggleCustomMcp: async (id, enabled) => unwrapRemote(await remote.toggleCustomMcp(id, enabled)),
    deleteCustomMcp: async id => unwrapRemote(await remote.deleteCustomMcp(id)),
    testPlatformConnection: async platformId => unwrapRemote(await remote.testPlatformConnection(platformId)),
  }
}
