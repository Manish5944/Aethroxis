// @vitest-environment jsdom
/** Unit tests for AppearanceSection component. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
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

  it('renders appearance heading and cleans up residual background artifacts', () => {
    const customBg = document.createElement('div')
    customBg.id = 'aethroxis-custom-bg-layer'
    document.body.appendChild(customBg)
    document.documentElement.dataset.wallpaper = 'true'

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

    // Cleans up background layer and attributes
    expect(document.getElementById('aethroxis-custom-bg-layer')).toBeNull()
    expect(document.documentElement.dataset.wallpaper).toBeUndefined()

    // Does not render removed controls
    expect(screen.queryByText('Theme packs')).toBeNull()
    expect(screen.queryByText('Shortcuts launcher')).toBeNull()
    expect(screen.queryByText('Tool short names')).toBeNull()
  })
})
