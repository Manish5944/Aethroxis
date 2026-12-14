/** Host tests for `AiPlanController` and the `@opencode/cli` free-models runtime. */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@aethroxis/cordis'
import AuthorizationService from '@aethroxis/authorization'
import {
  CredentialProvider,
  credentialKey,
  type CredentialInfo,
  type CredentialKey,
  type CredentialRecord,
  type CredentialRecordEntry,
  type CredentialRecordInfo,
  type CredentialRef,
  type ResolvedCredential,
} from '@aethroxis/credentials'
import { LlmRuntime, type StreamChunk } from '@aethroxis/llm'
import SettingsController from '../src/index.ts'
import {
  extractTarGzEntry,
  formatOpenCodeModelName,
  OPENCODE_FREE_PROVIDER_ID,
  parseOpenCodeModelsOutput,
  resolveOpenCodeTarget,
} from '../src/opencode-runtime.ts'
import { configurationFixture } from '../../../settings/settings/tests/configuration-fixture.ts'

const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!
    rmSync(dir, { recursive: true, force: true })
  }
})

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

/** Build a valid minimal USTAR `.tar.gz` archive containing one file entry. */
function buildTarGzFixture(entryPath: string, content: string): Uint8Array {
  const payload = Buffer.from(content, 'utf8')
  const header = Buffer.alloc(512, 0)
  Buffer.from(entryPath, 'utf8').copy(header, 0, 0, Math.min(entryPath.length, 100))
  Buffer.from('0000755\0', 'ascii').copy(header, 100)
  Buffer.from('0000000\0', 'ascii').copy(header, 108)
  Buffer.from('0000000\0', 'ascii').copy(header, 116)
  Buffer.from(`${payload.length.toString(8).padStart(11, '0')}\0`, 'ascii').copy(header, 124)
  Buffer.from('00000000000\0', 'ascii').copy(header, 136)
  Buffer.from('        ', 'ascii').copy(header, 148)
  header[156] = '0'.charCodeAt(0)
  Buffer.from('ustar\0', 'ascii').copy(header, 257)
  Buffer.from('00', 'ascii').copy(header, 263)

  let sum = 0
  for (let i = 0; i < 512; i++) sum += header[i]!
  Buffer.from(`${sum.toString(8).padStart(6, '0')}\0 `, 'ascii').copy(header, 148)

  const paddedSize = Math.ceil(payload.length / 512) * 512
  const dataBlock = Buffer.alloc(paddedSize, 0)
  payload.copy(dataBlock)
  const eofBlocks = Buffer.alloc(1024, 0)
  return gzipSync(Buffer.concat([header, dataBlock, eofBlocks]))
}

class MemoryCredentials extends CredentialProvider {
  readonly records = new Map<CredentialKey, CredentialRecord>()

  override resolve(_ref: CredentialRef): Promise<ResolvedCredential | undefined> {
    return Promise.resolve(undefined)
  }

  override describe(_ref: CredentialRef): Promise<CredentialInfo> {
    return Promise.resolve({ configured: false, writable: true })
  }

  override set(_ref: CredentialRef, _value: string): Promise<void> {
    return Promise.resolve()
  }

  override unset(_ref: CredentialRef): Promise<void> {
    return Promise.resolve()
  }

  override readRecord(key: CredentialKey): Promise<CredentialRecord | undefined> {
    return Promise.resolve(this.records.get(key))
  }

  override describeRecord(key: CredentialKey): Promise<CredentialRecordInfo> {
    const stored = this.records.get(key)
    return Promise.resolve(stored === undefined
      ? { configured: false, writable: true }
      : { configured: true, kind: stored.kind, writable: true })
  }

  override listRecords(): Promise<readonly CredentialRecordEntry[]> {
    return Promise.resolve([...this.records].map(([key, record]) => ({ key, kind: record.kind })))
  }

  override async modifyRecord(
    key: CredentialKey,
    mutate: (current: CredentialRecord | undefined) => Promise<CredentialRecord | undefined>,
  ): Promise<CredentialRecord | undefined> {
    const current = this.records.get(key)
    const next = await mutate(current)
    if (next !== undefined) {
      this.records.set(key, next)
      this.ctx.emit('credentials/record-updated', key)
    }
    return next
  }

  override async deleteRecord(key: CredentialKey): Promise<void> {
    if (this.records.delete(key)) {
      this.ctx.emit('credentials/record-updated', key)
    }
  }
}

describe('OpenCode runtime helpers', () => {
  it('maps supported host platforms and rejects unsupported architectures', () => {
    expect(resolveOpenCodeTarget('win32', 'x64').pkgName).toBe('@opencode/cli-windows-x64')
    expect(resolveOpenCodeTarget('darwin', 'arm64').binaryName).toBe('opencode')
    expect(resolveOpenCodeTarget('linux', 'x64').entryPath).toBe('package/bin/opencode')
    expect(() => resolveOpenCodeTarget('freebsd', 'ia32')).toThrow(/does not publish/)
  })

  it('extracts a tar.gz entry cleanly and parses OpenCode free model lists', () => {
    const archive = buildTarGzFixture('package/bin/opencode.exe', 'fake-opencode-binary')
    const extracted = Buffer.from(extractTarGzEntry(archive, 'package/bin/opencode.exe')).toString('utf8')
    expect(extracted).toBe('fake-opencode-binary')
    expect(() => extractTarGzEntry(archive, 'package/bin/missing')).toThrow(/did not contain/)

    const parsed = parseOpenCodeModelsOutput([
      'INFO  loading config',
      'opencode/big-pickle',
      'opencode/deepseek-v4.1-flash-free',
      'opencode/big-pickle',
    ].join('\n'))
    expect(parsed).toEqual([
      { id: 'opencode/big-pickle', name: 'Big Pickle' },
      { id: 'opencode/deepseek-v4.1-flash-free', name: 'DeepSeek V4.1 Flash Free' },
    ])
    expect(formatOpenCodeModelName('opencode/glm-4-free')).toBe('GLM 4 Free')
  })
})

describe('AiPlanController', () => {
  it('downloads @opencode/cli, persists metadata, registers opencode-free adapter, and streams responses', async () => {
    const runtimeDir = makeTempDir('ai-plan-opencode-')
    const fixture = await configurationFixture()
    await fixture.ctx.plugin(LlmRuntime)
    new MemoryCredentials(fixture.ctx)
    await fixture.ctx.plugin(AuthorizationService)

    const archive = buildTarGzFixture('package/bin/opencode.exe', 'stub-binary')
    const streamSpy = vi.fn(async function* () {
      yield JSON.stringify({ type: 'step_start' })
      yield JSON.stringify({ type: 'reasoning', part: { id: 'r1', type: 'reasoning', text: 'Plan: ' } })
      yield JSON.stringify({ type: 'reasoning', part: { id: 'r1', type: 'reasoning', text: 'Plan: check workspace' } })
      yield JSON.stringify({
        type: 'text',
        part: { id: 't1', type: 'text', text: '<aethroxis_tool_call name="read_file">{"path":"README.md"}</aethroxis_tool_call>' },
      })
      yield JSON.stringify({ type: 'step_finish', part: { tokens: { input: 12, output: 8, reasoning: 4 } } })
    })

    await fixture.ctx.plugin(SettingsController, {
      aiPlan: {
        opencode: {
          runtimeDir,
          platform: 'win32',
          arch: 'x64',
          fetchJson: async () => ({ version: '2.5.1' }),
          downloadBytes: async (_url, _signal, onProgress) => {
            onProgress(50, 100)
            onProgress(100, 100)
            return archive
          },
          runCommand: async (_bin, args) => {
            if (args[0] === '--version') return '2.5.1\n'
            return 'opencode/big-pickle\nopencode/mimo-v2.6-flash-free\n'
          },
          streamCommand: streamSpy,
        },
      },
    })

    const controller = fixture.ctx.aiPlanController
    expect((await controller.getState()).freeModels.status).toBe('not_installed')

    controller.startFreeModelsInstall()
    await vi.waitFor(async () => {
      expect((await controller.getState()).freeModels.status).toBe('installed')
    })

    const state = await controller.getState()
    expect(state.freeModels.version).toBe('2.5.1')
    expect(state.freeModels.models.map(m => m.id)).toEqual([
      'opencode/big-pickle',
      'opencode/mimo-v2.6-flash-free',
    ])

    // Adapter is live on ctx.llm and lists discovered models
    const providers = fixture.ctx.llm.listProviders()
    expect(providers.some(p => p.id === OPENCODE_FREE_PROVIDER_ID)).toBe(true)
    const models = await fixture.ctx.llm.listModels(OPENCODE_FREE_PROVIDER_ID)
    expect(models).toHaveLength(2)

    // Streaming parses reasoning + tool calls cleanly
    const chunks: StreamChunk[] = []
    for await (const chunk of fixture.ctx.llm.stream({
      provider: OPENCODE_FREE_PROVIDER_ID,
      model: 'opencode/big-pickle',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'Read README' }] }],
      tools: [{ name: 'read_file', description: 'Read file', parameters: { type: 'object' } }],
    })) {
      chunks.push(chunk)
    }
    expect(chunks.some(c => c.type === 'reasoning-delta' && c.text === 'Plan: ')).toBe(true)
    expect(chunks.some(c => c.type === 'reasoning-delta' && c.text === 'check workspace')).toBe(true)
    expect(chunks.some(c => c.type === 'tool-call-delta' && c.name === 'read_file')).toBe(true)
    expect(chunks.at(-1)).toEqual({ type: 'finish', reason: { kind: 'tool-calls' } })

    // Default model selection delegates to ctx.agentDefaultModel
    await controller.setDefaultModel(OPENCODE_FREE_PROVIDER_ID, 'opencode/big-pickle')
    expect(fixture.ctx.agentDefaultModel.currentSelection()).toEqual({
      provider: OPENCODE_FREE_PROVIDER_ID,
      model: 'opencode/big-pickle',
    })

    // Fresh boot restores installed runtime automatically from disk state.json
    const ctx2 = new Context()
    await ctx2.plugin(LlmRuntime)
    await ctx2.plugin(SettingsController, { aiPlan: { opencode: { runtimeDir, platform: 'win32', arch: 'x64' } } })
    expect(ctx2.llm.listProviders().some(p => p.id === OPENCODE_FREE_PROVIDER_ID)).toBe(true)
    await ctx2.fiber.dispose()

    // Uninstalling tears down the adapter and cleans state
    const afterUninstall = await controller.uninstallFreeModels()
    expect(afterUninstall.status).toBe('not_installed')
    expect(fixture.ctx.llm.listProviders().some(p => p.id === OPENCODE_FREE_PROVIDER_ID)).toBe(false)
  })

  it('drives OAuth plan sign-in prompts, activates llm-pi-ai routes, and cleans up on disconnect', async () => {
    const runtimeDir = makeTempDir('ai-plan-oauth-')
    const fixture = await configurationFixture()
    await fixture.ctx.plugin(LlmRuntime)
    const credentials = new MemoryCredentials(fixture.ctx)
    const { records } = credentials
    await fixture.ctx.plugin(AuthorizationService)

    // Register minimal mock OAuth flows matching llm-pi-ai keys
    fixture.ctx.authorization.registerFlow({
      key: credentialKey('llm-pi-ai', 'openai-codex'),
      label: 'ChatGPT Plus/Pro',
      methods: [{ id: 'oauth', label: 'OAuth' }],
      async run(session) {
        session.notify({
          message: 'Enter device code in browser.',
          url: 'https://auth.openai.com/device',
          code: 'ABCD-1234',
        })
        const pasted = await session.prompt({ kind: 'text', message: 'Paste code', placeholder: 'code' })
        expect(pasted).toBe('verified-code')
        await session.commit({ kind: 'grant', payload: { access: 'tok' } })
      },
    })

    // Add a mock llm-pi-ai settings namespace so auto-route activation can mutate it
    const providersNs = { 'providers': {} as Record<string, unknown> }
    vi.spyOn(fixture.ctx.settings, 'describe').mockImplementation(() => ([{
      ns: 'llm-pi-ai' as never,
      schema: {},
      value: providersNs,
      user: providersNs,
      autoGenerate: true,
      applies: 'live' as const,
      revision: 1,
    }]))
    const mutateSpy = vi.spyOn(fixture.ctx.settings, 'mutate').mockImplementation(async (_ns, ops) => {
      for (const op of ops) {
        const providerKey = op.path[1]
        if (providerKey === undefined) continue
        if (op.op === 'set' && op.path[0] === 'providers') {
          providersNs.providers[providerKey] = op.value
        } else if (op.op === 'unset' && op.path[0] === 'providers') {
          providersNs.providers = Object.fromEntries(
            Object.entries(providersNs.providers).filter(([key]) => key !== providerKey),
          )
        }
      }
    })

    await fixture.ctx.plugin(SettingsController, { aiPlan: { opencode: { runtimeDir } } })
    const controller = fixture.ctx.aiPlanController

    const initial = await controller.getState()
    const chatgpt = initial.plans.find(p => p.id === 'openai-codex')!
    expect(chatgpt.available).toBe(true)
    expect(chatgpt.connected).toBe(false)

    const attempt = controller.startPlanConnect('openai-codex')
    await vi.waitFor(() => {
      expect(controller.getConnectAttempt(attempt.attemptId).status).toBe('prompting')
    })

    const prompted = controller.getConnectAttempt(attempt.attemptId)
    expect(prompted.notices[0]).toEqual({
      message: 'Enter device code in browser.',
      url: 'https://auth.openai.com/device',
      code: 'ABCD-1234',
    })

    controller.submitConnectPrompt(attempt.attemptId, prompted.prompt!.promptId, 'verified-code')
    await vi.waitFor(() => {
      expect(controller.getConnectAttempt(attempt.attemptId).status).toBe('authorized')
    })

    expect(records.has(credentialKey('llm-pi-ai', 'openai-codex'))).toBe(true)
    expect(providersNs.providers['openai-codex']).toEqual({})

    const connectedState = await controller.getState()
    expect(connectedState.plans.find(p => p.id === 'openai-codex')?.connected).toBe(true)

    const afterDisconnect = await controller.disconnectPlan('openai-codex')
    expect(afterDisconnect.plans.find(p => p.id === 'openai-codex')?.connected).toBe(false)
    expect(providersNs.providers['openai-codex']).toBeUndefined()
    expect(mutateSpy).toHaveBeenCalledTimes(2)
  })
})
