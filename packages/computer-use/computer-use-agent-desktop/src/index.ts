/**
 * Native computer-use provider integrating agent-desktop for accessibility-driven desktop automation.
 * @module @deepseek-ai/dsh-computer-use-agent-desktop
 */

import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import { ComputerUseProviderName } from '@deepseek-ai/dsh-computer-use/brand'
import type {} from '@deepseek-ai/dsh-computer-use'
import type {} from '@deepseek-ai/dsh-system-prompt'
import type {} from '@deepseek-ai/dsh-tools'
import { createDesktopTools } from './tools.ts'

export const name = 'computer-use-agent-desktop'

export const inject = ['tools', 'systemPrompt']

/** Configuration options for the agent-desktop computer-use plugin. */
export interface Config {
  /** Optional custom path to the agent-desktop binary. */
  executablePath?: string
}

export const Config: Schema<Config> = Schema.object({
  executablePath: Schema.string().description('Optional custom path to the agent-desktop binary executable.'),
})

const DESKTOP_SYSTEM_GUIDANCE = `You have access to native desktop computer-use tools powered by agent-desktop.
These tools operate desktop applications through native operating system accessibility trees (UI Automation on Windows, Accessibility API on macOS, AT-SPI on Linux).

THE OBSERVE-ACT-VERIFY LOOP:
1. Observe: Run desktop_snapshot to get a structured JSON tree of UI elements. Each actionable element receives a qualified ref (e.g. '@s8f3k2p9:e5').
   - For dense applications, use skeleton: true first to see high-level containers, then drill down using root: '@ref'.
   - Use interactive: true to focus on actionable buttons, inputs, tabs, and menus.
2. Act: Call desktop_click, desktop_type, or desktop_press_key using the exact qualified ref from your latest snapshot.
   - Never invent or guess refs. Always use refs returned by desktop_snapshot.
   - Ref actions run headlessly without moving the human user's physical mouse cursor.
3. Verify: After acting, take a fresh desktop_snapshot or call desktop_wait to confirm the expected UI update occurred.
   - If a command returns STALE_REF or AMBIGUOUS_TARGET, take a fresh snapshot to get updated element references.`

/**
 * Mount the native agent-desktop computer-use provider and register desktop tools.
 * @param ctx - Context providing tools and systemPrompt services.
 * @param config - Plugin configuration options.
 */
export function apply(ctx: Context, config: Config = {}): void {
  if (config.executablePath) {
    process.env.AGENT_DESKTOP_BIN = config.executablePath
  }

  // Reserve the computer-use slot if available and register tools within an effect
  ctx.effect(() => {
    const computerUse = ctx.get('computerUse')
    const unregisterComputerUse = computerUse?.register(ComputerUseProviderName('agent-desktop'))

    const unregisterPrompt = ctx.systemPrompt.section({
      name: 'computer-use:agent-desktop',
      order: 150,
      text: DESKTOP_SYSTEM_GUIDANCE,
    })

    const tools = createDesktopTools()
    const unregisterTools = tools.map(tool => ctx.tools.register(tool))

    return async () => {
      for (const unregister of unregisterTools) {
        unregister()
      }
      unregisterPrompt()
      if (unregisterComputerUse) {
        await unregisterComputerUse()
      }
    }
  }, 'computer-use-agent-desktop.lifecycle')
}
