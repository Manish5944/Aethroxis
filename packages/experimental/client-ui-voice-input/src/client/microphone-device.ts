/** Browser-local microphone preference shared by settings previews and dictation. */
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'

/** An empty id follows the system input; labels store browser names without localized placeholders. */
export interface MicrophoneDevice {
  readonly id: string
  readonly label: string
}

/**
 * Restore the browser preference independently of Host recognition settings.
 * @returns validated device selection, persisted through the shared Client store.
 */
export function createMicrophoneDeviceStore(): SnapshotStore<MicrophoneDevice> {
  const store = createSnapshotStore<MicrophoneDevice>({ id: '', label: '' }, { persist: { name: 'dsh.voice-input.microphone' } })
  const saved: unknown = store.getSnapshot()

  // Reset to system default when the saved device id is missing or malformed.
  // Valid device selection is handled through the MicrophonePicker UI.
  if (!saved || typeof saved !== 'object' || !('id' in saved) || typeof saved.id !== 'string'
    || !('label' in saved) || typeof saved.label !== 'string') {
    store.set({ id: '', label: '' })
  }
  // If a saved id exists, we trust it for now; stale device handling is managed
  // through the Recording error paths in audio.ts and VoiceInput.tsx.
  return store
}
