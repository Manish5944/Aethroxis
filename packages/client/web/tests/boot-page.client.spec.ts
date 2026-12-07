// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { BootPage } from '../src/boot-page.ts'

afterEach(() => { document.body.innerHTML = '' })

function mount() {
  const el = document.createElement('div')
  document.body.append(el)
  return { el, page: new BootPage(el) }
}

describe('BootPage', () => {
  it('draws the stationary platform logo without loading text before plugins arrive', () => {
    const { el } = mount()
    expect(el.firstElementChild?.getAttribute('data-dsh-boot')).toBe('')
    const logo = el.querySelector<HTMLElement>('[data-dsh-boot-logo]')
    expect(logo).not.toBeNull()
    const svg = logo?.querySelector('svg')
    expect(svg?.getAttribute('width')).toBe('52')
    expect(svg?.getAttribute('height')).toBe('52')
    expect(svg?.getAttribute('viewBox')).toBe('0 0 100 100')
    expect(el.textContent).not.toContain('Aethroxis')
    expect(el.textContent).not.toContain('Loading plugins…')
    expect(el.querySelector('[data-dsh-boot-spinner]')).toBeNull()
  })

  it('keeps the stationary logo while entries are active or loading', () => {
    const { el, page } = mount()
    page.setTotal(2)
    const logo = el.querySelector<HTMLElement>('[data-dsh-boot-logo]')
    expect(logo).not.toBeNull()
    page.setState('a', 'active')
    expect(el.querySelector('[data-dsh-boot-logo]')).toBe(logo)
    page.setState('b', 'loading')
    expect(el.querySelector('[data-dsh-boot-logo]')).toBe(logo)
    page.setState('b', 'active')
    expect(el.querySelector('[data-dsh-boot-logo]')).toBe(logo)
    expect(el.textContent).toBe('')
    expect(el.textContent).not.toContain('Failed to load plugins')
  })

  it('lists failed entries', () => {
    const { el, page } = mount()
    page.setState('@aethroxis/client-ui-layout', 'failed')
    page.setState('ok', 'active')
    page.setState('@aethroxis/client-ui-tool', 'failed')
    expect(el.textContent).toContain('@aethroxis/client-ui-layout')
    expect(el.textContent).toContain('@aethroxis/client-ui-tool')
    expect(el.textContent).not.toContain('ok')
    expect(el.textContent).not.toContain('Loading plugins…')
  })

  it('shows the complete sweep report', () => {
    const { el, page } = mount()
    const report = 'web boot: 1 entry did not activate\nx: pending (waiting for service: y)'
    page.fail(report)
    page.setState('a', 'active')
    expect(el.textContent).toContain(report)
    expect(el.textContent).not.toContain('Loading plugins…')
  })

  it('detaches on disposal', () => {
    const { el, page } = mount()
    page.dispose()
    expect(el.childNodes).toHaveLength(0)
  })
})
