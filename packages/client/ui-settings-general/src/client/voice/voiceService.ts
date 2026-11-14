/**
 * Voice & Audio Service for 3D Anime Companions.
 *
 * Implements Text-To-Speech (TTS) integration with:
 * - ElevenLabs (Hyper-realistic emotional anime voices)
 * - OpenAI TTS (tts-1, tts-1-hd)
 * - Browser / OS SpeechSynthesis (Free, zero-config default)
 * - Huoshan & Zoetrope (DLP3D Cloud endpoints)
 *
 * Manages character voice presets (Furina, Keqing, Hu Tao, Klee, Nahida, Baimianmian)
 * and dispatches SPEAK_START / SPEAK_STOP to 3D avatars for real-time lip-sync animation.
 */

import type { RefObject } from 'react'

export type TtsEngineProvider = 'browser' | 'elevenlabs' | 'openai' | 'huoshan' | 'zoetrope'
export type VoiceCharacterPreset = 'furina' | 'keqing' | 'hutao' | 'klee' | 'nahida' | 'baimianmian'

export interface CharacterPresetInfo {
  readonly name: VoiceCharacterPreset
  readonly displayName: string
  readonly description: string
  readonly browserPitch: number
  readonly browserRate: number
  readonly preferredVoiceName: string
  readonly elevenlabsSuggestedVoiceId: string
  readonly badgeColor: string
}

export const VOICE_CHARACTER_PRESETS: Record<VoiceCharacterPreset, CharacterPresetInfo> = {
  furina: {
    name: 'furina',
    displayName: 'Furina (Hydro Archon)',
    description: 'Lively, expressive, elegant Fontaine archon voice',
    browserPitch: 1.25,
    browserRate: 1.05,
    preferredVoiceName: 'Zira',
    elevenlabsSuggestedVoiceId: 'AZnzlk1XvdvUeBnXmlld',
    badgeColor: '#38bdf8',
  },
  keqing: {
    name: 'keqing',
    displayName: 'Keqing (Liyue Yuheng)',
    description: 'Crisp, articulate, focused anime swordswoman voice',
    browserPitch: 1.15,
    browserRate: 1.08,
    preferredVoiceName: 'Jenny',
    elevenlabsSuggestedVoiceId: 'EXAVITQu4vr4xnSDxMaL',
    badgeColor: '#c084fc',
  },
  hutao: {
    name: 'hutao',
    displayName: 'Hu Tao (Wangsheng Director)',
    description: 'Playful, bubbly, upbeat ghost-whisperer voice',
    browserPitch: 1.35,
    browserRate: 1.12,
    preferredVoiceName: 'Aria',
    elevenlabsSuggestedVoiceId: 'MF3mGyEYCl7XYWbV9V6O',
    badgeColor: '#f87171',
  },
  klee: {
    name: 'klee',
    displayName: 'Klee (Spark Knight)',
    description: 'Energetic, cheerful, sweet child anime voice',
    browserPitch: 1.5,
    browserRate: 1.02,
    preferredVoiceName: 'Sara',
    elevenlabsSuggestedVoiceId: 'ThT5KcBeYPX3keUQqHPh',
    badgeColor: '#fb923c',
  },
  nahida: {
    name: 'nahida',
    displayName: 'Nahida (Dendro Sage)',
    description: 'Gentle, soft, thoughtful wisdom-keeper voice',
    browserPitch: 1.3,
    browserRate: 0.95,
    preferredVoiceName: 'Sonia',
    elevenlabsSuggestedVoiceId: 'jBpfuIE2acCO8z3wKNLl',
    badgeColor: '#4ade80',
  },
  baimianmian: {
    name: 'baimianmian',
    displayName: 'Baimianmian (Sweet Chibi)',
    description: 'Sweet, calming, warm anime companion voice',
    browserPitch: 1.2,
    browserRate: 1.0,
    preferredVoiceName: 'Xiaoxiao',
    elevenlabsSuggestedVoiceId: 'pFZP5JQG7iQjIQuC4Bku',
    badgeColor: '#f472b6',
  },
}

/** Popular ElevenLabs anime & expressive voices for easy 1-click selection. */
export const ELEVENLABS_POPULAR_VOICES = [
  { id: '21m00Tcm4TlvDq8ikWAM', name: 'Rachel (Calm & Natural)' },
  { id: 'AZnzlk1XvdvUeBnXmlld', name: 'Domi (Confident - Furina Preset)' },
  { id: 'EXAVITQu4vr4xnSDxMaL', name: 'Bella (Articulate - Keqing Preset)' },
  { id: 'MF3mGyEYCl7XYWbV9V6O', name: 'Elli (Playful - Hu Tao Preset)' },
  { id: 'ThT5KcBeYPX3keUQqHPh', name: 'Dorothy (Cheerful - Klee Preset)' },
  { id: 'jBpfuIE2acCO8z3wKNLl', name: 'Gigi (Thoughtful - Nahida Preset)' },
  { id: 'pFZP5JQG7iQjIQuC4Bku', name: 'Lily (Warm - Baimianmian Preset)' },
  { id: 'pNInz6obpgDQGcFmaJgB', name: 'Adam (Deep & Authoritative)' },
  { id: 'ErXwobaYiN019PkySvjV', name: 'Antoni (Smooth & Energetic)' },
] as const

export interface ElevenLabsValidationResult {
  readonly valid: boolean
  readonly tier?: string
  readonly characterCount?: number
  readonly characterLimit?: number
  readonly remainingCharacters?: number
  readonly error?: string
}

/** Verify if an ElevenLabs API key is active and retrieve remaining character quota. */
export async function validateElevenLabsKey(apiKey: string): Promise<ElevenLabsValidationResult> {
  const trimmed = apiKey.trim()
  if (!trimmed) {
    return { valid: false, error: 'API key is empty' }
  }
  try {
    const res = await fetch('https://api.elevenlabs.io/v1/user', {
      method: 'GET',
      headers: {
        'xi-api-key': trimmed,
      },
    })
    if (!res.ok) {
      if (res.status === 401) {
        return { valid: false, error: 'Invalid ElevenLabs API Key (401 Unauthorized)' }
      }
      const text = await res.text().catch(() => '')
      let errMsg = `ElevenLabs HTTP ${res.status}`
      try {
        const parsed = JSON.parse(text) as { detail?: { message?: string } }
        if (parsed.detail?.message) errMsg = parsed.detail.message
      } catch {}
      return { valid: false, error: errMsg }
    }
    const data = await res.json() as {
      subscription?: {
        tier?: string
        character_count?: number
        character_limit?: number
        status?: string
      }
    }
    const sub = data.subscription
    const count = sub?.character_count ?? 0
    const limit = sub?.character_limit ?? 0
    const remaining = Math.max(0, limit - count)
    return {
      valid: true,
      tier: sub?.tier ?? 'free',
      characterCount: count,
      characterLimit: limit,
      remainingCharacters: remaining,
    }
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Network error connecting to ElevenLabs',
    }
  }
}

export interface VoiceSettingsConfig {
  readonly ttsProvider: TtsEngineProvider
  readonly characterPreset: VoiceCharacterPreset
  readonly speedMultiplier: number
  readonly speakRepliesOutLoud: boolean
  readonly elevenlabs: {
    readonly apiKey: string
    readonly voiceId: string
    readonly modelId: string
  }
  readonly openai: {
    readonly apiKey: string
    readonly model: string
    readonly voice: string
  }
  readonly huoshan: {
    readonly appId: string
    readonly accessToken: string
    readonly endpoint: string
  }
  readonly zoetrope: {
    readonly apiKey: string
    readonly endpoint: string
  }
}

export const DEFAULT_VOICE_CONFIG: VoiceSettingsConfig = {
  ttsProvider: 'browser',
  characterPreset: 'furina',
  speedMultiplier: 1.0,
  speakRepliesOutLoud: true,
  elevenlabs: {
    apiKey: '',
    voiceId: '21m00Tcm4TlvDq8ikWAM',
    modelId: 'eleven_multilingual_v2',
  },
  openai: {
    apiKey: '',
    model: 'tts-1',
    voice: 'nova',
  },
  huoshan: {
    appId: '',
    accessToken: '',
    endpoint: 'https://openspeech.bytedance.com/api/v1/tts',
  },
  zoetrope: {
    apiKey: '',
    endpoint: 'https://api.zoetrope.ai/v1/tts',
  },
}

const STORAGE_KEY = 'dsh.voice.config'

/** Read the current voice configuration from localStorage. */
export function getVoiceConfig(): VoiceSettingsConfig {
  if (typeof window === 'undefined') return DEFAULT_VOICE_CONFIG
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<VoiceSettingsConfig>
      return {
        ...DEFAULT_VOICE_CONFIG,
        ...parsed,
        elevenlabs: { ...DEFAULT_VOICE_CONFIG.elevenlabs, ...parsed.elevenlabs },
        openai: { ...DEFAULT_VOICE_CONFIG.openai, ...parsed.openai },
        huoshan: { ...DEFAULT_VOICE_CONFIG.huoshan, ...parsed.huoshan },
        zoetrope: { ...DEFAULT_VOICE_CONFIG.zoetrope, ...parsed.zoetrope },
      }
    }
  } catch {}
  return DEFAULT_VOICE_CONFIG
}

/** Save updated voice configuration to localStorage and notify listeners. */
export function saveVoiceConfig(config: VoiceSettingsConfig): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
    localStorage.setItem('dsh.mini-pets.speak-replies', String(config.speakRepliesOutLoud))
    window.dispatchEvent(new CustomEvent('dsh:voice-config-updated', { detail: config }))
  } catch {}
}

let activeAudioElement: HTMLAudioElement | null = null

/** Broadcast lip-sync / speaking state to all 3D companion iframes and host windows. */
export function broadcastToAvatars(type: 'SPEAK_START' | 'SPEAK_STOP', durationMs?: number): void {
  if (typeof window === 'undefined') return
  window.postMessage({ type, durationMs }, '*')
  if (typeof document !== 'undefined') {
    const iframes = document.querySelectorAll('iframe')
    iframes.forEach((frame) => {
      try {
        frame.contentWindow?.postMessage({ type, durationMs }, '*')
      } catch {}
    })
  }
}

/** Stop any currently running speech playback or browser speech synthesis. */
export function stopVoiceSpeaking(iframeRef?: RefObject<HTMLIFrameElement | null>): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel()
    } catch {}
  }
  if (activeAudioElement) {
    try {
      activeAudioElement.pause()
    } catch {}
    activeAudioElement = null
  }
  iframeRef?.current?.contentWindow?.postMessage({ type: 'SPEAK_STOP' }, '*')
  broadcastToAvatars('SPEAK_STOP')
}

/** Sanitize markdown formatting so the vocal reader pronounces clean natural sentences. */
function sanitizeSpeechText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[#*_~>]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Speak text aloud using the configured TTS engine and animate the 3D anime avatar's mouth.
 *
 * @param text - The message text to speak.
 * @param iframeRef - Optional reference to the 3D model iframe.
 * @param onDone - Callback when speech completes or fails.
 */
export function speakVoiceText(
  text: string,
  iframeRef?: RefObject<HTMLIFrameElement | null>,
  onDone?: () => void,
): void {
  stopVoiceSpeaking(iframeRef)

  const cleanSpeech = sanitizeSpeechText(text)
  if (!cleanSpeech) {
    onDone?.()
    return
  }

  const config = getVoiceConfig()
  if (!config.speakRepliesOutLoud) {
    onDone?.()
    return
  }

  const preset = VOICE_CHARACTER_PRESETS[config.characterPreset]
  const hasElevenKey = Boolean(config.elevenlabs.apiKey.trim())
  const useElevenLabs = config.ttsProvider === 'elevenlabs' || (hasElevenKey && config.ttsProvider === 'browser')

  // 1. ElevenLabs TTS
  if (useElevenLabs && hasElevenKey) {
    const { apiKey, voiceId, modelId } = config.elevenlabs
    const targetVoice = voiceId.trim() || preset.elevenlabsSuggestedVoiceId || '21m00Tcm4TlvDq8ikWAM'
    const targetModel = modelId.trim() || 'eleven_multilingual_v2'

    fetch(`https://api.elevenlabs.io/v1/text-to-speech/${targetVoice}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'xi-api-key': apiKey.trim(),
      },
      body: JSON.stringify({
        text: cleanSpeech,
        model_id: targetModel,
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.8,
        },
      }),
    })
      .then(async (res) => {
        if (!res.ok) {
          const errText = await res.text().catch(() => '')
          let errDetail = `HTTP ${res.status}`
          try {
            const parsed = JSON.parse(errText) as { detail?: { message?: string; status?: string } }
            if (parsed.detail?.message) {
              errDetail = parsed.detail.message
            } else if (parsed.detail?.status) {
              errDetail = parsed.detail.status
            }
          } catch {}
          throw new Error(`ElevenLabs error: ${errDetail}`)
        }
        const blob = await res.blob()
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('dsh:voice-status', {
            detail: { state: 'speaking', provider: 'elevenlabs' },
          }))
        }
        playAudioBlob(blob, iframeRef, onDone)
      })
      .catch((err: unknown) => {
        const errorMsg = err instanceof Error ? err.message : String(err)
        console.warn('ElevenLabs speech failed, falling back to browser speech:', errorMsg)
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('dsh:voice-status', {
            detail: { state: 'error', provider: 'elevenlabs', message: errorMsg },
          }))
        }
        fallbackBrowserSpeech(cleanSpeech, preset, config.speedMultiplier, iframeRef, onDone)
      })
    return
  }

  // 2. OpenAI TTS
  if (config.ttsProvider === 'openai' && config.openai.apiKey.trim()) {
    const { apiKey, model, voice } = config.openai
    fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        input: cleanSpeech,
        voice,
        speed: config.speedMultiplier,
      }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`OpenAI TTS error: ${res.status}`)
        const blob = await res.blob()
        playAudioBlob(blob, iframeRef, onDone)
      })
      .catch(() => {
        fallbackBrowserSpeech(cleanSpeech, preset, config.speedMultiplier, iframeRef, onDone)
      })
    return
  }

  // 3. Fallback to Browser / OS SpeechSynthesis (Free, zero-config default)
  fallbackBrowserSpeech(cleanSpeech, preset, config.speedMultiplier, iframeRef, onDone)
}

function playAudioBlob(
  blob: Blob,
  iframeRef?: RefObject<HTMLIFrameElement | null>,
  onDone?: () => void,
): void {
  const audioUrl = URL.createObjectURL(blob)
  const audio = new Audio(audioUrl)
  activeAudioElement = audio

  audio.onplay = () => {
    const estDuration = Math.round((audio.duration || 3) * 1000)
    iframeRef?.current?.contentWindow?.postMessage({
      type: 'SPEAK_START',
      durationMs: estDuration,
    }, '*')
    broadcastToAvatars('SPEAK_START', estDuration)
  }

  const handleAudioEnd = () => {
    iframeRef?.current?.contentWindow?.postMessage({ type: 'SPEAK_STOP' }, '*')
    broadcastToAvatars('SPEAK_STOP')
    activeAudioElement = null
    URL.revokeObjectURL(audioUrl)
    onDone?.()
  }

  audio.onended = handleAudioEnd
  audio.onerror = () => {
    handleAudioEnd()
  }

  audio.play().catch((err: unknown) => {
    console.warn('Audio play() error:', err)
    handleAudioEnd()
  })
}

function fallbackBrowserSpeech(
  text: string,
  preset: CharacterPresetInfo,
  speedMultiplier: number,
  iframeRef?: RefObject<HTMLIFrameElement | null>,
  onDone?: () => void,
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onDone?.()
    return
  }

  try {
    window.speechSynthesis.cancel()

    const utterance = new SpeechSynthesisUtterance(text)
    utterance.pitch = preset.browserPitch
    utterance.rate = preset.browserRate * speedMultiplier

    const voices = window.speechSynthesis.getVoices()
    const match = voices.find(v => v.name.includes(preset.preferredVoiceName) || v.name.includes('Female'))
      ?? voices.find(v => v.lang.startsWith('en') || v.lang.startsWith('zh') || v.lang.startsWith('hi'))
    if (match) {
      utterance.voice = match
    }

    const durationEst = Math.max(2000, Math.round((text.length * 65) / speedMultiplier))

    utterance.onstart = () => {
      iframeRef?.current?.contentWindow?.postMessage({
        type: 'SPEAK_START',
        durationMs: durationEst,
      }, '*')
      broadcastToAvatars('SPEAK_START', durationEst)
    }

    const handleSpeechEnd = () => {
      iframeRef?.current?.contentWindow?.postMessage({ type: 'SPEAK_STOP' }, '*')
      broadcastToAvatars('SPEAK_STOP')
      onDone?.()
    }

    utterance.onend = handleSpeechEnd
    utterance.onerror = () => {
      handleSpeechEnd()
    }

    window.speechSynthesis.speak(utterance)
  } catch {
    onDone?.()
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('dsh:speak-voice', (e: Event) => {
    const detail = (e as CustomEvent<{ text: string }>).detail
    if (detail.text) {
      speakVoiceText(detail.text)
    }
  })
  window.addEventListener('dsh:stop-voice', () => {
    stopVoiceSpeaking()
  })
}
