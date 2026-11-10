import { useState, useEffect, useRef, type ReactNode, type CSSProperties } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { DLP3D_AVATAR_MODELS, type AvatarModelId, type AvatarModelSpec } from './types.ts'
import css from './AvatarCompanionPanel.module.css'

interface SpeechRecognitionEventLike {
  readonly resultIndex: number
  readonly results: {
    readonly length: number
    readonly [index: number]: {
      readonly isFinal: boolean
      readonly [index: number]: { readonly transcript: string }
    }
  }
}

interface SpeechRecognitionLike {
  continuous: boolean
  interimResults: boolean
  lang: string
  onstart: (() => void) | null
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: Event) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

interface SpeechRecognitionConstructor {
  new (): SpeechRecognitionLike
}

export interface AvatarCompanionPanelProps {
  readonly sessionId: SessionId | string
  readonly activeModelId: AvatarModelId
  readonly fullscreen: boolean
  readonly toggleFullscreen: () => void
  readonly onCollapse: () => void
}

/** Fullscreen expand icon. */
function FullscreenIcon(): ReactNode {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2.3 10.4V13.2H5.5V14.7H2.3C1.5 14.7 1.3 14 1.3 13.2V10.4H2.3ZM14.7 13.2C14.7 14 14 14.7 13.2 14.7H10.5V13.2H13.2V10.4H14.7V13.2ZM13.2 1.3C14 1.3 14.7 2 14.7 2.8V5.4H13.2V2.8H10.5V1.3H13.2ZM5.5 2.8H2.3V5.4H1.3V2.8C1.3 2 2 1.3 2.8 1.3H5.5V2.8Z" fill="currentColor" />
    </svg>
  )
}

/** Fullscreen exit icon. */
function ExitFullscreenIcon(): ReactNode {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M9 2.5V6C9 6.3 9.1 6.5 9.3 6.7C9.5 6.9 9.7 7 10 7H13.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M7 13.5V10C7 9.7 6.9 9.5 6.7 9.3C6.5 9.1 6.3 9 6 9H2.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

/** Collapse sidebar icon. */
function CollapseIcon(): ReactNode {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M10 3.5L5.5 8L10 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Microphone icon. */
function MicIcon(): ReactNode {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8 1.5C6.9 1.5 6 2.4 6 3.5V8.5C6 9.6 6.9 10.5 8 10.5C9.1 10.5 10 9.6 10 8.5V3.5C10 2.4 9.1 1.5 8 1.5Z" stroke="currentColor" strokeWidth="1.4" />
      <path d="M3.5 7.5V8.5C3.5 11 5.5 13 8 13C10.5 13 12.5 11 12.5 8.5V7.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M8 13V15" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

/** Speaker volume icon. */
function SpeakerIcon({ muted }: { muted: boolean }): ReactNode {
  if (muted) {
    return (
      <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M3 5.5H5.5L9 2.5V13.5L5.5 10.5H3V5.5Z" stroke="currentColor" strokeWidth="1.3" />
        <path d="M12 5.5L14.5 10.5M14.5 5.5L12 10.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    )
  }
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3 5.5H5.5L9 2.5V13.5L5.5 10.5H3V5.5Z" stroke="currentColor" strokeWidth="1.3" />
      <path d="M11.5 5.5C12.5 6.5 12.5 9.5 11.5 10.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  )
}

/** Send paperplane icon. */
function SendIcon(): ReactNode {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M14.5 1.5L7 9M14.5 1.5L10 14.5L7 9M14.5 1.5L1.5 6L7 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * AvatarCompanionPanel:
 * Renders the full-height 3D interactive AI Companion inside the right sidebar.
 * Equipped with DLP3D character and background, real-time voice calling,
 * speech synthesis, and full session conversation memory.
 */
export function AvatarCompanionPanel(props: AvatarCompanionPanelProps): ReactNode {
  const { sessionId, activeModelId, fullscreen, toggleFullscreen, onCollapse } = props
  const defaultModel = DLP3D_AVATAR_MODELS[0] as AvatarModelSpec
  const model: AvatarModelSpec = DLP3D_AVATAR_MODELS.find(m => m.id === activeModelId) ?? defaultModel

  const [show3DEngine, setShow3DEngine] = useState(true)
  const [isCalling, setIsCalling] = useState(false)
  const [isMuted, setIsMuted] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [inputText, setInputText] = useState('')
  const [speechBubbleText, setSpeechBubbleText] = useState<string>(
    `Hello! I'm ${model.name}. I'm here to assist you with your project and code.`,
  )

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const iframeRef = useRef<HTMLIFrameElement | null>(null)

  // Sync speaking animation state with the 3D Babylon viewer iframe
  useEffect(() => {
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage({
        type: isSpeaking ? 'SPEAK_START' : 'SPEAK_STOP',
        durationMs: 4000,
      }, '*')
    }
  }, [isSpeaking])

  // Sync model switch with the 3D Babylon viewer iframe
  useEffect(() => {
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage({
        type: 'SET_MODEL',
        modelId: activeModelId,
      }, '*')
    }
  }, [activeModelId])

  // Whenever an assistant reply is generated or spoken, update speech bubble and speak aloud
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onAvatarSpeak = (event: Event) => {
      const custom = event as CustomEvent<{ text?: string }>
      const reply = custom.detail?.text
      if (reply && !isMuted) {
        const shortReply = reply.length > 200 ? `${reply.slice(0, 197)}...` : reply
        setSpeechBubbleText(shortReply)
        speakText(shortReply)
      }
    }
    window.addEventListener('aethroxis:avatar-speak', onAvatarSpeak)
    return () => { window.removeEventListener('aethroxis:avatar-speak', onAvatarSpeak) }
  }, [isMuted])

  /** Speak text using Web SpeechSynthesis. */
  const speakText = (text: string) => {
    if (typeof window === 'undefined' || !window.speechSynthesis || isMuted) return
    window.speechSynthesis.cancel()

    const utterance = new SpeechSynthesisUtterance(text)
    utterance.rate = 1.05
    utterance.pitch = 1.15
    utterance.onstart = () => { setIsSpeaking(true) }
    utterance.onend = () => { setIsSpeaking(false) }
    utterance.onerror = () => { setIsSpeaking(false) }

    window.speechSynthesis.speak(utterance)
  }

  /** Start or stop real-time voice calling. */
  const toggleVoiceCall = () => {
    if (typeof window === 'undefined') return

    if (isCalling) {
      if (recognitionRef.current) {
        recognitionRef.current.stop()
        recognitionRef.current = null
      }
      setIsCalling(false)
      speakText('Voice call ended. I am still here if you need me!')
      return
    }

    const speechWindow = window as Window & {
      SpeechRecognition?: SpeechRecognitionConstructor
      webkitSpeechRecognition?: SpeechRecognitionConstructor
    }
    const SpeechRecognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition
    if (!SpeechRecognition) {
      alert('Voice recognition is not supported in this browser environment. You can type in the box below!')
      return
    }

    try {
      const recognition = new SpeechRecognition()
      recognition.continuous = true
      recognition.interimResults = true
      recognition.lang = 'en-US'

      recognition.onstart = () => {
        setIsCalling(true)
        speakText('Call connected. I\'m listening!')
      }

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let finalTranscript = ''
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const item = event.results[i]
          if (item?.isFinal && item[0]?.transcript) {
            finalTranscript += item[0].transcript
          }
        }

        if (finalTranscript.trim()) {
          handleSendMessage(finalTranscript.trim())
        }
      }

      recognition.onerror = (err: Event) => {
        console.warn('Speech recognition error:', err)
        setIsCalling(false)
      }

      recognition.onend = () => {
        setIsCalling(false)
      }

      recognition.start()
      recognitionRef.current = recognition
    } catch (err: unknown) {
      console.warn('Failed to start speech recognition:', err)
      setIsCalling(false)
    }
  }

  /** Send a message to the real session. */
  const handleSendMessage = (msg: string) => {
    const text = msg.trim()
    if (!text) return

    setSpeechBubbleText(`Thinking about: "${text}"`)
    setInputText('')

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('aethroxis:avatar-user-prompt', {
        detail: { sessionId, text },
      }))
    }
  }

  return (
    <div
      className={css.panel}
      style={{
        backgroundImage: `url('${model.background}')`,
        '--glow-color': model.accentGlow,
      } as CSSProperties}
      data-avatar-model={model.id}
    >
      <div className={css.overlay} />

      {/* Top Header Bar: Clean & Minimalist */}
      <div className={css.topBar}>
        <div className={css.modelBadge}>
          <div className={css.liveDot} />
          <span className={css.modelTitle}>{model.title}</span>
          <span className={css.modelRole}>({model.role})</span>
        </div>

        <div className={css.topActions}>
          <button
            type="button"
            className={`${css.modeSwitchBtn} ${show3DEngine ? css.modeSwitchActive : ''}`}
            onClick={() => { setShow3DEngine(v => !v) }}
            title="Toggle between 3D WebGL Engine and Companion View"
          >
            {show3DEngine ? '🤖 Companion Mode' : '🎮 3D WebGL Mode'}
          </button>
          <button
            type="button"
            className={css.actionBtn}
            aria-label={fullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            onClick={toggleFullscreen}
            title={fullscreen ? 'Exit Fullscreen' : 'Expand to Fullscreen'}
          >
            {fullscreen ? <ExitFullscreenIcon /> : <FullscreenIcon />}
          </button>
          <button
            type="button"
            className={css.actionBtn}
            aria-label="Collapse Sidebar"
            onClick={onCollapse}
            title="Collapse Sidebar"
          >
            <CollapseIcon />
          </button>
        </div>
      </div>

      {/* Center 3D Interactive Stage */}
      <div className={css.stageArea}>
        {show3DEngine ? (
          <iframe
            ref={iframeRef}
            src={model.webUrl}
            title="DLP3D 3D WebGL Engine"
            className={css.webglFrame}
            allow="microphone; camera; display-capture; autoplay"
          />
        ) : (
          <div className={css.avatarContainer}>
            <div className={css.avatarImageWrapper}>
              {isSpeaking && <div className={css.speakingGlow} />}
              <img
                src={model.preview}
                alt={model.name}
                className={css.avatarMainImg}
                onError={(e) => {
                  const target = e.currentTarget
                  if (!target.src.includes('raw.githubusercontent.com')) {
                    target.src = `https://raw.githubusercontent.com/dlp3d-ai/dlp3d.ai/main/public/img/preview/character/${model.name}.png`
                  }
                }}
              />
            </div>

            {/* Audio waves when speaking */}
            {isSpeaking && (
              <div className={css.soundwaveContainer} aria-label="Speaking audio waves">
                <div className={css.soundwaveBar} />
                <div className={css.soundwaveBar} />
                <div className={css.soundwaveBar} />
                <div className={css.soundwaveBar} />
                <div className={css.soundwaveBar} />
              </div>
            )}

            {/* Translucent Live Speech Bubble */}
            <div className={css.chatBubble}>
              {speechBubbleText}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls HUD */}
      <div className={css.controlsHUD}>
        <div className={css.memoryStatusRow}>
          <span className={css.memoryTag}>
            <span>🧠</span> Chat Memory: Active
          </span>
          <span className={css.memoryTag}>
            <span>📁</span> Project Workspace: Synced
          </span>
        </div>

        {/* Voice Calling Row */}
        <div className={css.voiceCallRow}>
          <button
            type="button"
            className={`${css.voiceCallBtn} ${isCalling ? css.callActive : css.callIdle}`}
            onClick={toggleVoiceCall}
          >
            <MicIcon />
            <span>{isCalling ? 'End Voice Call' : 'Start Voice Call'}</span>
          </button>

          <button
            type="button"
            className={css.muteBtn}
            onClick={() => setIsMuted(prev => !prev)}
            title={isMuted ? 'Unmute Avatar' : 'Mute Avatar'}
            aria-label={isMuted ? 'Unmute Avatar' : 'Mute Avatar'}
          >
            <SpeakerIcon muted={isMuted} />
          </button>
        </div>

        {/* Text Input Row */}
        <div className={css.inputRow}>
          <input
            type="text"
            className={css.textInput}
            placeholder={`Talk to ${model.name} about your project...`}
            value={inputText}
            onChange={e => setInputText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleSendMessage(inputText)
              }
            }}
          />
          <button
            type="button"
            className={css.sendBtn}
            disabled={!inputText.trim()}
            onClick={() => handleSendMessage(inputText)}
            aria-label="Send message"
          >
            <SendIcon />
          </button>
        </div>
      </div>
    </div>
  )
}
