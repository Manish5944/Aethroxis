/**
 * Universal Channel Session Bridge for Aethroxis.
 * Connects ANY external channel (Telegram, Discord, Lark, DingTalk, Email, iMessage, Yuanbao)
 * directly into the Aethroxis agent session system:
 * - Creates/maps a dedicated session titled "<channel> · <chatId>" (or "<channel> · <sender>").
 * - Automatically opens/navigates to that session in the sidebar & conversation view.
 * - Submits user prompts into the session where the actively selected model runs the turn.
 * - Extracts the real assistant output (and tool outputs) and routes it back to the channel.
 * - Preserves the entire UI design system and aesthetics without modification.
 */

import type { ChannelId } from './types.ts'

export interface InboundMessageOptions {
  channel: ChannelId
  chatId: string | number
  senderName?: string
  text: string
  onTyping?: () => void
  sendReply: (text: string) => Promise<void>
}

interface ChatState {
  lastSessionId?: string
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

export class ChannelSessionBridge {
  private clientContext: any = null
  private chatStates = new Map<string, ChatState>()
  private activeTurns = new Set<string>()

  /** Set the Cordis client context for real sessions and workspaces access */
  public setClientContext(ctx: any): void {
    this.clientContext = ctx
  }

  public getContext(): any {
    if (this.clientContext) return this.clientContext
    if (typeof globalThis !== 'undefined' && (globalThis as any).__DSH_CLIENT_CONTEXT__) {
      return (globalThis as any).__DSH_CLIENT_CONTEXT__
    }
    return null
  }

  public getService<T = any>(name: string): T | undefined {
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

  private getChatKey(channel: ChannelId, chatId: string | number): string {
    return `${channel}:${chatId}`
  }

  private getChatState(channel: ChannelId, chatId: string | number): ChatState {
    const key = this.getChatKey(channel, chatId)
    let state = this.chatStates.get(key)
    if (!state) {
      state = {}
      if (typeof localStorage !== 'undefined') {
        const savedSessionId = localStorage.getItem(`dsh.channels.${channel}.session.${chatId}`)
        if (savedSessionId) {
          state.lastSessionId = savedSessionId
        }
      }
      this.chatStates.set(key, state)
    }
    return state
  }

  private saveChatSessionId(channel: ChannelId, chatId: string | number, sessionId: string): void {
    const state = this.getChatState(channel, chatId)
    state.lastSessionId = sessionId
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(`dsh.channels.${channel}.session.${chatId}`, sessionId)
      } catch {}
    }
  }

  /**
   * Resolves or creates a dedicated session titled "<channel> · <chatId>"
   * exactly matching OpenHuman's thread naming and routing.
   */
  public async getOrCreateSession(
    channel: ChannelId,
    chatId: string | number,
    senderName?: string,
  ): Promise<{ sessionId: string; ref: any; isNew: boolean } | null> {
    const sessions = this.getService('sessions')
    const workspaces = this.getService('workspaces')
    const uiWorkspace = this.getService('uiWorkspace')

    if (!sessions) {
      console.warn(`[channel-bridge:${channel}] sessions service not found in context`)
      return null
    }

    const state = this.getChatState(channel, chatId)
    const expectedTitle = senderName && senderName.trim()
      ? `${channel} · ${senderName.trim()}`
      : `${channel} · ${chatId}`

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
        console.warn(`[channel-bridge:${channel}] error restoring session reference:`, err)
      }
    }

    // 2. Check if a session already matching this channel exists in sessions catalog
    try {
      const snapshot = sessions.list?.getSnapshot?.()
      if (snapshot?.ids) {
        for (const id of snapshot.ids) {
          const item = snapshot.byId?.[id]
          const title = item?.displayTitle || item?.title || ''
          if (title === expectedTitle || title === `${channel} · ${chatId}`) {
            this.saveChatSessionId(channel, chatId, id)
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
      console.warn(`[channel-bridge:${channel}] error searching existing session catalog:`, err)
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
        console.warn(`[channel-bridge:${channel}] failed to create new session from host`)
        return null
      }

      this.saveChatSessionId(channel, chatId, sessionId)
      const ref = sessions.retain(sessionId, { source: 'gateway' })
      await ref.ready

      if (ref.binding?.session) {
        // Set display title to "<channel> · <chatId>" matching OpenHuman convention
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
      console.error(`[channel-bridge:${channel}] session creation failed:`, err)
    }

    return null
  }

  /**
   * Processes one inbound message from any channel:
   * 1. Binds/creates session
   * 2. Prompts session
   * 3. Collects real model response
   * 4. Sends reply via channel callback
   */
  public async processInboundMessage(options: InboundMessageOptions): Promise<void> {
    const { channel, chatId, senderName, text, onTyping, sendReply } = options
    const turnKey = this.getChatKey(channel, chatId)

    if (this.activeTurns.has(turnKey)) {
      await sendReply('⏳ A previous task is still running, please wait a moment...')
      return
    }

    this.activeTurns.add(turnKey)

    const typingInterval = onTyping ? setInterval(onTyping, 4000) : null

    try {
      // 1. Get or create the mapped session in Aethroxis
      const sessionInfo = await this.getOrCreateSession(channel, chatId, senderName)
      if (!sessionInfo?.ref?.binding?.session) {
        if (typingInterval) clearInterval(typingInterval)
        await sendReply(`⚠️ Aethroxis session could not be established for ${channel}.`)
        return
      }

      const { ref, sessionId } = sessionInfo
      const session = ref.binding.session
      const eventSource = ref.binding.eventSource

      // Count existing entries to detect new response events from this turn
      const initialEntryCount = eventSource?.getSnapshot?.()?.entries?.length ?? 0

      // Desktop notification
      this.notifyDesktop(
        `${channel.toUpperCase()}: ${senderName || chatId}`,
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

      if (typingInterval) clearInterval(typingInterval)

      if (assistantResponse && assistantResponse.trim()) {
        await sendReply(assistantResponse)
      } else {
        await sendReply(`✅ Message processed in session ${channel} · ${chatId}`)
      }
    } catch (err: any) {
      if (typingInterval) clearInterval(typingInterval)
      console.error(`[channel-bridge:${channel}] error processing turn:`, err)
      await sendReply(`❌ Error processing request: ${err?.message || 'unknown error'}`)
    } finally {
      if (typingInterval) clearInterval(typingInterval)
      this.activeTurns.delete(turnKey)
    }
  }

  /**
   * Watches the SessionEventSource for the assistant response and turn completion.
   */
  public async waitForAssistantResponse(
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

  public notifyDesktop(title: string, message: string): void {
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
}

export const channelSessionBridge = new ChannelSessionBridge()
