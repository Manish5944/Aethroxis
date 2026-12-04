/** Typed preload operations exposed only by the Electron shell. */

import type { DesktopKeyboardApi, DesktopShortcutsApi } from '@aethroxis/client-shortcuts/protocol'
import type { IpcMainInvokeEvent } from 'electron'
import type { DesktopBrowserBridge } from '@aethroxis/client-ui-sidebar-browser/types'

/** IPC channel names kept private to the desktop application bundle. */
export const DESKTOP_IPC = {
  shortcutsInput: 'aethroxis-desktop:shortcuts-input',
  shortcutsCloseWindow: 'aethroxis-desktop:shortcuts-close-window',
  shortcutsGet: 'aethroxis-desktop:shortcuts-get',
  shortcutsEdit: 'aethroxis-desktop:shortcuts-edit',
  shortcutsChanged: 'aethroxis-desktop:shortcuts-changed',
  shortcutsRecording: 'aethroxis-desktop:shortcuts-recording',
  boot: 'aethroxis-desktop:boot',
  enterWorkspace: 'aethroxis-desktop:enter-workspace',
  onboardingActive: 'aethroxis-desktop:onboarding-active',
  onboardingApiKey: 'aethroxis-desktop:onboarding-api-key',
  bootFailed: 'aethroxis-desktop:boot-failed',
  browserAcquire: 'aethroxis-desktop:browser-acquire',
  browserRelease: 'aethroxis-desktop:browser-release',
  browserOpenRequested: 'aethroxis-desktop:browser-open-requested',
  directoryPick: 'aethroxis-desktop:directory-pick',
  directoryList: 'aethroxis-desktop:directory-list',
  directoryHome: 'aethroxis-desktop:directory-home',
  deviceInfo: 'aethroxis-desktop:device-info',
  localeBootstrap: 'aethroxis-desktop:locale-bootstrap',
  localeChanged: 'aethroxis-desktop:locale-changed',
  updatesStatus: 'aethroxis-desktop:updates-status',
  updatesOpen: 'aethroxis-desktop:updates-open',
  updatesPresentation: 'aethroxis-desktop:updates-presentation',
  nativeThemeSet: 'aethroxis-desktop:native-theme-set',
  windowFullscreen: 'aethroxis-desktop:window-fullscreen',
  windowsAppearance: 'aethroxis-desktop:windows-appearance',
  windowsMenu: 'aethroxis-desktop:windows-menu',
  emailVerify: 'aethroxis-desktop:email-verify',
  emailPoll: 'aethroxis-desktop:email-poll',
  emailSend: 'aethroxis-desktop:email-send',
  whatsappStart: 'aethroxis-desktop:whatsapp-start',
  whatsappStatus: 'aethroxis-desktop:whatsapp-status',
  whatsappRestartPairing: 'aethroxis-desktop:whatsapp-restart-pairing',
  whatsappCancelPairing: 'aethroxis-desktop:whatsapp-cancel-pairing',
  whatsappDisconnect: 'aethroxis-desktop:whatsapp-disconnect',
  whatsappPoll: 'aethroxis-desktop:whatsapp-poll',
  whatsappSend: 'aethroxis-desktop:whatsapp-send',
  whatsappPresence: 'aethroxis-desktop:whatsapp-presence',
  whatsappRenderQr: 'aethroxis-desktop:whatsapp-render-qr',
  instructionsRead: 'aethroxis-desktop:instructions-read',
  instructionsWrite: 'aethroxis-desktop:instructions-write',
  memoriesDelete: 'aethroxis-desktop:memories-delete',
  memoriesRead: 'aethroxis-desktop:memories-read',
  memoriesWrite: 'aethroxis-desktop:memories-write',
  memoriesReadTrash: 'aethroxis-desktop:memories-read-trash',
} as const

/** Desktop release update state rendered by desktop-owned UI. */
export type DesktopUpdatePreparationFailureKind = 'stop-failed' | 'tasks-changed' | 'tasks-unavailable'

export interface DesktopUpdateState {
  readonly phase: 'idle' | 'checking' | 'available' | 'downloading' | 'verifying' | 'installing' | 'ready' | 'error'
  readonly version?: string
  readonly message?: string
  /** Main-owned diagnostics without subprocess output or credentials; hidden until expanded. */
  readonly technicalDetails?: string
  readonly percent?: number
  readonly failedOperation?: 'check' | 'download' | 'install'
  /** Main-owned preparation cause; UI wording is selected by the active locale. */
  readonly preparationFailure?: DesktopUpdatePreparationFailureKind
}

/** Classified failure copy selected by the Web locale without exposing raw updater diagnostics. */
export type DesktopUpdateFailureKind =
  | 'check'
  | 'check-network'
  | 'download'
  | 'download-network'
  | 'install'
  | 'install-network'
  | 'stop-failed'
  | 'tasks-changed'
  | 'tasks-unavailable'

/** Semantic status content; actions open main-process confirmation dialogs only. */
export interface DesktopUpdatePresentation {
  readonly phase: DesktopUpdateState['phase']
  readonly version?: string
  readonly percent?: number
  readonly failure?: DesktopUpdateFailureKind
}

/** Product documents cannot supply update versions, package URLs, or installation authorization. */
export interface DshDesktopProductApi {
  readonly protocolVersion: 1
  readonly browser: DesktopBrowserBridge
  readonly keyboard: DesktopKeyboardApi
  readonly shortcuts: DesktopShortcutsApi
  /**
   * Local machine description for the feedback questionnaire.
   * @returns `name=value` fields separated by `; `, with no hostname, user name, or serial number.
   */
  deviceInfo(): Promise<string>
  readonly updates: {
    status(): Promise<DesktopUpdatePresentation>
    open(): Promise<void>
    subscribe(listener: (state: DesktopUpdatePresentation) => void): () => void
  }
}

/** Scheme of Desktop-owned application documents. */
export const SCHEME = 'aethroxis-app'

/**
 * Reject IPC outside the allowed Desktop document origins.
 * @param event - IPC caller whose frame URL supplies the origin.
 * @param hostnames - Desktop document hosts allowed for this operation.
 */
export function assertDesktopSender(event: IpcMainInvokeEvent, hostnames: readonly string[]): void {
  const senderFrame = event.senderFrame
  if (senderFrame === null) throw new Error('dsh desktop: rejected IPC without a sender frame')
  const url = new URL(senderFrame.url)
  if (url.protocol !== `${SCHEME}:` || !hostnames.includes(url.hostname)) {
    throw new Error('dsh desktop: rejected IPC from an unowned renderer')
  }
}
