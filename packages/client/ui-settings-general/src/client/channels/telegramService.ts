/**
 * Real Telegram Bot service connected directly to Aethroxis:
 * - Mirrors OpenHuman channel behavior: creates/maps a dedicated session titled "telegram · <chatId>".
 * - Automatically opens/navigates to that session in the sidebar & chat view.
 * - Submits user prompts into the session where the actively selected model executes the turn.
 * - Collects the real assistant response and sends it back to Telegram.
 * - Preserves the entire UI design system and aesthetics without modification.
 */

interface TelegramUpdate {
  update_id: number
  message?: {
    message_id: number
    from?: {
      id: number
      username?: string
      first_name?: string
      last_name?: string
    }
    chat: {
      id: number
      type: string
      title?: string
      username?: string
    }
    text?: string
    date: number
  }
}

interface ChatState {
  lastSessionId?: string
  lastCreatedFolder?: string
  lastCreatedLink?: string
}

function extractAssistantText(event: any): string | null {
  if (!event || !event.data) return null
  const content = event.data.message?.content ?? event.data.content
  if (typeof content === 'string' && content.trim()) {
    return content.trim()
  }
  if (Array.isArray(content)) {
    const textBlocks = content
      .filter((b: any) => b && (b.type === 'text' || typeof b.text === 'string'))
      .map((b: any) => b.text || '')
      .join('')
      .trim()
    if (textBlocks) return textBlocks
  }
  return null
}

class TelegramBotService {
  private abortController: AbortController | null = null
  private running = false
  private offset = 0
  private currentToken: string | null = null
  private clientContext: any = null
  private chatStates = new Map<number, ChatState>()
  private activeTurns = new Set<number>()

  /** Set the Cordis client context for real sessions and workspaces access */
  public setClientContext(ctx: any): void {
    this.clientContext = ctx
  }

  public getContext(): any {
    if (this.clientContext) return this.clientContext
    if (typeof window !== 'undefined' && (window as any).__DSH_CLIENT_CONTEXT__) {
      return (window as any).__DSH_CLIENT_CONTEXT__
    }
    return null
  }

  private getService<T = any>(name: string): T | undefined {
    const ctx = this.getContext()
    if (!ctx) return undefined
    if (typeof ctx.get === 'function') {
      const s = ctx.get(name)
      if (s) return s
    }
    if (ctx[name]) return ctx[name]
    if (ctx.root) {
      if (typeof ctx.root.get === 'function') {
        const s = ctx.root.get(name)
        if (s) return s
      }
      if (ctx.root[name]) return ctx.root[name]
    }
    return undefined
  }

  public start(botToken: string, allowedUsers?: string): void {
    if (this.running && this.currentToken === botToken) {
      return
    }
    this.stop()

    this.running = true
    this.currentToken = botToken
    this.abortController = new AbortController()

    void this.pollLoop(botToken, allowedUsers, this.abortController.signal)
  }

  public stop(): void {
    this.running = false
    this.currentToken = null
    if (this.abortController) {
      this.abortController.abort()
      this.abortController = null
    }
  }

  private async pollLoop(botToken: string, allowedUsers: string | undefined, signal: AbortSignal): Promise<void> {
    const allowed = allowedUsers
      ?.split(',')
      .map(u => u.trim().toLowerCase().replace(/^@/, ''))
      .filter(Boolean)

    while (this.running && !signal.aborted) {
      try {
        const url = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/getUpdates?offset=${this.offset}&timeout=20`
        const res = await fetch(url, { signal })
        if (!res.ok) {
          await new Promise(r => setTimeout(r, 4000))
          continue
        }

        const data = (await res.json()) as { ok: boolean; result?: TelegramUpdate[] }
        if (data.ok && Array.isArray(data.result)) {
          for (const update of data.result) {
            this.offset = Math.max(this.offset, update.update_id + 1)
            if (update.message?.text) {
              void this.handleMessage(botToken, update.message, allowed)
            }
          }
        }
      } catch {
        if (signal.aborted) break
        await new Promise(r => setTimeout(r, 3000))
      }
    }
  }

  private getChatState(chatId: number): ChatState {
    let state = this.chatStates.get(chatId)
    if (!state) {
      state = {}
      if (typeof localStorage !== 'undefined') {
        const savedSessionId = localStorage.getItem(`dsh.channels.telegram.session.${chatId}`)
        if (savedSessionId) {
          state.lastSessionId = savedSessionId
        }
      }
      this.chatStates.set(chatId, state)
    }
    return state
  }

  private saveChatSessionId(chatId: number, sessionId: string): void {
    const state = this.getChatState(chatId)
    state.lastSessionId = sessionId
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(`dsh.channels.telegram.session.${chatId}`, sessionId)
      } catch {}
    }
  }

  /**
   * Resolves or creates a dedicated session titled "telegram · <chatId>"
   * exactly matching OpenHuman's thread naming and routing.
   */
  private async getOrCreateSession(
    chatId: number,
    _senderName?: string,
  ): Promise<{ sessionId: string; ref: any; isNew: boolean } | null> {
    const sessions = this.getService('sessions')
    const workspaces = this.getService('workspaces')
    const uiWorkspace = this.getService('uiWorkspace')

    if (!sessions) {
      console.warn('[telegram-bot] sessions service not found in context')
      return null
    }

    const state = this.getChatState(chatId)
    const expectedTitle = `telegram · ${chatId}`

    // 1. Check if state has lastSessionId and it's still alive in sessions catalog
    if (state.lastSessionId) {
      try {
        const snapshot = sessions.list?.getSnapshot?.()
        if (snapshot?.ids?.includes(state.lastSessionId)) {
          const ref = sessions.retain(state.lastSessionId, { source: 'gateway' })
          await ref.ready
          if (ref.binding?.session) {
            // Open session in UI navigation so user sees the active chat
            if (uiWorkspace && typeof uiWorkspace.openSession === 'function') {
              try {
                uiWorkspace.openSession(state.lastSessionId)
              } catch {}
            }
            return { sessionId: state.lastSessionId, ref, isNew: false }
          }
        }
      } catch (err) {
        console.warn('[telegram-bot] error restoring session reference:', err)
      }
    }

    // 2. Check if a session already titled "telegram · <chatId>" exists in sessions catalog
    try {
      const snapshot = sessions.list?.getSnapshot?.()
      if (snapshot?.ids) {
        for (const id of snapshot.ids) {
          const item = snapshot.byId?.[id]
          if (item?.displayTitle === expectedTitle || item?.title === expectedTitle) {
            this.saveChatSessionId(chatId, id)
            const ref = sessions.retain(id, { source: 'gateway' })
            await ref.ready
            if (ref.binding?.session) {
              if (uiWorkspace && typeof uiWorkspace.openSession === 'function') {
                try {
                  uiWorkspace.openSession(id)
                } catch {}
              }
              return { sessionId: id, ref, isNew: false }
            }
          }
        }
      }
    } catch (err) {
      console.warn('[telegram-bot] error searching existing session catalog:', err)
    }

    // 3. Create a fresh session in the active workspace
    try {
      let workspaceId: string | undefined
      let cwd: string | undefined

      if (workspaces) {
        const wsSnapshot = workspaces.list?.getSnapshot?.()
        const firstWorkspace = wsSnapshot?.items?.[0]
        if (firstWorkspace) {
          workspaceId = firstWorkspace.workspaceId
          cwd = firstWorkspace.path
        }
      }

      const sessionId = await sessions.create({ workspaceId, cwd })
      if (!sessionId) {
        console.warn('[telegram-bot] failed to create new session from host')
        return null
      }

      this.saveChatSessionId(chatId, sessionId)
      const ref = sessions.retain(sessionId, { source: 'gateway' })
      await ref.ready

      if (ref.binding?.session) {
        // Set display title to "telegram · <chatId>" matching OpenHuman convention
        await ref.binding.session.rename(expectedTitle).catch(() => {})

        // Open/select the session in UI navigation
        if (uiWorkspace && typeof uiWorkspace.openSession === 'function') {
          try {
            uiWorkspace.openSession(sessionId)
          } catch {}
        }

        return { sessionId, ref, isNew: true }
      }
    } catch (err) {
      console.error('[telegram-bot] session creation failed:', err)
    }

    return null
  }

  private async handleMessage(
    botToken: string,
    message: NonNullable<TelegramUpdate['message']>,
    allowedUsers?: string[],
  ): Promise<void> {
    const fromUser = message.from?.username?.toLowerCase()
    if (allowedUsers && allowedUsers.length > 0) {
      if (!fromUser || !allowedUsers.includes(fromUser)) {
        await this.sendMessage(botToken, message.chat.id, '⛔ You are not authorized to use this bot.')
        return
      }
    }

    const text = message.text?.trim() ?? ''
    const chatId = message.chat.id
    const senderName = message.from?.first_name || message.from?.username || 'User'

    // Show initial typing indicator
    this.sendTypingAction(botToken, chatId)

    // Handle basic command /id
    if (text === '/id' || text === '/chatid') {
      await this.sendMessage(
        botToken,
        chatId,
        `🆔 <b>Chat ID:</b> <code>${chatId}</code>\n👤 <b>User:</b> @${message.from?.username || 'none'}\n📌 <b>Name:</b> ${senderName}`,
        'HTML',
      )
      return
    }

    // Handle /start
    if (text === '/start') {
      const sessionResult = await this.getOrCreateSession(chatId, senderName)
      const sessionDisplay = sessionResult?.sessionId ? `telegram · ${chatId}` : 'Connected'
      await this.sendMessage(
        botToken,
        chatId,
        `👋 <b>नमस्ते ${senderName}!</b>\n\n` +
          `आपका Telegram चैनल सीधे <b>Aethroxis</b> और आपके चयनित AI मॉडल से जुड़ा हुआ है।\n\n` +
          `📂 <b>सत्र (Session):</b> <code>${sessionDisplay}</code>\n\n` +
          `💬 <b>आप जो भी संदेश यहाँ भेजेंगे:</b>\n` +
          `• वह सीधे आपके Aethroxis ऐप के चैट पेज (Sidebar में <code>${sessionDisplay}</code>) में दिखेगा।\n` +
          `• आपका चयनित AI मॉडल उस पर कार्य करेगा, टूल्स चलाएगा या फ़ाइलें/फ़ोल्डर बनाएगा।\n` +
          `• उसका उत्तर तुरंत यहाँ Telegram पर वापस भेजा जाएगा।\n\n` +
          `अब आप कोई भी प्रश्न पूछ सकते हैं या कार्य दे सकते हैं (जैसे: <i>"मुझे एक वेबसाइट बना करके दे एप्पल जैसे डिजाइन सिस्टम के साथ"</i>)!`,
        'HTML',
      )
      return
    }

    // Prevent concurrent duplicate processing for the same chat
    if (this.activeTurns.has(chatId)) {
      await this.sendMessage(
        botToken,
        chatId,
        `⏳ <i>पिछला कार्य प्रोसेस हो रहा है, कृपया कुछ क्षण प्रतीक्षा करें...</i>`,
        'HTML',
      )
      return
    }

    this.activeTurns.add(chatId)

    // Continuous typing indicator loop while processing
    const typingInterval = setInterval(() => {
      this.sendTypingAction(botToken, chatId)
    }, 4000)

    try {
      // 1. Get or create the mapped session in Aethroxis
      const sessionInfo = await this.getOrCreateSession(chatId, senderName)
      if (!sessionInfo?.ref?.binding?.session) {
        clearInterval(typingInterval)
        await this.sendMessage(
          botToken,
          chatId,
          `⚠️ <b>Aethroxis सत्र कनेक्ट नहीं हो सका।</b>\nकृपया सुनिश्चित करें कि Aethroxis ऐप खुला है।`,
          'HTML',
        )
        return
      }

      const { ref, sessionId } = sessionInfo
      const session = ref.binding.session
      const eventSource = ref.binding.eventSource

      // Count existing entries to detect new response events from this turn
      const initialEntryCount = eventSource?.getSnapshot?.()?.entries?.length ?? 0

      // Desktop notification
      this.notifyDesktop(
        `Telegram: ${senderName} (Chat ${chatId})`,
        text.length > 80 ? `${text.slice(0, 80)}...` : text,
      )

      // 2. Submit prompt into the session turn
      await session.prompt([{ type: 'text', text }], 'queue')

      // Ensure the chat is focused in the UI
      const uiWorkspace = this.getService('uiWorkspace')
      if (uiWorkspace && typeof uiWorkspace.openSession === 'function') {
        try {
          uiWorkspace.openSession(sessionId)
        } catch {}
      }

      // 3. Wait for the model/assistant to execute the turn and produce the response
      const assistantResponse = await this.waitForAssistantResponse(ref, initialEntryCount, 120000)

      clearInterval(typingInterval)

      if (assistantResponse && assistantResponse.trim()) {
        await this.sendMessage(botToken, chatId, assistantResponse)
      } else {
        await this.sendMessage(
          botToken,
          chatId,
          `✅ आपका संदेश Aethroxis सत्र (<code>telegram · ${chatId}</code>) में प्रोसेस कर लिया गया है।`,
          'HTML',
        )
      }
    } catch (err: any) {
      clearInterval(typingInterval)
      console.error('[telegram-bot] error processing turn:', err)
      await this.sendMessage(
        botToken,
        chatId,
        `❌ संदेश प्रोसेस करते समय त्रुटि आई: ${err?.message || 'अज्ञात त्रुटि'}`,
      )
    } finally {
      clearInterval(typingInterval)
      this.activeTurns.delete(chatId)
    }
  }

  /**
   * Watches the SessionEventSource for the assistant response and turn completion.
   */
  private async waitForAssistantResponse(
    ref: any,
    initialCount: number,
    timeoutMs: number,
  ): Promise<string | null> {
    const startTime = Date.now()
    const eventSource = ref?.binding?.eventSource

    return new Promise<string | null>((resolve) => {
      let resolved = false
      let latestAssistantText: string | null = null

      const inspectSnapshot = () => {
        if (resolved) return
        const entries = eventSource?.getSnapshot?.()?.entries
        if (!Array.isArray(entries)) return

        let turnCompleted = false
        for (let i = initialCount; i < entries.length; i++) {
          const entry = entries[i]
          if (entry?.type === 'event') {
            if (entry.event?.type === 'assistant/message') {
              const text = extractAssistantText(entry.event)
              if (text) {
                latestAssistantText = text
              }
            } else if (entry.event?.type === 'turn/end') {
              turnCompleted = true
            }
          }
        }

        if (turnCompleted && latestAssistantText) {
          cleanup()
          resolved = true
          resolve(latestAssistantText)
        }
      }

      let unsubscribe: (() => void) | undefined
      if (eventSource && typeof eventSource.subscribe === 'function') {
        try {
          unsubscribe = eventSource.subscribe(inspectSnapshot)
        } catch {}
      }

      const intervalTimer = setInterval(() => {
        inspectSnapshot()
        if (resolved) return

        // If turn finished or timeout exceeded
        if (Date.now() - startTime >= timeoutMs) {
          cleanup()
          resolved = true
          resolve(latestAssistantText)
        }
      }, 1000)

      const cleanup = () => {
        clearInterval(intervalTimer)
        if (unsubscribe) {
          try {
            unsubscribe()
          } catch {}
        }
      }

      inspectSnapshot()
    })
  }

  private sendTypingAction(botToken: string, chatId: number): void {
    fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendChatAction`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, action: 'typing' }),
    }).catch(() => {})
  }

  private notifyDesktop(title: string, message: string): void {
    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(
          new CustomEvent('dsh:notification', {
            detail: { title, message, time: Date.now() },
          }),
        )
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification(title, { body: message })
        }
      } catch {}
    }
  }

  private async sendMessage(botToken: string, chatId: number, text: string, parseMode?: string): Promise<void> {
    try {
      const payload: Record<string, unknown> = { chat_id: chatId, text }
      if (parseMode) payload.parse_mode = parseMode

      const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        // Retry without HTML parse_mode in case user prompt text has unclosed HTML-like tags
        delete payload.parse_mode
        await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      }
    } catch (e) {
      console.warn('[telegram-service] failed to send message:', e)
    }
  }
}

export const telegramBotService = new TelegramBotService()
