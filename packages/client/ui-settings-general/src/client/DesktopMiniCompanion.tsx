/**
 * DesktopMiniCompanion:
 * An always-on-top floating desktop companion widget (matching Codex Mini & Pets).
 * Floats on the PC screen, displays the selected 3D chibi avatar (KL or NXD),
 * offers inline prompt composer with '+' commands & send action, thought bubble,
 * and follow-up notification popup for task results and error handling.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  IconCloseOutlineRegular,
  IconNewChatOutlineRegular,
  IconPlusOutlineMedium,
} from '@deepseek-ai/dsh-client-ui-primitives'
import { speakVoiceText } from './voice/voiceService.ts'
import css from './DesktopMiniCompanion.module.css'

export interface DesktopMiniCompanionProps {
  readonly initialVisible?: boolean
}

interface MiniStatusEventDetail {
  readonly running?: boolean
  readonly promptError?: string | null
  readonly lastAgentError?: string | null
  readonly openError?: string | null
  readonly noticeError?: string | null
}

interface IWindowSpeech extends Window {
  readonly SpeechRecognition?: {
    new (): ISpeechRecognition
  }
  readonly webkitSpeechRecognition?: {
    new (): ISpeechRecognition
  }
}

interface ISpeechRecognitionEvent extends Event {
  readonly results: {
    readonly [index: number]: {
      readonly [index: number]: {
        readonly transcript: string
      }
    }
    readonly length: number
  }
  readonly resultIndex: number
}

interface ISpeechRecognition extends EventTarget {
  continuous: boolean
  interimResults: boolean
  lang: string
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((event: ISpeechRecognitionEvent) => void) | null
  onerror: ((event: Event) => void) | null
  onend: (() => void) | null
}

export type MiniPetModelId =
  | 'character1'
  | 'character2'
  | 'character3'
  | 'character4'
  | 'character5'
  | 'character6'

export function DesktopMiniCompanion({ initialVisible = false }: DesktopMiniCompanionProps) {
  const [isVisible, setIsVisible] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem('dsh.mini-pets.visible')
      if (stored !== null) return stored === 'true'
      return initialVisible
    } catch {
      return initialVisible
    }
  })

  const [activeModelId, setActiveModelId] = useState<MiniPetModelId>(() => {
    try {
      const stored = localStorage.getItem('dsh.mini-pets.activeModel') as MiniPetModelId | null
      const valid = ['character1', 'character2', 'character3', 'character4', 'character5', 'character6']
      if (stored && valid.includes(stored)) {
        return stored
      }
      return 'character5'
    } catch {
      return 'character5'
    }
  })

  // Position state (screen coordinates)
  const [position, setPosition] = useState<{ x: number; y: number }>(() => {
    try {
      const saved = localStorage.getItem('dsh.mini-pets.position')
      if (saved) {
        const parsed = JSON.parse(saved) as { x: number; y: number }
        if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
          return parsed
        }
      }
    } catch {}
    // Default: bottom right corner
    return {
      x: typeof window !== 'undefined' ? Math.max(20, window.innerWidth - 240) : 1000,
      y: typeof window !== 'undefined' ? Math.max(40, window.innerHeight - 300) : 600,
    }
  })

  const [isChatExpanded, setIsChatExpanded] = useState(false)
  const [promptText, setPromptText] = useState('')
  const [isRecording, setIsRecording] = useState(false)
  const [isNotificationOpen, setIsNotificationOpen] = useState(false)
  const [hasUnreadNotification, setHasUnreadNotification] = useState(false)
  const [hasSentChat, setHasSentChat] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dsh.mini-pets.hasSentChat') === 'true'
    } catch {
      return false
    }
  })

  // Size scale (customizable from Settings Customize Pet popup)
  const [scale, setScale] = useState<number>(() => {
    try {
      const s = localStorage.getItem('dsh.mini-pets.scale')
      if (s) {
        const parsed = parseFloat(s)
        if (!isNaN(parsed) && parsed >= 0.6 && parsed <= 3.2) return parsed
      }
      return 1.0
    } catch {
      return 1.0
    }
  })

  const [isWindowOpen, setIsWindowOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dsh.mini-pets.window-open') === 'true'
    } catch {
      return false
    }
  })

  const [isSidebarMode, setIsSidebarMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dsh.mini-pets.sidebar-mode') === 'true'
    } catch {
      return false
    }
  })

  // Mouse hover state for revealing capsule dock buttons
  const [isHovered, setIsHovered] = useState(false)

  // Agent session status: 'idle' | 'thinking' | 'done' | 'error'
  const [status, setStatus] = useState<'idle' | 'thinking' | 'done' | 'error'>('idle')
  const [statusMessage, setStatusMessage] = useState<string>('Ready for your instructions!')
  const [lastSubmittedPrompt, setLastSubmittedPrompt] = useState<string>('')
  const [followUpText, setFollowUpText] = useState('')

  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const avatarIframeRef = useRef<HTMLIFrameElement | null>(null)
  const isDraggingRef = useRef(false)
  const dragStartOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const hoverTimeoutRef = useRef<number | null>(null)

  const handleMouseEnter = useCallback(() => {
    if (hoverTimeoutRef.current !== null) {
      window.clearTimeout(hoverTimeoutRef.current)
      hoverTimeoutRef.current = null
    }
    setIsHovered(true)
  }, [])

  const handleMouseLeave = useCallback(() => {
    if (hoverTimeoutRef.current !== null) {
      window.clearTimeout(hoverTimeoutRef.current)
    }
    hoverTimeoutRef.current = window.setTimeout(() => {
      setIsHovered(false)
      hoverTimeoutRef.current = null
    }, 200)
  }, [])

  useEffect(() => {
    return () => {
      if (hoverTimeoutRef.current !== null) {
        window.clearTimeout(hoverTimeoutRef.current)
      }
    }
  }, [])

  // Listen to external events (Settings changes, hotkey Alt+Win+P)
  useEffect(() => {
    const handleSettingsChange = (e: Event) => {
      try {
        type SettingsEventDetail = {
          visible?: boolean
          model?: MiniPetModelId
          scale?: number
          windowOpen?: boolean
          sidebarMode?: boolean
        }
        const customEvent = e as CustomEvent<SettingsEventDetail>
        if (typeof customEvent.detail.visible === 'boolean') {
          setIsVisible(customEvent.detail.visible)
        }
        if (typeof customEvent.detail.sidebarMode === 'boolean') {
          setIsSidebarMode(customEvent.detail.sidebarMode)
        }
        if (customEvent.detail.model) {
          setActiveModelId(customEvent.detail.model)
        }
        if (typeof customEvent.detail.scale === 'number') {
          setScale(customEvent.detail.scale)
        }
        if (typeof customEvent.detail.windowOpen === 'boolean') {
          setIsWindowOpen(customEvent.detail.windowOpen)
        }
      } catch {}
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      // Global hotkey: Alt + Win + P (or Alt + P / Alt + Shift + P)
      if (e.altKey && (e.key === 'p' || e.key === 'P')) {
        e.preventDefault()
        setIsVisible((prev) => {
          const next = !prev
          try {
            localStorage.setItem('dsh.mini-pets.visible', String(next))
          } catch {}
          return next
        })
      }
    }

    window.addEventListener('dsh:mini-pets-changed', handleSettingsChange)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('dsh:mini-pets-changed', handleSettingsChange)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  // Listen to session status events dispatched from Conversation / InputBar
  useEffect(() => {
    const handleSessionStatus = (e: Event) => {
      const detail = (e as CustomEvent<MiniStatusEventDetail>).detail
      if (detail.running) {
        setStatus('thinking')
        setStatusMessage('Thinking & executing task...')
        setHasUnreadNotification(false)
      } else if (status === 'thinking') {
        // Turn ended: check if there is any failure before showing done
        const directError = detail.lastAgentError || detail.openError || detail.noticeError || detail.promptError

        let domErrorMessage: string | null = null
        if (typeof document !== 'undefined') {
          const errorMsgEl = document.querySelector('[class*="turnErrorMessage"]')
          const errorRowEl = document.querySelector('[class*="turnErrorRow"]')
          if (errorMsgEl?.textContent) {
            domErrorMessage = errorMsgEl.textContent.trim()
          } else if (errorRowEl?.textContent) {
            domErrorMessage = errorRowEl.textContent.trim()
          }
        }

        const failure = directError || domErrorMessage
        if (failure) {
          setStatus('error')
          setStatusMessage(failure.length > 70 ? `${failure.slice(0, 67)}...` : failure)
          setHasUnreadNotification(true)
        } else {
          setStatus('done')
          setStatusMessage('Task completed successfully!')
          setHasUnreadNotification(true)
        }
      } else if (detail.promptError || detail.lastAgentError || detail.noticeError) {
        const err = detail.promptError || detail.lastAgentError || detail.noticeError || 'This turn failed'
        setStatus('error')
        setStatusMessage(err.length > 70 ? `${err.slice(0, 67)}...` : err)
        setHasUnreadNotification(true)
      }
    }

    window.addEventListener('aethroxis:session-status', handleSessionStatus)
    return () => {
      window.removeEventListener('aethroxis:session-status', handleSessionStatus)
    }
  }, [status])

  // Listen to assistant messages & completed turns from subagent sessions
  useEffect(() => {
    const handleAssistantMsg = (e: Event) => {
      const detail = (e as CustomEvent<{ text: string }>).detail
      if (!detail.text) return
      setStatus('done')
      const msg = detail.text.trim()
      setStatusMessage(msg.length > 80 ? `${msg.slice(0, 77)}...` : msg)
      setFollowUpText(msg)
      setHasUnreadNotification(true)

      // Speak aloud using Voice & Audio settings and animate mouth
      speakVoiceText(msg, avatarIframeRef)
    }

    window.addEventListener('aethroxis:assistant-message', handleAssistantMsg)
    window.addEventListener('aethroxis:turn-completed', handleAssistantMsg)
    return () => {
      window.removeEventListener('aethroxis:assistant-message', handleAssistantMsg)
      window.removeEventListener('aethroxis:turn-completed', handleAssistantMsg)
    }
  }, [])

  // Listen to events from the standalone companion window (prompt events, window open/closed)
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'dsh.mini-pets.prompt-event' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as { text?: string }
          if (parsed.text) {
            handleSubmitPrompt(parsed.text)
          }
        } catch {}
      } else if (e.key === 'dsh.mini-pets.window-open') {
        setIsWindowOpen(e.newValue === 'true')
      } else if (e.key === 'dsh.mini-pets.visible') {
        setIsVisible(e.newValue === 'true')
      }
    }

    const handleWindowMsg = (e: MessageEvent) => {
      if (e.data && typeof e.data === 'object') {
        const data = e.data as { type?: string; text?: string }
        if (data.type === 'aethroxis:avatar-user-prompt' && typeof data.text === 'string') {
          handleSubmitPrompt(data.text)
        } else if (data.type === 'DSH_MINI_PET_CLOSED') {
          setIsVisible(false)
          setIsWindowOpen(false)
        }
      }
    }

    window.addEventListener('storage', handleStorage)
    window.addEventListener('message', handleWindowMsg)
    return () => {
      window.removeEventListener('storage', handleStorage)
      window.removeEventListener('message', handleWindowMsg)
    }
  }, [])

  // Sync execution status to localStorage so the standalone companion window updates its thought bubble
  useEffect(() => {
    try {
      localStorage.setItem('dsh.mini-pets.session-status', JSON.stringify({
        running: status === 'thinking',
        status,
        message: statusMessage,
        time: Date.now(),
      }))
    } catch {}
  }, [status, statusMessage])

  // Dragging handlers with pointer capture
  const handlePointerDown = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    isDraggingRef.current = true
    dragStartOffsetRef.current = {
      x: e.clientX - position.x,
      y: e.clientY - position.y,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }, [position])

  const handlePointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return
    const newX = Math.max(10, Math.min(window.innerWidth - 180, e.clientX - dragStartOffsetRef.current.x))
    const newY = Math.max(10, Math.min(window.innerHeight - 200, e.clientY - dragStartOffsetRef.current.y))
    setPosition({ x: newX, y: newY })
  }, [])

  const handlePointerUp = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return
    isDraggingRef.current = false
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {}
    try {
      localStorage.setItem('dsh.mini-pets.position', JSON.stringify(position))
    } catch {}
  }, [position])

  // Send prompt to the background session
  const handleSubmitPrompt = (textToSend: string) => {
    const trimmed = textToSend.trim()
    if (!trimmed) return

    setLastSubmittedPrompt(trimmed)
    setHasSentChat(true)
    try {
      localStorage.setItem('dsh.mini-pets.hasSentChat', 'true')
    } catch {}
    setStatus('thinking')
    setStatusMessage(`Thinking:\n"${trimmed.slice(0, 45)}${trimmed.length > 45 ? '...' : ''}"`)
    setPromptText('')
    setIsChatExpanded(false)
    setIsNotificationOpen(false)

    // Dispatch prompt to project's active session composer
    window.dispatchEvent(new CustomEvent('aethroxis:avatar-user-prompt', {
      detail: { text: trimmed },
    }))
  }

  const handleFollowUpSubmit = (e: ReactMouseEvent | React.KeyboardEvent) => {
    e.preventDefault()
    if (!followUpText.trim()) return
    handleSubmitPrompt(followUpText.trim())
    setFollowUpText('')
    setIsNotificationOpen(false)
  }

  const recognitionRef = useRef<ISpeechRecognition | null>(null)

  const handleToggleMic = () => {
    if (isRecording) {
      recognitionRef.current?.stop()
      setIsRecording(false)
      return
    }

    const win = (typeof window !== 'undefined' ? window : null) as IWindowSpeech | null
    const SpeechConstructor = win?.SpeechRecognition || win?.webkitSpeechRecognition
    if (!SpeechConstructor) {
      return
    }

    try {
      const recognition = new SpeechConstructor()
      recognition.continuous = false
      recognition.interimResults = true
      recognition.lang = typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'hi-IN'

      recognition.onresult = (event: ISpeechRecognitionEvent) => {
        let transcript = ''
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const alt = event.results[i]?.[0]
          if (alt?.transcript) {
            transcript += alt.transcript
          }
        }
        if (transcript) {
          setPromptText(prev => (prev ? `${prev} ${transcript}` : transcript))
        }
      }

      recognition.onend = () => {
        setIsRecording(false)
        recognitionRef.current = null
      }

      recognition.onerror = () => {
        setIsRecording(false)
        recognitionRef.current = null
      }

      recognitionRef.current = recognition
      setIsRecording(true)
      setIsChatExpanded(true)
      recognition.start()
    } catch {
      setIsRecording(false)
    }
  }

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (files && files.length > 0) {
      const fileArray = Array.from(files)
      window.dispatchEvent(new CustomEvent('aethroxis:avatar-add-files', {
        detail: { files: fileArray },
      }))
      const names = fileArray.map(f => f.name).join(', ')
      setPromptText(prev => `${prev ? `${prev} ` : ''}Attached: ${names} `)
    }
    e.target.value = ''
  }

  if (!isVisible || isWindowOpen || isSidebarMode || typeof document === 'undefined') return null

  const isDockVisible = isHovered || isChatExpanded || isNotificationOpen

  return createPortal(
    <div
      id="aethroxis-mini-pet-wrapper"
      className={css.portalWrapper}
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
      }}
    >
      <div
        id="aethroxis-mini-pet-container"
        className={css.floatingContainer}
      >
        {/* Hidden File Input for '+' attach file menu */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          style={{ display: 'none' }}
          onChange={handleFilePicked}
        />

        {/* 3D Girl Avatar Viewer */}
        <div
          className={css.avatarWrapper}
          style={{
            width: `${Math.round(120 * scale)}px`,
            height: `${Math.round(290 * scale)}px`,
          }}
        >
          <iframe
            ref={avatarIframeRef}
            key={activeModelId}
            src={`/dlp3d/viewer.html?model=${activeModelId}&mode=companion&scale=${scale}`}
            className={css.avatarIframe}
            title="Mini Pet Avatar"
          />

          {/* Dedicated Drag Hitbox hugging the 3D model body closely */}
          <div
            className={css.avatarBodyHitBox}
            style={{
              width: `${Math.round(76 * scale)}px`,
              height: `${Math.round(250 * scale)}px`,
            }}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            title="Drag to reposition on PC desktop"
          />
        </div>

        {/* Floating Capsule Dock (Revealed on hover, prompt open, or notification open) */}
        <div
          className={`${css.dockCapsule} ${isDockVisible ? css.dockCapsuleVisible : ''}`}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
        >
          {/* Chat / New Task button */}
          <button
            type="button"
            className={`${css.dockButton} ${isChatExpanded ? css.dockButtonActive : ''}`}
            onClick={() => {
              setIsChatExpanded(prev => !prev)
              setIsNotificationOpen(false)
            }}
            aria-label="New prompt"
            title="Type prompt to send to session"
          >
            <IconNewChatOutlineRegular size={16} />
          </button>

          <div className={css.dockDivider} />

          {/* Voice Waveform button (Toggles speech recognition live conversation) */}
          <button
            type="button"
            className={`${css.dockButton} ${isRecording ? css.dockButtonActive : ''}`}
            onClick={handleToggleMic}
            title={isRecording ? 'Listening... Click to stop' : 'Live voice conversation'}
            aria-label="Live voice conversation"
          >
            <svg width="15" height="15" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
              <rect x="2" y="5" width="2" height="6" rx="1" />
              <rect x="6" y="2" width="2" height="12" rx="1" />
              <rect x="10" y="4" width="2" height="8" rx="1" />
              <rect x="14" y="6" width="2" height="4" rx="1" />
            </svg>
          </button>

          {/* Arrow / Notification button: only visible AFTER a chat has been sent (Image 5 vs Image 1) */}
          {hasSentChat && (
            <>
              <div className={css.dockDivider} />
              <button
                type="button"
                className={`${css.dockButton} ${isNotificationOpen ? css.dockButtonActive : ''}`}
                onClick={() => {
                  setIsNotificationOpen(prev => !prev)
                  setIsChatExpanded(false)
                  setHasUnreadNotification(false)
                }}
                aria-label="Status & Notifications"
                title="View status and notification"
              >
                {hasUnreadNotification ? (
                  <>
                    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
                      <path d="M8 2a3 3 0 00-3 3v2.2a2 2 0 01-.6 1.4L3.2 9.8A1 1 0 004 11.5h8a1 1 0 00.8-1.7l-1.2-1.2a2 2 0 01-.6-1.4V5a3 3 0 00-3-3z" />
                      <path d="M6.5 12.5a1.5 1.5 0 003 0" />
                    </svg>
                    <span className={css.notificationBadge}>1</span>
                  </>
                ) : isNotificationOpen ? (
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="4 10 8 6 12 10" />
                  </svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="4 6 8 10 12 6" />
                  </svg>
                )}
              </button>
            </>
          )}
        </div>

        {/* Expanded Inline Prompt Bar (Image 2) */}
        {isChatExpanded && (
          <div
            className={css.promptBarWrapper}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
          >
            <div className={css.promptBar}>
              {/* '+' real file attachment button */}
              <button
                type="button"
                className={css.plusButton}
                onClick={() => { fileInputRef.current?.click() }}
                title="Attach files to session"
                aria-label="Attach files"
              >
                <IconPlusOutlineMedium size={14} />
              </button>

              {/* Text Input */}
              <input
                type="text"
                className={css.promptInput}
                placeholder="Describe what you want to build..."
                value={promptText}
                autoFocus
                onChange={(e) => { setPromptText(e.target.value) }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    if (promptText.trim()) {
                      handleSubmitPrompt(promptText)
                    }
                  }
                }}
              />

              {/* Circular Send Button with Up Arrow matching Image 1 & Image 8 */}
              <button
                type="button"
                className={css.sendButton}
                disabled={!promptText.trim()}
                onClick={() => {
                  if (promptText.trim()) {
                    handleSubmitPrompt(promptText)
                  }
                }}
                title="Send to session"
                aria-label="Send"
              >
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                  <path
                    d="M8.3125 0.980183C8.66767 1.0531 8.97902 1.20418 9.2627 1.43233C9.48724 1.61297 9.73029 1.85793 9.97949 2.10714L14.707 6.83468L13.293 8.24874L9 3.95577V15.0417H7V3.95577L2.70703 8.24874L1.29297 6.83468L6.02051 2.10714C6.26971 1.85793 6.51277 1.61297 6.7373 1.43233C6.97662 1.23986 7.28445 1.04402 7.6875 0.980183C7.8973 0.947006 8.1031 0.95516 8.3125 0.980183Z"
                    fill="currentColor"
                  />
                </svg>
              </button>
            </div>
          </div>
        )}

        {/* Floating Notification / Error Follow-up Card (Image 4 & Image 5) */}
        {isNotificationOpen && (
          <div
            className={css.notificationCard}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
          >
            <div className={css.notificationHeader}>
              <div className={css.notificationTitleRow}>
                {status === 'error' ? (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="#ef4444" aria-hidden="true">
                    <circle cx="8" cy="8" r="8" fill="#ef4444" />
                    <text x="8" y="11" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="bold">!</text>
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="#22c55e" aria-hidden="true">
                    <circle cx="8" cy="8" r="8" fill="#22c55e" />
                    <path d="M5 8.2l2 2 4-4" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
                <span>{status === 'error' ? 'Task Blocked / Error' : 'Task Status'}</span>
              </div>
              <button
                type="button"
                className={css.closeButton}
                onClick={() => { setIsNotificationOpen(false) }}
                title="Dismiss"
              >
                <IconCloseOutlineRegular size={14} />
              </button>
            </div>

            <div className={css.notificationBody}>
              {lastSubmittedPrompt && (
                <div style={{ fontWeight: 600, marginBottom: 4, color: '#0f172a' }}>
                  "{lastSubmittedPrompt}"
                </div>
              )}
              <div>{statusMessage}</div>
            </div>

            {/* Follow-up Prompt Input Row */}
            <div className={css.followUpRow}>
              <input
                type="text"
                className={css.followUpInput}
                placeholder="Follow up instructions..."
                value={followUpText}
                onChange={(e) => { setFollowUpText(e.target.value) }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    handleFollowUpSubmit(e)
                  }
                }}
              />
              <button
                type="button"
                className={css.followUpSendBtn}
                onClick={handleFollowUpSubmit}
                title="Send follow up"
              >
                <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                  <path
                    d="M8.3125 0.980183C8.66767 1.0531 8.97902 1.20418 9.2627 1.43233C9.48724 1.61297 9.73029 1.85793 9.97949 2.10714L14.707 6.83468L13.293 8.24874L9 3.95577V15.0417H7V3.95577L2.70703 8.24874L1.29297 6.83468L6.02051 2.10714C6.26971 1.85793 6.51277 1.61297 6.7373 1.43233C6.97662 1.23986 7.28445 1.04402 7.6875 0.980183C7.8973 0.947006 8.1031 0.95516 8.3125 0.980183Z"
                    fill="currentColor"
                  />
                </svg>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
