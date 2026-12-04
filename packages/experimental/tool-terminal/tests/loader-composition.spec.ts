import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { provideWorkingDirectoryFixture, unsupportedInbox } from '@aethroxis/agent-loop-testkit'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@aethroxis/cordis'
import Loader from '@aethroxis/cordis-plugin-loader'
import Include from '@aethroxis/cordis-plugin-include'
import { ToolCallId } from '@aethroxis/llm'
import { Session, SessionId } from '@aethroxis/session'
import AgentRegistry from '@aethroxis/agent'
import type { Agent } from '@aethroxis/agent'
import SystemPrompt from '@aethroxis/system-prompt'
import ToolRuntime from '@aethroxis/tools'
import TerminalSessionService from '@aethroxis/terminal'
import SandboxProvider from '@aethroxis/sandbox'
import type { ConfinedArgv, SandboxPolicy } from '@aethroxis/sandbox'
import SandboxPolicyService from '@aethroxis/sandbox-policy'
import SessionProjectionRegistry from '@aethroxis/session-projection'
import LocalSubprocessRuntime from '@aethroxis/subprocess-local'
import * as TerminalLocal from '@aethroxis/terminal-bash'
import * as ToolPty from '@aethroxis/tool-terminal'

let root: string | undefined
let context: Context | undefined

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

class PassthroughSandbox extends SandboxProvider {
  async confine(argv: readonly string[], _policy: SandboxPolicy): Promise<ConfinedArgv> {
    return { argv: [...argv], enforcement: 'full', denialSignatures: [], runnerFailureRules: [] }
  }
}

async function agent(ctx: Context): Promise<Agent> {
  const scope = ctx.plugin(() => {})
  const id = SessionId('pty-loader-agent')
  const session = Session.create(id)
  const value: Agent = {
    id, options: {}, session, inbox: unsupportedInbox(),
    status: 'idle',
    ctx: scope.ctx,
    send: () => {},
    followup: () => {}, steer: () => {}, inject: () => {}, cancel() {},
    runMaintenance: job => job(new AbortController().signal),
    whenIdle: () => Promise.resolve(),
  }
  await ctx.agents.register(value)
  return value
}

function resultText(result: { content: { type: string; text?: string }[] }): string {
  return result.content.filter(block => block.type === 'text').map(block => block.text).join('')
}

const suite = process.platform === 'linux' || process.platform === 'darwin' ? describe : describe.skip

suite('terminal real Loader composition through cordis.yml', () => {
  it('boots cordis.yml and preserves shell state across real tool calls', async () => {
    root = await mkdtemp(join(tmpdir(), 'dsh-pty-loader-'))
    const configPath = join(root, 'cordis.yml')
    await writeFile(configPath, [
      "- name: '@aethroxis/agent'",
      "- name: '@aethroxis/system-prompt'",
      "- name: '@aethroxis/tools'",
      "- name: '@aethroxis/terminal'",
      "- name: '@aethroxis/test-sandbox'",
      "- name: '@aethroxis/session-projection'",
      "- name: '@aethroxis/sandbox-policy'",
      '  config:',
      '    mode: danger-full-access',
      `    workspaceRoot: ${JSON.stringify(root)}`,
      "- name: '@aethroxis/subprocess-local'",
      "- name: '@aethroxis/terminal-bash'",
      '  config:',
      '    pollIntervalMs: 10',
      '    exactProbeAfterMs: 20',
      '    idleSilenceMs: 250',
      '    handoffGraceMs: 250',
      '    timeoutMs: 2000',
      '    disposeGraceMs: 500',
      "- name: '@aethroxis/tool-terminal'",
      '',
    ].join('\n'))

    context = new Context()

    provideWorkingDirectoryFixture(context)
    context.baseUrl = pathToFileURL(root).href + '/'
    await context.plugin(Loader)
    context.loader.builtins.include = Include
    const modules = new Map<string, unknown>([
      ['@aethroxis/agent', AgentRegistry],
      ['@aethroxis/system-prompt', SystemPrompt],
      ['@aethroxis/tools', ToolRuntime],
      ['@aethroxis/terminal', TerminalSessionService],
      ['@aethroxis/test-sandbox', PassthroughSandbox],
      ['@aethroxis/session-projection', SessionProjectionRegistry],
      ['@aethroxis/sandbox-policy', SandboxPolicyService],
      ['@aethroxis/subprocess-local', LocalSubprocessRuntime],
      ['@aethroxis/terminal-bash', TerminalLocal],
      ['@aethroxis/tool-terminal', ToolPty],
    ])
    context.loader.internal = {
      version: 'v2',
      async import(specifier: string) {
        if (!modules.has(specifier)) throw new Error(`unexpected Loader import: ${specifier}`)
        return modules.get(specifier)
      },
    } as unknown as NonNullable<typeof context.loader.internal>
    await context.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
    await context.loader.await()

    const owner = await agent(context)
    const signal = new AbortController().signal
    const spawn = await context.tools.execute({
      signal, callId: ToolCallId('spawn'), name: 'terminal_open', arguments: { type: 'shell', name: 'main', cwd: root }, agent: owner,
    })
    expect(resultText(spawn)).toContain('started terminal session pty-1 (main)')

    await context.tools.execute({
      signal, callId: ToolCallId('state'), name: 'terminal_send', arguments: { sessionId: 'pty-1', text: 'export KEEP=loader; cd /' }, agent: owner,
    })
    const read = await context.tools.execute({
      signal, callId: ToolCallId('read'), name: 'terminal_send', arguments: { sessionId: 'pty-1', text: 'printf "cwd=%s keep=%s\\n" "$PWD" "$KEEP"' }, agent: owner,
    })
    expect(resultText(read)).toContain('cwd=/ keep=loader')
    expect(context.terminals.list(owner)).toHaveLength(1)
  }, 15_000)
})
