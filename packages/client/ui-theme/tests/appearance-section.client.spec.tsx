/** Unit tests for AppearanceSection component. */
import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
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
    expect(screen.getByText('Aethroxis Harness Classic')).toBeDefined()
    expect(screen.getByText('Frost Glass')).toBeDefined()
    expect(screen.getByText('DeepSeek Cyber')).toBeDefined()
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

    const darkPill = screen.getByRole('button', { name: 'Dark' })
    fireEvent.click(darkPill)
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
    expect(mockTheme.setFontSize).toHaveBeenCalledWith('text', 15)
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

    const cyberCard = screen.getByText('DeepSeek Cyber')
    fireEvent.click(cyberCard)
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
