/**
 * Email (IMAP/SMTP) Channel Service connected to Aethroxis.
 * - Polls IMAP mailbox for unread emails from allowed senders.
 * - Routes incoming emails into Aethroxis sessions titled "email · <sender>".
 * - Automatically opens/navigates to that session in the sidebar & chat view.
 * - Submits user prompts into the session where the actively selected model runs the turn.
 * - Sends assistant responses back via SMTP to the original sender with matching subject & threading.
 */

import { channelSessionBridge } from './channelBridge.ts'

interface InboundEmailRecord {
  uid: number
  fromEmail: string
  fromName: string
  subject: string
  body: string
  date?: string
  messageId?: string
}

class EmailChannelService {
  private running = false
  private currentUsername: string | null = null
  private pollTimer: ReturnType<typeof setTimeout> | null = null
  private lastSeenUid = 0
  private isPolling = false

  public start(credentials: Record<string, string>): void {
    if (this.running && this.currentUsername === credentials.username) {
      return
    }
    this.stop()

    this.running = true
    this.currentUsername = credentials.username || null

    if (typeof localStorage !== 'undefined' && this.currentUsername) {
      const saved = localStorage.getItem(`dsh.channels.email.lastUid.${this.currentUsername}`)
      if (saved) {
        const parsed = parseInt(saved, 10)
        if (!isNaN(parsed)) this.lastSeenUid = parsed
      }
    }

    void this.pollLoop(credentials)
  }

  public stop(): void {
    this.running = false
    this.currentUsername = null
    if (this.pollTimer) {
      clearTimeout(this.pollTimer)
      this.pollTimer = null
    }
    this.isPolling = false
  }

  private saveLastUid(uid: number): void {
    if (uid > this.lastSeenUid) {
      this.lastSeenUid = uid
      if (typeof localStorage !== 'undefined' && this.currentUsername) {
        try {
          localStorage.setItem(`dsh.channels.email.lastUid.${this.currentUsername}`, String(uid))
        } catch {}
      }
    }
  }

  private isRunning(): boolean {
    return this.running
  }

  private async pollLoop(credentials: Record<string, string>): Promise<void> {
    while (this.running) {
      if (!this.isPolling) {
        this.isPolling = true
        try {
          await this.checkMailbox(credentials)
        } catch (err) {
          console.warn('[email-channel] mailbox poll error:', err)
        } finally {
          this.isPolling = false
        }
      }

      if (!this.isRunning()) break
      // Poll every 8 seconds
      await new Promise<void>((resolve) => {
        this.pollTimer = setTimeout(resolve, 8000)
      })
    }
  }

  private getEmailBridge(): {
    poll?: (credentials: Record<string, string>, lastUid: number | null) => Promise<{ messages?: InboundEmailRecord[] } | null>
    send?: (
      credentials: Record<string, string>,
      payload: { to: string; subject: string; body: string; inReplyTo?: string; references?: string },
    ) => Promise<void>
  } | undefined {
    if (typeof window === 'undefined') return undefined
    return (window as Window & {
      __AETHROXIS_EMAIL__?: {
        poll?: (credentials: Record<string, string>, lastUid: number | null) => Promise<{ messages?: InboundEmailRecord[] } | null>
        send?: (
          credentials: Record<string, string>,
          payload: { to: string; subject: string; body: string; inReplyTo?: string; references?: string },
        ) => Promise<void>
      }
    }).__AETHROXIS_EMAIL__
  }

  private async checkMailbox(credentials: Record<string, string>): Promise<void> {
    const dshEmail = this.getEmailBridge()
    if (!dshEmail?.poll) {
      return
    }

    const result = await dshEmail.poll(credentials, this.lastSeenUid)
    if (!result || !Array.isArray(result.messages) || result.messages.length === 0) {
      return
    }

    for (const msg of result.messages) {
      if (!this.isRunning()) break
      if (msg.uid) {
        this.saveLastUid(msg.uid)
      }
      await this.handleIncomingEmail(credentials, msg)
    }
  }

  public async handleIncomingEmail(
    credentials: Record<string, string>,
    email: InboundEmailRecord,
  ): Promise<void> {
    const fromEmail = email.fromEmail
    const fromName = email.fromName || fromEmail
    const subject = email.subject || '(No Subject)'
    const bodyText = email.body || ''

    const prompt = subject ? `Subject: ${subject}\n\n${bodyText}` : bodyText

    await channelSessionBridge.processInboundMessage({
      channel: 'email',
      chatId: fromEmail,
      senderName: fromName || fromEmail,
      text: prompt,
      sendReply: async (replyText: string) => {
        const send = this.getEmailBridge()?.send
        if (send) {
          const replySubject = subject.toLowerCase().startsWith('re:')
            ? subject
            : `Re: ${subject}`

          try {
            await send(credentials, {
              to: fromEmail,
              subject: replySubject,
              body: replyText,
              ...(email.messageId !== undefined ? { inReplyTo: email.messageId, references: email.messageId } : {}),
            })
          } catch (err) {
            console.error('[email-channel] failed to send SMTP reply:', err)
          }
        }
      },
    })
  }
}

export const emailChannelService = new EmailChannelService()
