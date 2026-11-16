// @vitest-environment jsdom
/** Unit tests for AppearanceSection component. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { AppearanceSection } from '../src/client/AppearanceSection.tsx'
import type { ThemeRuntime, ThemeSnapshot } from '../src/client/index.ts'
import { en } from '../src/client/locales.ts'

describe('AppearanceSection', () => {
  const mockSnapshot: ThemeSnapshot = {
    preference: 'light',
    fontSizes: { text: 14, code: 11, terminal: 13 },
    fontFamilies: { text: '', code: '', terminal: '' },
    active: { id: 'light', colorScheme: 'light', tokens: {} },
    themes: [
      { id: 'light', colorScheme: 'light', tokens: {} },
      { id: 'dark', colorScheme: 'dark', tokens: {} },
    ],
    revision: 1,
  }

  const mockTheme: Partial<ThemeRuntime> = {
    setTheme: vi.fn(),
    setFontSize: vi.fn(),
    setFontFamily: vi.fn(),
    overrideTokens: vi.fn(() => () => {}),
    getTheme: () => mockSnapshot,
  }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    cleanup()
  })

  const t = (key: keyof typeof en) => en[key] ?? key

  it('renders all appearance settings rows and theme packs', () => {
    render(
      <AppearanceSection
        theme={mockTheme as ThemeRuntime}
        getTheme={() => mockSnapshot}
        t={t as never}
        close={vi.fn()}
      />,
    )

    // Heading
    expect(screen.getByRole('heading', { name: 'Appearance' })).toBeDefined()

    // Rows
    expect(screen.getByText('Theme')).toBeDefined()
    expect(screen.getByText('Mode')).toBeDefined()
    expect(screen.getByText('Accent')).toBeDefined()
    expect(screen.getByText('Background')).toBeDefined()
    expect(screen.getByText('Font size')).toBeDefined()
    expect(screen.getByText('Fonts')).toBeDefined()
    expect(screen.getByText('Terminal theme')).toBeDefined()
    expect(screen.getByText('Shortcuts launcher')).toBeDefined()
    expect(screen.getByText('Tool short names')).toBeDefined()
    expect(screen.getByText('Theme packs')).toBeDefined()

    // Theme packs
    expect(screen.getAllByText('Frost').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Primer').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Console').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Doodle').length).toBeGreaterThan(0)
  })

  it('triggers setTheme when mode pill is clicked', () => {
    render(
      <AppearanceSection
        theme={mockTheme as ThemeRuntime}
        getTheme={() => mockSnapshot}
        t={t as never}
        close={vi.fn()}
      />,
    )

    const darkPills = screen.getAllByRole('button', { name: 'Dark' })
    const darkPill = darkPills[0]
    expect(darkPill).toBeDefined()
    if (darkPill) {
      fireEvent.click(darkPill)
    }
    expect(mockTheme.setTheme).toHaveBeenCalledWith('dark')
  })

  it('triggers setFontSize when font size pill is clicked', () => {
    render(
      <AppearanceSection
        theme={mockTheme as ThemeRuntime}
        getTheme={() => mockSnapshot}
        t={t as never}
        close={vi.fn()}
      />,
    )

    const lPill = screen.getByRole('button', { name: 'L' })
    fireEvent.click(lPill)
    expect(mockTheme.setFontSize).toHaveBeenCalledWith('text', 18)
    expect(document.documentElement.style.fontSize).toBe('18px')
    expect(document.documentElement.dataset.textSize).toBe('l')
  })

  it('applies a theme pack when clicked', () => {
    render(
      <AppearanceSection
        theme={mockTheme as ThemeRuntime}
        getTheme={() => mockSnapshot}
        t={t as never}
        close={vi.fn()}
      />,
    )

    const consoleCards = screen.getAllByText('Console')
    const consoleCard = consoleCards[consoleCards.length - 1]
    expect(consoleCard).toBeDefined()
    if (consoleCard) {
      fireEvent.click(consoleCard)
    }
    expect(mockTheme.setTheme).toHaveBeenCalledWith('dark')
  })

  it('toggles shortcuts launcher switch', () => {
    render(
      <AppearanceSection
        theme={mockTheme as ThemeRuntime}
        getTheme={() => mockSnapshot}
        t={t as never}
        close={vi.fn()}
      />,
    )

    const launcherSwitch = screen.getByRole('switch', { name: 'Shortcuts launcher' })
    fireEvent.click(launcherSwitch)
    expect(launcherSwitch.getAttribute('aria-checked')).toBe('false')
  })
})
