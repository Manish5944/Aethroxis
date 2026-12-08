/**
 * Client-side RPC wrapper and shared UI face for Host-backed platform state and custom MCP servers.
 * Degrades cleanly when running in an isolated viewer harness without a mounted Host bridge.
 */

import type { RemoteResult } from '@aethroxis/typert-protocol'
import type {
  CustomMcpServerConfig,
  PlatformIntegrationsSnapshot,
  SyncPlatformStateInput,
} from '../shared/platform-integrations-types.ts'

/** Minimal Host Remote namespace surface for platform state and custom MCPs. */
export interface PlatformIntegrationsRemoteApi {
  readonly getState: () => Promise<RemoteResult<PlatformIntegrationsSnapshot>>
  readonly syncPlatformState: (raw: SyncPlatformStateInput) => Promise<RemoteResult<PlatformIntegrationsSnapshot>>
  readonly removePlatform: (platformId: string) => Promise<RemoteResult<PlatformIntegrationsSnapshot>>
  readonly saveCustomMcp: (raw: CustomMcpServerConfig) => Promise<RemoteResult<PlatformIntegrationsSnapshot>>
  readonly toggleCustomMcp: (id: string, enabled: boolean) => Promise<RemoteResult<PlatformIntegrationsSnapshot>>
  readonly deleteCustomMcp: (id: string) => Promise<RemoteResult<PlatformIntegrationsSnapshot>>
  readonly refreshCommunityVersions?: (force?: boolean) => Promise<RemoteResult<PlatformIntegrationsSnapshot>>
  readonly installCommunityPlatform?: (platformId: string) => Promise<RemoteResult<PlatformIntegrationsSnapshot>>
}

/** Injected UI face allowing PluginManagerPage to persist Host platform state and custom MCPs. */
export interface PlatformIntegrationsFace {
  /** Load the current snapshot held by the Host. */
  readonly getState: () => Promise<PlatformIntegrationsSnapshot>
  /** Persist installed and enabled status on the Host. */
  readonly syncPlatformState: (input: SyncPlatformStateInput) => Promise<PlatformIntegrationsSnapshot>
  /** Remove a platform entry from the Host. */
  readonly removePlatform: (platformId: string) => Promise<PlatformIntegrationsSnapshot>
  /** Save or update a custom MCP server on the Host. */
  readonly saveCustomMcp: (server: CustomMcpServerConfig) => Promise<PlatformIntegrationsSnapshot>
  /** Enable or disable a custom MCP server on the Host. */
  readonly toggleCustomMcp: (id: string, enabled: boolean) => Promise<PlatformIntegrationsSnapshot>
  /** Remove a custom MCP server from the Host. */
  readonly deleteCustomMcp: (id: string) => Promise<PlatformIntegrationsSnapshot>
  /** Check latest GitHub release versions for allowlisted Community apps. */
  readonly refreshCommunityVersions?: ((force?: boolean) => Promise<PlatformIntegrationsSnapshot>) | undefined
  /** Download, verify, extract, and connect an allowlisted Community runtime on the Host. */
  readonly installCommunityPlatform?: ((platformId: string) => Promise<PlatformIntegrationsSnapshot>) | undefined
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
  const refreshRemoteVersions = remote.refreshCommunityVersions
  const installRemote = remote.installCommunityPlatform
  return {
    getState: async () => unwrapRemote(await remote.getState()),
    syncPlatformState: async input => unwrapRemote(await remote.syncPlatformState(input)),
    removePlatform: async platformId => unwrapRemote(await remote.removePlatform(platformId)),
    saveCustomMcp: async server => unwrapRemote(await remote.saveCustomMcp(server)),
    toggleCustomMcp: async (id, enabled) => unwrapRemote(await remote.toggleCustomMcp(id, enabled)),
    deleteCustomMcp: async id => unwrapRemote(await remote.deleteCustomMcp(id)),
    ...(typeof refreshRemoteVersions === 'function'
      ? { refreshCommunityVersions: async force => unwrapRemote(await refreshRemoteVersions(force)) }
      : {}),
    ...(typeof installRemote === 'function'
      ? { installCommunityPlatform: async platformId => unwrapRemote(await installRemote(platformId)) }
      : {}),
  }
}
