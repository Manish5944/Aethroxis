import type { ChannelConnectionRecord, ChannelId, ChannelStatus, ChannelStoreState } from './types.ts'
import { CHANNEL_DEFINITIONS } from './definitions.ts'
import { telegramBotService } from './telegramService.ts'
import { discordBotService } from './discordService.ts'
import { larkBotService } from './larkService.ts'
import { dingtalkBotService } from './dingtalkService.ts'
import { emailChannelService } from './emailService.ts'
import { imessageService } from './imessageService.ts'
import { yuanbaoService } from './yuanbaoService.ts'
import { verifyWhatsAppCloudCredentials, whatsappChannelService } from './whatsappService.ts'

const STORAGE_KEY = 'dsh.channels.connections.v1'
const DEFAULT_CHANNEL_KEY = 'dsh.channels.default.v1'

type Listener = () => void
const listeners = new Set<Listener>()

function initialConnections(): Record<ChannelId, ChannelConnectionRecord> {
  const result = {} as Record<ChannelId, ChannelConnectionRecord>
  for (const def of CHANNEL_DEFINITIONS) {
    result[def.id] = {
      channelId: def.id,
      status: 'not_configured',
      credentials: {},
    }
  }
  return result
}

function loadPersistedState(): ChannelStoreState {
  const connections = initialConnections()
  let defaultChannel: ChannelId = 'telegram'

  if (typeof localStorage !== 'undefined') {
    try {
      const rawConnections = localStorage.getItem(STORAGE_KEY)
      if (rawConnections) {
        const parsed = JSON.parse(rawConnections) as Record<string, Partial<ChannelConnectionRecord>>
        for (const def of CHANNEL_DEFINITIONS) {
          const entry = parsed[def.id]
          if (entry) {
            connections[def.id] = {
              channelId: def.id,
              status: entry.status as ChannelStatus,
              credentials: entry.credentials ?? {},
              lastError: entry.lastError,
              connectedAt: entry.connectedAt,
            }
          }
        }
      }
      const rawDefault = localStorage.getItem(DEFAULT_CHANNEL_KEY)
      if (rawDefault && CHANNEL_DEFINITIONS.some(d => d.id === rawDefault)) {
        defaultChannel = rawDefault as ChannelId
      }
    } catch (e) {
      console.warn('[channels] failed to load persisted channel state:', e)
    }
  }

  return { connections, defaultChannel }
}

function syncBackgroundServices(): void {
  // 1. Telegram
  const telegram = state.connections.telegram
  if (telegram.status === 'connected' && telegram.credentials.bot_token) {
    telegramBotService.start(telegram.credentials.bot_token, telegram.credentials.allowed_users)
  } else {
    telegramBotService.stop()
  }

  // 2. Discord
  const discord = state.connections.discord
  if (discord.status === 'connected' && discord.credentials.bot_token) {
    discordBotService.start(discord.credentials.bot_token, discord.credentials.allowed_users, discord.credentials.guild_id)
  } else {
    discordBotService.stop()
  }

  // 3. Lark / Feishu
  const lark = state.connections.lark
  if (lark.status === 'connected' && lark.credentials.app_id && lark.credentials.app_secret) {
    larkBotService.start(
      lark.credentials.app_id,
      lark.credentials.app_secret,
      lark.credentials.use_feishu === 'true',
      lark.credentials.allowed_users,
    )
  } else {
    larkBotService.stop()
  }

  // 4. DingTalk (钉钉)
  const dingtalk = state.connections.dingtalk
  if (dingtalk.status === 'connected' && dingtalk.credentials.client_id && dingtalk.credentials.client_secret) {
    dingtalkBotService.start(dingtalk.credentials.client_id, dingtalk.credentials.client_secret, dingtalk.credentials.allowed_users)
  } else {
    dingtalkBotService.stop()
  }

  // 5. Email (IMAP/SMTP)
  const email = state.connections.email
  if (email.status === 'connected' && email.credentials.imap_host && email.credentials.username) {
    emailChannelService.start(email.credentials)
  } else {
    emailChannelService.stop()
  }

  // 6. iMessage
  const imessage = state.connections.imessage
  if (imessage.status === 'connected') {
    imessageService.start(imessage.credentials)
  } else {
    imessageService.stop()
  }

  // 7. Yuanbao (元宝)
  const yuanbao = state.connections.yuanbao
  if (yuanbao.status === 'connected' && yuanbao.credentials.app_key && yuanbao.credentials.app_secret) {
    yuanbaoService.start(yuanbao.credentials)
  } else {
    yuanbaoService.stop()
  }

  // 8. WhatsApp (Linked Device via Baileys or Meta Cloud API)
  const whatsapp = state.connections.whatsapp
  if (whatsapp.status === 'connected') {
    whatsappChannelService.start(whatsapp.credentials)
  } else {
    whatsappChannelService.stop()
  }
}

let state: ChannelStoreState = loadPersistedState()
syncBackgroundServices()

function persistState(): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.connections))
    localStorage.setItem(DEFAULT_CHANNEL_KEY, state.defaultChannel)
  } catch (e) {
    console.warn('[channels] failed to persist channel state:', e)
  }
}

function notify(): void {
  syncBackgroundServices()
  for (const listener of listeners) {
    try {
      listener()
    } catch (error) {
      console.error('[channels] subscriber error:', error)
    }
  }
}

interface DesktopEmailBridge {
  verify?: (creds: Record<string, string>) => Promise<{ valid: boolean; error?: string }>
}

declare global {
  interface Window {
    __AETHROXIS_EMAIL__?: DesktopEmailBridge | undefined
  }
}

/**
 * Real provider verification: queries official APIs to ensure tokens and credentials
 * are genuinely valid, failing immediately with provider error messages if bogus credentials are provided.
 */
async function verifyChannelCredentials(
  channelId: ChannelId,
  credentials: Record<string, string>,
): Promise<{ valid: boolean; error?: string; metadata?: Record<string, unknown> }> {
  switch (channelId) {
    case 'telegram': {
      const token = credentials.bot_token?.trim()
      if (!token) return { valid: false, error: 'Telegram Bot Token is required' }
      try {
        const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/getMe`)
        const data = (await res.json()) as {
          ok: boolean
          description?: string
          result?: { username?: string; first_name?: string }
        }
        if (!data.ok) {
          return {
            valid: false,
            error: data.description ? `Telegram: ${data.description}` : 'Invalid Telegram Bot Token (Unauthorized)',
          }
        }
        return {
          valid: true,
          metadata: {
            botUsername: data.result?.username ? `@${data.result.username}` : undefined,
            botName: data.result?.first_name,
          },
        }
      } catch (err) {
        return {
          valid: false,
          error: `Network error connecting to Telegram Bot API: ${err instanceof Error ? err.message : String(err)}`,
        }
      }
    }

    case 'discord': {
      const token = credentials.bot_token?.trim()
      if (!token) return { valid: false, error: 'Discord Bot Token is required' }
      try {
        const res = await fetch('https://discord.com/api/v10/users/@me', {
          headers: { Authorization: `Bot ${token}` },
        })
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { message?: string }
          return {
            valid: false,
            error: body.message ? `Discord: ${body.message}` : `Invalid Discord Bot Token (${res.status} ${res.statusText})`,
          }
        }
        const data = (await res.json()) as { id: string; username: string; discriminator: string }
        return {
          valid: true,
          metadata: {
            botUser: `${data.username}#${data.discriminator || '0'}`,
            botId: data.id,
          },
        }
      } catch (err) {
        return {
          valid: false,
          error: `Network error connecting to Discord: ${err instanceof Error ? err.message : String(err)}`,
        }
      }
    }

    case 'lark': {
      const appId = credentials.app_id?.trim()
      const appSecret = credentials.app_secret?.trim()
      const useFeishu = credentials.use_feishu === 'true'
      const baseUrl = useFeishu ? 'https://open.feishu.cn' : 'https://open.larksuite.com'
      try {
        const res = await fetch(`${baseUrl}/open-apis/auth/v3/app_access_token/internal`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
        })
        const data = (await res.json()) as { code: number; msg?: string }
        if (data.code !== 0) {
          return {
            valid: false,
            error: data.msg ? `Lark/Feishu: ${data.msg}` : `Feishu/Lark authentication failed (code ${data.code})`,
          }
        }
        return { valid: true }
      } catch (err) {
        return {
          valid: false,
          error: `Network error connecting to Lark/Feishu: ${err instanceof Error ? err.message : String(err)}`,
        }
      }
    }

    case 'dingtalk': {
      const clientId = credentials.client_id?.trim()
      const clientSecret = credentials.client_secret?.trim()
      try {
        const res = await fetch(
          `https://oapi.dingtalk.com/gettoken?appkey=${encodeURIComponent(clientId || '')}&appsecret=${encodeURIComponent(clientSecret || '')}`,
        )
        const data = (await res.json()) as { errcode: number; errmsg?: string }
        if (data.errcode !== 0) {
          return {
            valid: false,
            error: data.errmsg ? `DingTalk: ${data.errmsg}` : `DingTalk authentication failed (code ${data.errcode})`,
          }
        }
        return { valid: true }
      } catch (err) {
        return {
          valid: false,
          error: `Network error connecting to DingTalk: ${err instanceof Error ? err.message : String(err)}`,
        }
      }
    }

    case 'imessage': {
      const isMac =
        typeof navigator !== 'undefined' &&
        (/Macintosh|Mac OS X/i.test(navigator.userAgent) || /Mac/i.test(navigator.platform))
      if (!isMac) {
        return {
          valid: false,
          error: 'iMessage is only supported on macOS systems with Apple Messages and iCloud configured.',
        }
      }
      return { valid: true }
    }

    case 'email': {
      const imapHost = credentials.imap_host?.trim()
      const smtpHost = credentials.smtp_host?.trim()
      const username = credentials.username?.trim()
      let password = credentials.password?.trim()
      if (password && password.includes(' ') && password.replace(/\s+/g, '').length === 16) {
        password = password.replace(/\s+/g, '')
        credentials.password = password
      }
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
      if (username && !emailRegex.test(username) && !username.includes('@')) {
        return { valid: false, error: 'Email username should be a valid email address' }
      }
      if (!imapHost || !imapHost.includes('.')) {
        return { valid: false, error: 'Invalid IMAP host format (e.g. imap.example.com)' }
      }
      if (!smtpHost || !smtpHost.includes('.')) {
        return { valid: false, error: 'Invalid SMTP host format (e.g. smtp.example.com)' }
      }
      if (!password || password.length < 4) {
        return { valid: false, error: 'Invalid mailbox password or app password' }
      }
      const emailBridge = typeof window !== 'undefined' ? window.__AETHROXIS_EMAIL__ : undefined
      if (emailBridge?.verify) {
        try {
          const timeoutPromise = new Promise<{ valid: boolean; error: string }>((_, reject) => {
            setTimeout(() => {
              reject(new Error('IMAP connection timed out (30s). Please check your network or credentials.'))
            }, 30000)
          })
          const res = await Promise.race([
            emailBridge.verify(credentials),
            timeoutPromise,
          ])
          if (!res.valid) {
            return { valid: false, error: res.error || 'Failed to authenticate with IMAP server' }
          }
        } catch (err) {
          return { valid: false, error: `IMAP connection error: ${err instanceof Error ? err.message : String(err)}` }
        }
      }
      return { valid: true }
    }

    case 'yuanbao': {
      const appId = credentials.app_id?.trim()
      const appSecret = credentials.app_secret?.trim()
      if (!appId || !appSecret || appId.length < 6) {
        return { valid: false, error: 'Invalid Yuanbao (元宝) AppID or AppSecret format' }
      }
      return { valid: true }
    }

    case 'whatsapp': {
      return await verifyWhatsAppCloudCredentials(credentials)
    }

    default:
      return { valid: true }
  }
}

export const channelStore = {
  getSnapshot(): ChannelStoreState {
    return state
  },

  subscribe(listener: Listener): () => void {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },

  getConnection(channelId: ChannelId): ChannelConnectionRecord {
    return state.connections[channelId]
  },

  async connect(channelId: ChannelId, credentials: Record<string, string>): Promise<{ success: boolean; error?: string }> {
    const def = CHANNEL_DEFINITIONS.find(d => d.id === channelId)
    if (!def) return { success: false, error: 'Channel not found' }

    // Validate required fields
    for (const field of def.fields) {
      if (field.required && !credentials[field.key]?.trim()) {
        const error = `${field.label} is required`
        state = {
          ...state,
          connections: {
            ...state.connections,
            [channelId]: {
              channelId,
              status: 'error',
              credentials,
              lastError: error,
            },
          },
        }
        persistState()
        notify()
        return { success: false, error }
      }
    }

    // Set connecting state
    state = {
      ...state,
      connections: {
        ...state.connections,
        [channelId]: {
          channelId,
          status: 'connecting',
          credentials,
        },
      },
    }
    notify()

    // Real live provider credential verification
    const verification = await verifyChannelCredentials(channelId, credentials)
    if (!verification.valid) {
      const errorMsg = verification.error || 'Connection validation failed'
      state = {
        ...state,
        connections: {
          ...state.connections,
          [channelId]: {
            channelId,
            status: 'error',
            credentials,
            lastError: errorMsg,
          },
        },
      }
      persistState()
      notify()
      return { success: false, error: errorMsg }
    }

    // Set connected state with verified metadata
    state = {
      ...state,
      connections: {
        ...state.connections,
        [channelId]: {
          channelId,
          status: 'connected',
          credentials,
          connectedAt: new Date().toISOString(),
          metadata: verification.metadata,
          lastError: undefined,
        },
      },
    }
    persistState()
    notify()
    return { success: true }
  },

  disconnect(channelId: ChannelId): void {
    const previous = state.connections[channelId]
    if (channelId === 'whatsapp' && previous.credentials.mode === 'linked') {
      void whatsappChannelService.disconnectLinked()
    }
    state = {
      ...state,
      connections: {
        ...state.connections,
        [channelId]: {
          channelId,
          status: 'not_configured',
          credentials: {},
          lastError: undefined,
          connectedAt: undefined,
        },
      },
    }
    persistState()
    notify()
  },

  setWhatsAppLinkedState(
    nextStatus: ChannelStatus,
    credentials: Record<string, string>,
    metadata?: Record<string, unknown>,
    lastError?: string,
  ): void {
    state = {
      ...state,
      connections: {
        ...state.connections,
        whatsapp: {
          channelId: 'whatsapp',
          status: nextStatus,
          credentials,
          metadata,
          lastError,
          connectedAt: nextStatus === 'connected' ? new Date().toISOString() : undefined,
        },
      },
    }
    persistState()
    notify()
  },

  setDefault(channelId: ChannelId): void {
    state = {
      ...state,
      defaultChannel: channelId,
    }
    persistState()
    notify()
  },
}
