// @vitest-environment jsdom
/** Tests for Settings -> Ai Plan UI, brand SVG logos, OpenCode install flow, OAuth dialog, and theme tokens. */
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
    { id: 'openai-codex', name: 'ChatGPT', description: 'Use your ChatGPT Plus or Pro plan', group: 'featured', available: true, connected: false, routeActive: false, inFlight: false },
    { id: 'anthropic', name: 'Claude', description: 'Use your Claude Pro or Max plan', group: 'featured', available: true, connected: false, routeActive: false, inFlight: false },
    { id: 'xai', name: 'Grok', description: 'Use your SuperGrok or X Premium plan', group: 'featured', available: true, connected: false, routeActive: false, inFlight: false },
    { id: 'github-copilot', name: 'GitHub Copilot', description: 'Use your GitHub Copilot subscription', group: 'more', available: true, connected: false, routeActive: false, inFlight: false },
    { id: 'kimi-coding', name: 'Kimi Code', description: 'Use your Kimi Code membership', group: 'more', available: true, connected: false, routeActive: false, inFlight: false },
    { id: 'meta', name: 'Meta', description: 'Use your Meta AI account', group: 'more', available: true, connected: false, routeActive: false, inFlight: false },
    { id: 'openrouter', name: 'OpenRouter', description: 'Use your OpenRouter OAuth account', group: 'more', available: true, connected: false, routeActive: false, inFlight: false },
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
    startFreeModelsInstall: vi.fn(async () => {
      const installing: AiPlanFreeRuntimeState = {
        provider: 'opencode-free',
        status: 'installing',
        phase: 'downloading',
        progressPercent: 42,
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
            url: 'https://auth.example.com/verify',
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
          ? { ...plan, connected: true, routeActive: true }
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
        plans: state.plans.map(plan => plan.id === (planId as AiPlanId)
          ? { ...plan, connected: false, routeActive: false }
          : plan),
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
  it('renders the 2-card root layout with brand SVG logos and triggers free-model installation', async () => {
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

    expect(container.querySelector('[data-provider-logo="openai-codex"]')).not.toBeNull()
    expect(container.querySelector('[data-provider-logo="anthropic"]')).not.toBeNull()
    expect(container.querySelector('[data-provider-logo="xai"]')).not.toBeNull()
    expect(container.querySelector('[data-provider-logo="opencode-free"]')).not.toBeNull()

    fireEvent.click(screen.getByText(en.aiPlanChoiceFreeTitle))
    await waitFor(() => {
      expect(h.aiPlanRemote.startFreeModelsInstall).toHaveBeenCalledTimes(1)
    })
    expect(screen.getByRole('progressbar')).toBeTruthy()

    // Simulate download completion and model discovery
    h.setState({
      plans: makePlanList(),
      freeModels: {
        provider: 'opencode-free',
        status: 'installed',
        version: '2.5.1',
        models: [{ id: 'opencode/big-pickle', name: 'Big Pickle' }],
      },
    })
    await h.controller.load()

    await waitFor(() => {
      expect(screen.getByText('Big Pickle')).toBeTruthy()
    })
    fireEvent.click(screen.getByRole('button', { name: en.aiPlanFreeUseDefault }))
    await waitFor(() => {
      expect(h.aiPlanRemote.setDefaultModel).toHaveBeenCalledWith('opencode-free', 'opencode/big-pickle')
      expect(screen.getByText(en.aiPlanFreeDefaultActive)).toBeTruthy()
    })
    h.controller.dispose()
  })

  it('connects subscription plans via OAuth modal, filters More plans, and disconnects cleanly', async () => {
    const h = createHarness()
    render(<AiPlanSection controller={h.controller} useSnapshot={h.useSnapshot} t={t} />)

    await waitFor(() => {
      expect(screen.getByText(en.aiPlanChoiceSubTitle)).toBeTruthy()
    })
    fireEvent.click(screen.getByText(en.aiPlanChoiceSubTitle))

    expect(screen.getByText(en.aiPlanConnectTitle)).toBeTruthy()
    expect(screen.getByText(en.aiPlanConnectSubtitle)).toBeTruthy()
    expect(screen.getByText('ChatGPT')).toBeTruthy()
    expect(screen.getByText('Claude')).toBeTruthy()
    expect(screen.getByText('Grok')).toBeTruthy()

    // Open More plans modal and search for GitHub Copilot
    fireEvent.click(screen.getByRole('button', { name: en.aiPlanMorePlans }))
    const searchInput = await screen.findByLabelText(en.aiPlanMoreSearch)
    fireEvent.change(searchInput, { target: { value: 'Copilot' } })
    expect(screen.getByText('GitHub Copilot')).toBeTruthy()
    expect(screen.queryByText('OpenRouter')).toBeNull()

    // Start OAuth connect for GitHub Copilot
    const copilotRow = screen.getByText('GitHub Copilot').closest('[data-plan-row="github-copilot"]')!
    fireEvent.click(within(copilotRow as HTMLElement).getByRole('button', { name: en.aiPlanConnectCta }))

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
      const row = screen.getByText('GitHub Copilot').closest('[data-plan-row="github-copilot"]')!
      expect(within(row as HTMLElement).getByText(en.aiPlanConnectedBadge)).toBeTruthy()
    })

    const rowAfterConnect = screen.getByText('GitHub Copilot').closest('[data-plan-row="github-copilot"]')!
    fireEvent.click(within(rowAfterConnect as HTMLElement).getByRole('button', { name: en.aiPlanDisconnect }))
    await waitFor(() => {
      expect(h.aiPlanRemote.disconnectPlan).toHaveBeenCalledWith('github-copilot')
    })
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
