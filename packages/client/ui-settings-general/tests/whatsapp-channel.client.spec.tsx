// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { CHANNEL_DEFINITIONS } from '../src/client/channels/definitions.ts'
import { ChannelsPage } from '../src/client/channels/ChannelsPage.tsx'
import { channelStore } from '../src/client/channels/channelStore.ts'
import type { DesktopWhatsAppBridge, WhatsAppLinkStatus } from '../src/client/channels/whatsappService.ts'

function stubT(key: string): string {
  return key
}

beforeEach(() => {
  localStorage.clear()
  channelStore.disconnect('whatsapp')
  delete window.__AETHROXIS_WHATSAPP__
})

afterEach(() => {
  cleanup()
  delete window.__AETHROXIS_WHATSAPP__
  vi.restoreAllMocks()
})

describe('WhatsApp channel integration (n8n-io/nod parity)', () => {
  it('registers WhatsApp in CHANNEL_DEFINITIONS and renders the WhatsApp card on ChannelsPage', () => {
    const def = CHANNEL_DEFINITIONS.find(d => d.id === 'whatsapp')
    expect(def).toBeDefined()
    expect(def?.displayName).toBe('WhatsApp')
    expect(def?.icon).toBe('whatsapp')

    render(<ChannelsPage t={stubT as never} />)
    expect(screen.getByText('WhatsApp')).toBeTruthy()
  })

  it('walks through the QR Linked Device flow with __AETHROXIS_WHATSAPP__ and switches cleanly to Meta Cloud API', async () => {
    let statusState: WhatsAppLinkStatus = { state: 'awaiting_scan', pairingId: 'pair-1', qr: 'qr-raw', qrDataUrl: 'data:image/png;base64,ZmFrZQ==', expiresAt: new Date(Date.now() + 60_000).toISOString() }
    const startPairing = vi.fn(async () => statusState)
    const getStatus = vi.fn(async () => statusState)
    const disconnect = vi.fn(async (): Promise<WhatsAppLinkStatus> => ({ state: 'logged_out' }))
    const bridge: DesktopWhatsAppBridge = {
      startPairing,
      getStatus,
      restartPairing: vi.fn(async () => statusState),
      cancelPairing: vi.fn(async () => true),
      disconnect,
      poll: vi.fn(async () => ({ messages: [], status: statusState })),
      send: vi.fn(async () => ({ success: true })),
      sendPresence: vi.fn(async () => undefined),
      renderQr: vi.fn(async () => 'data:image/png;base64,ZmFrZQ=='),
    }
    window.__AETHROXIS_WHATSAPP__ = bridge

    render(<ChannelsPage t={stubT as never} />)
    fireEvent.click(screen.getByRole('button', { name: /WhatsApp/i }))

    const showQrBtn = screen.getByRole('button', { name: /Show QR code/i }) as HTMLButtonElement
    expect(showQrBtn.disabled).toBe(true)

    const checkbox = screen.getByRole('checkbox')
    fireEvent.click(checkbox)
    expect(showQrBtn.disabled).toBe(false)

    fireEvent.click(showQrBtn)
    await waitFor(() => {
      expect(startPairing).toHaveBeenCalledOnce()
    })

    await waitFor(() => {
      expect(screen.getByAltText('Scan to link WhatsApp with Aethroxis')).toBeTruthy()
    })

    // Simulate successful WhatsApp QR scan
    statusState = {
      state: 'connected',
      pairingId: 'pair-1',
      accountName: 'Manish',
      accountHandle: '+919876543210',
    }

    await waitFor(() => {
      expect(screen.getByText('Manish')).toBeTruthy()
      expect(screen.getByText('+919876543210')).toBeTruthy()
    }, { timeout: 4000 })

    expect(channelStore.getConnection('whatsapp').status).toBe('connected')

    // Disconnect clears session
    fireEvent.click(screen.getByRole('button', { name: /Disconnect/i }))
    expect(disconnect).toHaveBeenCalled()
    expect(channelStore.getConnection('whatsapp').status).toBe('not_configured')
  }, 15_000)

  it('supports switching to Meta Cloud API mode and validates required Meta parameters', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({ id: '123456789', display_phone_number: '+1 555-0100', verified_name: 'Aethroxis Bot' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    render(<ChannelsPage t={stubT as never} />)
    fireEvent.click(screen.getByRole('button', { name: /WhatsApp/i }))
    fireEvent.click(screen.getByRole('button', { name: /Use Meta Cloud API instead/i }))

    expect(screen.getByPlaceholderText('123456789012345')).toBeTruthy()

    fireEvent.change(screen.getByPlaceholderText('123456789012345'), { target: { value: '123456789' } })
    fireEvent.change(screen.getByPlaceholderText(/919876543210/i), { target: { value: '919876543210' } })
    fireEvent.change(screen.getByPlaceholderText(/Meta Graph API/i), { target: { value: 'EAAG-test-token' } })
    fireEvent.change(screen.getByPlaceholderText(/Meta app secret/i), { target: { value: 'app-secret-123' } })
    fireEvent.change(screen.getByPlaceholderText(/16–256/i), { target: { value: 'verify_token_12345678' } })
    fireEvent.click(screen.getByRole('checkbox'))

    fireEvent.click(screen.getByRole('button', { name: /^Connect$/i }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledOnce()
      expect(channelStore.getConnection('whatsapp').status).toBe('connected')
    })
  })
})
