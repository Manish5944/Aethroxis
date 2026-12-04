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

interface ContentPartLike {
  type?: string
  text?: string
}

interface BridgeEvent {
  data?: {
    message?: { content?: unknown }
    content?: unknown
  }
}

interface ChannelEventEntry {
  type?: string
  event?: ({ type?: string } & BridgeEvent)
}

interface SessionBindingRef {
  ready: Promise<void>
  binding?: {
    session?: {
      rename: (title: string) => Promise<void>
      prompt: (parts: readonly { type: 'text'; text: string }[], mode: string) => Promise<void>
    }
    eventSource?: {
      getSnapshot?: () => { entries?: readonly ChannelEventEntry[] }
      subscribe?: (cb: () => void) => () => void
    }
  }
}

interface SessionsServiceLike {
  list?: {
    getSnapshot?: () => {
      ids?: readonly string[]
      byId?: Record<string, { displayTitle?: string; title?: string } | undefined>
    }
  }
  retain: (id: string, opts: { source: string }) => SessionBindingRef
  create: (opts: { workspaceId?: string; cwd?: string }) => Promise<string | null | undefined>
}

interface WorkspacesServiceLike {
  list?: {
    getSnapshot?: () => {
      items?: readonly { workspaceId: string; path?: string }[]
    }
  }
}

interface UiWorkspaceServiceLike {
  openSession?: (id: string) => void
}

interface ClientContextLike {
  get?: (name: string) => unknown
  root?: {
    get?: (name: string) => unknown
  }
}

function extractAssistantText(event: BridgeEvent | undefined): string | null {
  if (!event || !event.data) return null
  const content = event.data.message?.content ?? event.data.content
  if (typeof content === 'string' && content.trim()) {
    return content.trim()
  }
  if (Array.isArray(content)) {
    const textBlocks = (content as ContentPartLike[])
      .filter(b => b.type === 'text' || typeof b.text === 'string')
      .map(b => b.text || '')
      .join('')
      .trim()
    if (textBlocks) return textBlocks
  }
  return null
}

function lookupContextProperty(target: object, name: string): unknown {
  return (target as object & Partial<Record<string, unknown>>)[name]
}

export class ChannelSessionBridge {
  private clientContext: ClientContextLike | null = null
  private chatStates = new Map<string, ChatState>()
  private activeTurns = new Set<string>()

  /** Set the Cordis client context for real sessions and workspaces access */
  public setClientContext(ctx: ClientContextLike | null): void {
    this.clientContext = ctx
  }

  public getContext(): ClientContextLike | null {
    if (this.clientContext) return this.clientContext
    if (typeof globalThis !== 'undefined') {
      const hostGlobal = globalThis as typeof globalThis & { __AETHROXIS_CLIENT_CONTEXT__?: ClientContextLike }
      const globalCtx = hostGlobal.__AETHROXIS_CLIENT_CONTEXT__
      if (globalCtx) return globalCtx
    }
    return null
  }

  public getService(name: string): unknown {
    const ctx = this.getContext()
    if (!ctx) return undefined
    if (typeof ctx.get === 'function') {
      const s = ctx.get(name)
      if (s !== undefined) return s
    }
    const direct = lookupContextProperty(ctx, name)
    if (direct !== undefined) return direct
    if (ctx.root) {
      if (typeof ctx.root.get === 'function') {
        const s = ctx.root.get(name)
        if (s !== undefined) return s
      }
      const rootDirect = lookupContextProperty(ctx.root, name)
      if (rootDirect !== undefined) return rootDirect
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
  ): Promise<{ sessionId: string; ref: SessionBindingRef; isNew: boolean } | null> {
    const sessions = this.getService('sessions') as SessionsServiceLike | undefined
    const workspaces = this.getService('workspaces') as WorkspacesServiceLike | undefined
    const uiWorkspace = this.getService('uiWorkspace') as UiWorkspaceServiceLike | undefined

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

      const sessionId = await sessions.create({
        ...(workspaceId !== undefined ? { workspaceId } : {}),
        ...(cwd !== undefined ? { cwd } : {}),
      })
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
      const binding = sessionInfo?.ref.binding
      const session = binding?.session
      if (!sessionInfo || !binding || !session) {
        if (typingInterval) clearInterval(typingInterval)
        await sendReply(`⚠️ Aethroxis session could not be established for ${channel}.`)
        return
      }

      const { ref, sessionId } = sessionInfo
      const eventSource = binding.eventSource

      // Count existing entries to detect new response events from this turn
      const initialEntryCount = eventSource?.getSnapshot?.().entries?.length ?? 0

      // Desktop notification
      this.notifyDesktop(
        `${channel.toUpperCase()}: ${senderName || chatId}`,
        text.length > 80 ? `${text.slice(0, 80)}...` : text,
      )

      // 2. Submit prompt into the session turn
      await session.prompt([{ type: 'text', text }], 'queue')

      // Ensure the chat is focused in the UI
      const uiWorkspace = this.getService('uiWorkspace') as UiWorkspaceServiceLike | undefined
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
    } catch (err: unknown) {
      if (typingInterval) clearInterval(typingInterval)
      console.error(`[channel-bridge:${channel}] error processing turn:`, err)
      const message = err instanceof Error ? err.message : 'unknown error'
      await sendReply(`❌ Error processing request: ${message}`)
    } finally {
      if (typingInterval) clearInterval(typingInterval)
      this.activeTurns.delete(turnKey)
    }
  }

  /**
   * Watches the SessionEventSource for the assistant response and turn completion.
   */
  public async waitForAssistantResponse(
    ref: SessionBindingRef | undefined,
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
        const entries = eventSource?.getSnapshot?.().entries
        if (!entries) return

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
