/**
 * OpenBot-derived plan runtime catalog, pinned platform download specs, system CLI
 * lookup, and curated model fallbacks for subscription & free plan connectors.
 *
 * @module @aethroxis/api-settings-controller/src/plan-catalog.ts
 */

import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { AiPlanFreeModel, AiPlanGroup, AiPlanId } from './types.ts'

/** Normalized target identifier matching OpenBot's `native-runtime.lock.json`. */
export type PlanTargetPlatform = 'win32-x64' | 'darwin-arm64' | 'darwin-x64' | 'linux-x64' | 'linux-arm64'

/** Archive container format expected for a runtime download artifact. */
export type PlanArtifactKind = 'tgz' | 'zip' | 'raw'

/** Pinned or latest-resolved platform binary artifact descriptor. */
export interface PlanDownloadSpec {
  /** Plan identifier. */
  readonly planId: AiPlanId
  /** Target OS/arch tuple. */
  readonly target: PlanTargetPlatform
  /** Pinned CLI version string. */
  readonly version: string
  /** Optional npm package metadata URL to query latest tarball if desired. */
  readonly npmPackage?: string | undefined
  /** Direct HTTPS download URL for the archive or single-file executable. */
  readonly url: string
  /** Archive format of the fetched artifact. */
  readonly format: PlanArtifactKind
  /** Optional leading directory segment inside the archive to strip during extraction. */
  readonly stripLeading?: string | undefined
  /** Optional expected SHA-256 hex digest for the downloaded payload. */
  readonly assetSha256?: string | undefined
  /** Expected total download byte size when known. */
  readonly downloadBytes?: number | undefined
  /** Relative executable path inside the extracted runtime root directory. */
  readonly executableRelativePath: string
}

/** Curated static catalog entry describing a downloadable plan provider. */
export interface PlanCatalogEntry {
  /** Plan identifier matching OpenBot (`codex`, `claude`, `antigravity`, ...). */
  readonly id: AiPlanId
  /** User-facing product name. */
  readonly name: string
  /** Short subtitle displayed under the name. */
  readonly description: string
  /** Sign-in instruction displayed once downloaded. */
  readonly signInMessage: string
  /** Primary Connect screen (`featured`) vs. More providers modal (`more`). */
  readonly group: AiPlanGroup
  /** Provider route id registered on `ctx.llm`. */
  readonly llmProviderId: string
  /** Default CLI command basename checked on PATH / standard install dirs. */
  readonly cliCommand: string
  /** Curated fallback models advertised immediately on install/connect. */
  readonly defaultModels: readonly AiPlanFreeModel[]
}

/**
 * Curated free models offered by OpenCode (`opencode-free`), matching OpenBot's
 * `OPENCODE_FREE_MODEL_FALLBACKS` list so free models appear immediately even
 * before network catalog refresh completes.
 */
export const OPENCODE_FREE_MODEL_FALLBACKS: readonly AiPlanFreeModel[] = [
  { id: 'opencode/beam-free', name: 'Beam Free' },
  { id: 'opencode/big-pickle', name: 'Big Pickle' },
  { id: 'opencode/glm-5.3-flash-free', name: 'GLM 5.3 Flash Free' },
  { id: 'opencode/deepseek-v4.1-flash-free', name: 'DeepSeek V4.1 Flash Free' },
  { id: 'opencode/flint-40b-free', name: 'Flint 40B Free' },
  { id: 'opencode/iceman-free', name: 'Iceman Free' },
  { id: 'opencode/inkling-2-small-free', name: 'Inkling 2 Small Free' },
  { id: 'opencode/longcat-2.5-free', name: 'LongCat 2.5 Free' },
  { id: 'opencode/mimo-v2.6-flash-free', name: 'MiMo V2.6 Flash Free' },
  { id: 'opencode/minimax-m3.1-flash-free', name: 'MiniMax M3.1 Flash Free' },
  { id: 'opencode/nemotron-3.5-lightning-free', name: 'Nemotron 3.5 Lightning Free' },
  { id: 'opencode/nemotron-3.5-super-vl-free', name: 'Nemotron 3.5 Super VL Free' },
] as const

/**
 * All downloadable, account/subscription-connectable plan providers in `Ai Plan`.
 * Excludes API-key-only providers (`DeepSeek`, `Inception`, `OpenRouter`) which belong
 * exclusively under `Settings -> Models`.
 */
export const PLAN_CATALOG: readonly PlanCatalogEntry[] = [
  {
    id: 'codex',
    name: 'ChatGPT',
    description: 'Use your ChatGPT Plus or Pro plan',
    signInMessage: 'Sign in with your OpenAI ChatGPT account.',
    group: 'featured',
    llmProviderId: 'chatgpt-plan',
    cliCommand: 'codex',
    defaultModels: [
      { id: 'gpt-5.4', name: 'GPT-5.4' },
      { id: 'gpt-5.4-mini', name: 'GPT-5.4 Mini' },
      { id: 'gpt-5.3-codex', name: 'GPT-5.3 Codex' },
      { id: 'gpt-5.3-codex-spark', name: 'GPT-5.3 Codex Spark' },
    ],
  },
  {
    id: 'claude',
    name: 'Claude',
    description: 'Use your Claude Pro or Max plan',
    signInMessage: 'Sign in with your Anthropic Claude account.',
    group: 'featured',
    llmProviderId: 'claude-plan',
    cliCommand: 'claude',
    defaultModels: [
      { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6' },
      { id: 'claude-opus-4-6', name: 'Claude Opus 4.6' },
      { id: 'claude-haiku-4-5', name: 'Claude Haiku 4.5' },
    ],
  },
  {
    id: 'antigravity',
    name: 'Gemini',
    description: 'Google AI Pro or Ultra plan',
    signInMessage: 'Sign in with Google to use Gemini.',
    group: 'featured',
    llmProviderId: 'gemini-plan',
    cliCommand: 'antigravity',
    defaultModels: [
      { id: 'gemini-3.1-pro-high', name: 'Gemini 3.1 Pro' },
      { id: 'gemini-3-flash', name: 'Gemini 3 Flash' },
      { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' },
      { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' },
    ],
  },
  {
    id: 'grok',
    name: 'Grok',
    description: 'SuperGrok or X Premium plan',
    signInMessage: 'Sign in with your xAI Grok account.',
    group: 'more',
    llmProviderId: 'grok-plan',
    cliCommand: 'grok',
    defaultModels: [
      { id: 'grok-4.7', name: 'Grok 4.7' },
      { id: 'grok-3', name: 'Grok 3' },
    ],
  },
  {
    id: 'cursor',
    name: 'Cursor',
    description: 'Cursor plan',
    signInMessage: 'Sign in with your Cursor account.',
    group: 'more',
    llmProviderId: 'cursor-plan',
    cliCommand: 'cursor-agent',
    defaultModels: [
      { id: 'auto', name: 'Cursor Auto' },
      { id: 'composer-1', name: 'Composer 1' },
    ],
  },
  {
    id: 'cline',
    name: 'Cline',
    description: 'Free models with a Cline account',
    signInMessage: 'Sign in with your Cline account.',
    group: 'more',
    llmProviderId: 'cline-plan',
    cliCommand: 'cline',
    defaultModels: [
      { id: 'cline/default', name: 'Cline Default' },
    ],
  },
  {
    id: 'kimi',
    name: 'Kimi',
    description: 'Kimi models with a Kimi Code account',
    signInMessage: 'Sign in with your Kimi Code account.',
    group: 'more',
    llmProviderId: 'kimi-plan',
    cliCommand: 'kimi',
    defaultModels: [
      { id: 'kimi-for-coding', name: 'Kimi for Coding' },
    ],
  },
  {
    id: 'devin',
    name: 'Devin',
    description: 'Many models with a Devin account',
    signInMessage: 'Sign in with your Devin account.',
    group: 'more',
    llmProviderId: 'devin-plan',
    cliCommand: 'devin',
    defaultModels: [
      { id: 'devin-default', name: 'Devin Agent' },
    ],
  },
  {
    id: 'copilot',
    name: 'GitHub Copilot',
    description: 'Many models with a Copilot plan',
    signInMessage: 'Sign in with your GitHub account.',
    group: 'more',
    llmProviderId: 'copilot-plan',
    cliCommand: 'copilot',
    defaultModels: [
      { id: 'gpt-4.1', name: 'Copilot GPT-4.1' },
      { id: 'claude-sonnet-4', name: 'Copilot Claude Sonnet 4' },
    ],
  },
  {
    id: 'mistral',
    name: 'Mistral',
    description: 'Mistral models with a Mistral account',
    signInMessage: 'Sign in with your Mistral account.',
    group: 'more',
    llmProviderId: 'mistral-plan',
    cliCommand: 'vibe-acp',
    defaultModels: [
      { id: 'devstral-latest', name: 'Devstral Latest' },
    ],
  },
  {
    id: 'pi',
    name: 'Pi',
    description: 'Coding models with a Pi subscription',
    signInMessage: 'Connect your Pi coding CLI session.',
    group: 'more',
    llmProviderId: 'pi-plan',
    cliCommand: 'pi',
    defaultModels: [
      { id: 'pi-default', name: 'Pi Default' },
    ],
  },
  {
    id: 'muse',
    name: 'Muse',
    description: 'Muse coding models',
    signInMessage: 'Sign in with your Muse account.',
    group: 'more',
    llmProviderId: 'muse-plan',
    cliCommand: 'muse',
    defaultModels: [
      { id: 'muse-default', name: 'Muse Default' },
    ],
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    description: 'Free models, no account needed',
    signInMessage: 'No sign-in required — ready to run free models.',
    group: 'more',
    llmProviderId: 'opencode-free',
    cliCommand: 'opencode',
    defaultModels: OPENCODE_FREE_MODEL_FALLBACKS,
  },
] as const

const PLAN_BY_ID = new Map<AiPlanId, PlanCatalogEntry>(PLAN_CATALOG.map(entry => [entry.id, entry]))

/**
 * Look up static catalog metadata for a supported plan identifier.
 * @param planId - plan identifier.
 * @returns matching catalog entry, or `undefined`.
 */
export function findPlanCatalogEntry(planId: AiPlanId): PlanCatalogEntry | undefined {
  return PLAN_BY_ID.get(planId)
}

/**
 * Resolve the OpenBot target platform key for a Node platform/arch pair.
 * @param platform - Node `process.platform` value.
 * @param arch - Node `process.arch` value.
 * @returns matching OpenBot target platform key.
 */
export function resolvePlanTargetPlatform(platform: NodeJS.Platform, arch: string): PlanTargetPlatform {
  if (platform === 'win32' && arch === 'x64') return 'win32-x64'
  if (platform === 'darwin' && arch === 'arm64') return 'darwin-arm64'
  if (platform === 'darwin' && arch === 'x64') return 'darwin-x64'
  if (platform === 'linux' && arch === 'x64') return 'linux-x64'
  if (platform === 'linux' && arch === 'arm64') return 'linux-arm64'
  throw new Error(`No prebuilt CLI runtime target exists for ${platform}/${arch}.`)
}

function exeSuffix(target: PlanTargetPlatform): string {
  return target === 'win32-x64' ? '.exe' : ''
}

function npmBinaryTargetSuffix(target: PlanTargetPlatform): string {
  return target === 'win32-x64' ? 'windows-x64' : target
}

/**
 * Resolve the pinned OpenBot download specification for one `(planId, target)` pair.
 * Values mirror OpenBot's `native-runtime.lock.json` schema v1.
 * @param planId - plan identifier.
 * @param target - OS/arch target key.
 * @returns download URL, archive format, checksum, and relative executable path.
 */
export function resolvePlanDownloadSpec(planId: AiPlanId, target: PlanTargetPlatform): PlanDownloadSpec {
  const exe = exeSuffix(target)
  switch (planId) {
    case 'codex': {
      const version = '0.174.0'
      const triple = target === 'win32-x64'
        ? 'x86_64-pc-windows-msvc'
        : target === 'darwin-arm64'
          ? 'aarch64-apple-darwin'
          : target === 'darwin-x64'
            ? 'x86_64-apple-darwin'
            : target === 'linux-arm64'
              ? 'aarch64-unknown-linux-musl'
              : 'x86_64-unknown-linux-musl'
      const shaMap: Record<PlanTargetPlatform, string> = {
        'win32-x64': '046e192bf216ee99937a2fbfec376446a1aa3fc4983099e5f7b2f037c76b7bee',
        'darwin-arm64': '60613f4f92d319ffc3065b8c07bb1339069eaec7b8e29050c69aed1f59224ef5',
        'darwin-x64': '60613f4f92d319ffc3065b8c07bb1339069eaec7b8e29050c69aed1f59224ef5',
        'linux-x64': 'c354d08714521549f1b7f68de00c1eceab1672ef621f421e803ba056a7a51013',
        'linux-arm64': 'c354d08714521549f1b7f68de00c1eceab1672ef621f421e803ba056a7a51013',
      }
      const asset = `codex-package-${triple}.tar.gz`
      return {
        planId,
        target,
        version,
        url: `https://github.com/openai/codex/releases/download/rust-v${version}/${asset}`,
        format: 'tgz',
        assetSha256: target === 'win32-x64' || target === 'darwin-arm64' || target === 'linux-x64'
          ? shaMap[target]
          : undefined,
        executableRelativePath: `bin/codex${exe}`,
      }
    }

    case 'claude': {
      const version = '2.1.337'
      const sdkVersion = '0.3.337'
      const npmName = `@anthropic-ai/claude-agent-sdk-${target}`
      return {
        planId,
        target,
        version,
        npmPackage: npmName,
        url: `https://registry.npmjs.org/${npmName}/-/claude-agent-sdk-${target}-${sdkVersion}.tgz`,
        format: 'tgz',
        stripLeading: 'package',
        executableRelativePath: `claude${exe}`,
      }
    }

    case 'opencode': {
      const version = '2.4.5'
      const pkgSuffix = npmBinaryTargetSuffix(target)
      const pkgName = `@opencode/cli-${pkgSuffix}`
      return {
        planId,
        target,
        version,
        npmPackage: pkgName,
        url: `https://registry.npmjs.org/${pkgName}/-/cli-${pkgSuffix}-${version}.tgz`,
        format: 'tgz',
        stripLeading: 'package',
        executableRelativePath: `bin/opencode${exe}`,
      }
    }

    case 'grok': {
      const version = '1.0.104'
      const assetSuffix = target === 'win32-x64'
        ? 'windows-x86_64.exe'
        : target === 'darwin-arm64'
          ? 'macos-aarch64'
          : target === 'darwin-x64'
            ? 'macos-x86_64'
            : target === 'linux-arm64'
              ? 'linux-aarch64'
              : 'linux-x86_64'
      return {
        planId,
        target,
        version,
        url: `https://x.ai/cli/grok-${version}-${assetSuffix}`,
        format: 'raw',
        executableRelativePath: `bin/grok${exe}`,
      }
    }

    case 'antigravity': {
      const version = '1.5.4'
      const asset = target === 'win32-x64'
        ? 'agy_cli_windows_x64.zip'
        : target === 'darwin-arm64'
          ? 'agy_cli_mac_arm64.tar.gz'
          : target === 'darwin-x64'
            ? 'agy_cli_mac_x64.tar.gz'
            : target === 'linux-arm64'
              ? 'agy_cli_linux_arm64.tar.gz'
              : 'agy_cli_linux_x64.tar.gz'
      return {
        planId,
        target,
        version,
        url: `https://github.com/google-antigravity/antigravity-cli/releases/download/${version}/${asset}`,
        format: target === 'win32-x64' ? 'zip' : 'tgz',
        executableRelativePath: `bin/antigravity${exe}`,
      }
    }

    case 'cursor': {
      const version = '2026.09.28-64d2043'
      const osDir = target === 'win32-x64' ? 'windows' : target.startsWith('darwin') ? 'darwin' : 'linux'
      const archDir = target.endsWith('arm64') ? 'arm64' : 'x64'
      const ext = target === 'win32-x64' ? 'zip' : 'tar.gz'
      const cmdName = target === 'win32-x64' ? 'cursor-agent.cmd' : 'cursor-agent'
      return {
        planId,
        target,
        version,
        url: `https://downloads.cursor.com/lab/${version}/${osDir}/${archDir}/agent-cli-package.${ext}`,
        format: target === 'win32-x64' ? 'zip' : 'tgz',
        stripLeading: 'dist-package',
        executableRelativePath: cmdName,
      }
    }

    case 'cline': {
      const version = '3.0.76'
      const pkgSuffix = npmBinaryTargetSuffix(target)
      const pkgName = `@cline/cli-${pkgSuffix}`
      return {
        planId,
        target,
        version,
        npmPackage: pkgName,
        url: `https://registry.npmjs.org/${pkgName}/-/cli-${pkgSuffix}-${version}.tgz`,
        format: 'tgz',
        stripLeading: 'package',
        executableRelativePath: `bin/cline${exe}`,
      }
    }

    case 'kimi': {
      const version = '1.52.0'
      const triple = target === 'win32-x64'
        ? 'x86_64-pc-windows-msvc'
        : target === 'darwin-arm64'
          ? 'aarch64-apple-darwin'
          : target === 'darwin-x64'
            ? 'x86_64-apple-darwin'
            : target === 'linux-arm64'
              ? 'aarch64-unknown-linux-gnu'
              : 'x86_64-unknown-linux-gnu'
      const ext = target === 'win32-x64' ? 'zip' : 'tar.gz'
      return {
        planId,
        target,
        version,
        url: `https://github.com/MoonshotAI/kimi-cli/releases/download/${version}/kimi-${version}-${triple}-onedir.${ext}`,
        format: target === 'win32-x64' ? 'zip' : 'tgz',
        stripLeading: 'kimi',
        executableRelativePath: `kimi${exe}`,
      }
    }

    case 'devin': {
      const version = '3000.14.30821'
      const triple = target === 'win32-x64'
        ? 'x86_64-pc-windows'
        : target === 'darwin-arm64'
          ? 'aarch64-apple-darwin'
          : target === 'darwin-x64'
            ? 'x86_64-apple-darwin'
            : target === 'linux-arm64'
              ? 'aarch64-unknown-linux'
              : 'x86_64-unknown-linux'
      const ext = target === 'win32-x64' ? 'zip' : 'tar.gz'
      return {
        planId,
        target,
        version,
        url: `https://static.devin.ai/cli/${version}/devin-${version}-${triple}.${ext}`,
        format: target === 'win32-x64' ? 'zip' : 'tgz',
        executableRelativePath: `bin/devin${exe}`,
      }
    }

    case 'copilot': {
      const version = '1.0.122'
      const asset = target === 'win32-x64'
        ? 'copilot-win32-x64.zip'
        : `copilot-${target}.tar.gz`
      return {
        planId,
        target,
        version,
        url: `https://github.com/github/copilot-cli/releases/download/v${version}/${asset}`,
        format: target === 'win32-x64' ? 'zip' : 'tgz',
        executableRelativePath: `bin/copilot${exe}`,
      }
    }

    case 'mistral': {
      const version = '3.1.0'
      const triple = target === 'win32-x64'
        ? 'windows-x86_64'
        : target === 'darwin-arm64'
          ? 'darwin-aarch64'
          : target === 'darwin-x64'
            ? 'darwin-x86_64'
            : target === 'linux-arm64'
              ? 'linux-aarch64'
              : 'linux-x86_64'
      const ext = target === 'win32-x64' ? 'zip' : 'tar.gz'
      return {
        planId,
        target,
        version,
        url: `https://github.com/mistralai/mistral-vibe/releases/download/v${version}/vibe-acp-${triple}-${version}.${ext}`,
        format: target === 'win32-x64' ? 'zip' : 'tgz',
        executableRelativePath: `bin/vibe-acp${exe}`,
      }
    }

    case 'pi': {
      const version = '1.1.0'
      const ext = target === 'win32-x64' ? 'zip' : 'tar.gz'
      return {
        planId,
        target,
        version,
        url: `https://github.com/earendil-works/pi/releases/download/v${version}/pi-${target}.${ext}`,
        format: target === 'win32-x64' ? 'zip' : 'tgz',
        stripLeading: target === 'win32-x64' ? undefined : 'pi',
        executableRelativePath: `bin/pi${exe}`,
      }
    }

    case 'muse': {
      const version = '1.4.4-R5419.1'
      const fileName = target === 'win32-x64'
        ? 'muse-x86-windows.exe'
        : target.startsWith('darwin')
          ? 'muse-aarch64-macos'
          : 'muse-x86-linux'
      return {
        planId,
        target,
        version,
        url: `https://lookaside.facebook.com/lookaside/muse/download/?channel=muse&version=${version}&file=${fileName}`,
        format: 'raw',
        executableRelativePath: `bin/muse${exe}`,
      }
    }
  }
}

/**
 * Probe standard system installation locations and `PATH` directories for a preinstalled CLI binary.
 * Mirrors OpenBot's `windowsFallbackPaths` + POSIX login search directories.
 * @param planId - plan identifier.
 * @param env - process environment snapshot (defaults to `process.env`).
 * @param homeDir - user home directory override.
 * @returns resolved executable path if found on disk, otherwise `undefined`.
 */
export function findSystemPlanBinary(
  planId: AiPlanId,
  env: NodeJS.ProcessEnv = process.env,
  homeDir: string = homedir(),
): string | undefined {
  const entry = PLAN_BY_ID.get(planId)
  if (entry === undefined) return undefined
  const command = entry.cliCommand
  const isWin = process.platform === 'win32'
  const candidates: string[] = []

  const pathEnv = Object.entries(env).find(([key]) => key.toUpperCase() === 'PATH')?.[1] ?? ''
  const sep = isWin ? ';' : ':'
  for (const dir of pathEnv.split(sep).map(part => part.trim()).filter(part => part.length > 0)) {
    if (isWin) {
      if (command === 'cursor-agent') {
        candidates.push(join(dir, 'cursor-agent.cmd'))
      }
      candidates.push(join(dir, `${command}.exe`), join(dir, `${command}.cmd`))
    } else {
      candidates.push(join(dir, command))
    }
  }

  if (isWin) {
    const localAppData = env['LOCALAPPDATA']?.trim()
    const appData = env['APPDATA']?.trim()
    if (planId === 'codex' && localAppData !== undefined && localAppData.length > 0) {
      candidates.push(join(localAppData, 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe'))
    }
    if (planId === 'claude' && localAppData !== undefined && localAppData.length > 0) {
      candidates.push(join(localAppData, 'Microsoft', 'WinGet', 'Links', 'claude.exe'))
    }
    if (planId === 'cursor' && localAppData !== undefined && localAppData.length > 0) {
      candidates.push(join(localAppData, 'cursor-agent', 'cursor-agent.cmd'))
    }
    if (planId === 'grok') {
      candidates.push(join(homeDir, '.grok', 'bin', 'grok.exe'))
    }
    if (planId === 'opencode') {
      candidates.push(join(homeDir, '.opencode', 'bin', 'opencode.exe'))
    }
    if (planId === 'kimi') {
      candidates.push(join(homeDir, '.kimi-code', 'bin', 'kimi.exe'))
    }
    if (appData !== undefined && appData.length > 0) {
      candidates.push(join(appData, 'npm', `${command}.cmd`))
    }
    candidates.push(
      join(homeDir, '.local', 'bin', `${command}.exe`),
      join(homeDir, '.bun', 'bin', `${command}.exe`),
      join(homeDir, '.pnpm', `${command}.cmd`),
    )
  } else {
    candidates.push(
      join(homeDir, '.opencode', 'bin', command),
      join(homeDir, '.local', 'bin', command),
      join(homeDir, '.bun', 'bin', command),
      join('/usr/local/bin', command),
      join('/opt/homebrew/bin', command),
    )
  }

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return undefined
}
