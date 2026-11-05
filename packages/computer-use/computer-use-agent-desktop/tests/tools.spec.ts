import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import ComputerUseRegistry from '@deepseek-ai/dsh-computer-use'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import { createDesktopTools } from '../src/tools.ts'
import { resolveAgentDesktopBinary } from '../src/binary.ts'
import * as plugin from '../src/index.ts'

describe('agent-desktop computer-use tools', () => {
  it('creates all 8 desktop computer-use tools', () => {
    const tools = createDesktopTools()
    expect(tools.length).toBe(8)

    const toolNames = tools.map(t => t.name)
    expect(toolNames).toContain('desktop_snapshot')
    expect(toolNames).toContain('desktop_click')
    expect(toolNames).toContain('desktop_type')
    expect(toolNames).toContain('desktop_press_key')
    expect(toolNames).toContain('desktop_launch_app')
    expect(toolNames).toContain('desktop_close_app')
    expect(toolNames).toContain('desktop_list_apps')
    expect(toolNames).toContain('desktop_wait')
  })

  it('resolves agent-desktop binary path cleanly', () => {
    const bin = resolveAgentDesktopBinary()
    expect(typeof bin).toBe('string')
    expect(bin.length).toBeGreaterThan(0)
  })

  it('exports valid plugin shape without default export dropping inject', () => {
    expect(plugin.name).toBe('computer-use-agent-desktop')
    expect(plugin.inject).toEqual(['tools', 'systemPrompt'])
    expect(typeof plugin.apply).toBe('function')
    expect((plugin as Record<string, unknown>).default).toBeUndefined()
  })

  it('registers tools in Cordis context without computerUse service', async () => {
    const ctx = new Context()
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)

    const fork = ctx.plugin(plugin)
    await Promise.resolve(fork)

    expect(ctx.tools.get('desktop_snapshot')).toBeDefined()
    expect(ctx.tools.get('desktop_click')).toBeDefined()
    expect(ctx.tools.get('desktop_type')).toBeDefined()
    expect(ctx.tools.get('desktop_press_key')).toBeDefined()

    await fork.dispose()

    expect(ctx.tools.get('desktop_snapshot')).toBeUndefined()
    expect(ctx.tools.get('desktop_click')).toBeUndefined()
  })

  it('registers in Cordis context and binds computerUse if available', async () => {
    const ctx = new Context()
    await ctx.plugin(ComputerUseRegistry)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)

    expect(ctx.computerUse.providerName).toBeUndefined()

    const fork = ctx.plugin(plugin)
    await Promise.resolve(fork)

    expect(ctx.computerUse.providerName).toBe('agent-desktop')
    expect(ctx.tools.get('desktop_snapshot')).toBeDefined()
    expect(ctx.tools.get('desktop_click')).toBeDefined()
    expect(ctx.tools.get('desktop_type')).toBeDefined()
    expect(ctx.tools.get('desktop_press_key')).toBeDefined()

    await fork.dispose()

    expect(ctx.computerUse.providerName).toBeUndefined()
    expect(ctx.tools.get('desktop_snapshot')).toBeUndefined()
    expect(ctx.tools.get('desktop_click')).toBeUndefined()
  })
})
