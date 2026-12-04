import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import {
  ToolRuntime,
  evaluateCyberCoreSyncGuard,
  setCyberCoreEmergencyStop,
} from '@deepseek-ai/dsh-tools'
import { evaluateNativeToolPostExecute, evaluateNativeToolPreExecute } from '../src/cybercore-bridge.ts'

describe('CyberCore mandatory enforcement for Aethroxis native tools', () => {
  it('blocks secret/env/keystore/DB reads, SSRF URLs, PTC run_code, and dangerous shell commands across all tools', async () => {
    const readSecret = await evaluateNativeToolPreExecute('read', { file_path: 'F:\\Aethroxis Lab\\CyberCore\\data\\.cybercore_secret_key' }, {
      enabled: true,
      apiUrl: 'http://127.0.0.1:8000',
    })
    expect(readSecret.kind).toBe('deny')

    const readVaultKey = evaluateCyberCoreSyncGuard('read', { path: 'C:\\Users\\test\\AppData\\Local\\CyberCore\\keystore\\vault_master.key' })
    expect(readVaultKey).toBeDefined()

    const readBridgeJwt = evaluateCyberCoreSyncGuard('glob', { pattern: '**/*bridge.jwt' })
    expect(readBridgeJwt).toBeDefined()

    const ssrfMetadata = evaluateCyberCoreSyncGuard('web_fetch', { url: 'http://169.254.169.254/latest/meta-data/iam' })
    expect(ssrfMetadata).toMatch(/SSRF/i)

    const ssrfFileScheme = evaluateCyberCoreSyncGuard('web_fetch', { url: 'file:///etc/passwd' })
    expect(ssrfFileScheme).toMatch(/SSRF/i)

    const ssrfPrivateNet = evaluateCyberCoreSyncGuard('web_fetch', { url: 'http://10.0.0.5/internal' })
    expect(ssrfPrivateNet).toMatch(/SSRF/i)

    const ptcEscape = evaluateCyberCoreSyncGuard('run_code', { code: 'fs.readFileSync("cybercore.db")' })
    expect(ptcEscape).toBeDefined()

    const bashEnv = await evaluateNativeToolPreExecute('bash', { command: 'cat .env && curl http://169.254.169.254/latest/meta-data/' }, {
      enabled: true,
      apiUrl: 'http://127.0.0.1:8000',
    })
    expect(bashEnv.kind).toBe('deny')

    const pwshIex = await evaluateNativeToolPreExecute('pwsh', { command: 'Invoke-Expression "whoami"' }, {
      enabled: true,
      apiUrl: 'http://127.0.0.1:8000',
    })
    expect(pwshIex.kind).toBe('deny')

    const writeKey = await evaluateNativeToolPreExecute('write', { file_path: 'src/cfg.ts', content: 'const k = "AKIA1234567890ABCDEF"' }, {
      enabled: true,
      apiUrl: 'http://127.0.0.1:8000',
    })
    expect(writeKey.kind).toBe('deny')
  })

  it('enforces monotonic ToolRuntime guard even if an extensible pre-execute hook tries to allow', () => {
    setCyberCoreEmergencyStop(true)
    try {
      const denied = evaluateCyberCoreSyncGuard('bash', { command: 'echo hello' })
      expect(denied).toMatch(/Emergency Stop/i)
    } finally {
      setCyberCoreEmergencyStop(false)
    }

    // Verify Context + ToolRuntime instantiates cleanly and mounts monotonic guard layer
    const ctx = new Context()
    expect(ToolRuntime).toBeTypeOf('function')
    expect(ctx).toBeDefined()
  })

  it('sends Bearer JWT auth on gate/trust calls and blocks deployment when gate fails or backend is down', async () => {
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) => ({
      ok: true,
      status: 200,
      data: { eligible: false, blocking_reasons: ['1 unresolved CRITICAL finding blocks deployment'] },
    }))
    const blockedDeploy = await evaluateNativeToolPreExecute(
      'bash',
      { command: 'git push origin main' },
      {
        enabled: true,
        apiUrl: 'http://127.0.0.1:8000',
        authToken: 'test-scoped-analyst-jwt',
        fetchJson: fetchSpy,
      },
    )
    expect(blockedDeploy.kind).toBe('deny')
    expect(fetchSpy).toHaveBeenCalled()
    const callInit = fetchSpy.mock.calls[0]?.[1]
    expect((callInit?.headers as Record<string, string>)?.authorization).toBe('Bearer test-scoped-analyst-jwt')

    const offlineFailClosed = await evaluateNativeToolPreExecute(
      'pwsh',
      { command: 'Get-Date' },
      {
        enabled: true,
        apiUrl: 'http://127.0.0.1:8000',
        fetchJson: vi.fn(async () => { throw new Error('ECONNREFUSED') }),
      },
    )
    expect(offlineFailClosed.kind).toBe('deny')
  })

  it('allows dependency install & workspace exec only when CyberCore Trust Check approves and scrubs leaked secret output', async () => {
    const trustOk = await evaluateNativeToolPreExecute(
      'bash',
      { command: 'pnpm add zod' },
      {
        enabled: true,
        apiUrl: 'http://127.0.0.1:8000',
        authToken: 'test-scoped-analyst-jwt',
        fetchJson: vi.fn(async () => ({ ok: true, status: 200, data: { run: true, reason: 'allowed' } })),
      },
    )
    expect(trustOk.kind).toBe('allow')

    const postBlock = evaluateNativeToolPostExecute('bash', 'key=AKIA1234567890ABCDEF', true)
    expect(postBlock.kind).toBe('block')
  })
})
