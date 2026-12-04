/**
 * Native Desktop WhatsApp Linked-Device Channel (adapted from n8n-io/nod).
 * Uses @whiskeysockets/baileys WebSocket Multi-Device pairing + QR code generation,
 * persists keys cleanly inside Electron's userData directory, suppresses own-echo loops,
 * and bridges verified inbound messages to/from Aethroxis sessions.
 */

import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ipcMain } from 'electron'
import { toDataURL } from 'qrcode'
import type {
  AuthenticationState,
  BufferJSON,
  SignalDataSet,
  SignalDataTypeMap,
  SocketConfig,
  WASocket,
  WAMessage,
  proto,
} from '@whiskeysockets/baileys'
import { DESKTOP_IPC, assertDesktopSender } from './ipc.ts'

type BaileysModule = typeof import('@whiskeysockets/baileys')
let baileysLoader: Promise<BaileysModule> | undefined

function loadBaileys(): Promise<BaileysModule> {
  baileysLoader ??= import('@whiskeysockets/baileys')
  return baileysLoader
}

const QR_LIFETIME_MS = 60_000
const SETUP_EXPIRY_MS = 5 * 60_000
const MAX_WHATSAPP_CHUNK = 4000

/** Connection lifecycle states mirroring n8n-io/nod ChannelLinkStatus. */
export type WhatsAppLinkState =
  | 'idle'
  | 'connecting'
  | 'awaiting_scan'
  | 'connected'
  | 'disconnected'
  | 'logged_out'
  | 'expired'
  | 'failed'

/** Status snapshot returned to the renderer setup wizard. */
export interface WhatsAppLinkStatus {
  readonly state: WhatsAppLinkState
  readonly pairingId?: string | undefined
  readonly qr?: string | undefined
  readonly qrDataUrl?: string | undefined
  readonly expiresAt?: string | undefined
  readonly accountHandle?: string | undefined
  readonly accountName?: string | undefined
  readonly error?: string | undefined
}

/** Inbound verified message queued for Aethroxis session dispatch. */
export interface InboundWhatsAppMessage {
  readonly id: string
  readonly senderId: string
  readonly threadId: string
  readonly senderName?: string | undefined
  readonly text: string
  readonly sentAt: number
  readonly replyToMessageId?: string | undefined
}

/** Control surface returned by installDesktopWhatsAppChannel. */
export interface DesktopWhatsAppChannelController {
  /** Close active WebSocket and flush pending credential writes on shutdown. */
  dispose(): Promise<void>
}

interface PersistedWhatsAppStore {
  creds?: string | undefined
  intakeStart?: number | undefined
  sentIds?: string[] | undefined
  keys: Record<string, string>
}

const silentLogger: SocketConfig['logger'] = {
  level: 'silent',
  child() {
    return this
  },
  trace() {},
  debug() {},
  info() {},
  warn() {},
  error() {},
}

function numberOf(baileys: BaileysModule, jid: string | null | undefined): string | undefined {
  const normalized = jid ? baileys.jidNormalizedUser(jid) : ''
  return /^\d{7,15}@s\.whatsapp\.net$/.test(normalized) ? normalized.split('@')[0] : undefined
}

function extractTextFromWAMessage(baileys: BaileysModule, message: WAMessage): string {
  const content = baileys.normalizeMessageContent(message.message)
  if (!content) return ''
  return (
    content.conversation
    ?? content.extendedTextMessage?.text
    ?? content.imageMessage?.caption
    ?? content.videoMessage?.caption
    ?? content.documentMessage?.caption
    ?? ''
  ).trim()
}

function splitWhatsAppText(text: string, limit = MAX_WHATSAPP_CHUNK): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim()
  if (!normalized) return []
  if (normalized.length <= limit) return [normalized]

  const chunks: string[] = []
  let remaining = normalized
  while (remaining.length > limit) {
    let sliceAt = remaining.lastIndexOf('\n\n', limit)
    if (sliceAt < limit * 0.4) sliceAt = remaining.lastIndexOf('\n', limit)
    if (sliceAt < limit * 0.4) sliceAt = remaining.lastIndexOf(' ', limit)
    if (sliceAt <= 0) sliceAt = limit
    chunks.push(remaining.slice(0, sliceAt).trim())
    remaining = remaining.slice(sliceAt).trimStart()
  }
  if (remaining) chunks.push(remaining)
  return chunks.filter(Boolean)
}

function disconnectStatusCode(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('output' in error)) return undefined
  const output = (error as { output?: { statusCode?: unknown } }).output
  return typeof output?.statusCode === 'number' ? output.statusCode : undefined
}

class WhatsAppLinkedManager {
  private readonly storePath: string
  private readonly authDir: string
  private socket: WASocket | null = null
  private auth: AuthenticationState | null = null
  private persisted: PersistedWhatsAppStore = { keys: {} }
  private sentIds = new Set<string>()
  private revokedLids = new Set<string>()
  private learnedLid: string | undefined
  private allowedNumbers = new Set<string>()
  private pairingCodes = new Set<string>()
  private pairedNumbers = new Set<string>()
  private incoming: InboundWhatsAppMessage[] = []
  private pairingId = randomUUID()
  private state: WhatsAppLinkStatus = { state: 'idle', pairingId: this.pairingId }
  private starting: Promise<void> | null = null
  private writeQueue: Promise<void> = Promise.resolve()
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private expiryTimer: ReturnType<typeof setTimeout> | null = null
  private attempt = 0
  private linkedAt = 0
  private closed = false
  private halted = false
  private available = false
  private qrSequence = 0
  private baileysModule?: BaileysModule

  private async baileys(): Promise<BaileysModule> {
    this.baileysModule ??= await loadBaileys()
    return this.baileysModule
  }

  public constructor(userDataPath: string) {
    this.authDir = join(userDataPath, 'whatsapp-channel')
    this.storePath = join(this.authDir, 'session-auth.json')
  }

  public async renderQr(text: string): Promise<string> {
    return await toDataURL(text, { width: 224, margin: 2, errorCorrectionLevel: 'M' })
  }

  public getStatus(): WhatsAppLinkStatus {
    return this.state
  }

  public async start(allowedUsers?: string): Promise<WhatsAppLinkStatus> {
    this.updateAllowedNumbers(allowedUsers)
    if (this.closed) return this.state
    if (this.halted && (this.state.state === 'expired' || this.state.state === 'failed' || this.state.state === 'logged_out')) {
      this.halted = false
      this.starting = null
    }
    await this.ensureStarted()
    return this.state
  }

  public async restartPairing(expectedPairingId?: string): Promise<WhatsAppLinkStatus> {
    if (expectedPairingId && expectedPairingId !== this.pairingId && this.state.state === 'connected') {
      return this.state
    }
    this.stopSocketOnly()
    await this.clearPersisted()
    this.halted = false
    this.attempt = 0
    this.linkedAt = 0
    this.pairingId = randomUUID()
    this.state = { state: 'connecting', pairingId: this.pairingId }
    this.starting = null
    await this.ensureStarted()
    return this.state
  }

  public async cancelPairing(expectedPairingId?: string): Promise<boolean> {
    if (expectedPairingId && expectedPairingId !== this.pairingId) return false
    if (this.state.state === 'connected' || this.linkedAt > 0) return false
    await this.disconnect()
    return true
  }

  public async disconnect(): Promise<WhatsAppLinkStatus> {
    this.halted = true
    this.available = false
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.expiryTimer) {
      clearTimeout(this.expiryTimer)
      this.expiryTimer = null
    }
    const activeSocket = this.socket
    this.socket = null
    if (activeSocket) {
      try {
        await Promise.race([
          activeSocket.logout(),
          new Promise<void>((resolve) => {
            const t = setTimeout(resolve, 4000)
            t.unref()
          }),
        ])
      } catch {
        // Ignore logout socket error when tearing down
      }
      try {
        void activeSocket.end(undefined)
      } catch {
        // Ignore socket teardown error
      }
    }
    await this.clearPersisted()
    this.auth = null
    this.starting = null
    this.linkedAt = 0
    this.incoming = []
    this.pairingId = randomUUID()
    this.state = { state: 'logged_out', pairingId: this.pairingId }
    return this.state
  }

  public registerPairingCode(code: string): void {
    const clean = code.trim()
    if (clean) this.pairingCodes.add(clean)
  }

  public pollMessages(): InboundWhatsAppMessage[] {
    if (this.incoming.length === 0) return []
    const batch = this.incoming.splice(0, this.incoming.length)
    return batch
  }

  public async sendPresence(threadId: string): Promise<void> {
    if (!this.available || !this.socket || !this.isAllowedTargetJid(threadId)) return
    try {
      await this.socket.sendPresenceUpdate('composing', threadId)
    } catch {
      // Presence failure should never break reply generation
    }
  }

  public async sendMessage(
    threadId: string,
    text: string,
    replyToMessageId?: string,
  ): Promise<{ success: boolean; ids?: string[]; error?: string }> {
    if (!this.available || !this.socket || !this.auth) {
      return { success: false, error: 'WhatsApp is disconnected.' }
    }
    if (!this.isAllowedTargetJid(threadId)) {
      return { success: false, error: 'Invalid or unauthorized WhatsApp target JID.' }
    }
    const parts = splitWhatsAppText(text)
    if (parts.length === 0) return { success: true, ids: [] }

    const baileys = await this.baileys()
    const sent: string[] = []
    for (let i = 0; i < parts.length; i += 1) {
      const part = parts[i]
      if (!part) continue
      const messageId = baileys.generateMessageIDV2(this.auth.creds.me?.id)
      this.trackSentId(messageId)
      const current = this.activeSendSocket()
      if (!current) {
        return { success: false, error: 'WhatsApp disconnected while sending.' }
      }
      const quote = i === 0 && replyToMessageId
        ? {
          key: {
            remoteJid: threadId,
            fromMe: this.isSelfChat(threadId),
            id: replyToMessageId,
          },
          message: { conversation: '' },
        }
        : undefined
      try {
        await current.sendMessage(threadId, { text: part, linkPreview: null }, {
          messageId,
          mediaUploadTimeoutMs: 60_000,
          ...(quote ? { quoted: quote } : {}),
        })
        sent.push(messageId)
      } catch (err) {
        return {
          success: false,
          error: err instanceof Error ? err.message : String(err),
        }
      }
    }
    await this.flushStore()
    return { success: true, ids: sent }
  }

  public async dispose(): Promise<void> {
    this.closed = true
    this.halted = true
    this.stopSocketOnly()
    await this.writeQueue.catch(() => undefined)
  }

  private activeSendSocket(): WASocket | null {
    return this.available ? this.socket : null
  }

  private isHalted(): boolean {
    return this.closed || this.halted
  }

  private updateAllowedNumbers(raw?: string): void {
    this.allowedNumbers.clear()
    if (!raw) return
    for (const entry of raw.split(',')) {
      const digits = entry.replace(/[^\d]/g, '')
      if (/^\d{7,15}$/.test(digits)) {
        this.allowedNumbers.add(digits)
      }
    }
  }

  private trackSentId(id: string): void {
    this.sentIds.add(id)
    while (this.sentIds.size > 2000) {
      const oldest = this.sentIds.values().next().value
      if (oldest === undefined) break
      this.sentIds.delete(oldest)
    }
    this.persisted.sentIds = [...this.sentIds]
    void this.scheduleSave()
  }

  private async loadStore(): Promise<PersistedWhatsAppStore> {
    try {
      const raw = await readFile(this.storePath, 'utf8')
      const parsed = JSON.parse(raw) as Partial<PersistedWhatsAppStore>
      return {
        creds: typeof parsed.creds === 'string' ? parsed.creds : undefined,
        intakeStart: typeof parsed.intakeStart === 'number' ? parsed.intakeStart : undefined,
        sentIds: Array.isArray(parsed.sentIds) ? parsed.sentIds : [],
        keys: parsed.keys && typeof parsed.keys === 'object' ? parsed.keys : {},
      }
    } catch {
      return { keys: {} }
    }
  }

  private scheduleSave(): Promise<void> {
    const next = this.writeQueue.then(async () => {
      if (this.closed) return
      await mkdir(this.authDir, { recursive: true })
      await writeFile(this.storePath, JSON.stringify(this.persisted), 'utf8')
    })
    this.writeQueue = next.catch(() => undefined)
    return next
  }

  private async flushStore(): Promise<void> {
    await this.scheduleSave()
  }

  private async clearPersisted(): Promise<void> {
    await this.writeQueue.catch(() => undefined)
    this.persisted = { keys: {} }
    this.sentIds.clear()
    await rm(this.authDir, { recursive: true, force: true }).catch(() => undefined)
  }

  private stopSocketOnly(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.expiryTimer) {
      clearTimeout(this.expiryTimer)
      this.expiryTimer = null
    }
    const active = this.socket
    this.socket = null
    this.available = false
    if (active) {
      try {
        void active.end(undefined)
      } catch {
        // Ignore end error during teardown
      }
    }
  }

  private ownNumber(): string | undefined {
    const baileys = this.baileysModule
    if (!baileys) return undefined
    return numberOf(baileys, this.auth?.creds.me?.id ?? this.socket?.user?.id)
  }

  private ownLid(): string {
    const baileys = this.baileysModule
    if (!baileys) return ''
    return baileys.jidNormalizedUser(this.auth?.creds.me?.lid ?? this.socket?.user?.lid ?? '')
  }

  private isSelfChat(jid: string): boolean {
    const baileys = this.baileysModule
    if (!baileys) return false
    const normalized = baileys.jidNormalizedUser(jid)
    const own = this.ownNumber()
    return (own !== undefined && normalized === `${own}@s.whatsapp.net`) || normalized === this.ownLid()
  }

  private isAllowedTargetJid(jid: string): boolean {
    const baileys = this.baileysModule
    if (!baileys) return false
    return /^\d+@(s\.whatsapp\.net|lid)$/.test(baileys.jidNormalizedUser(jid))
  }

  private refreshIdentity(): boolean {
    const own = this.ownNumber()
    if (!own) return false
    const handle = `+${own}`
    const name = this.auth?.creds.me?.name?.slice(0, 200)
    this.state = {
      ...this.state,
      accountHandle: handle,
      ...(name ? { accountName: name } : {}),
    }
    return true
  }

  private async ensureStarted(): Promise<void> {
    if (this.closed || this.halted) return
    if (this.starting) {
      await this.starting
      return
    }
    this.starting = (async () => {
      const baileys = await this.baileys()
      this.persisted = await this.loadStore()
      if (this.closed) return
      this.linkedAt = this.persisted.intakeStart ?? 0
      for (const id of this.persisted.sentIds ?? []) {
        this.sentIds.add(id)
      }

      const parseCreds = JSON.parse as (
        text: string,
        reviver: typeof BufferJSON.reviver,
      ) => AuthenticationState['creds']
      const parseSignal = <T extends keyof SignalDataTypeMap>(
        _type: T,
        text: string,
      ): SignalDataTypeMap[T] => (
        JSON.parse as (raw: string, reviver: typeof BufferJSON.reviver) => SignalDataTypeMap[T]
      )(text, baileys.BufferJSON.reviver)

      const creds = this.persisted.creds
        ? parseCreds(this.persisted.creds, baileys.BufferJSON.reviver)
        : baileys.initAuthCreds()

      const keyMap = new Map<string, string>(Object.entries(this.persisted.keys))
      const auth: AuthenticationState = {
        creds,
        keys: {
          get: <T extends keyof SignalDataTypeMap>(type: T, ids: string[]) => {
            const values: { [id: string]: SignalDataTypeMap[T] } = {}
            for (const id of ids) {
              const saved = keyMap.get(`${type}:${id}`)
              if (saved !== undefined) {
                const decoded = parseSignal(type, saved)
                if (type === 'app-state-sync-key' && decoded) {
                  Object.defineProperty(values, id, {
                    value: baileys.proto.Message.AppStateSyncKeyData.fromObject(
                      decoded as proto.Message.IAppStateSyncKeyData,
                    ),
                    enumerable: true,
                    writable: true,
                    configurable: true,
                  })
                } else {
                  values[id] = decoded
                }
              }
            }
            return Promise.resolve(values)
          },
          set: async (data: SignalDataSet) => {
            for (const [type, entries] of Object.entries(data)) {
              for (const [id, value] of Object.entries(entries)) {
                const storageKey = `${type}:${id}`
                if (value == null) {
                  keyMap.delete(storageKey)
                } else {
                  keyMap.set(storageKey, JSON.stringify(value, baileys.BufferJSON.replacer))
                }
              }
            }
            this.persisted.keys = Object.fromEntries(keyMap)
            await this.scheduleSave()
          },
        },
      }

      this.auth = auth
      if (!this.persisted.creds) {
        this.persisted.creds = JSON.stringify(auth.creds, baileys.BufferJSON.replacer)
        await this.scheduleSave()
      }

      this.refreshIdentity()
      if (!auth.creds.registered) {
        if (this.expiryTimer) clearTimeout(this.expiryTimer)
        this.expiryTimer = setTimeout(() => {
          this.stopFatal('expired', 'The WhatsApp QR setup expired. Start again to get a new code.')
          void this.clearPersisted()
        }, SETUP_EXPIRY_MS)
        this.expiryTimer.unref()
      }

      await this.connectSocket()
    })().catch((err: unknown) => {
      this.starting = null
      const msg = err instanceof Error ? err.message : String(err)
      this.stopFatal('failed', `Could not initialize WhatsApp connection: ${msg}`)
    })
    await this.starting
  }

  private stopFatal(nextState: WhatsAppLinkState, error: string): void {
    this.halted = true
    this.available = false
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.expiryTimer) {
      clearTimeout(this.expiryTimer)
      this.expiryTimer = null
    }
    this.state = {
      ...this.state,
      state: nextState,
      qr: undefined,
      qrDataUrl: undefined,
      expiresAt: undefined,
      error,
    }
    try {
      void this.socket?.end(undefined)
    } catch {
      // Ignore cleanup error
    }
    this.socket = null
  }

  private async resolveSender(
    message: WAMessage,
    current: WASocket,
  ): Promise<{ senderId: string; threadId: string; ownerOrAllowed: boolean } | null> {
    const jid = message.key.remoteJid
    if (!jid || message.key.participant || !/^\d+(?::\d+)?@(s\.whatsapp\.net|lid)$/.test(jid)) {
      return null
    }
    const baileys = await this.baileys()
    const normalizedJid = baileys.jidNormalizedUser(jid)
    const own = this.ownNumber()
    if (message.key.fromMe) {
      if (own && (normalizedJid === `${own}@s.whatsapp.net` || normalizedJid === this.ownLid())) {
        return { senderId: own, threadId: normalizedJid, ownerOrAllowed: true }
      }
      return null
    }

    if (this.revokedLids.has(normalizedJid)) {
      return { senderId: normalizedJid, threadId: normalizedJid, ownerOrAllowed: false }
    }

    let phone = numberOf(baileys, jid) ?? numberOf(baileys, message.key.remoteJidAlt)
    if (!phone && jid.endsWith('@lid')) {
      phone = numberOf(
        baileys,
        await current.signalRepository.lidMapping.getPNForLID(jid).catch(() => null),
      )
    }

    if (!phone && normalizedJid === this.learnedLid && this.allowedNumbers.size > 0) {
      phone = [...this.allowedNumbers][0]
    }

    const senderId = phone ?? normalizedJid
    const isAllowed = (phone !== undefined && (this.allowedNumbers.has(phone) || this.pairedNumbers.has(phone)))
      || this.pairedNumbers.has(normalizedJid)
      || this.allowedNumbers.has('*')

    return {
      senderId,
      threadId: normalizedJid,
      ownerOrAllowed: isAllowed,
    }
  }

  private async handleIncomingMessage(message: WAMessage, current: WASocket): Promise<void> {
    if (this.closed || this.halted || this.socket !== current) return
    const baileys = await this.baileys()
    const id = message.key.id
    if (!id || this.sentIds.has(id)) return

    const text = extractTextFromWAMessage(baileys, message)
    if (!text) return

    const source = await this.resolveSender(message, current)
    if (!source) return

    if (!source.ownerOrAllowed) {
      if (this.pairingCodes.has(text)) {
        this.pairingCodes.delete(text)
        this.pairedNumbers.add(source.senderId)
        this.pairedNumbers.add(source.threadId)
      } else {
        return
      }
    }

    const sentAt = Number(message.messageTimestamp) * 1000 || Date.now()
    const content = baileys.normalizeMessageContent(message.message)
    const context = content?.extendedTextMessage?.contextInfo
      ?? content?.imageMessage?.contextInfo
      ?? content?.videoMessage?.contextInfo
      ?? content?.documentMessage?.contextInfo

    if (this.incoming.length < 500) {
      this.incoming.push({
        id,
        senderId: source.senderId,
        threadId: source.threadId,
        senderName: message.pushName?.trim().slice(0, 200) || `+${source.senderId}`,
        text,
        sentAt,
        ...(context?.stanzaId ? { replyToMessageId: context.stanzaId } : {}),
      })
    }
  }

  private async connectSocket(): Promise<void> {
    if (this.closed || this.halted || !this.auth) return
    this.state = {
      ...this.state,
      state: 'connecting',
      pairingId: this.pairingId,
      qr: undefined,
      qrDataUrl: undefined,
      expiresAt: undefined,
      error: undefined,
    }

    const baileys = await this.baileys()
    let version: [number, number, number] | undefined
    try {
      const latest = await baileys.fetchLatestWaWebVersion({ signal: AbortSignal.timeout(10_000) })
      version = latest.version
    } catch {
      version = undefined
    }

    const current = baileys.makeWASocket({
      auth: this.auth,
      logger: silentLogger,
      browser: ['Aethroxis', 'Chrome', '1.0'],
      ...(version ? { version } : {}),
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      markOnlineOnConnect: false,
      emitOwnEvents: false,
      maxMsgRetryCount: 0,
      enableAutoSessionRecreation: false,
      enableRecentMessageCache: false,
      getMessage: () => Promise.resolve(undefined),
      connectTimeoutMs: 30_000,
      defaultQueryTimeoutMs: 30_000,
      qrTimeout: QR_LIFETIME_MS,
      shouldIgnoreJid: jid => jid === 'status@broadcast' || jid.endsWith('@g.us') || jid.endsWith('@newsletter'),
    })

    if (this.isHalted()) {
      void current.end(undefined)
      return
    }
    this.socket = current
    this.learnedLid = undefined

    current.ev.on('lid-mapping.update', ({ lid, pn }) => {
      if (this.closed || this.halted || this.socket !== current || !/^\d+(?::\d+)?@lid$/.test(lid)) return
      const phone = numberOf(baileys, pn)
      if (!phone) return
      const normalized = baileys.jidNormalizedUser(lid)
      if (this.allowedNumbers.has(phone) || this.pairedNumbers.has(phone)) {
        this.revokedLids.delete(normalized)
        this.learnedLid = normalized
      }
    })

    current.ev.on('creds.update', (update) => {
      if (this.closed || this.halted || this.socket !== current || !this.auth) return
      Object.assign(this.auth.creds, update)
      this.persisted.creds = JSON.stringify(this.auth.creds, baileys.BufferJSON.replacer)
      void this.scheduleSave()
    })

    current.ev.on('messages.upsert', (event) => {
      if (this.closed || this.halted || this.socket !== current) return
      if (event.requestId) return
      for (const msg of event.messages) {
        void this.handleIncomingMessage(msg, current)
      }
    })

    current.ev.on('connection.update', (update) => {
      if (this.closed || this.halted || this.socket !== current) return

      if (update.isNewLogin) {
        this.state = {
          ...this.state,
          state: 'connecting',
          qr: undefined,
          qrDataUrl: undefined,
          expiresAt: undefined,
        }
      } else if (update.qr) {
        const qr = update.qr
        const seq = ++this.qrSequence
        const expiresAt = new Date(Date.now() + QR_LIFETIME_MS).toISOString()
        void toDataURL(qr, { width: 224, margin: 2, errorCorrectionLevel: 'M' })
          .then((qrDataUrl) => {
            if (this.closed || this.halted || this.socket !== current || this.qrSequence !== seq) return
            this.state = {
              ...this.state,
              state: 'awaiting_scan',
              pairingId: this.pairingId,
              qr,
              qrDataUrl,
              expiresAt,
              error: undefined,
            }
          })
          .catch(() => {
            if (this.closed || this.halted || this.socket !== current || this.qrSequence !== seq) return
            this.state = {
              ...this.state,
              state: 'awaiting_scan',
              pairingId: this.pairingId,
              qr,
              expiresAt,
              error: undefined,
            }
          })
      }

      if (update.connection === 'open') {
        if (!this.refreshIdentity()) {
          this.stopFatal('failed', 'WhatsApp did not provide a usable account number. Start again to reconnect.')
          return
        }
        if (this.expiryTimer) {
          clearTimeout(this.expiryTimer)
          this.expiryTimer = null
        }
        this.attempt = 0
        this.available = true
        this.state = {
          ...this.state,
          state: 'connected',
          pairingId: this.pairingId,
          qr: undefined,
          qrDataUrl: undefined,
          expiresAt: undefined,
          error: undefined,
        }
        if (!this.linkedAt) {
          this.linkedAt = Date.now() - 2000
          this.persisted.intakeStart = this.linkedAt
          void this.scheduleSave()
        }
      }

      if (update.connection === 'close') {
        this.available = false
        const code = disconnectStatusCode(update.lastDisconnect?.error)
        if (code === baileys.DisconnectReason.loggedOut) {
          this.stopFatal('logged_out', `WhatsApp signed out this device (${String(code)}). Start again to link it.`)
          void this.clearPersisted()
        } else if (
          code === baileys.DisconnectReason.connectionReplaced
          || code === baileys.DisconnectReason.badSession
          || code === baileys.DisconnectReason.forbidden
          || code === baileys.DisconnectReason.multideviceMismatch
        ) {
          const reason = code === baileys.DisconnectReason.connectionReplaced
            ? 'WhatsApp replaced this connection with another session'
            : code === baileys.DisconnectReason.badSession
              ? 'WhatsApp rejected the saved device session'
              : code === baileys.DisconnectReason.forbidden
                ? 'WhatsApp refused this device'
                : 'WhatsApp rejected the device version'
          this.stopFatal('failed', `${reason} (${String(code)}). Select Start again to reconnect.`)
        } else {
          this.state = {
            ...this.state,
            state: 'disconnected',
            qr: undefined,
            qrDataUrl: undefined,
            expiresAt: undefined,
            error: `WhatsApp disconnected${code !== undefined ? ` (${String(code)})` : ''}. Reconnecting...`,
          }
          if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
          const delay = Math.min(60_000, 1000 * (2 ** Math.min(this.attempt++, 6)))
          this.reconnectTimer = setTimeout(() => {
            void this.connectSocket().catch((err: unknown) => {
              const msg = err instanceof Error ? err.message : String(err)
              this.stopFatal('failed', `Could not reconnect to WhatsApp: ${msg}`)
            })
          }, delay)
          this.reconnectTimer.unref()
        }
      }
    })
  }
}

/**
 * Install IPC handlers for the Desktop WhatsApp linked-device channel (n8n-io/nod Baileys flow).
 * @param userDataPath - Electron userData directory used to store WhatsApp device credentials.
 * @returns Controller with dispose() for app shutdown cleanup.
 */
export function installDesktopWhatsAppChannel(userDataPath: string): DesktopWhatsAppChannelController {
  const manager = new WhatsAppLinkedManager(userDataPath)

  ipcMain.handle(DESKTOP_IPC.whatsappStart, async (event, allowedUsers?: unknown) => {
    assertDesktopSender(event, ['app'])
    return await manager.start(typeof allowedUsers === 'string' ? allowedUsers : undefined)
  })

  ipcMain.handle(DESKTOP_IPC.whatsappStatus, (event) => {
    assertDesktopSender(event, ['app'])
    return manager.getStatus()
  })

  ipcMain.handle(DESKTOP_IPC.whatsappRestartPairing, async (event, pairingId?: unknown) => {
    assertDesktopSender(event, ['app'])
    return await manager.restartPairing(typeof pairingId === 'string' ? pairingId : undefined)
  })

  ipcMain.handle(DESKTOP_IPC.whatsappCancelPairing, async (event, pairingId?: unknown) => {
    assertDesktopSender(event, ['app'])
    return await manager.cancelPairing(typeof pairingId === 'string' ? pairingId : undefined)
  })

  ipcMain.handle(DESKTOP_IPC.whatsappDisconnect, async (event) => {
    assertDesktopSender(event, ['app'])
    return await manager.disconnect()
  })

  ipcMain.handle(DESKTOP_IPC.whatsappPoll, (event) => {
    assertDesktopSender(event, ['app'])
    return { messages: manager.pollMessages(), status: manager.getStatus() }
  })

  ipcMain.handle(
    DESKTOP_IPC.whatsappSend,
    async (event, threadId: unknown, text: unknown, replyToMessageId?: unknown) => {
      assertDesktopSender(event, ['app'])
      if (typeof threadId !== 'string' || typeof text !== 'string') {
        return { success: false, error: 'Invalid threadId or text.' }
      }
      return await manager.sendMessage(
        threadId,
        text,
        typeof replyToMessageId === 'string' ? replyToMessageId : undefined,
      )
    },
  )

  ipcMain.handle(DESKTOP_IPC.whatsappPresence, async (event, threadId: unknown) => {
    assertDesktopSender(event, ['app'])
    if (typeof threadId === 'string') {
      await manager.sendPresence(threadId)
    }
  })

  ipcMain.handle(DESKTOP_IPC.whatsappRenderQr, async (event, value: unknown, pairingCode?: unknown) => {
    assertDesktopSender(event, ['app'])
    if (typeof value !== 'string') throw new Error('QR payload must be a string.')
    if (typeof pairingCode === 'string' && pairingCode.trim()) {
      manager.registerPairingCode(pairingCode.trim())
    }
    return await manager.renderQr(value)
  })

  return {
    dispose: async () => {
      await manager.dispose()
    },
  }
}
