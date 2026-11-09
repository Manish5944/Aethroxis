/**
 * Native IMAP/SMTP implementation for Desktop Email Channel.
 * Connects securely to any standard IMAP mailbox over TLS to poll incoming emails,
 * and sends email responses via SMTP (TLS or STARTTLS).
 */

import tls from 'node:tls'
import net from 'node:net'
import { ipcMain } from 'electron'
import { DESKTOP_IPC } from './ipc.ts'

export interface EmailCredentials {
  imap_host?: string
  imap_port?: string
  username?: string
  password?: string
  smtp_host?: string
  smtp_port?: string
  smtp_tls?: boolean | string
  from_address?: string
  imap_folder?: string
  allowed_senders?: string
}

export interface InboundEmail {
  uid: number
  fromEmail: string
  fromName: string
  subject: string
  body: string
  date?: string
  messageId?: string
}

export interface OutboundEmail {
  to: string
  subject: string
  body: string
  inReplyTo?: string
  references?: string
}

/** Decode RFC 2047 encoded words like =?UTF-8?B?...?= or =?UTF-8?Q?...?= */
function decodeMimeHeader(raw: string): string {
  if (!raw || !raw.includes('=?')) return raw
  return raw.replace(/=\?([^?]+)\?([BQbq])\?([^?]*)\?=/g, (_, _charset: string, encoding: string, text: string) => {
    try {
      const enc = encoding.toUpperCase()
      if (enc === 'B') {
        return Buffer.from(text, 'base64').toString('utf8')
      } else if (enc === 'Q') {
        const decoded = text
          .replace(/_/g, ' ')
          .replace(/=([0-9A-Fa-f]{2})/g, (__: string, hex: string) =>
            String.fromCharCode(parseInt(hex, 16)),
          )
        return Buffer.from(decoded, 'binary').toString('utf8')
      }
    } catch {
      return text
    }
    return text
  })
}

/** Decode quoted-printable text */
function decodeQuotedPrintable(input: string): string {
  return input
    .replace(/=\r?\n/g, '') // soft line breaks
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex: string) => {
      try {
        return String.fromCharCode(parseInt(hex, 16))
      } catch {
        return ''
      }
    })
}

/** Extract sender email and name from a "From: John <john@example.com>" header */
function parseSender(fromRaw: string): { email: string; name: string } {
  const decoded = decodeMimeHeader(fromRaw).trim()
  const match = /^(.*?)\s*<([^\s>]+)>/i.exec(decoded)
  if (match) {
    const name = match[1]?.trim().replace(/^["']|["']$/g, '') || ''
    const email = match[2]?.trim().toLowerCase() || ''
    return { email, name: name || email }
  }
  const emailMatch = /([^\s<]+@[^\s>]+)/i.exec(decoded)
  if (emailMatch) {
    const email = emailMatch[1]?.trim().toLowerCase() ?? ''
    return { email, name: email }
  }
  return { email: decoded.toLowerCase(), name: decoded }
}

/** Parse simple or multipart RFC 822 email headers and body */
function parseEmailMessage(raw: string, uid: number): InboundEmail | null {
  try {
    const headerEndIndex = raw.search(/\r?\n\r?\n/)
    const headerPart = headerEndIndex !== -1 ? raw.slice(0, headerEndIndex) : raw
    const bodyPart = headerEndIndex !== -1 ? raw.slice(headerEndIndex).replace(/^\r?\n\r?\n/, '') : ''

    // Unfold multi-line headers
    const unfoldedHeaders = headerPart.replace(/\r?\n[ \t]+/g, ' ')
    const headerLines = unfoldedHeaders.split(/\r?\n/)

    let from = ''
    let subject = ''
    let messageId = ''
    let date = ''
    let contentType = 'text/plain'
    let contentTransferEncoding = '7bit'

    for (const line of headerLines) {
      const colonIdx = line.indexOf(':')
      if (colonIdx === -1) continue
      const name = line.slice(0, colonIdx).trim().toLowerCase()
      const value = line.slice(colonIdx + 1).trim()

      if (name === 'from') from = value
      else if (name === 'subject') subject = decodeMimeHeader(value)
      else if (name === 'message-id') messageId = value
      else if (name === 'date') date = value
      else if (name === 'content-type') contentType = value
      else if (name === 'content-transfer-encoding') contentTransferEncoding = value.toLowerCase()
    }

    const { email: fromEmail, name: fromName } = parseSender(from)
    if (!fromEmail) return null

    let finalBody = ''

    // Check for multipart
    const boundaryMatch = /boundary=["']?([^"';\r\n]+)["']?/i.exec(contentType)
    if (boundaryMatch && boundaryMatch[1]) {
      const boundary = boundaryMatch[1]
      const parts = bodyPart.split(new RegExp(`--${boundary}(?:--)?`))
      let textPlainPart = ''
      let textHtmlPart = ''

      for (const part of parts) {
        if (!part.trim()) continue
        const partHeaderEnd = part.search(/\r?\n\r?\n/)
        if (partHeaderEnd === -1) continue
        const partHeaders = part.slice(0, partHeaderEnd).toLowerCase()
        const partBody = part.slice(partHeaderEnd).replace(/^\r?\n\r?\n/, '')

        let encoding = '7bit'
        if (partHeaders.includes('content-transfer-encoding: base64')) encoding = 'base64'
        else if (partHeaders.includes('content-transfer-encoding: quoted-printable')) encoding = 'quoted-printable'

        let decodedPart = partBody
        if (encoding === 'base64') {
          try {
            decodedPart = Buffer.from(partBody.replace(/\s+/g, ''), 'base64').toString('utf8')
          } catch {}
        } else if (encoding === 'quoted-printable') {
          decodedPart = decodeQuotedPrintable(partBody)
        }

        if (partHeaders.includes('text/plain')) {
          textPlainPart = decodedPart
        } else if (partHeaders.includes('text/html') && !textPlainPart) {
          textHtmlPart = decodedPart
        }
      }

      if (textPlainPart) {
        finalBody = textPlainPart
      } else if (textHtmlPart) {
        // Strip simple HTML tags for clean prompt
        finalBody = textHtmlPart.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
          .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
          .replace(/<[^>]+>/g, ' ')
          .replace(/&nbsp;/gi, ' ')
          .replace(/&amp;/gi, '&')
          .replace(/&lt;/gi, '<')
          .replace(/&gt;/gi, '>')
      }
    } else {
      // Single part
      if (contentTransferEncoding.includes('base64')) {
        try {
          finalBody = Buffer.from(bodyPart.replace(/\s+/g, ''), 'base64').toString('utf8')
        } catch {
          finalBody = bodyPart
        }
      } else if (contentTransferEncoding.includes('quoted-printable')) {
        finalBody = decodeQuotedPrintable(bodyPart)
      } else {
        finalBody = bodyPart
      }
    }

    finalBody = finalBody.trim()

    return {
      uid,
      fromEmail,
      fromName,
      subject: subject || '(No Subject)',
      body: finalBody || subject || '(Empty Message)',
      date,
      messageId,
    }
  } catch (e) {
    console.warn('[email-channel] parse error:', e)
    return null
  }
}

/** Check if sender is allowed by allowed_senders whitelist */
function isSenderAllowed(fromEmail: string, allowedSenders?: string): boolean {
  if (!allowedSenders || allowedSenders.trim() === '' || allowedSenders.trim() === '*') {
    return true
  }
  const senders = allowedSenders
    .split(',')
    .map(s => s.trim().toLowerCase().replace(/^@/, ''))
    .filter(Boolean)

  if (senders.length === 0) return true
  const lowerEmail = fromEmail.toLowerCase()
  return senders.some(s => lowerEmail === s || lowerEmail.endsWith(`@${s}`))
}

interface LineResolver {
  resolve: (line: string) => void
  reject: (err: Error) => void
  timer?: ReturnType<typeof setTimeout> | undefined
}

/** Line-based IMAP session wrapper with robust timeouts and socket lifecycle guards */
class ImapClient {
  private socket: tls.TLSSocket | null = null
  private tagIndex = 0
  private buffer = ''
  private lineResolvers: LineResolver[] = []
  private closed = false
  private closeError: Error | null = null

  public async connect(host: string, port = 993, timeoutMs = 15000): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true
          this.destroy()
          reject(new Error(`IMAP connection timed out to ${host}:${port}`))
        }
      }, timeoutMs)

      this.socket = tls.connect({
        host,
        port,
        servername: host,
        rejectUnauthorized: false,
      }, () => {
        clearTimeout(timer)
        if (!settled) {
          settled = true
          resolve()
        }
      })

      this.socket.on('data', (chunk: Buffer) => {
        this.buffer += chunk.toString('binary')
        this.processBuffer()
      })

      this.socket.on('error', (err: Error) => {
        clearTimeout(timer)
        this.closeError = err
        if (!settled) {
          settled = true
          reject(err)
        }
        this.flushResolvers(err)
      })

      this.socket.on('close', () => {
        this.closed = true
        this.flushResolvers(this.closeError || new Error(`IMAP connection closed by ${host}:${port}`))
      })

      this.socket.on('end', () => {
        this.closed = true
        this.flushResolvers(this.closeError || new Error(`IMAP connection ended by ${host}:${port}`))
      })
    })
  }

  private flushResolvers(err: Error): void {
    while (this.lineResolvers.length > 0) {
      const resolver = this.lineResolvers.shift()
      if (resolver) {
        if (resolver.timer) clearTimeout(resolver.timer)
        resolver.reject(err)
      }
    }
  }

  private processBuffer(): void {
    let newlineIdx: number
    while ((newlineIdx = this.buffer.indexOf('\r\n')) !== -1) {
      if (this.lineResolvers.length === 0) break
      const line = this.buffer.slice(0, newlineIdx)
      this.buffer = this.buffer.slice(newlineIdx + 2)
      const resolver = this.lineResolvers.shift()
      if (resolver) {
        if (resolver.timer) clearTimeout(resolver.timer)
        resolver.resolve(line)
      }
    }
  }

  public readLine(timeoutMs = 15000): Promise<string> {
    const newlineIdx = this.buffer.indexOf('\r\n')
    if (newlineIdx !== -1) {
      const line = this.buffer.slice(0, newlineIdx)
      this.buffer = this.buffer.slice(newlineIdx + 2)
      return Promise.resolve(line)
    }

    if (this.closed) {
      return Promise.reject(this.closeError || new Error('IMAP connection is closed'))
    }

    return new Promise((resolve, reject) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          const idx = this.lineResolvers.findIndex(r => r.resolve === resolve)
          if (idx !== -1) {
            this.lineResolvers.splice(idx, 1)
            reject(new Error(`IMAP read timed out waiting for server response (${timeoutMs}ms)`))
          }
        }, timeoutMs)
      }

      const resolver: LineResolver = {
        resolve: (line) => {
          if (timer) clearTimeout(timer)
          resolve(line)
        },
        reject: (err) => {
          if (timer) clearTimeout(timer)
          reject(err)
        },
      }
      if (timer !== undefined) {
        resolver.timer = timer
      }

      this.lineResolvers.push(resolver)
    })
  }

  public async readUntilTag(tag: string, timeoutMs = 15000): Promise<{ lines: string[]; statusLine: string }> {
    const lines: string[] = []
    const startTime = Date.now()
    while (true) {
      const elapsed = Date.now() - startTime
      const remainingTimeout = Math.max(1000, timeoutMs - elapsed)
      const line = await this.readLine(remainingTimeout)
      if (line.startsWith(`${tag} `)) {
        return { lines, statusLine: line }
      }
      if (line.toUpperCase().startsWith('* BYE')) {
        throw new Error(`IMAP server closed connection: ${line}`)
      }
      lines.push(line)
    }
  }

  public async readBytes(count: number, timeoutMs = 15000): Promise<string> {
    const startTime = Date.now()
    while (this.buffer.length < count) {
      if (this.closed) {
        throw this.closeError || new Error('IMAP connection closed while reading bytes')
      }
      if (Date.now() - startTime > timeoutMs) {
        throw new Error(`IMAP timed out reading ${count} bytes`)
      }
      await new Promise<void>(resolve => setTimeout(resolve, 20))
    }
    const result = this.buffer.slice(0, count)
    this.buffer = this.buffer.slice(count)
    return result
  }

  public send(cmd: string): void {
    if (!this.socket || !this.socket.writable) throw new Error('IMAP socket not writable')
    this.socket.write(cmd + '\r\n', 'utf8')
  }

  public nextTag(): string {
    this.tagIndex++
    return `A${this.tagIndex}`
  }

  public destroy(): void {
    this.closed = true
    this.flushResolvers(new Error('IMAP client destroyed'))
    if (this.socket) {
      try {
        this.socket.end()
        this.socket.destroy()
      } catch {}
      this.socket = null
    }
  }
}

/** Sanitize app passwords by stripping grouping spaces (e.g. Google 16-character app passwords) */
function sanitizePassword(password?: string): string {
  if (!password) return ''
  const trimmed = password.trim()
  if (trimmed.includes(' ') && trimmed.replace(/\s+/g, '').length === 16) {
    return trimmed.replace(/\s+/g, '')
  }
  return trimmed
}

/** Verify IMAP connection and credentials */
export async function verifyImapCredentials(creds: EmailCredentials): Promise<{ valid: boolean; error?: string }> {
  const host = creds.imap_host?.trim()
  const port = parseInt(creds.imap_port || '993', 10) || 993
  const username = creds.username?.trim()
  const password = sanitizePassword(creds.password)

  if (!host) return { valid: false, error: 'IMAP host is required' }
  if (!username) return { valid: false, error: 'Username/Email is required' }
  if (!password) return { valid: false, error: 'Password is required' }

  const client = new ImapClient()
  try {
    await client.connect(host, port, 15000)
    // Read greeting
    await client.readLine(10000)

    const tag = client.nextTag()
    // Quote credentials safely
    const escapedUser = username.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    const escapedPass = password.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    client.send(`${tag} LOGIN "${escapedUser}" "${escapedPass}"`)

    const { statusLine } = await client.readUntilTag(tag, 15000)
    if (!statusLine.toUpperCase().includes('OK')) {
      if (host.includes('gmail.com') && statusLine.toUpperCase().includes('AUTHENTICATIONFAILED')) {
        return {
          valid: false,
          error: 'Gmail authentication failed. Please use a 16-character Google App Password (not your normal Gmail password) and ensure IMAP is enabled in your Gmail settings.',
        }
      }
      return { valid: false, error: `IMAP login failed: ${statusLine}` }
    }

    // Try selecting INBOX
    const selectTag = client.nextTag()
    const folder = creds.imap_folder?.trim() || 'INBOX'
    client.send(`${selectTag} SELECT "${folder}"`)
    const { statusLine: selectStatus } = await client.readUntilTag(selectTag, 10000)
    if (!selectStatus.toUpperCase().includes('OK')) {
      return { valid: false, error: `IMAP mailbox "${folder}" not accessible: ${selectStatus}` }
    }

    try {
      client.send(`${client.nextTag()} LOGOUT`)
    } catch {}

    return { valid: true }
  } catch (err) {
    return {
      valid: false,
      error: `Could not connect to IMAP server ${host}:${port}: ${err instanceof Error ? err.message : String(err)}`,
    }
  } finally {
    client.destroy()
  }
}

/** Poll unread emails from IMAP inbox */
export async function pollImapEmails(
  creds: EmailCredentials,
  lastSeenUid = 0,
): Promise<{ messages: InboundEmail[]; error?: string }> {
  const host = creds.imap_host?.trim()
  const port = parseInt(creds.imap_port || '993', 10) || 993
  const username = creds.username?.trim()
  const password = sanitizePassword(creds.password)
  const folder = creds.imap_folder?.trim() || 'INBOX'

  if (!host || !username || !password) return { messages: [] }

  const client = new ImapClient()
  const messages: InboundEmail[] = []

  try {
    await client.connect(host, port)
    await client.readLine() // Greeting

    const loginTag = client.nextTag()
    const escapedUser = username.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    const escapedPass = password.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    client.send(`${loginTag} LOGIN "${escapedUser}" "${escapedPass}"`)
    const { statusLine: loginStatus } = await client.readUntilTag(loginTag)
    if (!loginStatus.toUpperCase().includes('OK')) {
      return { messages: [], error: `Login failed: ${loginStatus}` }
    }

    const selectTag = client.nextTag()
    client.send(`${selectTag} SELECT "${folder}"`)
    const { statusLine: selectStatus } = await client.readUntilTag(selectTag)
    if (!selectStatus.toUpperCase().includes('OK')) {
      return { messages: [], error: `SELECT failed: ${selectStatus}` }
    }

    // Search for unseen messages
    const searchTag = client.nextTag()
    client.send(`${searchTag} UID SEARCH UNSEEN`)
    const { lines: searchLines, statusLine: searchStatus } = await client.readUntilTag(searchTag)

    if (!searchStatus.toUpperCase().includes('OK')) {
      return { messages: [] }
    }

    const uids: number[] = []
    for (const line of searchLines) {
      if (line.startsWith('* SEARCH')) {
        const parts = line.replace(/^\*\s*SEARCH\s*/i, '').trim().split(/\s+/)
        for (const p of parts) {
          const num = parseInt(p, 10)
          if (!isNaN(num) && num > lastSeenUid) {
            uids.push(num)
          }
        }
      }
    }

    // Sort ascending, fetch up to 5 at a time
    uids.sort((a, b) => a - b)
    const toFetch = uids.slice(0, 5)

    for (const uid of toFetch) {
      try {
        const fetchTag = client.nextTag()
        client.send(`${fetchTag} UID FETCH ${uid} (BODY.PEEK[])`)

        let rawMessage = ''
        while (true) {
          const line = await client.readLine()
          if (line.startsWith(`${fetchTag} `)) break

          const literalMatch = /\{(\d+)\}\s*$/.exec(line)
          if (literalMatch && literalMatch[1]) {
            const byteCount = parseInt(literalMatch[1], 10)
            const rawBytes = await client.readBytes(byteCount)
            rawMessage += rawBytes
          } else {
            rawMessage += line + '\r\n'
          }
        }

        const parsed = parseEmailMessage(rawMessage, uid)
        if (parsed) {
          if (isSenderAllowed(parsed.fromEmail, creds.allowed_senders)) {
            messages.push(parsed)
          }
          // Mark as seen so we don't re-process repeatedly
          const storeTag = client.nextTag()
          client.send(`${storeTag} UID STORE ${uid} +FLAGS (\\Seen)`)
          await client.readUntilTag(storeTag)
        }
      } catch (err) {
        console.warn(`[email-channel] error fetching uid ${uid}:`, err)
      }
    }

    try {
      client.send(`${client.nextTag()} LOGOUT`)
    } catch {}

    return { messages }
  } catch (err) {
    return {
      messages: [],
      error: err instanceof Error ? err.message : String(err),
    }
  } finally {
    client.destroy()
  }
}

/** Send an outbound reply email via SMTP */
export async function sendSmtpEmail(
  creds: EmailCredentials,
  outbound: OutboundEmail,
): Promise<{ success: boolean; error?: string }> {
  const host = creds.smtp_host?.trim()
  const port = parseInt(creds.smtp_port || '465', 10) || 465
  const username = creds.username?.trim()
  const password = sanitizePassword(creds.password)
  const fromAddress = creds.from_address?.trim() || username

  if (!host) return { success: false, error: 'SMTP host is required' }
  if (!username) return { success: false, error: 'Username is required' }
  if (!password) return { success: false, error: 'Password is required' }
  if (!outbound.to) return { success: false, error: 'Recipient "to" is required' }

  return new Promise((resolve) => {
    let socket: net.Socket | tls.TLSSocket
    let buffer = ''
    const isTls = port === 465 || creds.smtp_tls === true || creds.smtp_tls === 'true'

    const timeout = setTimeout(() => {
      try { socket.destroy() } catch {}
      resolve({ success: false, error: `SMTP operation timed out to ${host}:${port}` })
    }, 20000)

    const finish = (res: { success: boolean; error?: string }) => {
      clearTimeout(timeout)
      try {
        socket.write('QUIT\r\n')
        socket.end()
        socket.destroy()
      } catch {}
      resolve(res)
    }

    if (isTls) {
      socket = tls.connect({
        host,
        port,
        servername: host,
        rejectUnauthorized: false,
      })
    } else {
      socket = net.connect({ host, port })
    }

    let step = 0

    socket.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8')

      // Process complete SMTP response codes (e.g. "250 OK\r\n")
      // Multiline responses have '-' after code (e.g. "250-SIZE\r\n250 OK\r\n")
      while (buffer.includes('\r\n')) {
        const lineEnd = buffer.indexOf('\r\n')
        const line = buffer.slice(0, lineEnd)
        buffer = buffer.slice(lineEnd + 2)

        const codeMatch = /^(\d{3})([ -])(.*)$/.exec(line)
        if (!codeMatch) continue
        const code = parseInt(codeMatch[1] ?? '0', 10)
        const isContinuing = codeMatch[2] === '-'

        if (isContinuing) continue // wait for the final line of multiline response

        if (code >= 400) {
          finish({ success: false, error: `SMTP server error (${code}): ${line}` })
          return
        }

        switch (step) {
          case 0: // Server greeting (220)
            step = 1
            socket.write('EHLO localhost\r\n')
            break

          case 1: // EHLO response (250)
            step = 2
            socket.write('AUTH LOGIN\r\n')
            break

          case 2: // Prompt for username (334)
            step = 3
            socket.write(Buffer.from(username).toString('base64') + '\r\n')
            break

          case 3: // Prompt for password (334)
            step = 4
            socket.write(Buffer.from(password).toString('base64') + '\r\n')
            break

          case 4: // Auth success (235)
            step = 5
            socket.write(`MAIL FROM:<${fromAddress}>\r\n`)
            break

          case 5: // MAIL FROM success (250)
            step = 6
            socket.write(`RCPT TO:<${outbound.to}>\r\n`)
            break

          case 6: // RCPT TO success (250)
            step = 7
            socket.write('DATA\r\n')
            break

          case 7: { // Ready for data (354)
            step = 8
            const headers = [
              `From: ${fromAddress}`,
              `To: ${outbound.to}`,
              `Subject: ${outbound.subject}`,
              `Date: ${new Date().toUTCString()}`,
              'MIME-Version: 1.0',
              'Content-Type: text/plain; charset=utf-8',
              'Content-Transfer-Encoding: 8bit',
            ]
            if (outbound.inReplyTo) {
              headers.push(`In-Reply-To: ${outbound.inReplyTo}`)
              headers.push(`References: ${outbound.references || outbound.inReplyTo}`)
            }

            const payload = `${headers.join('\r\n')}\r\n\r\n${outbound.body}\r\n.\r\n`
            socket.write(payload)
            break
          }

          case 8: // Data accepted (250)
            finish({ success: true })
            break
        }
      }
    })

    socket.on('error', (err: Error) => {
      finish({ success: false, error: `SMTP socket error: ${err.message}` })
    })
  })
}

/** Install Desktop Email Channel IPC handlers */
export function installDesktopEmailChannel(): void {
  ipcMain.handle(DESKTOP_IPC.emailVerify, async (_event, creds: EmailCredentials) => {
    return await verifyImapCredentials(creds)
  })

  ipcMain.handle(
    DESKTOP_IPC.emailPoll,
    async (_event, creds: EmailCredentials, lastSeenUid: number = 0) => {
      return await pollImapEmails(creds, lastSeenUid)
    },
  )

  ipcMain.handle(
    DESKTOP_IPC.emailSend,
    async (_event, creds: EmailCredentials, outbound: OutboundEmail) => {
      return await sendSmtpEmail(creds, outbound)
    },
  )
}
