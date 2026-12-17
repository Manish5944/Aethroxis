// @vitest-environment jsdom
/**
 * Tests for OpenBot-style Settings -> AI Plan (`Providers`) master-detail UI,
 * Default provider picker, Connected / Other providers sections, OAuth Connect
 * modal, per-provider & per-model visibility toggles, runtime delete, and theme tokens.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector } from '@aethroxis/client-test-runtime'
import type {
  AiPlanConnectAttemptView,
  AiPlanFreeRuntimeState,
  AiPlanId,
  AiPlanState,
  RemoteResult,
} from '@aethroxis/api-remotes/client'
import { AiPlanSection } from '../src/client/AiPlanSection.tsx'
import { AiPlanStore } from '../src/client/ai-plan-store.ts'
import { ProviderLogo } from '../src/client/ProviderLogo.tsx'
import { en } from '../src/client/locales.ts'

beforeEach(() => {
  localStorage.clear()
})

afterEach(cleanup)

const t = (key: keyof typeof en): string => en[key]

function ok<T>(value: T): Promise<RemoteResult<T>> {
  return Promise.resolve({ ok: true, value })
}

function makePlanList(): AiPlanState['plans'] {
  return [
    {
      id: 'opencode',
      name: 'OpenCode',
      description: 'Free models, no account needed',
      signInMessage: 'No sign-in required.',
      group: 'more',
      llmProviderId: 'opencode-free',
      runtimeStatus: 'ready',
      runtimeSource: 'managed',
      version: '2.4.5',
      available: true,
      connected: true,
      modelsCount: 2,
      models: [
        { id: 'opencode/beam-free', name: 'Beam Free' },
        { id: 'opencode/big-pickle', name: 'Big Pickle' },
      ],
      routeActive: true,
      inFlight: false,
    },
    {
      id: 'codex',
      name: 'ChatGPT',
      description: 'Use your ChatGPT Plus or Pro plan',
      signInMessage: 'Sign in with your OpenAI ChatGPT account.',
      group: 'featured',
      llmProviderId: 'chatgpt-plan',
      runtimeStatus: 'not_downloaded',
      available: false,
      connected: false,
      modelsCount: 2,
      models: [
        { id: 'gpt-5.4', name: 'GPT-5.4' },
        { id: 'gpt-5.3-codex', name: 'GPT-5.3 Codex' },
      ],
      routeActive: false,
      inFlight: false,
    },
    {
      id: 'claude',
      name: 'Claude',
      description: 'Use your Claude Pro or Max plan',
      signInMessage: 'Sign in with your Anthropic Claude account.',
      group: 'featured',
      llmProviderId: 'claude-plan',
      runtimeStatus: 'not_downloaded',
      available: false,
      connected: false,
      modelsCount: 2,
      models: [
        { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6' },
        { id: 'claude-opus-4-6', name: 'Claude Opus 4.6' },
      ],
      routeActive: false,
      inFlight: false,
    },
    {
      id: 'grok',
      name: 'Grok',
      description: 'SuperGrok or X Premium plan',
      signInMessage: 'Sign in with your xAI Grok account.',
      group: 'more',
      llmProviderId: 'grok-plan',
      runtimeStatus: 'not_downloaded',
      available: false,
      connected: false,
      modelsCount: 1,
      models: [
        { id: 'grok-4.7', name: 'Grok 4.7' },
      ],
      routeActive: false,
      inFlight: false,
    },
    {
      id: 'antigravity',
      name: 'Gemini',
      description: 'Google AI Pro or Ultra plan',
      signInMessage: 'Sign in with Google to use Gemini.',
      group: 'featured',
      llmProviderId: 'gemini-plan',
      runtimeStatus: 'ready',
      runtimeSource: 'managed',
      version: '1.20.4',
      available: true,
      connected: false,
      modelsCount: 2,
      models: [
        { id: 'gemini-3.1-pro-high', name: 'Gemini 3.1 Pro' },
        { id: 'gemini-3-flash', name: 'Gemini 3 Flash' },
      ],
      routeActive: false,
      inFlight: false,
    },
    {
      id: 'cursor',
      name: 'Cursor',
      description: 'Cursor plan',
      signInMessage: 'Sign in with your Cursor account.',
      group: 'more',
      llmProviderId: 'cursor-plan',
      runtimeStatus: 'not_downloaded',
      available: false,
      connected: false,
      modelsCount: 1,
      models: [
        { id: 'auto', name: 'Cursor Auto' },
      ],
      routeActive: false,
      inFlight: false,
    },
  ]
}

function createHarness() {
  let state: AiPlanState = {
    plans: makePlanList(),
    freeModels: {
      provider: 'opencode-free',
      status: 'installed',
      version: '2.4.5',
      models: [
        { id: 'opencode/beam-free', name: 'Beam Free' },
        { id: 'opencode/big-pickle', name: 'Big Pickle' },
      ],
    },
    defaultModel: { provider: 'opencode-free', model: 'opencode/beam-free' },
  }
  let attempt: AiPlanConnectAttemptView | undefined

  const aiPlanRemote = {
    getState: vi.fn(async () => ok(state)),
    downloadPlanRuntime: vi.fn(async (planId: string) => {
      state = {
        ...state,
        plans: state.plans.map(plan => plan.id === (planId as AiPlanId)
          ? { ...plan, runtimeStatus: 'downloading', progressPercent: 55 }
          : plan),
      }
      return ok(state)
    }),
    cancelPlanDownload: vi.fn(async (planId: string) => {
      state = {
        ...state,
        plans: state.plans.map((plan) => {
          if (plan.id !== (planId as AiPlanId)) return plan
          const next = { ...plan, runtimeStatus: 'not_downloaded' as const }
          delete next.progressPercent
          return next
        }),
      }
      return ok(state)
    }),
    removePlanDownload: vi.fn(async (planId: string) => {
      state = {
        ...state,
        plans: state.plans.map(plan => plan.id === (planId as AiPlanId)
          ? { ...plan, runtimeStatus: 'not_downloaded', available: false, connected: false, routeActive: false }
          : plan),
      }
      return ok(state)
    }),
    recheckPlanRuntime: vi.fn(async () => ok(state)),
    startFreeModelsInstall: vi.fn(async () => {
      const installing: AiPlanFreeRuntimeState = {
        provider: 'opencode-free',
        status: 'installing',
        phase: 'downloading',
        progressPercent: 71,
        models: [],
      }
      state = { ...state, freeModels: installing }
      return ok(installing)
    }),
    cancelFreeModelsInstall: vi.fn(async () => {
      const reset: AiPlanFreeRuntimeState = { provider: 'opencode-free', status: 'not_installed', models: [] }
      state = { ...state, freeModels: reset }
      return ok(reset)
    }),
    uninstallFreeModels: vi.fn(async () => {
      const reset: AiPlanFreeRuntimeState = { provider: 'opencode-free', status: 'not_installed', models: [] }
      state = { ...state, freeModels: reset }
      return ok(reset)
    }),
    setDefaultModel: vi.fn(async (provider: string, model: string) => {
      state = { ...state, defaultModel: { provider, model } }
      return ok(undefined)
    }),
    startPlanConnect: vi.fn(async (planId: string) => {
      attempt = {
        attemptId: 'att-1',
        planId: planId as AiPlanId,
        status: 'prompting',
        notices: [
          {
            message: 'Open verification URL and enter the code.',
            url: 'https://accounts.google.com/o/oauth2/v2/auth',
            code: 'WXYZ-9876',
          },
        ],
        prompt: {
          promptId: 'prompt-1',
          kind: 'text',
          message: 'Paste callback code',
          placeholder: 'code',
        },
      }
      return ok(attempt)
    }),
    getConnectAttempt: vi.fn(async () => ok(attempt!)),
    submitConnectPrompt: vi.fn(async (_attemptId: string, _promptId: string, _answer: string) => {
      if (attempt === undefined) throw new Error('no attempt')
      const settled: AiPlanConnectAttemptView = {
        attemptId: attempt.attemptId,
        planId: attempt.planId,
        status: 'authorized',
        notices: attempt.notices,
      }
      attempt = settled
      state = {
        ...state,
        plans: state.plans.map(plan => plan.id === settled.planId
          ? { ...plan, connected: true, routeActive: true, email: 'user@gmail.com' }
          : plan),
      }
      return ok(settled)
    }),
    cancelConnectAttempt: vi.fn(async () => {
      if (attempt === undefined) throw new Error('no attempt')
      attempt = { ...attempt, status: 'cancelled' }
      return ok(attempt)
    }),
    disconnectPlan: vi.fn(async (planId: string) => {
      state = {
        ...state,
        plans: state.plans.map((plan) => {
          if (plan.id !== (planId as AiPlanId)) return plan
          const next = { ...plan, connected: false, routeActive: false }
          delete next.email
          return next
        }),
      }
      return ok(state)
    }),
  }

  const controller = new AiPlanStore({ remote: { aiPlan: aiPlanRemote } })
  const useSnapshot = bindSnapshotSelector(controller.store)
  return { controller, useSnapshot, aiPlanRemote }
}

describe('AiPlanSection OpenBot Providers UI', () => {
  it('renders Default provider, Connected OpenCode row, Other providers list, and live search', async () => {
    const h = createHarness()
    render(<AiPlanSection controller={h.controller} useSnapshot={h.useSnapshot} t={t} />)

    await waitFor(() => {
      expect(screen.getByText(en.aiPlanDefaultProvider)).toBeTruthy()
    })

    const connectedBlock = document.querySelector('[data-providers-section="connected"]')!
    const otherBlock = document.querySelector('[data-providers-section="other"]')!

    expect(within(connectedBlock as HTMLElement).getByText('OpenCode')).toBeTruthy()
    expect(within(connectedBlock as HTMLElement).getByText(en.aiPlanAvailableOnComputer)).toBeTruthy()

    expect(within(otherBlock as HTMLElement).getByText('ChatGPT')).toBeTruthy()
    expect(within(otherBlock as HTMLElement).getByText('Claude')).toBeTruthy()
    expect(within(otherBlock as HTMLElement).getByText('Grok')).toBeTruthy()
    expect(within(otherBlock as HTMLElement).getByText('Gemini')).toBeTruthy()
    expect(within(otherBlock as HTMLElement).getByText(en.aiPlanStatusNotConnected)).toBeTruthy()
    expect(within(otherBlock as HTMLElement).getByText('Cursor')).toBeTruthy()

    // Ensure no API-key-only providers or inline API key button appear
    expect(screen.queryByText('DeepSeek')).toBeNull()
    expect(screen.queryByRole('button', { name: /api key/i })).toBeNull()

    // Live provider search filters both lists
    const search = screen.getByLabelText(en.aiPlanSearchProviders)
    fireEvent.change(search, { target: { value: 'Gem' } })
    expect(screen.getByText('Gemini')).toBeTruthy()
    expect(screen.queryByText('ChatGPT')).toBeNull()
    expect(screen.queryByText('Cursor')).toBeNull()

    h.controller.dispose()
  })

  it('navigates into a provider detail page for Google connect, model switches, provider toggle, and back navigation', async () => {
    const h = createHarness()
    const visibilityEvents: Event[] = []
    window.addEventListener('aethroxis:model-visibility-change', (evt) => { visibilityEvents.push(evt) })

    render(<AiPlanSection controller={h.controller} useSnapshot={h.useSnapshot} t={t} />)
    await waitFor(() => {
      expect(screen.getByText('Gemini')).toBeTruthy()
    })

    fireEvent.click(document.querySelector('[data-plan-row="antigravity"]')!)
    expect(screen.getByText(en.aiPlanDetailRuntimeSection)).toBeTruthy()
    expect(screen.getByRole('button', { name: en.aiPlanConnectCta })).toBeTruthy()

    // Connect Gemini via OAuth modal
    fireEvent.click(screen.getByRole('button', { name: en.aiPlanConnectCta }))
    await waitFor(() => {
      expect(screen.getByText('WXYZ-9876')).toBeTruthy()
    })
    fireEvent.change(screen.getByLabelText('Paste callback code'), { target: { value: 'abc-123' } })
    fireEvent.click(screen.getByRole('button', { name: en.aiPlanModalSubmit }))
    await waitFor(() => {
      expect(h.aiPlanRemote.submitConnectPrompt).toHaveBeenCalledWith('att-1', 'prompt-1', 'abc-123')
    })
    fireEvent.click(screen.getByRole('button', { name: en.aiPlanModalDone }))

    await waitFor(() => {
      expect(screen.getByText('user@gmail.com')).toBeTruthy()
    })

    // Toggle individual model visibility switch
    const flashSwitch = screen.getByRole('switch', { name: 'Gemini 3 Flash (gemini-3-flash)' })
    fireEvent.click(flashSwitch)
    expect(localStorage.getItem('aethroxis.disabled_models')).toContain('gemini-plan/gemini-3-flash')
    expect(visibilityEvents.length).toBeGreaterThanOrEqual(1)

    // Make default calls setDefaultModel with an active model
    fireEvent.click(screen.getByRole('button', { name: en.aiPlanDetailMakeDefault }))
    await waitFor(() => {
      expect(h.aiPlanRemote.setDefaultModel).toHaveBeenCalledWith('gemini-plan', 'gemini-3.1-pro-high')
    })

    // Toggle entire provider off
    const useSwitch = screen.getByRole('switch', { name: 'Use Gemini' })
    fireEvent.click(useSwitch)
    expect(localStorage.getItem('aethroxis.disabled_providers')).toContain('gemini-plan')

    // Go back to Providers list via breadcrumb link
    fireEvent.click(screen.getByRole('button', { name: en.aiPlanBreadcrumbRoot }))
    expect(screen.getByText(en.aiPlanConnectedSection)).toBeTruthy()

    h.controller.dispose()
  })

  it('shows Sign-in card only when a provider is Not downloaded and hides Runtime, Models, Use, and Delete', async () => {
    const h = createHarness()
    render(<AiPlanSection controller={h.controller} useSnapshot={h.useSnapshot} t={t} />)

    await waitFor(() => {
      expect(screen.getByText('ChatGPT')).toBeTruthy()
    })
    fireEvent.click(document.querySelector('[data-plan-row="codex"]')!)
    expect(screen.getByRole('button', { name: en.aiPlanBreadcrumbRoot })).toBeTruthy()
    expect(screen.getByText(en.aiPlanDetailNoAgentUses)).toBeTruthy()
    expect(screen.getByText(en.aiPlanDetailSignInSection)).toBeTruthy()
    expect(screen.queryByText(en.aiPlanDetailRuntimeSection)).toBeNull()
    expect(screen.queryByText(en.aiPlanDetailModelsSection)).toBeNull()
    expect(screen.queryByText(en.aiPlanDetailUseSection)).toBeNull()
    expect(screen.queryByText(en.aiPlanDetailDeleteSection)).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: en.aiPlanDownload }))

    await waitFor(() => {
      expect(h.aiPlanRemote.downloadPlanRuntime).toHaveBeenCalledWith('codex')
      expect(screen.getByRole('progressbar')).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: en.aiPlanModalCancel }))
    await waitFor(() => {
      expect(h.aiPlanRemote.cancelPlanDownload).toHaveBeenCalledWith('codex')
      expect(screen.getByRole('button', { name: en.aiPlanDownload })).toBeTruthy()
    })
    h.controller.dispose()
  })

  it('does not re-open a previously connected provider modal when downloading another provider', async () => {
    const h = createHarness()
    // Simulate a server returning a settled activeAttempt on getState() after connection.
    const origGetState = h.aiPlanRemote.getState.getMockImplementation()!
    let grokAuthorized = false
    h.aiPlanRemote.getState.mockImplementation(async () => {
      const res = await origGetState()
      if (!res.ok) return res
      return {
        ok: true,
        value: {
          ...res.value,
          plans: res.value.plans.map(plan => plan.id === 'grok' ? { ...plan, runtimeStatus: 'ready', available: true } : plan),
          ...grokAuthorized ? {
            activeAttempt: {
              attemptId: 'att-1',
              planId: 'grok',
              status: 'authorized',
              notices: [{ message: 'Starting grok sign-in...' }],
            },
          } : {},
        },
      }
    })

    render(<AiPlanSection controller={h.controller} useSnapshot={h.useSnapshot} t={t} />)
    await waitFor(() => {
      expect(screen.getByText('Grok')).toBeTruthy()
    })
    fireEvent.click(document.querySelector('[data-plan-row="grok"]')!)
    fireEvent.click(screen.getByRole('button', { name: en.aiPlanConnectCta }))
    await waitFor(() => {
      expect(screen.getByText('WXYZ-9876')).toBeTruthy()
    })
    grokAuthorized = true
    fireEvent.change(screen.getByLabelText('Paste callback code'), { target: { value: 'ok' } })
    fireEvent.click(screen.getByRole('button', { name: en.aiPlanModalSubmit }))
    await waitFor(() => {
      expect(screen.getByRole('button', { name: en.aiPlanModalDone })).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: en.aiPlanModalDone }))
    expect(screen.queryByRole('dialog')).toBeNull()

    // Go back, open ChatGPT, and click Download (triggers getState()/load() with stale activeAttempt).
    fireEvent.click(screen.getByRole('button', { name: en.aiPlanBreadcrumbRoot }))
    fireEvent.click(document.querySelector('[data-plan-row="codex"]')!)
    fireEvent.click(screen.getByRole('button', { name: en.aiPlanDownload }))
    await waitFor(() => {
      expect(h.aiPlanRemote.downloadPlanRuntime).toHaveBeenCalledWith('codex')
    })
    await h.controller.load()

    expect(screen.queryByText('Grok connected')).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    h.controller.dispose()
  })
})

describe('AiPlanSection theme tokens', () => {
  it('uses only declared theme CSS tokens across light and dark modes', () => {
    const css = readFileSync(
      resolve('packages/client/ui-settings-models/src/client/AiPlanSection.module.css'),
      'utf8',
    )
    const themeDir = resolve('packages/client/ui-theme/src/styles')
    const tokens = readdirSync(themeDir)
      .filter(name => name.endsWith('.css'))
      .map(name => readFileSync(resolve(themeDir, name), 'utf8'))
      .join('\n')

    const named = [...css.matchAll(/var\((--(?:dsw|dsh|ds)-[a-z0-9-]+)/g)].map(match => match[1])
    const undeclared = [...new Set(named)].filter(name => !tokens.includes(`  ${String(name)}:`))
    expect(undeclared).toEqual([])
    expect(css).not.toMatch(/var\(--dsw-[a-z0-9-]+\s*,\s*(?:#|rgb|rgba|hsl|hsla)/)
  })

  it('renders OpenBot exact Cursor isometric and Gemini curved sparkle vector paths', () => {
    const { container } = render(
      <div>
        <ProviderLogo variant="cursor" />
        <ProviderLogo variant="antigravity" />
      </div>,
    )
    const paths = [...container.querySelectorAll('svg path')].map(node => node.getAttribute('d') ?? '')
    expect(paths.some(d => d.startsWith('M11.503.131'))).toBe(true)
    expect(paths.some(d => d.startsWith('M11.04 19.32Q12 21.51'))).toBe(true)
  })
})
