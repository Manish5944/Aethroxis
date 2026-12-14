/** Platform-neutral assembly of generated Host Remote contributions. */

import type { Context } from '@aethroxis/cordis'
import productAnalyticsRemote from '@aethroxis/client-product-analytics/remote'
export type {} from '@aethroxis/client-product-analytics/remote'
import agentPresetsRemote from '@aethroxis/agent-preset-registry/remote'
import userQuestionsRemote from '@aethroxis/user-questions/remote'
import commandsRemote from '@aethroxis/commands/remote'
import accountRemote from '@aethroxis/api-account-controller/remote'
import settingsControllerRemote from '@aethroxis/api-settings-controller/remote'
import officeToPdfRemote from '@aethroxis/office-to-pdf/remote'
import goalsRemote from '@aethroxis/goal/remote'
import scheduleRemote from '@aethroxis/schedule/remote'
import llmRemote from '@aethroxis/llm/remote'
import dynamicRemote from '@aethroxis/cordis-host-runner/remote'
import pluginManagerRemote from '@aethroxis/plugin-manager/remote'
import pluginRegistryProbeRemote from '@aethroxis/client-ui-plugin-manager/remote'
import pluginMarketRemote from '@aethroxis/plugin-market/remote'
import pluginInventoryRemote from '@aethroxis/host-plugin-inventory/remote'
import messageFeedbackRemote from '@aethroxis/message-feedback/remote'
import permissionPresetsRemote from '@aethroxis/permission-presets/remote'
import sessionFeedbackRemote from '@aethroxis/command-feedback/remote'
import fileUploadsRemote from '@aethroxis/client-file-upload/remote'
import sessionReferencesRemote from '@aethroxis/session-reference/remote'
import subagentsRemote from '@aethroxis/subagent/remote'
import sessionRemote from '@aethroxis/api-session-controller/remote'
import jobRemote from '@aethroxis/api-job-controller/remote'
import workspaceRemote from '@aethroxis/api-workspace-controller/remote'
import terminalRemote from '@aethroxis/api-terminal-controller/remote'
import workspaceFilesRemote from '@aethroxis/api-workspace-files/remote'
import type { ClientRemote } from '@aethroxis/api-gateway/client'

export type { ClientRemote } from '@aethroxis/api-gateway/client'
export type {
  BundleInfo, BundleRowInfo, ChangeResult, IncompatiblePlugin, InspectOptions, InstallBundleOptions, InstallSpecKind, ManagementError,
  PackageResult,
  PluginChange, PluginEntryId, PluginInfo, PluginInspectProblem, PluginInstallCancellation, PluginInstallFailureKind,
  PluginInstallLogChunk, PluginInstallProgress, PluginInstallRequestId, PluginRegistries, PluginSpecInspection,
  ReadOnlyReason, Registry, RestartReason,
} from '@aethroxis/plugin-manager/types'
export type {} from '@aethroxis/plugin-manager/remote'
export type {} from '@aethroxis/client-ui-plugin-manager/remote'
export type {} from '@aethroxis/plugin-market/remote'
export type {
  MarketCompatibility, MarketIndexSummary, MarketInstallation, MarketInstallationStatus, MarketListingEntry, MarketListingVersion,
  MarketQuery, MarketSearchResult, MarketSort,
} from '@aethroxis/plugin-market/types'
export type { PluginInventorySnapshot } from '@aethroxis/host-plugin-inventory/types'
export type {} from '@aethroxis/agent-preset-registry/remote'
export type {} from '@aethroxis/user-questions/remote'
export type {} from '@aethroxis/commands/remote'
export type {} from '@aethroxis/api-settings-controller/remote'
export type * from '@aethroxis/api-settings-controller/types'
export type {} from '@aethroxis/api-account-controller/remote'
export type {} from '@aethroxis/goal/remote'
export type {} from '@aethroxis/schedule/remote'
export type {} from '@aethroxis/office-to-pdf/remote'
export type {} from '@aethroxis/llm/remote'
export type {} from '@aethroxis/host-plugin-inventory/remote'
export type {} from '@aethroxis/message-feedback/remote'
export type {} from '@aethroxis/permission-presets/remote'
export type {} from '@aethroxis/command-feedback/remote'
export type {} from '@aethroxis/client-file-upload/remote'
export type {} from '@aethroxis/session-reference/remote'
export type {} from '@aethroxis/subagent/remote'
export type * from '@aethroxis/subagent/client'
export type {} from '@aethroxis/api-session-controller/remote'
export type * from '@aethroxis/api-session-controller/types'
export type {} from '@aethroxis/api-job-controller/remote'
export type * from '@aethroxis/api-job-controller/types'
export type {} from '@aethroxis/api-workspace-controller/remote'
export type * from '@aethroxis/api-workspace-controller/types'
export type {} from '@aethroxis/api-workspace-files/remote'
export type * from '@aethroxis/api-workspace-files/types'
export type {} from '@aethroxis/api-terminal-controller/remote'
export type * from '@aethroxis/api-terminal-controller/types'
// The forwarded-event allowlist's selection seat: without it in the consumer's
// compilation face `TypertRemoteEvent` is `never` and every `$on` call fails.
export type { ApiRemoteForwardedEvent } from '../types.ts'
// The owner packages' client-safe `./types` exports supply the `Events`
// signatures `$on` hands to a listener, so a consumer reads the very
// declaration the Host emits rather than a flattened restatement of it.
export type {} from '@aethroxis/commands/types'
export type {} from '@aethroxis/cordis-host-runner/types'
export type {} from '@aethroxis/credentials/types'
export type {} from '@aethroxis/llm/types'
export type {} from '@aethroxis/agent-preset-registry/types'
export type {} from '@aethroxis/permission-presets/types'
export type {} from '@aethroxis/settings/types'
export type {} from '@aethroxis/user-approval/types'
export type {} from '@aethroxis/user-questions/types'
export type {} from '@aethroxis/api-session-controller/types'

/**
 * The carrier's Client-facing types, re-exported so a business package names one
 * assembly package instead of both this facade and the Connection plugin. Type-only:
 * the carrier's runtime values stay behind their own module edge.
 */
export type {
  ConnectionHandle, ConnectionSinks, ContentBlock,
  MessageId,
  RpcId, RpcRequest, RpcResponse, RpcResult, SessionId,
  StreamChunk,
} from '@aethroxis/client-connection/client'
export type {} from '@aethroxis/api-gateway/client'
export type {} from '@aethroxis/cordis-host-runner/remote'

// The payload vocabulary of the selected namespaces, re-exported so a Client
// contribution can name what it sends and receives without importing a Host
// package: this assembly is the one place both planes legitimately meet.
export type {
  ApprovalRequestId,
  CordisHalfState,
  CordisDynamicPackageId,
  CordisDynamicPluginId,
  CordisDynamicPluginRunId,
  CordisDynamicRunMode,
  CordisInspectMethodManifest,
  CordisInspectPlatform,
  CordisInspectProviderManifest,
  CordisInspectProviderView,
  CordisInspectQueryRequest,
  CordisInspectQueryResolution,
  CordisInspectQueryResolved,
  CordisInspectRequestId,
  CordisInspectResolveAck,
  CordisRunDiagnostic,
  CordisRunStatus,
  DynamicCordisClientSource,
  DynamicCordisHostHalfResult,
  DynamicCordisInventoryRow,
  DynamicCordisInvokeResult,
  DynamicCordisPackage,
  DynamicCordisRequestResolved,
  DynamicCordisResolveAck,
  DynamicCordisRetracted,
  DynamicCordisRunRequest,
  DynamicCordisRunResolution,
  DynamicCordisRunAttempt,
  DynamicCordisRunResponse,
  DynamicCordisStopResponse,
  DynamicCordisUndefineReceipt,
  RequestRunOutcome,
} from '@aethroxis/cordis-host-runner/types'
// Credential state vocabulary for the credentials namespace (values never ride it).
export type { CredentialInfo } from '@aethroxis/credentials/types'
// Redacted namespace vocabulary for the settings namespace (secrets never ride
// it). It travels with its seam, whose `./types` the Client face already reads.
export type {
  SettingsDescribeValue, SettingsNamespaceView, SettingsPathOpView, SettingsSecretView,
} from '@aethroxis/settings/types'
// Provider registry and discovery vocabulary for the llm namespace.
export type {
  LlmConfigurableProvider, LlmDiscoveredModel,
  LlmModelDiscoveryRequest, LlmNativeAuth, LlmProviderInfo,
} from '@aethroxis/llm/types'
// Reference-discovery result vocabulary for the fileReferences and
// sessionReferenceResolver namespaces.
export type { FileReferenceCandidate } from '@aethroxis/file-reference/types'
export type { SessionReferenceMentionCandidate } from '@aethroxis/session-reference/types'

// The Remote failure vocabulary, re-exported so business packages keep naming
// this assembly alone. Types only: a value export would make spec imports load
// this module's owner /remote artifacts; specs take RemoteError from
// dsh-client-test-runtime instead.
export type {
  RemoteErrorCode, RemoteErrorDetailsMap, RemoteFailure, RemoteResult,
} from '@aethroxis/typert-protocol'
export type { RemoteHostFacts } from '@aethroxis/api-gateway/client'

declare module '@aethroxis/cordis' {
  interface Context {
    /** Generated Remote namespaces selected by this Client assembly. */
    remote: ClientRemote
  }
}

/** Required service: the typed Client Remote contribution mount. */
export const inject = ['remote']

/**
 * Mount the Host capabilities explicitly selected for this Client assembly.
 * @param ctx - Client Cordis root carrying the typed API service.
 * @returns disposer after every selected Remote namespace is ready.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  const disposers: Array<() => Promise<void>> = []
  try {
    for (const contribution of [
      productAnalyticsRemote, agentPresetsRemote, commandsRemote, settingsControllerRemote, accountRemote,
      goalsRemote, llmRemote, dynamicRemote, scheduleRemote,
      pluginInventoryRemote, pluginManagerRemote, pluginMarketRemote, pluginRegistryProbeRemote,
      messageFeedbackRemote, sessionFeedbackRemote,
      fileUploadsRemote, sessionReferencesRemote,
      permissionPresetsRemote, subagentsRemote, sessionRemote, jobRemote, workspaceRemote, workspaceFilesRemote, terminalRemote,
      officeToPdfRemote, userQuestionsRemote,
    ]) {
      disposers.push(await ctx.remote.$mount(contribution))
    }
  } catch (error) {
    for (const dispose of disposers.reverse()) await dispose()
    throw error
  }
  // Unwound in reverse mount order, so a namespace never outlives one mounted
  // after it.
  return async () => {
    for (const dispose of disposers.reverse()) await dispose()
  }
}
