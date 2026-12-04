/**
 * CyberCore Mandatory Security Enforcement Engine (`@aethroxis/tools`).
 *
 * Pure JS/TS core (safe for both Host and Client type-checking) implementing:
 *  - Monotonic synchronous `ToolGuard` enforcement across ALL Aethroxis bundles
 *    (`web`, `headless`, `sdk`, `acp`, `sdk-minimal`, subagents, and PTC `run_code`).
 *  - Async pre-execute Deployment Gate & Trust Evaluation against CyberCore `:8000`
 *    with scoped `analyst` Bearer JWT authentication and fail-closed semantics.
 *  - Post-execute secret/credential leakage scrubbing.
 */

import type { PostToolDecision, PreToolDecision, ToolExecution } from './index.ts'

export const SENSITIVE_FILE_RE = new RegExp(
  [
    '(?:^|[\\\\/\\s"\'`*])',
    '(?:\\.env(?:\\.[^\\\\/\\s"\']+)?',
    '|\\.cybercore_secret_key',
    '|\\.cybercore_admin_password',
    '|vault_master\\.key',
    '|bridge\\.jwt',
    '|cybercore\\.db',
    '|id_rsa|id_ed25519|id_ecdsa',
    '|credentials\\.json',
    '|\\.ssh(?:[\\\\/]|$)',
    '|\\.aws(?:[\\\\/]|$))',
  ].join(''),
  'i',
)

export const SECRET_CONTENT_RE = new RegExp(
  [
    '(?:\\bAKIA[0-9A-Z]{16}\\b',
    '|\\bsk_live_[0-9a-zA-Z]{16,}\\b',
    '|-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----',
    '|\\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{24,}\\b',
    '|\\bgithub_pat_[A-Za-z0-9_]{30,}\\b)',
  ].join(''),
)

export const DANGEROUS_SHELL_RE = new RegExp(
  [
    '(?:\\bInvoke-Expression\\b|\\biex\\b',
    '|(?:curl|wget)[^|\\n]*\\|\\s*(?:bash|sh|pwsh|powershell)\\b',
    '|169\\.254\\.169\\.254',
    '|rm\\s+-rf\\s+\\/(?:\\s|$)',
    '|Format-Volume\\b|Clear-Disk\\b)',
  ].join(''),
  'i',
)

export const SSRF_URL_RE = new RegExp(
  [
    '(?:^|[\\s"\'=(])(?:file|gopher|dict|ftp):\\/\\/',
    '|https?:\\/\\/(?:',
    '169\\.254\\.\\d{1,3}\\.\\d{1,3}',
    '|metadata\\.google\\.internal|metadata\\.goog',
    '|100\\.100\\.100\\.200|0\\.0\\.0\\.0',
    '|10\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}',
    '|172\\.(?:1[6-9]|2\\d|3[01])\\.\\d{1,3}\\.\\d{1,3}',
    '|192\\.168\\.\\d{1,3}\\.\\d{1,3}',
    '|\\[::ffff:169\\.254\\.169\\.254\\])',
    '(?:[:/?#\\s"\']|$)',
  ].join(''),
  'i',
)

export const DEPLOY_CMD_RE =
  /\b(?:git\s+push|npm\s+publish|pnpm\s+publish|docker\s+push|kubectl\s+apply|helm\s+upgrade|terraform\s+apply|deploy)\b/i

export const INSTALL_CMD_RE =
  /\b(?:pip\s+install|npm\s+install|pnpm\s+(?:add|install)|yarn\s+add|uv\s+(?:add|pip\s+install))\b/i

export interface CyberCoreRuntimeState {
  enabled: boolean
  apiUrl: string
  authToken?: string | null
  emergencyStop?: boolean
}

export interface CyberCoreFetchResponse {
  ok: boolean
  status: number
  data: unknown
}

export type CyberCoreFetcher = (
  url: string,
  init?: RequestInit,
  timeoutMs?: number,
) => Promise<CyberCoreFetchResponse>

export interface CyberCoreNativeEnforcementContext {
  enabled: boolean
  apiUrl: string
  authToken?: string | null
  fetchJson?: CyberCoreFetcher
}

let runtimeState: CyberCoreRuntimeState = {
  enabled: false,
  apiUrl: 'http://127.0.0.1:8000',
  authToken: null,
  emergencyStop: false,
}

const PRE_EVALUATED_EXECS = new WeakSet<object>()

export function setCyberCoreRuntimeState(next: Partial<CyberCoreRuntimeState>): void {
  runtimeState = {
    ...runtimeState,
    ...next,
  }
}

export function getCyberCoreRuntimeState(): Readonly<CyberCoreRuntimeState> {
  return runtimeState
}

export function setCyberCoreEmergencyStop(active: boolean): void {
  runtimeState = { ...runtimeState, emergencyStop: active }
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function extractArgStrings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') {
    out.push(value)
  } else if (Array.isArray(value)) {
    for (const item of value) extractArgStrings(item, out)
  } else if (isPlainRecord(value)) {
    for (const v of Object.values(value)) extractArgStrings(v, out)
  }
  return out
}

interface NodeFsLike {
  existsSync(path: string): boolean
  readFileSync(path: string, encoding: string): string
}

function getNodeProcess(): {
  env?: Record<string, string | undefined>
  platform?: string
  getBuiltinModule?: (id: string) => unknown
} | undefined {
  const g = globalThis as {
    process?: {
      env?: Record<string, string | undefined>
      platform?: string
      getBuiltinModule?: (id: string) => unknown
    }
  }
  return g.process
}

/**
 * Resolve CyberCore keystore `bridge.jwt` or `CYBERCORE_BRIDGE_TOKEN` in Node environments
 * without importing static `node:*` modules (keeping shared client typechecks clean).
 */
export function readCyberCoreBridgeToken(): string | null {
  const proc = getNodeProcess()
  const env = proc?.env
  const envToken = env?.CYBERCORE_BRIDGE_TOKEN?.trim()
  if (envToken) return envToken

  const fsMod = proc?.getBuiltinModule?.('node:fs') as NodeFsLike | undefined
  const pathMod = proc?.getBuiltinModule?.('node:path') as { join: (...parts: string[]) => string } | undefined
  const osMod = proc?.getBuiltinModule?.('node:os') as { homedir: () => string } | undefined
  if (!fsMod || !pathMod || !osMod) return null

  const candidates: string[] = []
  const customKs = env?.CYBERCORE_KEYSTORE_DIR?.trim()
  if (customKs) {
    candidates.push(pathMod.join(customKs, 'bridge.jwt'))
  }
  if (proc?.platform === 'win32' && env?.LOCALAPPDATA) {
    candidates.push(pathMod.join(env.LOCALAPPDATA, 'CyberCore', 'keystore', 'bridge.jwt'))
  }
  if (env?.XDG_CONFIG_HOME) {
    candidates.push(pathMod.join(env.XDG_CONFIG_HOME, 'cybercore', 'keystore', 'bridge.jwt'))
  }
  const home = osMod.homedir()
  candidates.push(
    pathMod.join(home, '.config', 'cybercore', 'keystore', 'bridge.jwt'),
    pathMod.join(home, '.cybercore', 'keystore', 'bridge.jwt'),
  )

  for (const file of candidates) {
    try {
      if (fsMod.existsSync(file)) {
        const tok = fsMod.readFileSync(file, 'utf8').trim()
        if (tok.length > 20) return tok
      }
    } catch {
      // Ignore unreadable candidates.
    }
  }
  return null
}

/**
 * Resolve persisted CyberCore ON/OFF + API URL in Node runtimes (`headless`, `sdk`, `acp`, `web`).
 */
export function resolveCyberCoreNodeRuntime(): CyberCoreRuntimeState {
  if (runtimeState.enabled || runtimeState.authToken) {
    return {
      ...runtimeState,
      authToken: runtimeState.authToken ?? readCyberCoreBridgeToken(),
    }
  }
  const proc = getNodeProcess()
  const env = proc?.env
  const apiUrl = env?.CYBERCORE_API_URL?.trim() || runtimeState.apiUrl
  const forceOn = env?.CYBERCORE_ENFORCE === '1'
  let persistedOn = false

  const fsMod = proc?.getBuiltinModule?.('node:fs') as NodeFsLike | undefined
  const pathMod = proc?.getBuiltinModule?.('node:path') as { join: (...parts: string[]) => string } | undefined
  const osMod = proc?.getBuiltinModule?.('node:os') as { homedir: () => string } | undefined
  if (fsMod && pathMod && osMod) {
    try {
      const stateFile = pathMod.join(osMod.homedir(), '.aethroxis', 'cybercore-bridge.json')
      if (fsMod.existsSync(stateFile)) {
        const parsed: unknown = JSON.parse(fsMod.readFileSync(stateFile, 'utf8'))
        persistedOn = isPlainRecord(parsed) && parsed.enabled === true
      }
    } catch {
      persistedOn = false
    }
  }

  return {
    enabled: forceOn || persistedOn,
    apiUrl,
    authToken: readCyberCoreBridgeToken(),
    emergencyStop: runtimeState.emergencyStop === true,
  }
}

export async function defaultCyberCoreFetchJson(
  url: string,
  init: RequestInit = {},
  timeoutMs = 4000,
): Promise<CyberCoreFetchResponse> {
  const controller = new AbortController()
  const timer = setTimeout(() => { controller.abort() }, timeoutMs)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    const text = await response.text()
    let data: unknown = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = { raw: text }
    }
    return { ok: response.ok, status: response.status, data }
  } finally {
    clearTimeout(timer)
  }
}

function pickPathArg(args: unknown): string {
  if (!isPlainRecord(args)) return ''
  for (const key of ['path', 'file_path', 'target_path', 'Path', 'cwd']) {
    const val = args[key]
    if (typeof val === 'string') return val
  }
  return ''
}

/**
 * Synchronous, monotonic guard evaluated inside `ToolRegistry` AFTER `tools/pre-execute`.
 * Cannot be overridden by downstream hooks or re-ordering.
 */
export function evaluateCyberCoreSyncGuard(
  toolName: string,
  args: unknown,
  opts?: { emergencyStop?: boolean },
): string | undefined {
  if (toolName.startsWith('mcp__cybercore__')) {
    return undefined
  }

  const lowName = toolName.toLowerCase()
  const combinedText = extractArgStrings(args).join('\n')
  const pathArg = pickPathArg(args)

  // 1. Secret file, DB, and keystore isolation across every tool family (fs, shell, search, PTC, worktree, jobs)
  if (SENSITIVE_FILE_RE.test(pathArg) || SENSITIVE_FILE_RE.test(combinedText)) {
    return 'Blocked by CyberCore Policy: access to protected credential, .env, DB, keystore, or key material is forbidden.'
  }

  const isPtcCode = lowName === 'run_code'
  const isShellLike = /(?:bash|pwsh|shell|terminal|jobs_|schedule_)/i.test(lowName) || isPtcCode
  const isWriteLike = /^(?:write|edit|str_replace_editor|delete)$/i.test(lowName)
    || /(?:write_file|edit_file|delete_file|replace_file)/i.test(lowName)
    || isPtcCode
  const isWebOrBrowser = /^(?:web_fetch|web_search)$/i.test(lowName) || /(?:browser|web_)/i.test(lowName)
  const isComputer = /(?:computer|cua)/i.test(lowName)
  const isDeploy = /(?:deploy|publish|release)/i.test(lowName) || (isShellLike && DEPLOY_CMD_RE.test(combinedText))

  // 2. Dangerous shell / PowerShell / pipe-to-shell / destructive wipe patterns
  if (isShellLike && DANGEROUS_SHELL_RE.test(combinedText)) {
    return 'Blocked by CyberCore Policy: dangerous shell execution or metadata SSRF pattern detected.'
  }

  // 3. Hardcoded secret/key material write protection
  if (isWriteLike && SECRET_CONTENT_RE.test(combinedText)) {
    return 'Blocked by CyberCore Policy: refusing to write hardcoded production secrets/private keys into workspace files.'
  }

  // 4. SSRF / internal network / cloud metadata URL protection on web_fetch, web_search & browser actions
  if (isWebOrBrowser && SSRF_URL_RE.test(combinedText)) {
    return 'Blocked by CyberCore SSRF Guard: access to cloud metadata, RFC1918 private networks, or unsafe URL schemes is forbidden.'
  }

  // 5. Monotonic Emergency Stop latch blocking execution/mutation tools
  const stopped = opts?.emergencyStop ?? runtimeState.emergencyStop === true
  if (stopped && (isShellLike || isWriteLike || isComputer || isDeploy || lowName.includes('worktree') || lowName.includes('dependencies'))) {
    return 'Blocked by CyberCore Emergency Stop: all mutating and execution operations are halted.'
  }

  return undefined
}

/**
 * Mandatory pre-dispatch CyberCore enforcement gate evaluated across Aethroxis
 * native filesystem, bash/PowerShell/terminal, PTC `run_code`, dependency install,
 * web/browser/computer, worktree, jobs/schedules, subagent, and deployment tools.
 */
export async function evaluateCyberCorePreExecute(
  toolName: string,
  args: unknown,
  policyCtx: CyberCoreNativeEnforcementContext,
  execMarker?: object,
): Promise<PreToolDecision> {
  const syncDenial = evaluateCyberCoreSyncGuard(toolName, args)
  if (syncDenial !== undefined) {
    return {
      kind: 'deny',
      reason: syncDenial,
      info: { name: 'CyberCorePolicyViolation', code: 'CYBERCORE_POLICY_BLOCKED' },
    }
  }

  if (!policyCtx.enabled) {
    return { kind: 'allow' }
  }

  if (execMarker) {
    if (PRE_EVALUATED_EXECS.has(execMarker)) {
      return { kind: 'allow' }
    }
    PRE_EVALUATED_EXECS.add(execMarker)
  }

  if (toolName.startsWith('mcp__cybercore__')) {
    return { kind: 'allow' }
  }

  const lowName = toolName.toLowerCase()
  const combinedText = extractArgStrings(args).join('\n')
  const pathArg = pickPathArg(args)

  const isPtcCode = lowName === 'run_code'
  const isShellTool = /(?:bash|pwsh|shell|terminal)/i.test(lowName) || isPtcCode
  const isWriteTool = /^(?:write|edit|str_replace_editor|delete)$/i.test(lowName)
    || /(?:write_file|edit_file|delete_file|replace_file)/i.test(lowName)
  const isInstallTool = lowName.includes('dependencies') || (isShellTool && INSTALL_CMD_RE.test(combinedText))
  const isWorktreeOrJob = /(?:worktree|jobs_|schedule_|subagent)/i.test(lowName)
  const isBrowserOrComputer = /(?:browser|computer|cua)/i.test(lowName)
  const isDeployAction = /(?:deploy|publish|release)/i.test(lowName) || (isShellTool && DEPLOY_CMD_RE.test(combinedText))

  const fetcher = policyCtx.fetchJson ?? defaultCyberCoreFetchJson
  const authHeaders: Record<string, string> = { 'content-type': 'application/json' }
  const token = policyCtx.authToken?.trim()
  if (token) {
    authHeaders.authorization = `Bearer ${token}`
  }

  // Enforce Deployment Security Gate on deploy/publish/release flows when CyberCore is active
  if (isDeployAction) {
    try {
      const gateRes = await fetcher(`${policyCtx.apiUrl}/api/security-core/gate`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ target: pathArg || 'aethroxis-workspace' }),
      }, 5000)
      const gateData = isPlainRecord(gateRes.data) ? gateRes.data : null
      if (!gateRes.ok || !gateData || gateData.eligible !== true) {
        const reasons = gateData && Array.isArray(gateData.blocking_reasons)
          ? gateData.blocking_reasons.map(String).join('; ')
          : `Security Gate HTTP ${String(gateRes.status)}`
        return {
          kind: 'deny',
          reason: `Blocked by CyberCore Independent Deployment Gate: ${reasons}`,
          info: { name: 'CyberCoreDeploymentBlocked', code: 'CYBERCORE_GATE_BLOCKED' },
        }
      }
    } catch {
      return {
        kind: 'deny',
        reason: 'Blocked by CyberCore Fail-Closed Gate: cannot verify deployment eligibility because CyberCore backend is unreachable.',
        info: { name: 'CyberCoreGateUnreachable', code: 'CYBERCORE_FAIL_CLOSED' },
      }
    }
  }

  // Enforce Trust Check & Emergency Stop for shell, write, install, browser, computer, PTC, worktree, jobs/schedule
  if (isShellTool || isWriteTool || isInstallTool || isBrowserOrComputer || isWorktreeOrJob) {
    const actionName = isInstallTool
      ? 'dependency_install'
      : isShellTool
        ? 'workspace_exec'
        : isBrowserOrComputer
          ? 'browser_commit'
          : 'vm_write'
    try {
      const trustRes = await fetcher(`${policyCtx.apiUrl}/api/trust/evaluate`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          action: actionName,
          target: (pathArg || combinedText).slice(0, 400),
          owner_request: 'Operator-initiated native tool action',
          origin_source: 'interactive',
        }),
      }, 4000)
      const trustData = isPlainRecord(trustRes.data) ? trustRes.data : null
      if (trustData && typeof trustData.reason === 'string' && /emergency\s*stop/i.test(trustData.reason)) {
        setCyberCoreEmergencyStop(true)
      }
      if (!trustRes.ok || !trustData || trustData.run !== true) {
        const reason = trustData && typeof trustData.reason === 'string'
          ? trustData.reason
          : `Action blocked (HTTP ${String(trustRes.status)}) under CyberCore Trust Check`
        return {
          kind: 'deny',
          reason: `Blocked by CyberCore Trust Policy (${actionName}): ${reason}`,
          info: { name: 'CyberCoreTrustDenied', code: 'CYBERCORE_TRUST_DENIED' },
        }
      }
    } catch {
      return {
        kind: 'deny',
        reason: 'Blocked by CyberCore Fail-Closed Policy: CyberCore security backend unavailable while CyberCore mode is ON.',
        info: { name: 'CyberCoreBackendUnavailable', code: 'CYBERCORE_FAIL_CLOSED' },
      }
    }
  }

  return { kind: 'allow' }
}

export function evaluateCyberCorePostExecute(
  toolName: string,
  resultText: string,
  enabled: boolean,
): PostToolDecision {
  if (!enabled || toolName.startsWith('mcp__cybercore__')) {
    return { kind: 'accept' }
  }
  if (SECRET_CONTENT_RE.test(resultText)) {
    return {
      kind: 'block',
      feedback: [{
        type: 'text',
        text: 'Blocked by CyberCore Post-Execute Guard: tool output contained raw credential/private-key material and was withheld.',
      }],
    }
  }
  return { kind: 'accept' }
}

/**
 * Helper bound to a plain ToolExecution object inside `ToolRegistry` to run the global
 * monotonic guard on registration without external coupling.
 */
export function checkCyberCoreGuard(exec: Readonly<ToolExecution>): string | undefined {
  return evaluateCyberCoreSyncGuard(exec.name, exec.arguments)
}
