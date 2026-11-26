// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots'
import { AccountSection, type AccountSectionInjected } from '../src/client/AccountSection.tsx'
import { en, type AccountKey } from '../src/client/locales.ts'
import { loadLocalWallet } from '../src/client/upi-qr.ts'

afterEach(() => {
  cleanup()
  globalThis.localStorage?.clear()
  vi.unstubAllGlobals()
})

function makeOperations(): AccountSectionInjected {
  return {
    hooks: {
      account: {
        getSnapshot: () => ({
          view: {
            status: 'signed-out',
            attempt: null,
            links: {
              usageUrl: 'https://platform.deepseek.com/usage',
              topUpUrl: 'https://platform.deepseek.com/top_up',
            },
          },
          details: undefined,
          avatar: undefined,
          failed: false,
        }),
        subscribe: () => () => {},
      },
      theme: {
        getSnapshot: () => ({
          preference: 'light',
          fontSizes: { text: 14, code: 11, terminal: 13 },
          fontFamilies: { text: '', code: '', terminal: '' },
          active: { id: 'light', colorScheme: 'light', tokens: {} },
          themes: [],
          revision: 0,
        }),
        subscribe: () => () => {},
      },
    },
    hasRunningAccountTasks: vi.fn(async () => false),
    showLogin: vi.fn(),
    setOnboarding: vi.fn(),
    bonusNoticeShown: vi.fn(),
    bonusNoticeDismissed: vi.fn(),
    refreshAccount: vi.fn(async () => {}),
    avatarFailed: vi.fn(),
    start: vi.fn(async () => {}),
    cancel: vi.fn(async () => {}),
    signOut: vi.fn(async () => {}),
  }
}

describe('AccountSection local UPI QR top-up and DeepSeek link isolation', () => {
  it('opens the in-app UPI QR modal on Top up, updates QR on custom/preset amounts, and updates local INR balance', () => {
    const ops = makeOperations()
    render(
      <AccountSection
        {...({} as GlobalStandardProps)}
        {...ops}
        useAccount={selector => selector(ops.hooks.account.getSnapshot())}
        useTheme={selector => selector(ops.hooks.theme.getSnapshot())}
        close={() => {}}
        t={key => en[key as AccountKey]}
      />,
    )

    const topUpLink = screen.getByRole('link', { name: en.topUp })
    expect(topUpLink.getAttribute('href')).toBe('#top-up')
    expect(topUpLink.getAttribute('target')).toBeNull()

    const usageLink = screen.getByRole('link', { name: en.usage })
    expect(usageLink.getAttribute('href')).toBe('#usage')
    expect(usageLink.getAttribute('target')).toBeNull()

    fireEvent.click(topUpLink)
    const dialog = screen.getByRole('dialog', { name: en.upiModalTitle })
    expect(dialog).toBeTruthy()
    expect(within(dialog).getByText('$2.12')).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('tab', { name: 'INR' }))
    fireEvent.click(within(dialog).getByRole('button', { name: '₹870' }))
    expect(within(dialog).getByText('₹922.20')).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: en.upiCustomPill }))
    const customInput = within(dialog).getByLabelText(en.upiCustomAmount)
    fireEvent.change(customInput, { target: { value: '500' } })
    expect(within(dialog).getByText('₹530.00')).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: en.upiEditVpa }))
    fireEvent.change(within(dialog).getByLabelText(en.upiMerchantLabel), { target: { value: 'manish@okicici' } })
    fireEvent.click(within(dialog).getByRole('button', { name: en.upiSaveVpa }))
    expect(within(dialog).getByText(/manish@okicici/)).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: en.upiNextStep }))
    const qrAfter = within(dialog).getByRole('img', { name: en.upiModalTitle }).querySelector('path')?.getAttribute('d')
    expect(qrAfter).toBeTruthy()

    fireEvent.click(within(dialog).getByRole('button', { name: en.upiConfirmPay }))
    expect(loadLocalWallet().balanceInr).toBe(500)
    expect(within(screen.getByRole('region', { name: en.nav })).getByText('₹500.00')).toBeTruthy()
  })
})
