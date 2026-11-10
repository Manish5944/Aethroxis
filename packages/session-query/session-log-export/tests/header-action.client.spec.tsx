// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useSyncExternalStore } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createSnapshotStore, type ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { SessionLogDownloadController } from '../src/client/controller.ts'
import { SessionLogDownloadHeaderAction } from '../src/client/HeaderAction.tsx'
import type { SessionLogDownloadHeaderProps } from '../src/client/HeaderAction.tsx'
import { en } from '../src/client/locales.ts'

const SID = 'session-export-header' as SessionId

function bindSnapshot<State>(store: ObservableSnapshot<State>) {
  return function useSnapshot<T>(selector: (state: State) => T): T {
    return useSyncExternalStore(
      listener => store.subscribe(listener),
      () => selector(store.getSnapshot()),
    )
  }
}

function bench(feedbackAvailable = false) {
  const controller = new SessionLogDownloadController(async () => new Response('zip'), vi.fn())
  const request = vi.fn((sessionId: SessionId) => controller.download(sessionId))
  const dismiss = vi.fn((sessionId: SessionId) => { controller.dismiss(sessionId) })
  const openFeedback = vi.fn()
  const feedback = createSnapshotStore(feedbackAvailable)
  const useSessionLogDownload = bindSnapshot(controller.store)
  const props = {
    sessionId: SID,
    useSessionLogDownload,
    useFeedbackAvailable: bindSnapshot(feedback),
    openFeedback,
    request,
    dismiss,
    t: (key: keyof typeof en): string => en[key],
  } as unknown as SessionLogDownloadHeaderProps
  const view = render(<SessionLogDownloadHeaderAction {...props} />)
  return { controller, request, openFeedback, feedback, view }
}

afterEach(cleanup)

describe('Session export Header action (Avatar menu)', () => {
  it('opens 3D AI Avatars menu and lists all 6 models', () => {
    const b = bench(true)
    const button = b.view.getByRole('button', { name: '3D AI Avatars' })
    fireEvent.click(button)
    expect(b.view.getByRole('menu', { name: '3D AI Avatars' })).toBeTruthy()

    const items = b.view.getAllByRole('menuitemcheckbox')
    expect(items).toHaveLength(6)
    expect(items[0]?.textContent).toContain('Ani-Avatar')
    expect(items[1]?.textContent).toContain('KQ-Avatar')
    expect(items[2]?.textContent).toContain('HT-Avatar')
    expect(items[3]?.textContent).toContain('FNN-Avatar')
    expect(items[4]?.textContent).toContain('KL-Avatar')
    expect(items[5]?.textContent).toContain('NXD-Avatar')
  })

  it('toggles an avatar model ON and closes menu on selection', async () => {
    const b = bench()
    const button = b.view.getByRole('button', { name: '3D AI Avatars' })
    fireEvent.click(button)
    const items = b.view.getAllByRole('menuitemcheckbox')

    // Click Model 1
    fireEvent.click(items[0]!)
    await waitFor(() => {
      expect(b.view.queryByRole('menu')).toBeNull()
    })

    // Reopen menu to verify active state
    fireEvent.click(button)
    const reopened = b.view.getAllByRole('menuitemcheckbox')
    expect(reopened[0]?.getAttribute('aria-checked')).toBe('true')
    expect(reopened[1]?.getAttribute('aria-checked')).toBe('false')
  })

  it('enforces radio behavior: activating Model 2 turns OFF Model 1', async () => {
    const b = bench()
    const button = b.view.getByRole('button', { name: '3D AI Avatars' })
    fireEvent.click(button)
    const items = b.view.getAllByRole('menuitemcheckbox')

    // Click Model 2
    fireEvent.click(items[1]!)

    // Reopen
    fireEvent.click(button)
    const reopened = b.view.getAllByRole('menuitemcheckbox')
    expect(reopened[0]?.getAttribute('aria-checked')).toBe('false')
    expect(reopened[1]?.getAttribute('aria-checked')).toBe('true')
    expect(reopened[2]?.getAttribute('aria-checked')).toBe('false')
  })
})
