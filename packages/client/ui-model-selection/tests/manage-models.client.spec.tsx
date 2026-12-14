// @vitest-environment jsdom
/** Tests for provider-level and model-level On/Off toggles in ManageModelsSection and Home ModelSelect sync. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ComponentProps } from 'react'
import { createSnapshotStore } from '@aethroxis/client-store'
import { ManageModelsSection } from '../src/client/ManageModelsSection.tsx'
import type { ModelCatalogState } from '../src/client/catalog.ts'
import { en } from '../src/client/locales.ts'
import {
  loadDisabledModelIds,
  loadDisabledProviderIds,
  MODEL_VISIBILITY_CHANGE_EVENT,
} from '../src/client/model-visibility.ts'

const t: ComponentProps<typeof ManageModelsSection>['t'] = (key, params) => {
  const template = (en as Record<string, string>)[key] ?? key
  return params === undefined
    ? template
    : template.replace(/\{(\w+)\}/g, (match, name: string) => name in params ? String(params[name]) : match)
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(cleanup)

describe('ManageModelsSection provider & model toggles', () => {
  it('groups models by provider and toggles both provider-level and model-level visibility with live change events', () => {
    const store = createSnapshotStore<ModelCatalogState>({
      status: 'ready',
      error: null,
      value: {
        default: { provider: 'opencode-free', model: 'opencode/beam-free' },
        routableProviders: ['opencode-free', 'gemini-plan'],
        groups: [
          {
            id: 'opencode-free',
            name: 'OpenCode (Free)',
            models: [
              { id: 'opencode/beam-free', name: 'Beam Free' },
              { id: 'opencode/big-pickle', name: 'Big Pickle' },
            ],
          },
          {
            id: 'gemini-plan',
            name: 'Gemini Plan',
            models: [
              { id: 'gemini-3.1-pro-high', name: 'Gemini 3.1 Pro' },
            ],
          },
        ],
        failures: [],
      },
    })

    const visibilityEvents: Event[] = []
    window.addEventListener(MODEL_VISIBILITY_CHANGE_EVENT, (evt) => { visibilityEvents.push(evt) })

    render(<ManageModelsSection t={t} catalog={store} />)

    expect(screen.getByText('OpenCode (Free)')).toBeTruthy()
    expect(screen.getByText('Gemini Plan')).toBeTruthy()
    expect(screen.getByText('Beam Free')).toBeTruthy()
    expect(screen.getByText('Gemini 3.1 Pro')).toBeTruthy()

    // Turn off individual model "Beam Free"
    const beamSwitch = screen.getByRole('switch', { name: 'Beam Free' })
    fireEvent.click(beamSwitch)
    expect(loadDisabledModelIds().has('opencode-free/opencode/beam-free')).toBe(true)
    expect(loadDisabledModelIds().has('opencode/beam-free')).toBe(false)
    expect(loadDisabledProviderIds().has('opencode-free')).toBe(false)

    // Turn off entire "Gemini Plan" provider
    const geminiGroup = screen.getByText('Gemini Plan').closest('[data-provider-group="gemini-plan"]')!
    const providerSwitch = within(geminiGroup as HTMLElement).getByRole('switch', { name: 'Toggle Gemini Plan' })
    fireEvent.click(providerSwitch)
    expect(loadDisabledProviderIds().has('gemini-plan')).toBe(true)
    expect(visibilityEvents.length).toBeGreaterThanOrEqual(2)

    // Turning provider back on restores visibility
    fireEvent.click(providerSwitch)
    expect(loadDisabledProviderIds().has('gemini-plan')).toBe(false)
  })
})
