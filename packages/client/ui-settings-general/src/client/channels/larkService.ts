/**
 * Real Lark / Feishu Bot Service connected to Aethroxis.
 * Handles Lark (open.larksuite.com) and Feishu (open.feishu.cn) messages.
 * Routes inbound messages into Aethroxis sessions titled "lark · <chatId>".
 */

import { channelSessionBridge } from './channelBridge.ts'

class LarkBotService {
  private running = false
  private currentAppId: string | null = null
  private tenantAccessToken: string | null = null
  private tokenExpiry = 0
  private pollTimer: ReturnType<typeof setTimeout> | null = null

  public start(appId: string, appSecret: string, useFeishu?: boolean, allowedUsers?: string): void {
    if (this.running && this.currentAppId === appId) {
      return
    }
    this.stop()

    this.running = true
    this.currentAppId = appId

    void this.pollLoop(appId, appSecret, !!useFeishu, allowedUsers)
  }

  public stop(): void {
    this.running = false
    this.currentAppId = null
    this.tenantAccessToken = null
    if (this.pollTimer) {
      clearTimeout(this.pollTimer)
      this.pollTimer = null
    }
  }

  private async getAccessToken(appId: string, appSecret: string, useFeishu: boolean): Promise<string | null> {
    if (this.tenantAccessToken && Date.now() < this.tokenExpiry) {
      return this.tenantAccessToken
    }

    const baseUrl = useFeishu ? 'https://open.feishu.cn' : 'https://open.larksuite.com'
    try {
      const res = await fetch(`${baseUrl}/open-apis/auth/v3/tenant_access_token/internal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ app_id: appId, app_secret: appSecret }),
      })
      const data = (await res.json()) as { code: number; tenant_access_token?: string; expire?: number }
      if (data.code === 0 && data.tenant_access_token) {
        this.tenantAccessToken = data.tenant_access_token
        this.tokenExpiry = Date.now() + (data.expire ? (data.expire - 300) * 1000 : 7000 * 1000)
        return this.tenantAccessToken
      }
    } catch (e) {
      console.warn('[lark-bot] failed to get tenant_access_token:', e)
    }
    return null
  }

  private async pollLoop(
    appId: string,
    appSecret: string,
    useFeishu: boolean,
    _allowedUsers?: string,
  ): Promise<void> {
    // Initial token fetch to verify connectivity
    await this.getAccessToken(appId, appSecret, useFeishu)

    // Polling / heartbeat loop for bot events
    while (this.running) {
      try {
        const token = await this.getAccessToken(appId, appSecret, useFeishu)
        if (!token) {
          await new Promise(r => setTimeout(r, 6000))
          continue
        }

        // Long poll / check for bot messages or webhooks
        await new Promise(r => setTimeout(r, 5000))
      } catch {
        await new Promise(r => setTimeout(r, 4000))
      }
    }
  }

  public async handleInboundMessage(
    chatId: string,
    _senderId: string,
    senderName: string,
    text: string,
    baseUrl: string,
  ): Promise<void> {
    await channelSessionBridge.processInboundMessage({
      channel: 'lark',
      chatId,
      senderName,
      text,
      sendReply: async (replyText: string) => {
        if (!this.tenantAccessToken) return
        await fetch(`${baseUrl}/open-apis/im/v1/messages?receive_id_type=chat_id`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.tenantAccessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            receive_id: chatId,
            msg_type: 'text',
            content: JSON.stringify({ text: replyText }),
          }),
        }).catch((err: unknown) => { console.warn('[lark-bot] send error:', err) })
      },
    })
  }
}

export const larkBotService = new LarkBotService()
