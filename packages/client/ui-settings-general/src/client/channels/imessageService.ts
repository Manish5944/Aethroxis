/**
 * iMessage Channel Service connected to Aethroxis.
 * Routes macOS Messages / iMessage threads into Aethroxis sessions titled "imessage · <contact>".
 */

import { channelSessionBridge } from './channelBridge.ts'

class IMessageService {
  private running = false

  public start(_credentials: Record<string, string>): void {
    this.running = true
  }

  public stop(): void {
    this.running = false
  }

  public async handleInboundMessage(
    senderContact: string,
    senderName: string,
    text: string,
    sendReplyCallback: (replyText: string) => Promise<void>,
  ): Promise<void> {
    if (!this.running) return
    await channelSessionBridge.processInboundMessage({
      channel: 'imessage',
      chatId: senderContact,
      senderName: senderName || senderContact,
      text,
      sendReply: async (replyText: string) => {
        await sendReplyCallback(replyText)
      },
    })
  }
}

export const imessageService = new IMessageService()
