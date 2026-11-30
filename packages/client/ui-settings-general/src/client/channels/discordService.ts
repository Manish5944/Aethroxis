/**
 * Real Discord Bot Service connected to Aethroxis.
 * Connects to Discord Gateway WebSocket (v10) to receive and send messages in real time.
 * Inbound messages are dispatched into Aethroxis sessions titled "discord · <username/channel>".
 */

import { channelSessionBridge } from './channelBridge.ts'

interface DiscordMessage {
  id: string
  channel_id: string
  guild_id?: string
  author: {
    id: string
    username: string
    discriminator?: string
    bot?: boolean
  }
  content: string
}

interface DiscordGatewayPayload {
  op: number
  s?: number | null
  t?: string | null
  d?: unknown
}

class DiscordBotService {
  private ws: WebSocket | null = null
  private running = false
  private currentToken: string | null = null
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private sequence: number | null = null

  public start(botToken: string, allowedUsers?: string, guildId?: string): void {
    if (this.running && this.currentToken === botToken) {
      return
    }
    this.stop()

    this.running = true
    this.currentToken = botToken

    this.connectGateway(botToken, allowedUsers, guildId)
  }

  public stop(): void {
    this.running = false
    this.currentToken = null
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.ws) {
      try {
        this.ws.close()
      } catch {}
      this.ws = null
    }
  }

  private connectGateway(botToken: string, allowedUsers?: string, targetGuildId?: string): void {
    if (!this.running) return

    try {
      this.ws = new WebSocket('wss://gateway.discord.gg/?v=10&encoding=json')

      this.ws.onopen = () => {
        // Send Identify (Opcode 2)
        // Intents: GUILDS (1) + GUILD_MESSAGES (512) + DIRECT_MESSAGES (4096) + MESSAGE_CONTENT (32768) = 37377
        const identifyPayload = {
          op: 2,
          d: {
            token: botToken,
            intents: 37377,
            properties: {
              os: 'windows',
              browser: 'aethroxis',
              device: 'aethroxis',
            },
          },
        }
        this.ws?.send(JSON.stringify(identifyPayload))
      }

      this.ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data as string) as DiscordGatewayPayload
          if (typeof payload.s === 'number') {
            this.sequence = payload.s
          }

          // Opcode 10: Hello -> start heartbeat
          if (payload.op === 10) {
            const helloData = payload.d as { heartbeat_interval?: number } | null | undefined
            const interval = helloData?.heartbeat_interval || 41250
            if (this.heartbeatTimer) clearInterval(this.heartbeatTimer)
            this.heartbeatTimer = setInterval(() => {
              if (this.ws?.readyState === WebSocket.OPEN) {
                this.ws.send(JSON.stringify({ op: 1, d: this.sequence }))
              }
            }, interval)
            return
          }

          // Opcode 11: Heartbeat ACK
          if (payload.op === 11) {
            return
          }

          // Dispatch event (Opcode 0)
          if (payload.op === 0 && payload.t === 'MESSAGE_CREATE') {
            const msg = payload.d as DiscordMessage
            // Skip bot messages
            if (msg.author.bot) return
            // Guild filter if configured
            if (targetGuildId && msg.guild_id && msg.guild_id !== targetGuildId) return

            void this.handleDiscordMessage(botToken, msg, allowedUsers)
          }
        } catch (e) {
          console.warn('[discord-bot] failed to parse gateway event:', e)
        }
      }

      this.ws.onclose = () => {
        if (this.heartbeatTimer) clearInterval(this.heartbeatTimer)
        if (this.running) {
          this.reconnectTimer = setTimeout(() => {
            this.connectGateway(botToken, allowedUsers, targetGuildId)
          }, 5000)
        }
      }

      this.ws.onerror = (err) => {
        console.warn('[discord-bot] gateway connection error:', err)
      }
    } catch (e) {
      console.warn('[discord-bot] failed to create WebSocket:', e)
      this.reconnectTimer = setTimeout(() => {
        this.connectGateway(botToken, allowedUsers, targetGuildId)
      }, 8000)
    }
  }

  private async handleDiscordMessage(
    botToken: string,
    message: DiscordMessage,
    allowedUsers?: string,
  ): Promise<void> {
    const text = message.content.trim()
    if (!text) return

    const authorName = message.author.username
    const authorId = message.author.id

    // Check allowed users if configured
    if (allowedUsers && allowedUsers.trim()) {
      const allowed = allowedUsers
        .split(',')
        .map(u => u.trim().toLowerCase())
        .filter(Boolean)
      const isAllowed = allowed.includes('*') ||
        allowed.includes(authorId.toLowerCase()) ||
        allowed.includes(authorName.toLowerCase())

      if (!isAllowed) return
    }

    // Trigger typing indicator in Discord channel
    await fetch(`https://discord.com/api/v10/channels/${message.channel_id}/typing`, {
      method: 'POST',
      headers: { Authorization: `Bot ${botToken}` },
    }).catch(() => {})

    // Process through universal channel bridge
    await channelSessionBridge.processInboundMessage({
      channel: 'discord',
      chatId: message.channel_id,
      senderName: authorName,
      text,
      onTyping: () => {
        fetch(`https://discord.com/api/v10/channels/${message.channel_id}/typing`, {
          method: 'POST',
          headers: { Authorization: `Bot ${botToken}` },
        }).catch(() => {})
      },
      sendReply: async (replyText: string) => {
        await this.sendMessage(botToken, message.channel_id, replyText)
      },
    })
  }

  public async sendMessage(botToken: string, channelId: string, text: string): Promise<void> {
    try {
      // Discord message length limit is 2000 chars
      const chunks = []
      let remaining = text
      while (remaining.length > 0) {
        if (remaining.length <= 1900) {
          chunks.push(remaining)
          break
        }
        let splitIndex = remaining.lastIndexOf('\n', 1900)
        if (splitIndex < 500) splitIndex = 1900
        chunks.push(remaining.slice(0, splitIndex))
        remaining = remaining.slice(splitIndex).trim()
      }

      for (const chunk of chunks) {
        await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
          method: 'POST',
          headers: {
            Authorization: `Bot ${botToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ content: chunk }),
        })
      }
    } catch (e) {
      console.warn('[discord-bot] failed to send message:', e)
    }
  }
}

export const discordBotService = new DiscordBotService()
