/**
 * Voice & Audio Settings Page for 3D Anime Companion.
 *
 * Provides full UI controls to configure:
 * - Text-To-Speech (TTS) engines: ElevenLabs, OpenAI TTS, Browser WebSpeech, Huoshan, Zoetrope
 * - Character voice presets: Furina, Keqing, Hu Tao, Klee, Nahida, Baimianmian
 * - Speech speed multiplier (0.75x to 2.0x) and auto-speak toggle
 * - Direct "Test Voice" action to preview audio and 3D lip-sync
 */

import { useState, useEffect } from 'react'
import type { ReactNode } from 'react'
import {
  DEFAULT_VOICE_CONFIG,
  ELEVENLABS_POPULAR_VOICES,
  getVoiceConfig,
  saveVoiceConfig,
  speakVoiceText,
  stopVoiceSpeaking,
  validateElevenLabsKey,
  VOICE_CHARACTER_PRESETS,
} from './voice/voiceService.ts'
import type {
  ElevenLabsValidationResult,
  TtsEngineProvider,
  VoiceCharacterPreset,
  VoiceSettingsConfig,
} from './voice/voiceService.ts'
import css from './VoiceSettingsSection.module.css'

export function VoiceSettingsSection(): ReactNode {
  const [config, setConfig] = useState<VoiceSettingsConfig>(() => getVoiceConfig())
  const [showElevenKey, setShowElevenKey] = useState(false)
  const [showOpenAiKey, setShowOpenAiKey] = useState(false)
  const [isSpeakingTest, setIsSpeakingTest] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [elevenValidation, setElevenValidation] = useState<ElevenLabsValidationResult | null>(null)
  const [isValidatingEleven, setIsValidatingEleven] = useState(false)
  const [testVoiceError, setTestVoiceError] = useState<string | null>(null)

  useEffect(() => {
    const handleVoiceStatus = (e: Event) => {
      const detail = (e as CustomEvent<{ state?: string; message?: string }>).detail
      if (detail.state === 'error' && detail.message) {
        setTestVoiceError(detail.message)
      } else if (detail.state === 'speaking') {
        setTestVoiceError(null)
      }
    }
    window.addEventListener('dsh:voice-status', handleVoiceStatus)
    return () => {
      window.removeEventListener('dsh:voice-status', handleVoiceStatus)
    }
  }, [])

  const handleProviderSelect = (provider: TtsEngineProvider) => {
    setConfig((prev) => {
      const updated = { ...prev, ttsProvider: provider }
      saveVoiceConfig(updated)
      return updated
    })
  }

  const handleElevenKeyChange = (val: string) => {
    setConfig((prev) => {
      const updated: VoiceSettingsConfig = {
        ...prev,
        ttsProvider: 'elevenlabs',
        elevenlabs: { ...prev.elevenlabs, apiKey: val },
      }
      saveVoiceConfig(updated)
      return updated
    })
    setElevenValidation(null)
    setTestVoiceError(null)
  }

  const handleValidateElevenKey = async () => {
    if (!config.elevenlabs.apiKey.trim()) {
      setElevenValidation({ valid: false, error: 'Please enter an ElevenLabs API key first.' })
      return
    }
    setIsValidatingEleven(true)
    setElevenValidation(null)
    const result = await validateElevenLabsKey(config.elevenlabs.apiKey)
    setIsValidatingEleven(false)
    setElevenValidation(result)
  }

  const handlePresetSelect = (presetKey: VoiceCharacterPreset) => {
    setConfig((prev) => {
      const preset = VOICE_CHARACTER_PRESETS[presetKey]
      const updated: VoiceSettingsConfig = {
        ...prev,
        characterPreset: presetKey,
        // Auto-suggest matching voice ID for ElevenLabs if current is default
        elevenlabs: {
          ...prev.elevenlabs,
          voiceId:
            prev.elevenlabs.voiceId === DEFAULT_VOICE_CONFIG.elevenlabs.voiceId || !prev.elevenlabs.voiceId
              ? preset.elevenlabsSuggestedVoiceId
              : prev.elevenlabs.voiceId,
        },
      }
      saveVoiceConfig(updated)
      return updated
    })
  }

  const handleSave = () => {
    saveVoiceConfig(config)
    setSaveSuccess(true)
    setTimeout(() => {
      setSaveSuccess(false)
    }, 2500)
  }

  const handleTestVoice = () => {
    if (isSpeakingTest) {
      stopVoiceSpeaking()
      setIsSpeakingTest(false)
      return
    }

    setTestVoiceError(null)
    saveVoiceConfig(config)
    setIsSpeakingTest(true)

    const preset = VOICE_CHARACTER_PRESETS[config.characterPreset]
    const testSentence =
      `Hello! I am your 3D anime companion. I am speaking using ${preset.displayName} with ${config.ttsProvider === 'elevenlabs' ? 'ElevenLabs' : config.ttsProvider === 'openai' ? 'OpenAI TTS' : 'Browser Speech'}. Everything sounds great!`

    speakVoiceText(testSentence, undefined, () => {
      setIsSpeakingTest(false)
    })
  }

  return (
    <div className={css.container}>
      {/* Header */}
      <div className={css.headerArea}>
        <h1 className={css.pageTitle}>Voice & Audio (TTS & Speech)</h1>
        <p className={css.pageSubtitle}>
          Configure Text-To-Speech (ElevenLabs, OpenAI TTS, Browser Default), character voice presets,
          and audio playback for your 3D anime companion.
        </p>
      </div>

      {/* Card 1: Active TTS Engine */}
      <div className={css.card}>
        <div className={css.cardHeader}>
          <h2 className={css.cardTitle}>Text-To-Speech (TTS) Engine</h2>
          <p className={css.cardSubtitle}>
            Choose which voice synthesis provider translates the agent’s replies into spoken words.
          </p>
        </div>

        <div className={css.providerGrid}>
          <button
            type="button"
            className={`${css.providerBtn} ${config.ttsProvider === 'browser' ? css.providerBtnActive : ''}`}
            onClick={() => { handleProviderSelect('browser') }}
          >
            <span className={css.providerName}>🔊 Browser Default</span>
            <span className={css.providerDesc}>Free OS voice, no API key required</span>
          </button>

          <button
            type="button"
            className={`${css.providerBtn} ${config.ttsProvider === 'elevenlabs' ? css.providerBtnActive : ''}`}
            onClick={() => { handleProviderSelect('elevenlabs') }}
          >
            <span className={css.providerName}>🎙️ ElevenLabs</span>
            <span className={css.providerDesc}>Premium emotional & anime voices</span>
          </button>

          <button
            type="button"
            className={`${css.providerBtn} ${config.ttsProvider === 'openai' ? css.providerBtnActive : ''}`}
            onClick={() => { handleProviderSelect('openai') }}
          >
            <span className={css.providerName}>🤖 OpenAI TTS</span>
            <span className={css.providerDesc}>tts-1 high-clarity cloud speech</span>
          </button>

          <button
            type="button"
            className={`${css.providerBtn} ${config.ttsProvider === 'huoshan' ? css.providerBtnActive : ''}`}
            onClick={() => { handleProviderSelect('huoshan') }}
          >
            <span className={css.providerName}>🌐 Huoshan / Volcano</span>
            <span className={css.providerDesc}>ByteDance Cloud TTS engine</span>
          </button>
        </div>

        {/* ElevenLabs Configuration */}
        {config.ttsProvider === 'elevenlabs' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8 }}>
            <div className={css.formGroup}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                <label className={css.label} style={{ margin: 0 }}>
                  <span>ElevenLabs API Key</span>
                  <button
                    type="button"
                    style={{ background: 'none', border: 'none', color: '#10b981', cursor: 'pointer', fontSize: 11, marginLeft: 8 }}
                    onClick={() => { setShowElevenKey(p => !p) }}
                  >
                    {showElevenKey ? 'Hide' : 'Show'}
                  </button>
                </label>
                <button
                  type="button"
                  className={css.validateBtn}
                  disabled={isValidatingEleven || !config.elevenlabs.apiKey.trim()}
                  onClick={() => { void handleValidateElevenKey() }}
                >
                  {isValidatingEleven ? 'Checking...' : '⚡ Verify Connection'}
                </button>
              </div>
              <input
                type={showElevenKey ? 'text' : 'password'}
                className={css.input}
                value={config.elevenlabs.apiKey}
                onChange={(e) => {
                  handleElevenKeyChange(e.target.value)
                }}
                placeholder="Paste your ElevenLabs API Key (e.g. sk_...)"
              />
              <p className={css.helperText}>
                Get your free API key at <a href="https://elevenlabs.io" target="_blank" rel="noreferrer" style={{ color: '#10b981' }}>elevenlabs.io</a> (Free tier provides 10,000 characters/month).
              </p>

              {/* Real-time Validation Banner */}
              {elevenValidation && (
                <div style={{ marginTop: 6 }}>
                  {elevenValidation.valid ? (
                    <div className={css.validBanner}>
                      <span>✓</span>
                      <span>
                        <strong>ElevenLabs Active:</strong> Plan: {elevenValidation.tier?.toUpperCase()}
                        {' | '}Remaining: {elevenValidation.remainingCharacters?.toLocaleString()} characters
                      </span>
                    </div>
                  ) : (
                    <div className={css.invalidBanner}>
                      <span>✕</span>
                      <span><strong>Verification Failed:</strong> {elevenValidation.error}</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className={css.formGroup}>
                <label className={css.label}>Voice Preset / ID</label>
                <select
                  className={css.select}
                  value={
                    ELEVENLABS_POPULAR_VOICES.some(v => v.id === config.elevenlabs.voiceId)
                      ? config.elevenlabs.voiceId
                      : 'custom'
                  }
                  onChange={(e) => {
                    const val = e.target.value
                    if (val !== 'custom') {
                      setConfig((prev) => {
                        const updated: VoiceSettingsConfig = {
                          ...prev,
                          elevenlabs: { ...prev.elevenlabs, voiceId: val },
                        }
                        saveVoiceConfig(updated)
                        return updated
                      })
                    }
                  }}
                >
                  {ELEVENLABS_POPULAR_VOICES.map(v => (
                    <option key={v.id} value={v.id}>{v.name}</option>
                  ))}
                  <option value="custom">Custom Voice ID...</option>
                </select>
                <input
                  type="text"
                  className={css.input}
                  style={{ marginTop: 6 }}
                  value={config.elevenlabs.voiceId}
                  onChange={(e) => {
                    const val = e.target.value
                    setConfig((prev) => {
                      const updated: VoiceSettingsConfig = {
                        ...prev,
                        elevenlabs: { ...prev.elevenlabs, voiceId: val },
                      }
                      saveVoiceConfig(updated)
                      return updated
                    })
                  }}
                  placeholder="e.g. 21m00Tcm4TlvDq8ikWAM"
                />
              </div>

              <div className={css.formGroup}>
                <label className={css.label}>Model</label>
                <select
                  className={css.select}
                  value={config.elevenlabs.modelId}
                  onChange={(e) => {
                    const val = e.target.value
                    setConfig((prev) => {
                      const updated: VoiceSettingsConfig = {
                        ...prev,
                        elevenlabs: { ...prev.elevenlabs, modelId: val },
                      }
                      saveVoiceConfig(updated)
                      return updated
                    })
                  }}
                >
                  <option value="eleven_multilingual_v2">eleven_multilingual_v2 (Recommended - High Emotion)</option>
                  <option value="eleven_turbo_v2_5">eleven_turbo_v2_5 (Low Latency Realtime)</option>
                  <option value="eleven_monolingual_v1">eleven_monolingual_v1 (English Standard)</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* OpenAI TTS Configuration */}
        {config.ttsProvider === 'openai' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8 }}>
            <div className={css.formGroup}>
              <label className={css.label}>
                <span>OpenAI API Key</span>
                <button
                  type="button"
                  style={{ background: 'none', border: 'none', color: '#10b981', cursor: 'pointer', fontSize: 11 }}
                  onClick={() => { setShowOpenAiKey(p => !p) }}
                >
                  {showOpenAiKey ? 'Hide' : 'Show'}
                </button>
              </label>
              <input
                type={showOpenAiKey ? 'text' : 'password'}
                className={css.input}
                value={config.openai.apiKey}
                onChange={(e) => {
                  const val = e.target.value
                  setConfig(prev => ({
                    ...prev,
                    openai: { ...prev.openai, apiKey: val },
                  }))
                }}
                placeholder="Paste your OpenAI API Key (sk-...)"
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className={css.formGroup}>
                <label className={css.label}>Voice</label>
                <select
                  className={css.select}
                  value={config.openai.voice}
                  onChange={(e) => {
                    const val = e.target.value
                    setConfig(prev => ({
                      ...prev,
                      openai: { ...prev.openai, voice: val },
                    }))
                  }}
                >
                  <option value="nova">Nova (Energetic & bright female)</option>
                  <option value="shimmer">Shimmer (Expressive & clear female)</option>
                  <option value="alloy">Alloy (Neutral & balanced)</option>
                  <option value="fable">Fable (Warm British accent)</option>
                  <option value="echo">Echo (Soft male voice)</option>
                  <option value="onyx">Onyx (Deep male voice)</option>
                </select>
              </div>

              <div className={css.formGroup}>
                <label className={css.label}>Model</label>
                <select
                  className={css.select}
                  value={config.openai.model}
                  onChange={(e) => {
                    const val = e.target.value
                    setConfig(prev => ({
                      ...prev,
                      openai: { ...prev.openai, model: val },
                    }))
                  }}
                >
                  <option value="tts-1">tts-1 (Fast & cost effective)</option>
                  <option value="tts-1-hd">tts-1-hd (High definition audio)</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Huoshan Configuration */}
        {config.ttsProvider === 'huoshan' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 8 }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className={css.formGroup}>
                <label className={css.label}>App ID</label>
                <input
                  type="text"
                  className={css.input}
                  value={config.huoshan.appId}
                  onChange={(e) => {
                    const val = e.target.value
                    setConfig(prev => ({
                      ...prev,
                      huoshan: { ...prev.huoshan, appId: val },
                    }))
                  }}
                  placeholder="ByteDance App ID"
                />
              </div>
              <div className={css.formGroup}>
                <label className={css.label}>Access Token</label>
                <input
                  type="password"
                  className={css.input}
                  value={config.huoshan.accessToken}
                  onChange={(e) => {
                    const val = e.target.value
                    setConfig(prev => ({
                      ...prev,
                      huoshan: { ...prev.huoshan, accessToken: val },
                    }))
                  }}
                  placeholder="Bearer Access Token"
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Card 2: Character Voice Presets (From DLP3D) */}
      <div className={css.card}>
        <div className={css.cardHeader}>
          <h2 className={css.cardTitle}>Anime Character Voice Presets</h2>
          <p className={css.cardSubtitle}>
            Select the anime personality tone, pitch, and voice profile for your 3D avatar.
          </p>
        </div>

        <div className={css.presetGrid}>
          {(Object.keys(VOICE_CHARACTER_PRESETS) as VoiceCharacterPreset[]).map((key) => {
            const p = VOICE_CHARACTER_PRESETS[key]
            const isActive = config.characterPreset === key
            return (
              <div
                key={key}
                className={`${css.presetCard} ${isActive ? css.presetCardActive : ''}`}
                onClick={() => { handlePresetSelect(key) }}
              >
                <div className={css.presetHeader}>
                  <span className={css.presetTitle}>{p.displayName}</span>
                  <span className={css.presetBadge} style={{ background: p.badgeColor }}>
                    {isActive ? 'Active' : key}
                  </span>
                </div>
                <p className={css.presetDesc}>{p.description}</p>
              </div>
            )
          })}
        </div>
      </div>

      {/* Card 3: Speech Speed & Controls */}
      <div className={css.card}>
        <div className={css.cardHeader}>
          <h2 className={css.cardTitle}>Speech Speed & Playback</h2>
          <p className={css.cardSubtitle}>
            Fine-tune the talking speed and automatic response playback.
          </p>
        </div>

        <div className={css.formGroup}>
          <label className={css.label}>
            <span>Talking Speed Multiplier</span>
            <span className={css.sliderValue}>{config.speedMultiplier.toFixed(2)}x</span>
          </label>
          <div className={css.sliderRow}>
            <input
              type="range"
              min="0.75"
              max="2.0"
              step="0.05"
              className={css.rangeInput}
              value={config.speedMultiplier}
              onChange={(e) => {
                const val = parseFloat(e.target.value)
                setConfig(prev => ({ ...prev, speedMultiplier: val }))
              }}
            />
          </div>
        </div>

        <label className={css.checkboxRow}>
          <input
            type="checkbox"
            className={css.checkboxInput}
            checked={config.speakRepliesOutLoud}
            onChange={(e) => {
              const val = e.target.checked
              setConfig(prev => ({ ...prev, speakRepliesOutLoud: val }))
            }}
          />
          <span className={css.checkboxLabel}>
            Speak replies out loud when 3D anime model is open on screen
          </span>
        </label>
      </div>

      {/* Test Voice Warning or Error Banner */}
      {testVoiceError && (
        <div className={css.testVoiceErrorBanner}>
          <span>⚠️</span>
          <span><strong>Voice Playback Notice:</strong> {testVoiceError}</span>
        </div>
      )}

      {/* Bottom Actions Bar */}
      <div className={css.actionsBar}>
        <button
          type="button"
          className={`${css.testVoiceBtn} ${isSpeakingTest ? css.testVoiceBtnSpeaking : ''}`}
          onClick={handleTestVoice}
        >
          {isSpeakingTest ? '⏹ Stop Speaking' : '▶ Test Voice (Preview)'}
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          {saveSuccess && <span className={css.saveNotice}>✓ Settings saved!</span>}
          <button
            type="button"
            className={css.saveBtn}
            onClick={handleSave}
          >
            Save Changes
          </button>
        </div>
      </div>
    </div>
  )
}
