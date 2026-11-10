import { useSyncExternalStore } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import {
  type AvatarCompanionState,
  type AvatarModelId,
  type AvatarModelSpec,
  DLP3D_AVATAR_MODELS,
  EVENT_OPEN_AVATAR_SIDEBAR,
} from './types.ts'

const initialSessionState: AvatarCompanionState = {
  activeBySession: {},
}

/** Observable singleton store for avatar companion selection. */
export const avatarStore = createSnapshotStore<AvatarCompanionState>(initialSessionState)

if (typeof window !== 'undefined') {
  window.addEventListener('aethroxis:avatar-toggle', (e: Event) => {
    const detail = (e as CustomEvent).detail
    if (detail && detail.sessionId) {
      avatarStore.set({
        activeBySession: {
          ...avatarStore.getSnapshot().activeBySession,
          [String(detail.sessionId)]: detail.modelId ?? null,
        },
      })
    }
  })
}

/**
 * Toggle an avatar model for a given session with radio semantics:
 * - If the clicked model is currently active, turn it OFF.
 * - If another model is active or none is active, set this model active and turn all others OFF.
 * - When turning ON, notify the right sidebar to expand.
 *
 * @param sessionId - Current session identifier.
 * @param modelId - Target avatar model to toggle.
 * @returns The newly active model ID, or null if turned OFF.
 */
export function toggleAvatarModel(sessionId: SessionId | string, modelId: AvatarModelId): AvatarModelId | null {
  const current = avatarStore.getSnapshot().activeBySession[String(sessionId)] ?? null
  const next = current === modelId ? null : modelId

  avatarStore.set({
    activeBySession: {
      ...avatarStore.getSnapshot().activeBySession,
      [String(sessionId)]: next,
    },
  })

  if (next !== null && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENT_OPEN_AVATAR_SIDEBAR, {
      detail: { sessionId: String(sessionId), modelId: next },
    }))
  }

  return next
}

/**
 * React hook to observe the currently active avatar model for a given session.
 *
 * @param sessionId - Session identifier to watch.
 * @returns The active AvatarModelSpec or null if no avatar is active.
 */
export function useActiveAvatarModel(sessionId: SessionId | string | undefined): AvatarModelSpec | null {
  const activeId = useSyncExternalStore(
    listener => avatarStore.subscribe(listener),
    () => {
      if (!sessionId) return null
      return avatarStore.getSnapshot().activeBySession[String(sessionId)] ?? null
    },
  )

  if (!activeId) return null
  return DLP3D_AVATAR_MODELS.find(model => model.id === activeId) ?? null
}

/**
 * React hook to observe the active model ID string for a session.
 *
 * @param sessionId - Session identifier.
 * @returns AvatarModelId or null.
 */
export function useActiveAvatarId(sessionId: SessionId | string | undefined): AvatarModelId | null {
  return useSyncExternalStore(
    listener => avatarStore.subscribe(listener),
    () => {
      if (!sessionId) return null
      return avatarStore.getSnapshot().activeBySession[String(sessionId)] ?? null
    },
  )
}
