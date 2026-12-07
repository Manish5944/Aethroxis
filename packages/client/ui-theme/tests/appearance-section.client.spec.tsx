// @vitest-environment jsdom
/** Unit tests for AppearanceSection component. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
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

  it('renders accent dropdown with all 9 options and has no color picker inputs', () => {
    const { container } = render(
      <AppearanceSection
        theme={mockTheme as ThemeRuntime}
        getTheme={() => mockSnapshot}
        t={t as never}
        close={vi.fn()}
      />,
    )

    // No native color inputs in the entire component
    expect(container.querySelectorAll('input[type="color"]').length).toBe(0)

    // Open Light Accent dropdown
    const accentBtn = screen.getByRole('button', { name: /Custom/i })
    fireEvent.click(accentBtn)

    // Verify all 9 options exist in the dropdown
    for (const name of ['Default', 'Blue', 'Green', 'Yellow', 'Pink', 'Orange', 'Purple', 'Black', 'Custom']) {
      expect(screen.getAllByRole('button', { name: new RegExp(name, 'i') }).length).toBeGreaterThan(0)
    }
  })

  it('opens a floating HSV color picker popover for Light and Dark theme color pills and updates colors', () => {
    const { container } = render(
      <AppearanceSection
        theme={mockTheme as ThemeRuntime}
        getTheme={() => mockSnapshot}
        t={t as never}
        close={vi.fn()}
      />,
    )

    // Clicking Light Background pill opens its floating color picker popover (without native <input type="color">)
    const lightBgInput = screen.getByRole('textbox', { name: 'Light theme Background' })
    fireEvent.click(lightBgInput.parentElement!)
    const lightPopover = container.querySelector('[data-color-picker-popover="true"]')
    expect(lightPopover).toBeTruthy()
    expect(container.querySelectorAll('input[type="color"]').length).toBe(0)

    // Dragging the hue slider updates from pure white only when saturation > 0, and moving SV canvas updates hex live
    const hueSlider = screen.getByRole('slider', { name: 'Light theme Background' })
    const svBox = hueSlider.previousElementSibling as HTMLElement
    vi.spyOn(svBox, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, width: 200, height: 180, right: 200, bottom: 180, x: 0, y: 0, toJSON: () => ({}),
    })
    fireEvent.pointerDown(svBox, { clientX: 200, clientY: 0 })
    expect((lightBgInput as HTMLInputElement).value).not.toBe('#FFFFFF')

    // Escape closes the popover
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(container.querySelector('[data-color-picker-popover="true"]')).toBeNull()

    // Clicking Dark Background pill also opens its floating color picker popover
    const darkBgInput = screen.getByRole('textbox', { name: 'Dark theme Background' })
    fireEvent.click(darkBgInput.parentElement!)
    expect(screen.getByRole('dialog', { name: 'Dark theme Background' })).toBeTruthy()
    expect(screen.getByRole('slider', { name: 'Dark theme Background' })).toBeTruthy()
  })
})
