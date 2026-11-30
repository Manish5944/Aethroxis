// @vitest-environment jsdom
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { SessionListState } from '@deepseek-ai/dsh-api-session-controller/client'
import type { WorkspaceSnapshot } from '@deepseek-ai/dsh-api-workspace-controller/client'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { allowAllAccess, bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import { TimezoneRow, type TimezoneRowComponentProps } from '../src/client/TimezoneRow.tsx'
import { createTimezoneRowStore } from '../src/client/timezone-store.ts'

const useResource = (() => ({ status: 'none' as const, value: undefined, failure: undefined, reload: () => {} })) as GlobalStandardProps['useResource']
const usePanelInfo: GlobalStandardProps['usePanelInfo'] = selector => selector({ activePanelId: null })

afterEach(cleanup)

function emptySessions() {
  const store = createSnapshotStore<SessionListState>(
    { ids: [], byId: {}, phase: 'ready', projectionsBySession: {} })
  return bindSnapshotSelector(store)
}
function emptyWorkspaces() {
  const store = createSnapshotStore<WorkspaceSnapshot>({
    items: [], archivedSessionIds: [], pinnedSessionIds: [], state: 'idle', phase: 'ready', error: null,
  })
  return bindSnapshotSelector(store)
}

type AttentionSnapshot = Parameters<Parameters<TimezoneRowComponentProps['useSessionStatus']>[0]>[0]
const noAttention: AttentionSnapshot = new Map()
const useSessionStatus: TimezoneRowComponentProps['useSessionStatus'] = selector => selector(noAttention)

function mount(timezone?: string) {
  const store = createTimezoneRowStore().create()
  store.actions.sync(timezone, 0)
  const setTimezone = vi.fn()
  const props: TimezoneRowComponentProps = {
    useSessions: emptySessions(),
    useSessionStatus,
    usePanelInfo, useSessionRetainInfo: () => undefined, useResource,
    useWorkspaces: emptyWorkspaces(),
    ...allowAllAccess,
    useStore: bindSnapshotSelector(store),
    actions: store.actions,
    t: (key: string, params?: Record<string, unknown>) => {
      if (key === 'timezone.title') return 'Time zone'
      if (key === 'timezone.desc') return 'Your local time zone. By default it follows this device.'
      if (key === 'timezone.device') return `Use device time zone (${typeof params?.zone === 'string' ? params.zone : 'UTC'})`
      return key
    },
    setTimezone,
  }
  render(<TimezoneRow {...props} />)
  return { store, setTimezone }
}

describe('TimezoneRow', () => {
  it('renders title, description and device time zone option by default', () => {
    mount()
    expect(screen.getByText('Time zone')).toBeDefined()
    expect(screen.getByText('Your local time zone. By default it follows this device.')).toBeDefined()
    const select = screen.getByTestId('timezone-select') as HTMLSelectElement
    expect(select.value).toBe('')
  })

  it('allows selecting a specific timezone and invokes setTimezone', () => {
    const { setTimezone } = mount()
    const select = screen.getByTestId('timezone-select') as HTMLSelectElement
    fireEvent.change(select, { target: { value: 'Asia/Calcutta' } })
    expect(setTimezone).toHaveBeenCalledWith('Asia/Calcutta')
  })

  it('allows reverting to device timezone with empty value', () => {
    const { setTimezone } = mount('Asia/Tokyo')
    const select = screen.getByTestId('timezone-select') as HTMLSelectElement
    expect(select.value).toBe('Asia/Tokyo')
    fireEvent.change(select, { target: { value: '' } })
    expect(setTimezone).toHaveBeenCalledWith(undefined)
  })
})
