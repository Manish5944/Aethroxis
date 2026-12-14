// @vitest-environment jsdom
/**
 * Tests for Settings -> Ai Plan UI, brand SVG logos, OpenCode download banner,
 * Gemini/ChatGPT/Claude flow, More providers modal, and theme tokens.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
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
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const t = (key: keyof typeof en): string => en[key]

function ok<T>(value: T): Promise<RemoteResult<T>> {
  return Promise.resolve({ ok: true, value })
}

function makePlanList(): AiPlanState['plans'] {
  return [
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
      modelsCount: 4,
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
      modelsCount: 3,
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
      available: true,
      connected: false,
      modelsCount: 4,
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
      modelsCount: 2,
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
      runtimeStatus: 'ready',
      available: true,
      connected: false,
      modelsCount: 2,
      routeActive: false,
      inFlight: false,
    },
    {
      id: 'copilot',
      name: 'GitHub Copilot',
      description: 'Many models with a Copilot plan',
      signInMessage: 'Sign in with your GitHub account.',
      group: 'more',
      llmProviderId: 'copilot-plan',
      runtimeStatus: 'ready',
      available: true,
      connected: false,
      modelsCount: 2,
      routeActive: false,
      inFlight: false,
    },
    {
      id: 'opencode',
      name: 'OpenCode',
      description: 'Free models, no account needed',
      signInMessage: 'No sign-in required.',
      group: 'more',
      llmProviderId: 'opencode-free',
      runtimeStatus: 'not_downloaded',
      available: false,
      connected: false,
      modelsCount: 12,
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
      status: 'not_installed',
      models: [],
    },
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
  return {
    controller,
    useSnapshot,
    aiPlanRemote,
    setState(next: AiPlanState) { state = next },
  }
}

describe('AiPlanSection UI', () => {
  it('renders the 2-card root layout, OpenCode download banner, and free model default selection', async () => {
    const h = createHarness()
    const { container } = render(
      <AiPlanSection controller={h.controller} useSnapshot={h.useSnapshot} t={t} />,
    )

    await waitFor(() => {
      expect(screen.getByText(en.aiPlanChoiceFreeTitle)).toBeTruthy()
    })
    expect(screen.getByText(en.aiPlanChoiceFreeHint)).toBeTruthy()
    expect(screen.getByText(en.aiPlanChoiceSubTitle)).toBeTruthy()
    expect(screen.getByText(en.aiPlanChoiceSubHint)).toBeTruthy()

    expect(container.querySelector('[data-provider-logo="codex"]')).not.toBeNull()
    expect(container.querySelector('[data-provider-logo="claude"]')).not.toBeNull()
    expect(container.querySelector('[data-provider-logo="antigravity"]')).not.toBeNull()
    expect(container.querySelector('[data-provider-logo="opencode-free"]')).not.toBeNull()

    fireEvent.click(screen.getByText(en.aiPlanChoiceFreeTitle))
    await waitFor(() => {
      expect(h.aiPlanRemote.startFreeModelsInstall).toHaveBeenCalledTimes(1)
    })
    expect(screen.getByText(en.aiPlanFreeTopProgress)).toBeTruthy()
    expect(screen.getByText('71%')).toBeTruthy()

    h.setState({
      plans: makePlanList(),
      freeModels: {
        provider: 'opencode-free',
        status: 'installed',
        version: '2.4.5',
        models: [{ id: 'opencode/beam-free', name: 'Beam Free' }],
      },
    })
    await h.controller.load()

    await waitFor(() => {
      expect(screen.getByText('Beam Free')).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: en.aiPlanFreeUseDefault }))
    await waitFor(() => {
      expect(h.aiPlanRemote.setDefaultModel).toHaveBeenCalledWith('opencode-free', 'opencode/beam-free')
      expect(screen.getByText(en.aiPlanFreeDefaultActive)).toBeTruthy()
    })
    h.controller.dispose()
  })

  it('renders ChatGPT, Claude, Gemini with Download/Connect (no API key button) and filters More providers', async () => {
    const h = createHarness()
    render(<AiPlanSection controller={h.controller} useSnapshot={h.useSnapshot} t={t} />)

    await waitFor(() => {
      expect(screen.getByText(en.aiPlanChoiceSubTitle)).toBeTruthy()
    })
    fireEvent.click(screen.getByText(en.aiPlanChoiceSubTitle))

    expect(screen.getByText(en.aiPlanConnectTitle)).toBeTruthy()
    expect(screen.getByText('ChatGPT')).toBeTruthy()
    expect(screen.getByText('Claude')).toBeTruthy()
    expect(screen.getByText('Gemini')).toBeTruthy()

    // Ensure no API key button is shown anywhere on Ai Plan
    expect(screen.queryByRole('button', { name: /api key/i })).toBeNull()

    // Ready Gemini row shows "Not connected" and Connect button
    const geminiRow = screen.getByText('Gemini').closest('[data-plan-row="antigravity"]')!
    expect(within(geminiRow as HTMLElement).getByText(en.aiPlanNotConnectedBadge)).toBeTruthy()

    fireEvent.click(within(geminiRow as HTMLElement).getByRole('button', { name: en.aiPlanConnectCta }))
    await waitFor(() => {
      expect(screen.getByText('WXYZ-9876')).toBeTruthy()
    })
    const codeInput = screen.getByLabelText('Paste callback code')
    fireEvent.change(codeInput, { target: { value: 'abc-123' } })
    fireEvent.click(screen.getByRole('button', { name: en.aiPlanModalSubmit }))

    await waitFor(() => {
      expect(h.aiPlanRemote.submitConnectPrompt).toHaveBeenCalledWith('att-1', 'prompt-1', 'abc-123')
    })
    fireEvent.click(screen.getByRole('button', { name: en.aiPlanModalDone }))

    await waitFor(() => {
      const updated = screen.getByText('Gemini').closest('[data-plan-row="antigravity"]')!
      expect(within(updated as HTMLElement).getByText(en.aiPlanConnectedBadge)).toBeTruthy()
    })

    // Open More providers modal (no API-key-only providers like DeepSeek/Inception)
    fireEvent.click(screen.getByRole('button', { name: new RegExp(en.aiPlanMoreProviders, 'i') }))
    const searchInput = await screen.findByLabelText(en.aiPlanMoreSearch)
    expect(screen.queryByText('DeepSeek')).toBeNull()
    expect(screen.queryByText('Inception')).toBeNull()
    fireEvent.change(searchInput, { target: { value: 'Copilot' } })
    expect(screen.getByText('GitHub Copilot')).toBeTruthy()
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
})
