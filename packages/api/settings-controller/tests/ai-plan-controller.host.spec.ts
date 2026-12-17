/** Host tests for `AiPlanController` and the `@opencode/cli` free-models runtime. */
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { crc32, gzipSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@aethroxis/cordis'
import { LlmRuntime, type StreamChunk } from '@aethroxis/llm'
import SettingsController from '../src/index.ts'
import {
  extractTarGzEntry,
  formatOpenCodeModelName,
  OPENCODE_FREE_PROVIDER_ID,
  parseOpenCodeModelsOutput,
  resolveOpenCodeTarget,
} from '../src/opencode-runtime.ts'
import { sha256Hex } from '../src/runtime-archive.ts'
import {
  cliSpawnTarget,
  OPENCODE_FREE_MODEL_FALLBACKS,
  PLAN_CATALOG,
  resolvePlanDownloadSpec,
  validatePlanBinarySync,
  type PlanTargetPlatform,
} from '../src/plan-catalog.ts'
import { buildPlanAcpSpawn, parseCliAuthNotice, readAntigravitySignedInEmail } from '../src/plan-adapters.ts'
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

/** Build a minimal uncompressed `.zip` archive containing one file entry. */
function buildZipFixture(entryName: string, content: string): Uint8Array {
  const nameBuf = Buffer.from(entryName, 'utf8')
  const dataBuf = Buffer.from(content, 'utf8')
  const crc = crc32(dataBuf)

  const localHeader = Buffer.alloc(30 + nameBuf.length)
  localHeader.writeUInt32LE(0x04034b50, 0)
  localHeader.writeUInt16LE(20, 4)
  localHeader.writeUInt16LE(0, 6)
  localHeader.writeUInt16LE(0, 8)
  localHeader.writeUInt16LE(0, 10)
  localHeader.writeUInt16LE(0, 12)
  localHeader.writeUInt32LE(crc, 14)
  localHeader.writeUInt32LE(dataBuf.length, 18)
  localHeader.writeUInt32LE(dataBuf.length, 22)
  localHeader.writeUInt16LE(nameBuf.length, 26)
  localHeader.writeUInt16LE(0, 28)
  nameBuf.copy(localHeader, 30)

  const centralHeader = Buffer.alloc(46 + nameBuf.length)
  centralHeader.writeUInt32LE(0x02014b50, 0)
  centralHeader.writeUInt16LE(20, 4)
  centralHeader.writeUInt16LE(20, 6)
  centralHeader.writeUInt16LE(0, 8)
  centralHeader.writeUInt16LE(0, 10)
  centralHeader.writeUInt16LE(0, 12)
  centralHeader.writeUInt16LE(0, 14)
  centralHeader.writeUInt32LE(crc, 16)
  centralHeader.writeUInt32LE(dataBuf.length, 20)
  centralHeader.writeUInt32LE(dataBuf.length, 24)
  centralHeader.writeUInt16LE(nameBuf.length, 28)
  centralHeader.writeUInt16LE(0, 30)
  centralHeader.writeUInt16LE(0, 32)
  centralHeader.writeUInt16LE(0, 34)
  centralHeader.writeUInt16LE(0, 36)
  centralHeader.writeUInt32LE(0, 38)
  centralHeader.writeUInt32LE(0, 42)
  nameBuf.copy(centralHeader, 46)

  const centralOffset = localHeader.length + dataBuf.length
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(1, 8)
  eocd.writeUInt16LE(1, 10)
  eocd.writeUInt32LE(centralHeader.length, 12)
  eocd.writeUInt32LE(centralOffset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([localHeader, dataBuf, centralHeader, eocd])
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
      'opencode/claude-sonnet-4-6',
      'opencode-go/glm-5',
      'anthropic/claude-opus-4-6',
      'opencode/big-pickle',
    ].join('\n'))
    expect(parsed).toEqual([
      { id: 'opencode/big-pickle', name: 'Big Pickle' },
      { id: 'opencode/deepseek-v4.1-flash-free', name: 'DeepSeek V4.1 Flash Free' },
      { id: 'opencode/claude-sonnet-4-6', name: 'Claude Sonnet 4 6' },
      { id: 'opencode-go/glm-5', name: 'OpenCode Go · GLM 5' },
      { id: 'anthropic/claude-opus-4-6', name: 'Anthropic · Claude Opus 4 6' },
    ])
    expect(formatOpenCodeModelName('opencode/glm-4-free')).toBe('GLM 4 Free')
  })

  it('pins a SHA-256 digest and payload size for every plan target', () => {
    const targets: readonly PlanTargetPlatform[] = [
      'win32-x64',
      'darwin-arm64',
      'darwin-x64',
      'linux-x64',
      'linux-arm64',
    ]
    for (const entry of PLAN_CATALOG) {
      for (const target of targets) {
        const spec = resolvePlanDownloadSpec(entry.id, target)
        expect(spec.assetSha256, `${entry.id} ${target}`).toMatch(/^[0-9a-f]{64}$/)
        expect(spec.downloadBytes, `${entry.id} ${target}`).toBeGreaterThan(0)
        expect(spec.url).toMatch(/^https:\/\//)
      }
    }
  })
})

describe('AiPlanController', () => {
  it('downloads @opencode/cli, persists metadata, registers opencode-free adapter, and streams responses', async () => {
    const runtimeDir = makeTempDir('ai-plan-opencode-')
    const plansDir = makeTempDir('ai-plan-runtimes-')
    const fixture = await configurationFixture()
    await fixture.ctx.plugin(LlmRuntime)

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
        plansDir,
        disableSystemDetection: true,
        opencode: {
          runtimeDir,
          platform: 'win32',
          arch: 'x64',
          expectedSha256: sha256Hex(archive),
          downloadBytes: async (_url, _signal, onProgress) => {
            onProgress(50, 100)
            onProgress(100, 100)
            return archive
          },
          runCommand: async (_bin, args) => {
            if (args[0] === '--version') return '2.4.5\n'
            return 'opencode/big-pickle\nopencode/mimo-v2.6-flash-free\n'
          },
          streamCommand: streamSpy,
        },
      },
    })

    const controller = fixture.ctx.aiPlanController
    expect(controller.getState().freeModels.status).toBe('not_installed')

    controller.startFreeModelsInstall()
    await vi.waitFor(() => {
      expect(controller.getState().freeModels.status).toBe('installed')
    })

    const state = controller.getState()
    expect(state.freeModels.version).toBe('2.4.5')
    expect(state.freeModels.models.some(m => m.id === 'opencode/big-pickle')).toBe(true)
    expect(state.freeModels.models.some(m => m.id === 'opencode/mimo-v2.6-flash-free')).toBe(true)
    expect(state.freeModels.models.some(m => m.id === 'opencode/glm-5.3-flash-free')).toBe(false)

    // Adapter is live on ctx.llm and lists live discovered free models without dead fallback clutter
    const providers = fixture.ctx.llm.listProviders()
    expect(providers.some(p => p.id === OPENCODE_FREE_PROVIDER_ID)).toBe(true)
    const models = await fixture.ctx.llm.listModels(OPENCODE_FREE_PROVIDER_ID)
    expect(models.length).toBe(2)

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
    await ctx2.plugin(SettingsController, {
      aiPlan: { plansDir, disableSystemDetection: true, opencode: { runtimeDir, platform: 'win32', arch: 'x64' } },
    })
    expect(ctx2.llm.listProviders().some(p => p.id === OPENCODE_FREE_PROVIDER_ID)).toBe(true)
    await ctx2.fiber.dispose()

    await controller.recheckPlanRuntime('opencode')
    expect(controller.getState().freeModels.models.length).toBe(2)

    // Uninstalling tears down the adapter and cleans state
    const afterUninstall = await controller.uninstallFreeModels()
    expect(afterUninstall.status).toBe('not_installed')
    expect(fixture.ctx.llm.listProviders().some(p => p.id === OPENCODE_FREE_PROVIDER_ID)).toBe(false)
  })

  it('includes both free and non-free OpenCode ACP models and supports interactive OAuth prompts', async () => {
    const runtimeDir = makeTempDir('ai-plan-opencode-all-')
    const plansDir = makeTempDir('ai-plan-runtimes-all-')
    const fixture = await configurationFixture()
    await fixture.ctx.plugin(LlmRuntime)

    const archive = buildTarGzFixture('package/bin/opencode.exe', 'stub-binary')
    const codexArchive = buildTarGzFixture('bin/codex.exe', 'stub-codex-exe')

    await fixture.ctx.plugin(SettingsController, {
      aiPlan: {
        plansDir,
        platform: 'win32',
        arch: 'x64',
        disableSystemDetection: true,
        opencode: {
          runtimeDir,
          platform: 'win32',
          arch: 'x64',
          expectedSha256: sha256Hex(archive),
          downloadBytes: async () => archive,
          runCommand: async (_bin, args) => {
            if (args[0] === '--version') return '2.4.5\n'
            if (args.length === 1 && args[0] === 'models') {
              return 'opencode/claude-sonnet-4-6\nopencode/gpt-5.4\n'
            }
            return 'opencode/big-pickle\n'
          },
          discoverAcpModels: async () => [
            { id: 'opencode-go/glm-5', name: 'OpenCode Go GLM 5' },
          ],
        },
        expectedPlanSha256: () => sha256Hex(codexArchive),
        downloadPlanBytes: async () => codexArchive,
        discoverPlanModels: async () => [{ id: 'gpt-5.4', name: 'GPT-5.4' }],
        authenticatePlan: async (_planId, _bin, callbacks) => {
          callbacks.onNotice({ message: 'Authorize in browser', url: 'https://auth.openai.com/authorize' })
          const code = await callbacks.onPrompt?.({ kind: 'text', message: 'Paste code' })
          expect(code).toBe('oauth-code-99')
          return { email: 'user@example.com' }
        },
      },
    })

    const controller = fixture.ctx.aiPlanController
    controller.startFreeModelsInstall()
    await vi.waitFor(() => {
      expect(controller.getState().freeModels.status).toBe('installed')
    })

    const modelIds = controller.getState().freeModels.models.map(m => m.id)
    expect(modelIds).toContain('opencode/claude-sonnet-4-6')
    expect(modelIds).toContain('opencode/gpt-5.4')
    expect(modelIds).toContain('opencode-go/glm-5')
    expect(modelIds).not.toContain('opencode/beam-free')

    controller.downloadPlanRuntime('codex')
    await vi.waitFor(() => {
      expect(controller.getState().plans.find(p => p.id === 'codex')?.runtimeStatus).toBe('ready')
    })

    const attempt = controller.startPlanConnect('codex')
    await vi.waitFor(() => {
      expect(controller.getConnectAttempt(attempt.attemptId).status).toBe('prompting')
    })
    const promptId = controller.getConnectAttempt(attempt.attemptId).prompt!.promptId
    controller.submitConnectPrompt(attempt.attemptId, promptId, 'oauth-code-99')
    await vi.waitFor(() => {
      expect(controller.getConnectAttempt(attempt.attemptId).status).toBe('authorized')
    })
    expect(controller.getState().plans.find(p => p.id === 'codex')?.email).toBe('user@example.com')
  })

  it('downloads Gemini Antigravity zip runtime, signs in via Google, registers gemini-plan adapter, and disconnects cleanly', async () => {
    const runtimeDir = makeTempDir('ai-plan-opencode-')
    const plansDir = makeTempDir('ai-plan-runtimes-')
    const fixture = await configurationFixture()
    await fixture.ctx.plugin(LlmRuntime)

    const antigravityZip = buildZipFixture('antigravity.exe', 'stub-antigravity-exe')

    await fixture.ctx.plugin(SettingsController, {
      aiPlan: {
        plansDir,
        platform: 'win32',
        arch: 'x64',
        disableSystemDetection: true,
        opencode: { runtimeDir },
        expectedPlanSha256: () => sha256Hex(antigravityZip),
        downloadPlanBytes: async (_url, _signal, onProgress) => {
          onProgress(60, 100)
          onProgress(100, 100)
          return antigravityZip
        },
        discoverPlanModels: async () => [
          { id: 'gemini-3.1-pro-high', name: 'Gemini 3.1 Pro' },
          { id: 'gemini-3-flash', name: 'Gemini 3 Flash' },
        ],
        authenticatePlan: async (_planId, _binaryPath, callbacks) => {
          callbacks.onNotice({
            message: 'Open Google Sign-In to authorize Gemini with your Google AI plan:',
            url: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=test',
          })
          return {
            email: 'developer@gmail.com',
            discoveredModels: [
              { id: 'gemini-3.1-pro-high', name: 'Gemini 3.1 Pro' },
              { id: 'gemini-3-flash', name: 'Gemini 3 Flash' },
            ],
          }
        },
      },
    })

    const controller = fixture.ctx.aiPlanController
    const initial = controller.getState()
    expect(initial.plans.some(p => p.id === 'antigravity')).toBe(true)
    expect(initial.plans.some(p => p.id === 'codex')).toBe(true)
    expect(initial.plans.some(p => p.id === 'claude')).toBe(true)
    expect(initial.plans.find(p => p.id === 'antigravity')?.runtimeStatus).toBe('not_downloaded')

    controller.downloadPlanRuntime('antigravity')
    await vi.waitFor(() => {
      expect(controller.getState().plans.find(p => p.id === 'antigravity')?.runtimeStatus).toBe('ready')
    })

    const attempt = controller.startPlanConnect('antigravity')
    await vi.waitFor(() => {
      expect(controller.getConnectAttempt(attempt.attemptId).status).toBe('authorized')
    })

    const connectedState = controller.getState()
    expect(connectedState.activeAttempt).toBeUndefined()
    const geminiPlan = connectedState.plans.find(p => p.id === 'antigravity')!
    expect(geminiPlan.connected).toBe(true)
    expect(geminiPlan.email).toBe('developer@gmail.com')
    expect(geminiPlan.routeActive).toBe(true)
    expect(fixture.ctx.llm.listProviders().some(p => p.id === 'gemini-plan')).toBe(true)

    const listedModels = await fixture.ctx.llm.listModels('gemini-plan')
    expect(listedModels.some(m => m.id === 'gemini-3.1-pro-high')).toBe(true)

    const afterDisconnect = controller.disconnectPlan('antigravity')
    expect(afterDisconnect.plans.find(p => p.id === 'antigravity')?.connected).toBe(false)
    expect(fixture.ctx.llm.listProviders().some(p => p.id === 'gemini-plan')).toBe(false)
  })

  it('streams >80KB OpenCode prompts over ACP stdin JSON-RPC without Windows ENAMETOOLONG', async () => {
    const runtimeDir = makeTempDir('ai-plan-oc-acp-')
    const plansDir = makeTempDir('ai-plan-acp-plans-')
    mkdirSync(join(runtimeDir, 'bin'), { recursive: true })

    const mockJsPath = join(runtimeDir, 'acp-mock.mjs')
    writeFileSync(
      mockJsPath,
      [
        "import { createInterface } from 'node:readline'",
        "if (process.argv[2] !== 'acp') process.exit(2)",
        'const rl = createInterface({ input: process.stdin })',
        "let selectedModel = 'opencode/big-pickle'",
        'rl.on(\'line\', (line) => {',
        '  const req = JSON.parse(line)',
        "  if (req.method === 'initialize') {",
        '    process.stdout.write(JSON.stringify({ jsonrpc: \'2.0\', id: req.id, result: { protocolVersion: 1 } }) + \'\\n\')',
        "  } else if (req.method === 'session/new') {",
        "    const cfg = [{ id: 'model', category: 'model', type: 'select', currentValue: selectedModel, options: [] },",
        "      { id: 'effort', category: 'thought_level', type: 'select', options: [{ value: 'high', name: 'High' }] }]",
        "    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { sessionId: 'ses_1', configOptions: cfg } }) + '\\n')",
        "  } else if (req.method === 'session/set_config_option') {",
        "    if (req.params?.configId === 'model' && typeof req.params?.value === 'string') {",
        '      selectedModel = req.params.value',
        "      const nextCfg = [{ id: 'model', category: 'model', type: 'select', currentValue: selectedModel, options: [] }]",
        "      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { configOptions: nextCfg } }) + '\\n')",
        "    } else if (req.params?.configId === 'effort') {",
        "      const errPayload = { code: -32602, message: 'Invalid params: effort not found: high' }",
        '      process.stdout.write(JSON.stringify({ jsonrpc: \'2.0\', id: req.id, error: errPayload }) + \'\\n\')',
        '    } else {',
        '      process.stdout.write(JSON.stringify({ jsonrpc: \'2.0\', id: req.id, result: {} }) + \'\\n\')',
        '    }',
        "  } else if (req.method === 'session/set_model') {",
        '    process.stdout.write(JSON.stringify({ jsonrpc: \'2.0\', id: req.id, error: { code: -32601, message: \'Method not found\' } }) + \'\\n\')',
        "  } else if (req.method === 'session/prompt') {",
        '    const promptLen = req.params?.prompt?.[0]?.text?.length ?? 0',
        "    const update = { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: `${selectedModel}:${promptLen}` } }",
        '    process.stdout.write(JSON.stringify({ jsonrpc: \'2.0\', method: \'session/update\', params: { update } }) + \'\\n\')',
        "    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: req.id, result: { stopReason: 'end_turn' } }) + '\\n')",
        '  }',
        '})',
      ].join('\n'),
      'utf8',
    )

    const wrapperPath = process.platform === 'win32'
      ? join(runtimeDir, 'bin', 'opencode.cmd')
      : join(runtimeDir, 'bin', 'opencode')
    if (process.platform === 'win32') {
      writeFileSync(wrapperPath, `@echo off\r\n"${process.execPath}" "${mockJsPath}" %*\r\n`, 'utf8')
    } else {
      writeFileSync(wrapperPath, `#!/bin/sh\nexec "${process.execPath}" "${mockJsPath}" "$@"\n`, 'utf8')
      chmodSync(wrapperPath, 0o755)
    }

    writeFileSync(
      join(runtimeDir, 'state.json'),
      JSON.stringify({
        version: '2.4.5',
        binaryPath: wrapperPath,
        models: [
          { id: 'opencode/nemotron-3-super-free', name: 'Nemotron 3 Super Free' },
          { id: 'opencode-go/glm-5', name: 'OpenCode Go · GLM 5' },
        ],
        installedAt: new Date().toISOString(),
      }),
      'utf8',
    )

    const fixture = await configurationFixture()
    await fixture.ctx.plugin(LlmRuntime)
    await fixture.ctx.plugin(SettingsController, {
      aiPlan: {
        plansDir,
        disableSystemDetection: true,
        opencode: { runtimeDir, runCommand: async () => '' },
      },
    })

    const resolvedInfo = await fixture.ctx.llm.resolveModelInfo(OPENCODE_FREE_PROVIDER_ID, 'opencode/nemotron-3-super-free')
    expect(resolvedInfo.reasoning?.efforts.map(e => e.id)).toEqual(['off', 'low', 'medium', 'high', 'max'])

    const hugePrompt = 'A'.repeat(85_000)
    const defaultEffort = resolvedInfo.reasoning?.defaultEffort
    const stream = fixture.ctx.llm.stream({
      provider: OPENCODE_FREE_PROVIDER_ID,
      model: 'opencode/nemotron-3-super-free',
      ...defaultEffort === undefined ? {} : { reasoningEffort: defaultEffort },
      messages: [{ role: 'user', content: [{ type: 'text', text: hugePrompt }] }],
    })
    const texts: string[] = []
    const chunks: StreamChunk[] = []
    for await (const chunk of stream) {
      chunks.push(chunk)
      if (chunk.type === 'text-delta') texts.push(chunk.text)
    }
    const output = texts.join('')
    expect(output, `Received chunks: ${JSON.stringify(chunks)}`).toContain('opencode/nemotron-3-super-free:')
    const deliveredLen = Number(output.split(':').at(-1))
    expect(deliveredLen).toBeGreaterThanOrEqual(85_000)
  })

  it('uses active fallback models only when discovery is empty, fixes Pi win32 zip URL, imports Antigravity token, and updates catalog defaults', () => {
    expect(OPENCODE_FREE_MODEL_FALLBACKS.some(m => m.id === 'opencode/glm-5.3-flash-free')).toBe(false)
    expect(OPENCODE_FREE_MODEL_FALLBACKS.some(m => m.id === 'opencode/nemotron-3.5-lightning-free')).toBe(true)

    const piWin = resolvePlanDownloadSpec('pi', 'win32-x64')
    expect(piWin.url).toContain('/pi-windows-x64.zip')

    const clineSpawn = buildPlanAcpSpawn('cline')
    expect(clineSpawn.argv).toEqual(['--acp'])
    expect(clineSpawn.extraEnv['CLINE_SESSION_BACKEND_MODE']).toBe('local')

    const geminiHome = makeTempDir('ai-plan-agy-token-')
    const appDataDir = join(geminiHome, 'antigravity-acp')
    mkdirSync(appDataDir, { recursive: true })
    writeFileSync(join(appDataDir, 'acp_token.json'), JSON.stringify({ refresh_token: 'rt_123' }), 'utf8')
    const agySpawn = buildPlanAcpSpawn('antigravity', { GEMINI_HOME: geminiHome })
    expect(agySpawn.argv).toContain(`--gemini-dir=${geminiHome}`)
    expect(existsSync(join(appDataDir, 'antigravity-oauth-token'))).toBe(true)
    const importedToken = JSON.parse(readFileSync(join(appDataDir, 'antigravity-oauth-token'), 'utf8')) as {
      token?: { refresh_token?: string }
    }
    expect(importedToken.token?.refresh_token).toBe('rt_123')
    expect(readAntigravitySignedInEmail({ GEMINI_HOME: geminiHome })).toBeUndefined()

    const codexEntry = PLAN_CATALOG.find(entry => entry.id === 'codex')!
    const claudeEntry = PLAN_CATALOG.find(entry => entry.id === 'claude')!
    const geminiEntry = PLAN_CATALOG.find(entry => entry.id === 'antigravity')!
    const grokEntry = PLAN_CATALOG.find(entry => entry.id === 'grok')!
    expect(codexEntry.defaultModels.some(m => m.id === 'gpt-6.3-astra')).toBe(true)
    expect(claudeEntry.defaultModels.some(m => m.id === 'claude-opus-5-5')).toBe(true)
    expect(geminiEntry.defaultModels.some(m => m.id === 'gemini-4-neon')).toBe(true)
    expect(grokEntry.defaultModels.some(m => m.id === 'grok-4.7')).toBe(true)

    const notice = parseCliAuthNotice(
      JSON.stringify({
        type: 'verification_url',
        data: { verification_url: 'https://auth.example.com/device', user_code: 'ABCD-1234' },
      }),
    )
    expect(notice).toEqual({ url: 'https://auth.example.com/device', code: 'ABCD-1234' })

    const shimDir = makeTempDir('ai-plan-broken-shim-')
    const brokenClaudeCmd = join(shimDir, 'claude.cmd')
    writeFileSync(
      brokenClaudeCmd,
      '@ECHO off\r\n"%~dp0\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe" %*\r\n',
      'utf8',
    )
    const ideAgyCmd = join(shimDir, 'antigravity.cmd')
    writeFileSync(
      ideAgyCmd,
      '@echo off\r\nset ELECTRON_RUN_AS_NODE=1\r\n"%~dp0..\\Antigravity.exe" "%~dp0..\\resources\\app\\out\\cli.js" %*\r\n',
      'utf8',
    )
    expect(validatePlanBinarySync('claude', brokenClaudeCmd)).toBe(false)
    expect(validatePlanBinarySync('antigravity', ideAgyCmd)).toBe(false)

    const winTarget = cliSpawnTarget('C:\\Program Files\\Claude\\claude.cmd', ['auth', 'login'], 'win32')
    expect(winTarget.windowsVerbatimArguments).toBe(true)
    expect(winTarget.args[0]).toBe('/d')
  })

  it('prunes broken system .cmd shims persisted in state.json so Download becomes available', async () => {
    const runtimeDir = makeTempDir('ai-plan-oc-prune-')
    const plansDir = makeTempDir('ai-plan-prune-')
    mkdirSync(plansDir, { recursive: true })
    const brokenCmd = join(plansDir, 'claude.cmd')
    writeFileSync(
      brokenCmd,
      '@ECHO off\r\n"%~dp0\\node_modules\\@anthropic-ai\\claude-code\\bin\\claude.exe" %*\r\n',
      'utf8',
    )
    writeFileSync(
      join(plansDir, 'state.json'),
      JSON.stringify({
        claude: { binaryPath: brokenCmd, runtimeSource: 'system', connected: false, models: [] },
      }),
      'utf8',
    )

    const fixture = await configurationFixture()
    await fixture.ctx.plugin(LlmRuntime)
    await fixture.ctx.plugin(SettingsController, {
      aiPlan: { plansDir, disableSystemDetection: false, opencode: { runtimeDir } },
    })

    const claude = fixture.ctx.aiPlanController.getState().plans.find(p => p.id === 'claude')!
    expect(claude.runtimeSource).toBeUndefined()
  })
})
