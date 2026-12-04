/** @vitest-environment jsdom */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { en } from '../src/client/locales.ts'
import { createCyberCoreStore } from '../src/client/cybercore-store.ts'
import { AccountMenu } from '../src/client/AccountMenu.tsx'
import { CyberCoreConsole } from '../src/client/CyberCoreConsole.tsx'
import { CyberCoreOverlayPill } from '../src/client/CyberCoreOverlayPill.tsx'
import type { AccountKey } from '../src/client/locales.ts'
import type { AccountSnapshot } from '../src/client/AccountSection.tsx'

const t = (key: string): string => (key in en ? en[key as AccountKey] : key)

const signedInSnapshot = {
  view: { status: 'credential-stored' },
  details: { profile: { status: 'ready', value: { name: 'Operator', contact: 'op@aethroxis.local' } } },
  avatar: undefined,
  failed: false,
} as unknown as AccountSnapshot

describe('CyberCore integration UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('toggles CyberCore ON and OFF from AccountMenu and updates pill + console', async () => {
    let enabled = false
    const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input)
      if (url.endsWith('/api/cybercore/toggle')) {
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) as { enabled?: boolean } : {}
        enabled = typeof body.enabled === 'boolean' ? body.enabled : !enabled
      }
      if (url.endsWith('/api/cybercore/proxy')) {
        const body = typeof init?.body === 'string' ? JSON.parse(init.body) as { path?: string } : {}
        if (body.path?.startsWith('/api/findings')) {
          return new Response(JSON.stringify([{ finding_id: 'F-1', title: 'XSS Check', severity: 'high' }]), { status: 200 })
        }
        if (body.path?.startsWith('/api/approvals')) {
          return new Response(JSON.stringify([]), { status: 200 })
        }
      }
      return new Response(JSON.stringify({
        enabled,
        home: 'F:\\Aethroxis Lab\\CyberCore',
        apiUrl: 'http://127.0.0.1:8000',
        backendHealthy: enabled,
        managedBackend: enabled,
        mcpConnected: enabled,
        registeredTools: enabled ? ['mcp__cybercore__cybercore_health'] : [],
        lastError: null,
        dashboard: enabled
          ? { security_posture: { score: 92, total_findings: 1 }, emergency_stop: false, pending_approvals_count: 0 }
          : undefined,
      }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchMock)

    const enabledChanges: boolean[] = []
    const store = createCyberCoreStore((next) => { enabledChanges.push(next) })
    const openConsole = vi.fn()
    const closeConsole = vi.fn()

    const menuProps = {
      wide: true,
      settingsOpen: false,
      openSettings: vi.fn(),
      openOnboarding: vi.fn(),
      useAccount: (selector: (s: AccountSnapshot) => unknown) => selector(signedInSnapshot),
      useTheme: (selector: (s: never) => unknown) => selector({ active: { colorScheme: 'light', tokens: {} } } as never),
      signOut: vi.fn(async () => {}),
      hasRunningAccountTasks: vi.fn(async () => false),
      refreshAccount: vi.fn(async () => {}),
      bonusNoticeShown: vi.fn(),
      bonusNoticeDismissed: vi.fn(),
      showLogin: vi.fn(),
      start: vi.fn(async () => {}),
      cancel: vi.fn(async () => {}),
      avatarFailed: vi.fn(),
      cybercore: store,
      t,
    } as unknown as Parameters<typeof AccountMenu>[0]

    render(
      <div>
        <AccountMenu {...menuProps} />
        <CyberCoreOverlayPill store={store} openConsole={openConsole} t={t} />
        <CyberCoreConsole store={store} closeConsole={closeConsole} t={t} />
      </div>,
    )

    fireEvent.click(screen.getByRole('button', { name: en.menu }))
    const toggleItem = await screen.findByRole('menuitem', { name: en.cybercoreLabel })
    const switchOff = toggleItem.querySelector('[data-cybercore-switch="true"]')
    expect(switchOff?.getAttribute('data-checked')).toBe('false')

    await act(async () => {
      fireEvent.click(toggleItem)
    })

    await waitFor(() => {
      expect(enabledChanges).toEqual([false, true])
    })
    expect(screen.getByText(en.cybercoreToastOn)).toBeTruthy()
    expect(screen.getByText('92/100')).toBeTruthy()
    expect(screen.getByText('mcp__cybercore__cybercore_health')).toBeTruthy()

    // Toggle OFF via AccountMenu (menu stays open with checked switch; Open CyberCore Console button removed)
    expect(screen.queryByRole('menuitem', { name: en.cybercoreOpenConsole })).toBeNull()

    const toggleItemOn = screen.getByRole('menuitem', { name: en.cybercoreLabel })
    const switchOn = toggleItemOn.querySelector('[data-cybercore-switch="true"]')
    expect(switchOn?.getAttribute('data-checked')).toBe('true')
    await act(async () => {
      fireEvent.click(toggleItemOn)
    })

    await waitFor(() => {
      expect(enabledChanges).toEqual([false, true, false])
    })
    expect(screen.getByText(en.cybercoreToastOff)).toBeTruthy()
    store.dispose()
  })
})
