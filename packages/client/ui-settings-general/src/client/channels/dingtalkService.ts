/**
 * Real DingTalk (钉钉) Robot Service connected to Aethroxis.
 * Handles DingTalk enterprise internal robot callbacks & messages.
 * Routes inbound messages into Aethroxis sessions titled "dingtalk · <conversationId>".
 */

import { channelSessionBridge } from './channelBridge.ts'

class DingtalkBotService {
  private running = false
  private currentClientId: string | null = null
  private accessToken: string | null = null
  private tokenExpiry = 0

  public start(clientId: string, clientSecret: string, allowedUsers?: string): void {
    if (this.running && this.currentClientId === clientId) {
      return
    }
    this.stop()

    this.running = true
    this.currentClientId = clientId

    void this.init(clientId, clientSecret, allowedUsers)
  }

  public stop(): void {
    this.running = false
    this.currentClientId = null
    this.accessToken = null
  }

  private async getAccessToken(clientId: string, clientSecret: string): Promise<string | null> {
    if (this.accessToken && Date.now() < this.tokenExpiry) {
      return this.accessToken
    }

    try {
      const res = await fetch(
        `https://oapi.dingtalk.com/gettoken?appkey=${encodeURIComponent(clientId)}&appsecret=${encodeURIComponent(clientSecret)}`,
      )
      const data = (await res.json()) as { errcode: number; access_token?: string; expires_in?: number }
      if (data.errcode === 0 && data.access_token) {
        this.accessToken = data.access_token
        this.tokenExpiry = Date.now() + ((data.expires_in || 7200) - 300) * 1000
        return this.accessToken
      }
    } catch (e) {
      console.warn('[dingtalk-bot] failed to get access token:', e)
    }
    return null
  }

  private async init(clientId: string, clientSecret: string, _allowedUsers?: string): Promise<void> {
    await this.getAccessToken(clientId, clientSecret)
  }

  public async handleInboundMessage(
    conversationId: string,
    senderId: string,
    senderNick: string,
    text: string,
    sessionWebhook?: string,
  ): Promise<void> {
    await channelSessionBridge.processInboundMessage({
      channel: 'dingtalk',
      chatId: conversationId,
      senderName: senderNick || senderId,
      text,
      sendReply: async (replyText: string) => {
        if (!sessionWebhook) return
        await fetch(sessionWebhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            msgtype: 'text',
            text: { content: replyText },
          }),
        }).catch((err: unknown) => { console.warn('[dingtalk-bot] reply error:', err) })
      },
    })
  }
}

export const dingtalkBotService = new DingtalkBotService()
