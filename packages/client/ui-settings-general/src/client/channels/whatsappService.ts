/**
 * WhatsApp Channel Service modeled on n8n-io/nod's WhatsApp integration.
 * - Supports Linked Device (Baileys QR pairing via Desktop IPC bridge `window.__AETHROXIS_WHATSAPP__`).
 * - Supports Meta WhatsApp Cloud API verification & outbound messaging via Graph API v21.0.
 * - Routes incoming WhatsApp messages through `channelSessionBridge` into Aethroxis sessions
 *   titled "whatsapp · <sender>" and delivers assistant replies back to WhatsApp.
 */

import { channelSessionBridge } from './channelBridge.ts'

export type WhatsAppLinkState =
  | 'idle'
  | 'connecting'
  | 'awaiting_scan'
  | 'connected'
  | 'disconnected'
  | 'logged_out'
  | 'expired'
  | 'failed'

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

export interface InboundWhatsAppMessage {
  readonly id: string
  readonly senderId: string
  readonly threadId: string
  readonly senderName?: string | undefined
  readonly text: string
  readonly sentAt: number
  readonly replyToMessageId?: string | undefined
}

export interface DesktopWhatsAppBridge {
  startPairing: (allowedUsers?: string) => Promise<WhatsAppLinkStatus>
  getStatus: () => Promise<WhatsAppLinkStatus>
  restartPairing: (pairingId?: string) => Promise<WhatsAppLinkStatus>
  cancelPairing: (pairingId?: string) => Promise<boolean>
  disconnect: () => Promise<WhatsAppLinkStatus>
  poll: () => Promise<{ messages: InboundWhatsAppMessage[]; status: WhatsAppLinkStatus }>
  send: (threadId: string, text: string, replyToMessageId?: string) => Promise<{ success: boolean; error?: string }>
  sendPresence: (threadId: string) => Promise<void>
  renderQr: (value: string, pairingCode?: string) => Promise<string>
}

declare global {
  interface Window {
    __AETHROXIS_WHATSAPP__?: DesktopWhatsAppBridge | undefined
  }
}

export function getDesktopWhatsAppBridge(): DesktopWhatsAppBridge | undefined {
  if (typeof window === 'undefined') return undefined
  return window.__AETHROXIS_WHATSAPP__
}

export async function verifyWhatsAppCloudCredentials(
  credentials: Record<string, string>,
): Promise<{ valid: boolean; error?: string; metadata?: Record<string, unknown> }> {
  if (credentials.policy_confirmed !== 'true') {
    return { valid: false, error: 'Please confirm that you have checked the WhatsApp Business terms.' }
  }
  const phoneNumberId = credentials.phone_number_id?.trim() ?? ''
  const allowedNumber = credentials.allowed_number?.trim() ?? ''
  const accessToken = credentials.access_token?.trim() ?? ''
  const appSecret = credentials.app_secret?.trim() ?? ''
  const verifyToken = credentials.verify_token?.trim() ?? ''
  const webhookUrl = credentials.webhook_url?.trim() ?? ''

  if (!/^\d+$/.test(phoneNumberId)) {
    return { valid: false, error: 'Business Phone Number ID must contain digits only.' }
  }
  if (!/^\d{7,15}$/.test(allowedNumber)) {
    return { valid: false, error: 'Your WhatsApp Number must be 7 to 15 international digits without +.' }
  }
  if (!accessToken) {
    return { valid: false, error: 'Business Access Token is required.' }
  }
  if (!appSecret) {
    return { valid: false, error: 'Meta App Secret is required.' }
  }
  if (!/^[A-Za-z0-9_-]{16,256}$/.test(verifyToken)) {
    return { valid: false, error: 'Webhook Verification Token must be 16–256 letters, digits, underscores, or hyphens.' }
  }
  if (webhookUrl && !webhookUrl.startsWith('https://')) {
    return { valid: false, error: 'Public HTTPS Callback URL must start with https://.' }
  }

  try {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}?fields=id,display_phone_number,verified_name`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
    )
    const body = (await res.json().catch(() => ({}))) as {
      id?: string
      display_phone_number?: string
      verified_name?: string
      error?: { message?: string }
    }
    if (!res.ok || !body.id) {
      return {
        valid: false,
        error: body.error?.message
          ? `Meta Cloud API: ${body.error.message}`
          : `Meta Cloud API rejected credentials (${String(res.status)} ${res.statusText}).`,
      }
    }
    return {
      valid: true,
      metadata: {
        mode: 'cloud',
        phoneNumberId: body.id,
        accountHandle: body.display_phone_number,
        accountName: body.verified_name,
      },
    }
  } catch (err) {
    return {
      valid: false,
      error: `Network error connecting to Meta Graph API: ${err instanceof Error ? err.message : String(err)}`,
    }
  }
}

export async function sendWhatsAppCloudMessage(
  credentials: Record<string, string>,
  toDigits: string,
  text: string,
  replyToMessageId?: string,
): Promise<void> {
  const phoneNumberId = credentials.phone_number_id?.trim() ?? ''
  const accessToken = credentials.access_token?.trim() ?? ''
  if (!phoneNumberId || !accessToken) return

  const payload: Record<string, unknown> = {
    messaging_product: 'whatsapp',
    to: toDigits,
    type: 'text',
    text: { body: text },
  }
  if (replyToMessageId) {
    payload.context = { message_id: replyToMessageId }
  }

  const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`Meta Cloud API send failed (${String(res.status)}): ${detail}`)
  }
}

function generatePairingCode(): string {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/u, '')
}

class WhatsAppChannelService {
  private running = false
  private pollTimer: ReturnType<typeof setTimeout> | null = null
  private allowedNumbers = ''
  private processedIds = new Set<string>()
  private statusListeners = new Set<(status: WhatsAppLinkStatus) => void>()

  public subscribeStatus(listener: (status: WhatsAppLinkStatus) => void): () => void {
    this.statusListeners.add(listener)
    return () => {
      this.statusListeners.delete(listener)
    }
  }

  private emitStatus(status: WhatsAppLinkStatus): void {
    for (const listener of this.statusListeners) {
      try {
        listener(status)
      } catch {
        // Ignore subscriber error
      }
    }
  }

  public start(credentials: Record<string, string>): void {
    const mode = credentials.mode ?? 'cloud'
    if (mode !== 'linked') {
      this.stop()
      return
    }
    this.allowedNumbers = credentials.allowed_number?.trim() ?? ''
    if (this.running) return
    this.running = true

    const bridge = getDesktopWhatsAppBridge()
    if (bridge) {
      void bridge.startPairing(this.allowedNumbers).then((status) => {
        this.emitStatus(status)
      }).catch(() => undefined)
    }
    void this.pollLoop()
  }

  public stop(): void {
    this.running = false
    if (this.pollTimer) {
      clearTimeout(this.pollTimer)
      this.pollTimer = null
    }
  }

  public async disconnectLinked(): Promise<void> {
    this.stop()
    const bridge = getDesktopWhatsAppBridge()
    if (bridge) {
      await bridge.disconnect().catch(() => undefined)
    }
  }

  public async createSecondaryPhonePairing(accountHandle: string): Promise<{
    url: string
    qrDataUrl: string
    expiresAt: string
  } | null> {
    const bridge = getDesktopWhatsAppBridge()
    const digits = accountHandle.replace(/[^\d]/g, '')
    if (!bridge || !/^\d{7,15}$/.test(digits)) return null
    const code = generatePairingCode()
    const url = `https://wa.me/${digits}?text=${code}`
    const qrDataUrl = await bridge.renderQr(url, code)
    return {
      url,
      qrDataUrl,
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    }
  }

  private async pollLoop(): Promise<void> {
    while (this.running) {
      const bridge = getDesktopWhatsAppBridge()
      if (!bridge) {
        await new Promise<void>((resolve) => {
          this.pollTimer = setTimeout(resolve, 4000)
        })
        continue
      }

      try {
        const { messages, status } = await bridge.poll()
        this.emitStatus(status)

        for (const msg of messages) {
          if (this.processedIds.has(msg.id)) continue
          this.processedIds.add(msg.id)
          if (this.processedIds.size > 1000) {
            const first = this.processedIds.values().next().value
            if (first !== undefined) this.processedIds.delete(first)
          }

          void channelSessionBridge.processInboundMessage({
            channel: 'whatsapp',
            chatId: msg.threadId,
            senderName: msg.senderName || `+${msg.senderId}`,
            text: msg.text,
            onTyping: () => {
              void bridge.sendPresence(msg.threadId)
            },
            sendReply: async (replyText: string) => {
              const res = await bridge.send(msg.threadId, replyText, msg.id)
              if (!res.success && res.error) {
                console.error('[whatsapp-channel] send failed:', res.error)
              }
            },
          })
        }
      } catch (err) {
        console.warn('[whatsapp-channel] poll error:', err)
      }

      await new Promise<void>((resolve) => {
        this.pollTimer = setTimeout(resolve, 1500)
      })
    }
  }
}

export const whatsappChannelService = new WhatsAppChannelService()
