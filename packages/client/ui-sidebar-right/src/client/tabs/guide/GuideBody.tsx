/**
 * The guide tab's body: a chain host, and the guide it falls back to.
 *
 * The chain is the replacement seam. A product with its own idea of what an
 * empty sidebar should say registers into `sidebar.right.tab.guide`, and its entry
 * takes the whole body; with no entry, or with every entry declining, the guide
 * below renders. The shipped guide is the owner's fallback rather than a chain
 * entry of its own, so there is always exactly one body and the shipped one
 * cannot be outvoted by accident.
 *
 * The shipped guide is a muted compass over the entry capsules every
 * registered type contributed, centred in the body, and nothing else — no
 * heading, as a browser start page shows its doors without a caption. While
 * at most four entries are listed, a capsule with a description shows it
 * under the title; a longer list drops every description to stay light.
 * Picking one opens that type as a page
 * in this tab's place, so the guide is a doorway rather than a page that stays
 * open.
 */
import {
  IconPlusOutlineMedium,
  ShortcutKeys,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { ShortcutCatalogEntry } from '@deepseek-ai/dsh-client-shortcuts/client'
import {
  useState,
  useEffect,
  useRef,
  type ReactNode,
} from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { ChainRenderOpts, HookContextOf, InjectFace, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SidebarRightGuideBox } from '../../tab-registry.ts'
import { CompassGlyph, CubeGlyph } from './GuideTitle.tsx'
import css from './GuideBody.module.css'

/** What the guide body needs from its host beyond the framework shares. */
export interface GuideInjected {
  /** The registry's guide entries in `order`; observable, so a type registering later appears. */
  readonly hooks: {
    readonly shortcuts: ObservableSnapshot<readonly ShortcutCatalogEntry[]>
    readonly guideEntries: ObservableSnapshot<readonly SidebarRightGuideBox[]>
  }
}

/** The guide body's composed props: the tab it draws, its chain child, and the entries. */
export type GuideBodyProps =
  & PropsRuntime<'sidebar.right.pane.tab'>
  & PropsRenderSlots<'sidebar.right.tab.guide' | 'sidebar.right.tab.guide.entry'>
  & InjectFace<GuideInjected>

/** Entry count past which the guide drops the capsules' descriptions to stay light. */
const MAX_DESCRIBED_ENTRIES = 4

/** One entry capsule: the contributing type's glyph and title, and its description while the guide is short. */
function EntryBox({ entry, described, onPick, shortcut }: {
  shortcut: ShortcutCatalogEntry | undefined
  entry: SidebarRightGuideBox
  described: boolean
  onPick: (entry: SidebarRightGuideBox) => void
}): ReactNode {
  const Icon = entry.icon ?? CubeGlyph
  const description = described ? entry.description?.() : undefined
  return (
    <button
      type="button"
      className={css.entry}
      data-sidebar-right-guide-entry={entry.kind}
      aria-keyshortcuts={shortcut?.aria}
      onClick={() => { onPick(entry) }}
    >
      {/* The glyph rides the capsule's height: 22 beside a bare title, 26 beside two lines. */}
      <span className={css.entryIcon}>
        <Icon size={description === undefined ? 22 : 26} className={entry.icon === undefined ? css.placeholderInk : undefined} />
      </span>
      <span className={css.entryText}>
        <span className={css.entryTitle}>{entry.title()}</span>
        {description !== undefined && <span className={css.entryDescription}>{description}</span>}
      </span>
      {shortcut !== undefined && shortcut.keys.length > 0 && <ShortcutKeys keys={shortcut.keys} />}
    </button>
  )
}

/** Interactive Chat Prompt Box & TTS Interaction connected with the Subagent & Active Session. */
function SidebarAvatarCompanionControl({ isDark }: {
  isDark: boolean
}): ReactNode {
  const [prompt, setPrompt] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [animeReply, setAnimeReply] = useState<string>('')
  const [tagLabel, setTagLabel] = useState(() => {
    try {
      const raw = localStorage.getItem('dsh.voice.config')
      if (raw) {
        const parsed = JSON.parse(raw) as { characterPreset?: string }
        if (parsed.characterPreset) return parsed.characterPreset.toUpperCase()
      }
    } catch {}
    return 'FURINA'
  })

  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    const handleVoiceConfigChange = (e: Event) => {
      try {
        const detail = (e as CustomEvent<{ characterPreset?: string }>).detail
        if (detail.characterPreset) {
          setTagLabel(detail.characterPreset.toUpperCase())
        }
      } catch {}
    }
    const handleWindowMsg = (e: MessageEvent) => {
      const data = e.data as { type?: string } | null | undefined
      if (data?.type === 'COMPANION_SPEAK_START') {
        setIsSpeaking(true)
      } else if (data?.type === 'COMPANION_SPEAK_STOP') {
        setIsSpeaking(false)
      }
    }

    window.addEventListener('dsh:voice-config-updated', handleVoiceConfigChange)
    window.addEventListener('message', handleWindowMsg)
    return () => {
      window.removeEventListener('dsh:voice-config-updated', handleVoiceConfigChange)
      window.removeEventListener('message', handleWindowMsg)
    }
  }, [])

  // Listen to assistant messages and completed turns from the subagent session
  useEffect(() => {
    const handleAssistantMsg = (e: Event) => {
      const detail = (e as CustomEvent<{ text: string }>).detail
      if (!detail.text) return
      setIsLoading(false)
      const msg = detail.text.trim()
      setAnimeReply(msg)

      // Trigger spoken voice via Voice & Audio settings
      window.dispatchEvent(new CustomEvent('dsh:speak-voice', { detail: { text: msg } }))
    }

    const handleSessionStatus = (e: Event) => {
      const detail = (e as CustomEvent<{
        running?: boolean
        promptError?: string | null
        lastAgentError?: string | null
        noticeError?: string | null
        openError?: string | null
      }>).detail
      if (detail.running) {
        setIsLoading(true)
        setAnimeReply('Thinking & executing task...')
      } else {
        setIsLoading(false)
        const directError = detail.promptError || detail.lastAgentError || detail.noticeError || detail.openError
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
          setAnimeReply(`Failed: ${failure.slice(0, 85)}`)
        }
      }
    }

    const handleVoiceStatus = (e: Event) => {
      const detail = (e as CustomEvent<{ state?: string; message?: string }>).detail
      if (detail.state === 'error' && detail.message) {
        setAnimeReply(prev => (prev ? `${prev} (Voice Notice: ${detail.message?.slice(0, 60)})` : `Voice Notice: ${detail.message?.slice(0, 60)}`))
      }
    }

    window.addEventListener('aethroxis:assistant-message', handleAssistantMsg)
    window.addEventListener('aethroxis:turn-completed', handleAssistantMsg)
    window.addEventListener('aethroxis:session-status', handleSessionStatus)
    window.addEventListener('dsh:voice-status', handleVoiceStatus)
    return () => {
      window.removeEventListener('aethroxis:assistant-message', handleAssistantMsg)
      window.removeEventListener('aethroxis:turn-completed', handleAssistantMsg)
      window.removeEventListener('aethroxis:session-status', handleSessionStatus)
      window.removeEventListener('dsh:voice-status', handleVoiceStatus)
    }
  }, [])

  const handleSendPrompt = () => {
    const trimmed = prompt.trim()
    if (!trimmed || isLoading) return

    setPrompt('')
    setIsLoading(true)
    setAnimeReply('Thinking...')

    // Submit prompt to active subagent / session!
    window.dispatchEvent(new CustomEvent('aethroxis:avatar-user-prompt', {
      detail: { text: trimmed },
    }))
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    handleSendPrompt()
  }

  const handleFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (files && files.length > 0) {
      const fileArray = Array.from(files)
      window.dispatchEvent(new CustomEvent('aethroxis:avatar-add-files', {
        detail: { files: fileArray },
      }))
      const names = fileArray.map(f => f.name).join(', ')
      setPrompt(prev => `${prev ? `${prev} ` : ''}Attached: ${names} `)
    }
    e.target.value = ''
  }

  return (
    <div className={css.chatControlContainer}>
      {/* Hidden File Input for '+' real file attachment */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        style={{ display: 'none' }}
        onChange={handleFilePicked}
      />

      {/* Anime Speech / Response Bubble */}
      {animeReply && (
        <div className={`${css.speechBubble} ${isDark ? css.speechBubbleDark : ''}`}>
          <div className={css.bubbleHeader}>
            <span className={css.bubbleSender}>
              <span className={`${css.bubbleDot} ${isSpeaking || isLoading ? css.bubbleDotSpeaking : ''}`} />
              {tagLabel} ({isLoading ? 'Thinking' : isSpeaking ? 'Speaking' : 'Replied'})
            </span>
            <button
              type="button"
              className={css.bubbleCloseBtn}
              onClick={() => {
                setAnimeReply('')
                window.dispatchEvent(new CustomEvent('dsh:stop-voice'))
                setIsSpeaking(false)
              }}
              title="Dismiss"
            >
              ✕
            </button>
          </div>
          <p className={css.bubbleText}>{animeReply}</p>
        </div>
      )}

      {/* Transparent Glassmorphism Pill Prompt Bar (Exact design matching Image 1) */}
      <form onSubmit={handleSubmit} className={`${css.promptBar} ${isDark ? css.promptBarDark : ''}`}>
        {/* Real working '+' file attachment button */}
        <button
          type="button"
          className={`${css.plusButton} ${isDark ? css.plusButtonDark : ''}`}
          onClick={() => { fileInputRef.current?.click() }}
          title="Attach files to session"
          aria-label="Attach files"
        >
          <IconPlusOutlineMedium size={14} />
        </button>

        <input
          type="text"
          className={`${css.promptInput} ${isDark ? css.promptInputDark : ''}`}
          value={prompt}
          onChange={(e) => { setPrompt(e.target.value) }}
          placeholder="Describe what you want to build..."
          disabled={isLoading}
        />

        {/* Circular Send Button with Up Arrow matching Image 1 */}
        <button
          type="submit"
          className={`${css.sendButton} ${isDark ? css.sendButtonDark : ''}`}
          disabled={!prompt.trim() || isLoading}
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
      </form>
    </div>
  )
}

/** The 3D avatar companion frame docked inside the sidebar Start tab. */
function SidebarPetViewer({ modelId, isDark }: { modelId: string; isDark: boolean }): ReactNode {
  const iframeRef = useRef<HTMLIFrameElement | null>(null)

  // Send theme updates to iframe
  useEffect(() => {
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage({
        type: 'SET_THEME',
        isDark,
      }, '*')
    }
  }, [isDark])

  return (
    <div className={css.petViewerContainer}>
      <iframe
        ref={iframeRef}
        key={modelId}
        src={`/dlp3d/viewer.html?model=${modelId}&mode=sidebar&theme=${isDark ? 'dark' : 'light'}`}
        className={css.petViewerIframe}
        title="Sidebar Mini Pet"
        allow="autoplay; microphone"
      />
      <SidebarAvatarCompanionControl isDark={isDark} />
    </div>
  )
}

/** The shipped guide: the tab's own compass (or 3D pet companion) over the doors out of the column. */
function ShippedGuide({ children, isSidebarPet, activeModel, isDark }: {
  children: ReactNode
  isSidebarPet: boolean
  activeModel: string
  isDark: boolean
}): ReactNode {
  return (
    <div className={`${css.guide} ${isSidebarPet ? css.sidebarPetActiveGuide : ''}`} data-sidebar-right-guide>
      {isSidebarPet ? (
        <SidebarPetViewer modelId={activeModel} isDark={isDark} />
      ) : (
        <>
          <span className={css.hero} aria-hidden="true"><CompassGlyph size={56} /></span>
          {children}
        </>
      )}
    </div>
  )
}

/** The guide tab's body, replaceable through its chain child. */
export function GuideBody({ useTabInfo, useGuideEntries, renderSlot, renderSlotChain, useShortcuts }: GuideBodyProps): ReactNode {
  const shortcuts = useShortcuts(entries => entries)
  const { tab } = useTabInfo()
  const entries = useGuideEntries(entries => entries)

  const [isSidebarPet, setIsSidebarPet] = useState<boolean>(() => {
    try {
      return localStorage.getItem('dsh.mini-pets.sidebar-mode') === 'true'
    } catch {
      return false
    }
  })
  const [activeModel, setActiveModel] = useState<string>(() => {
    try {
      return localStorage.getItem('dsh.mini-pets.activeModel') || 'character5'
    } catch {
      return 'character5'
    }
  })
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false
    return document.body.hasAttribute('data-ds-dark-theme')
  })

  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.body.hasAttribute('data-ds-dark-theme'))
    })
    observer.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] })
    return () => {
      observer.disconnect()
    }
  }, [])

  useEffect(() => {
    const handleStorage = () => {
      try {
        setIsSidebarPet(localStorage.getItem('dsh.mini-pets.sidebar-mode') === 'true')
        setActiveModel(localStorage.getItem('dsh.mini-pets.activeModel') || 'character5')
      } catch {}
    }
    const handlePetChange = (e: Event) => {
      try {
        const detail = (e as CustomEvent<{ sidebarMode?: boolean; model?: string }>).detail
        if (typeof detail.sidebarMode === 'boolean') {
          setIsSidebarPet(detail.sidebarMode)
        }
        if (detail.model) {
          setActiveModel(detail.model)
        }
      } catch {}
    }
    const onWindowMsg = (e: MessageEvent) => {
      const data = e.data as { type?: unknown; text?: unknown } | null
      if (data && typeof data === 'object') {
        if (data.type === 'aethroxis:avatar-user-prompt' && typeof data.text === 'string') {
          window.dispatchEvent(new CustomEvent('aethroxis:avatar-user-prompt', { detail: { text: data.text } }))
        }
      }
    }
    window.addEventListener('storage', handleStorage)
    window.addEventListener('dsh:mini-pets-changed', handlePetChange)
    window.addEventListener('message', onWindowMsg)
    return () => {
      window.removeEventListener('storage', handleStorage)
      window.removeEventListener('dsh:mini-pets-changed', handlePetChange)
      window.removeEventListener('message', onWindowMsg)
    }
  }, [])

  const options = {
    hookContext: useTabInfo,
    fallback: (
      <ShippedGuide isSidebarPet={isSidebarPet} activeModel={activeModel} isDark={isDark}>{entries.map((entry) => {
        const described = entries.length <= MAX_DESCRIBED_ENTRIES
        const description = described ? entry.description?.() : undefined
        return <div key={JSON.stringify([entry.providerId, entry.id])} className={css.entryCell}>
          {renderSlot('sidebar.right.tab.guide.entry', {
            entryId: entry.id, kind: entry.kind, title: entry.title(),
            ...description === undefined ? {} : { description },
          }, {
            entryKey: entry.providerId, hookContext: useTabInfo,
            fallback: <EntryBox entry={entry} described={described} shortcut={shortcuts.find(shortcut => shortcut.id === entry.commandId)}
              onPick={(selected) => { tab.actions.openTab(selected.kind, { replaceTab: true }) }} />,
          })}
        </div>
      })}</ShippedGuide>
    ),
  } satisfies ChainRenderOpts & { hookContext: HookContextOf<'sidebar.right.tab.guide'> }
  return renderSlotChain('sidebar.right.tab.guide', {}, options)
}
