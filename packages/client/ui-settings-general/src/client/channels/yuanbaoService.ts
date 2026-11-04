/**
 * Tencent Yuanbao (元宝) Channel Service connected to Aethroxis.
 * Routes Yuanbao messages into Aethroxis sessions titled "yuanbao · <chatId>".
 */

import { channelSessionBridge } from './channelBridge.ts'

class YuanbaoService {
  private running = false
  private currentAppKey: string | null = null

  public start(credentials: Record<string, string>): void {
    if (this.running && this.currentAppKey === credentials.app_key) {
      return
    }
    this.stop()

    this.running = true
    this.currentAppKey = credentials.app_key || null
  }

  public stop(): void {
    this.running = false
    this.currentAppKey = null
  }

  public async handleInboundMessage(
    chatId: string,
    senderName: string,
    text: string,
    sendReplyCallback: (replyText: string) => Promise<void>,
  ): Promise<void> {
    if (!this.running) return
    await channelSessionBridge.processInboundMessage({
      channel: 'yuanbao',
      chatId,
      senderName,
      text,
      sendReply: async (replyText: string) => {
        await sendReplyCallback(replyText)
      },
    })
  }
}

export const yuanbaoService = new YuanbaoService()
