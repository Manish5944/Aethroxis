/**
 * OpenBot-derived plan runtime catalog, pinned platform download specs, system CLI
 * lookup, and curated model fallbacks for subscription & free plan connectors.
 *
 * @module @aethroxis/api-settings-controller/src/plan-catalog.ts
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import type { AiPlanFreeModel, AiPlanGroup, AiPlanId } from './types.ts'

/** Normalized target identifier matching OpenBot's `native-runtime.lock.json`. */
export type PlanTargetPlatform = 'win32-x64' | 'darwin-arm64' | 'darwin-x64' | 'linux-x64' | 'linux-arm64'

/** Archive container format expected for a runtime download artifact. */
export type PlanArtifactKind = 'tgz' | 'zip' | 'raw'

/** Pinned platform binary artifact descriptor. */
export interface PlanDownloadSpec {
  /** Plan identifier. */
  readonly planId: AiPlanId
  /** Target OS/arch tuple. */
  readonly target: PlanTargetPlatform
  /** Pinned CLI version string. */
  readonly version: string
  /** Direct HTTPS download URL for the archive or single-file executable. */
  readonly url: string
  /** Archive format of the fetched artifact. */
  readonly format: PlanArtifactKind
  /** Optional leading directory segment inside the archive to strip during extraction. */
  readonly stripLeading?: string | undefined
  /** Optional relative directory under the runtime root that receives extracted entries. */
  readonly extractInto?: string | undefined
  /** Expected SHA-256 hex digest for the downloaded payload. */
  readonly assetSha256: string
  /** Expected total download byte size. */
  readonly downloadBytes: number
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
  { id: 'opencode/nemotron-3.5-lightning-free', name: 'Nemotron 3.5 Lightning Free' },
  { id: 'opencode/deepseek-v4.1-flash-free', name: 'DeepSeek V4.1 Flash Free' },
  { id: 'opencode/big-pickle', name: 'Big Pickle' },
  { id: 'opencode/flint-v1.1-free', name: 'Flint v1.1 Free' },
  { id: 'opencode/hy4-flash-free', name: 'HY4 Flash Free' },
  { id: 'opencode/iceman-free', name: 'Iceman Free' },
  { id: 'opencode/mimo-v2.6-flash-free', name: 'MiMo v2.6 Flash Free' },
  { id: 'opencode/muse-ember-1.1-free', name: 'Muse Ember 1.1 Free' },
  { id: 'opencode/nemotron-3.5-super-vl-free', name: 'Nemotron 3.5 Super VL Free' },
  { id: 'opencode/subq-savant-1.4-free', name: 'SubQ Savant 1.4 Free' },
  { id: 'opencode/tidepool-alpha-free', name: 'Tidepool Alpha Free' },
] as const

/**
 * All downloadable, account/subscription-connectable plan providers in `AI Plan`.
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
      { id: 'gpt-6.3-astra', name: 'GPT-6.3 Astra' },
      { id: 'gpt-6-luna', name: 'GPT-6 Luna' },
      { id: 'gpt-5.6-sol', name: 'GPT-5.6 Sol' },
      { id: 'gpt-5.6-terra', name: 'GPT-5.6 Terra' },
      { id: 'gpt-5.6-luna', name: 'GPT-5.6 Luna' },
      { id: 'gpt-5.4', name: 'GPT-5.4' },
      { id: 'gpt-5.4-mini', name: 'GPT-5.4 Mini' },
      { id: 'gpt-5.3-codex', name: 'GPT-5.3 Codex' },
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
      { id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
      { id: 'claude-sonnet-5', name: 'Claude Sonnet 5' },
      { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5' },
      { id: 'claude-fable-5', name: 'Claude Fable 5' },
      { id: 'claude-opus-5', name: 'Claude Opus 5' },
      { id: 'claude-opus-4-6', name: 'Claude Opus 4.6' },
      { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6' },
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
      { id: 'gemini-4-neon', name: 'Gemini 4 Neon' },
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
      { id: 'grok-4', name: 'Grok 4' },
      { id: 'grok-code-fast-1', name: 'Grok Code Fast 1' },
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
      { id: 'cline-pass/deepseek-v4-pro', name: 'DeepSeek V4 Pro (ClinePass)' },
      { id: 'cline-pass/deepseek-v4.1-flash-1017', name: 'DeepSeek V4.1 Flash (ClinePass)' },
      { id: 'cline-pass/glm-5.3', name: 'GLM 5.3 (ClinePass)' },
      { id: 'cline-pass/kimi-k3.1-pro', name: 'Kimi K3.1 Pro (ClinePass)' },
      { id: 'cline-pass/qwen3.8-max', name: 'Qwen 3.8 Max (ClinePass)' },
      { id: 'cline-free/minimax-m3.1-flash', name: 'Minimax M3.1 Flash (free)' },
      { id: 'cline-free/nemotron-3.5-super-vl', name: 'Nemotron 3.5 Super VL (free)' },
      { id: 'cline-free/mimo-v2.6-flash', name: 'Mimo V2.6 Flash (free)' },
      { id: 'cline-free/muse-spark-1.3-contributor', name: 'Muse Spark 1.3 Contributor (free)' },
      { id: 'cline-free/solar-mini4', name: 'Solar Mini 4 (free)' },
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

/** Pinned archive digests and payload sizes copied from OpenBot's `native-runtime.lock.json`. */
const PINNED_ARTIFACTS: Record<AiPlanId, Record<PlanTargetPlatform, {
  readonly sha256: string
  readonly downloadBytes: number
}>> = {
  codex: {
    'win32-x64': { sha256: '046e192bf216ee99937a2fbfec376446a1aa3fc4983099e5f7b2f037c76b7bee', downloadBytes: 197655995 },
    'darwin-arm64': { sha256: '60613f4f92d319ffc3065b8c07bb1339069eaec7b8e29050c69aed1f59224ef5', downloadBytes: 167025079 },
    'darwin-x64': { sha256: 'e42d50f29bdc504ea98813f3057a03a56b806b1ad972a389b27bd86a528bfa2b', downloadBytes: 180824859 },
    'linux-x64': { sha256: 'c354d08714521549f1b7f68de00c1eceab1672ef621f421e803ba056a7a51013', downloadBytes: 187892105 },
    'linux-arm64': { sha256: '9f1bb312a958178ac3e08a1cadb39a9f1a7eaa8db49de69108e53c4500a5e90a', downloadBytes: 189665556 },
  },
  claude: {
    'win32-x64': { sha256: '57b2fc01f35e39a74301d9723290712cc28c6277937f58afc08b615747361689', downloadBytes: 172577163 },
    'darwin-arm64': { sha256: 'd85cd6c114191a9655018e6a8bbfd5a0e086a7b86029a676e73622c30dcfe8d8', downloadBytes: 186567869 },
    'darwin-x64': { sha256: '085fee686d62645065ddac13370844de15408b8bf4acb1ecb0d0017feb549cec', downloadBytes: 192480470 },
    'linux-x64': { sha256: 'c84566f0c5b307dea0c7acb44f1a6a2d0fd6850599e723dbebb100e99754f2fb', downloadBytes: 196161342 },
    'linux-arm64': { sha256: '601a0656cc6454410606a93fc905d4f9d913e487c53bdf4c3a040b1857e94850', downloadBytes: 194088945 },
  },
  antigravity: {
    'win32-x64': { sha256: '73b426d62f06c9d81926d406590831b1c5946e8156e34bfcab84f562e1e5e974', downloadBytes: 70308500 },
    'darwin-arm64': { sha256: '196e677727a0542f040a92e4a192bef844bfb40bd56d8925ddfa389aaac65834', downloadBytes: 65394664 },
    'darwin-x64': { sha256: '214f8fbceacc0f79fa886501923c6a254ee0080343d3a829ea136e51f8b3e6d3', downloadBytes: 71090923 },
    'linux-x64': { sha256: '96cccfec6f205db8fa4016531bda1567827f1d056095238735af6b8b55a7f7d6', downloadBytes: 73930009 },
    'linux-arm64': { sha256: 'aa8870d1b93b646ed52fd0862752b3ec8c5e91afd22d943eb2a9a0b0671fd939', downloadBytes: 70055573 },
  },
  grok: {
    'win32-x64': { sha256: '7c0bf422a27959e68bb6e9ef6edffe3320b75337b40d0f5b45996dc330ef1eb3', downloadBytes: 186507920 },
    'darwin-arm64': { sha256: 'c7e41cfa17ff46bc7098e52cb5f820fb29bac48e8e99b5aba245da1edc7a4a1b', downloadBytes: 191948560 },
    'darwin-x64': { sha256: '0296742c7293efc6565553421188e4045fed919481dfdbc229307416fc1ce641', downloadBytes: 207564848 },
    'linux-x64': { sha256: '04d1d6192c3e9f0f3ae1b646444309d79e6fa9ec02bbcc7ba57f384b8d0406b1', downloadBytes: 207626248 },
    'linux-arm64': { sha256: '001c0e0e1cafe59eebc10fee070037efe3df2b96484e50e502671c7f5a88391d', downloadBytes: 177204480 },
  },
  cursor: {
    'win32-x64': { sha256: '2d7abd33929520e2169d7392360e71a7b137144077d1574818960fe0949ec52a', downloadBytes: 77143980 },
    'darwin-arm64': { sha256: 'c0d7e9cd2e62438610b886d3439907dc1f98c2923b07b3a41416cc919aaf53c7', downloadBytes: 176795016 },
    'darwin-x64': { sha256: '3efe0dff2f3d92a1e8139e33fef182801556b57ed50a6afd7bac19c4fad09549', downloadBytes: 184187482 },
    'linux-x64': { sha256: '6e4cd936a4866b8a77c50ff51a564460d715772fabc477a01aa0f0455d9559f0', downloadBytes: 182618248 },
    'linux-arm64': { sha256: 'c737599b27d3d8d6743c72b487204e335f3a8ea2fdbaf18302ee207a646ffd8d', downloadBytes: 180564349 },
  },
  cline: {
    'win32-x64': { sha256: '09c154d3fa1d5529311c7f37656470fcfaedb35e81d0c969f53df1774f8f74b5', downloadBytes: 52318287 },
    'darwin-arm64': { sha256: '6b62fd6925572a50027d2087432ec3924dc900f19978a3c5081041267d2227c7', downloadBytes: 38710112 },
    'darwin-x64': { sha256: '87e04660748d6f7be2bf875e85d41b243811dec61268899e4648c979ffe008f9', downloadBytes: 40977315 },
    'linux-x64': { sha256: 'b73a234182d54400a01b65a59b03f0b5ae58245914826ecf4656b4d775295438', downloadBytes: 55457056 },
    'linux-arm64': { sha256: 'fbbfc81d9a9d68f6e758b3402cd87bb7947b97a6868f0432350ab22ebb7490e1', downloadBytes: 55226022 },
  },
  kimi: {
    'win32-x64': { sha256: '7c424b7ce9a2918091c1d37738c90b410d766107de7e46039922e7ffd5c3d09a', downloadBytes: 73776124 },
    'darwin-arm64': { sha256: '1d87d0c6d39e30593e44571ce6f78b20345735e6e836c1b175283ddabf5b9028', downloadBytes: 67577902 },
    'darwin-x64': { sha256: '5b0977d6823cc36c0011707521d7b5f111d488b4680e697e94c801ca9d9778c7', downloadBytes: 69427316 },
    'linux-x64': { sha256: '23d11d2cbe5211beb7d7cc7552e92fa2268021eaca58a7482852e60b16fc148f', downloadBytes: 95685385 },
    'linux-arm64': { sha256: '61c49cd8d3aa92d91939f2b72b8fc448d59565ed769e6a9ff8afc64a899f2bf0', downloadBytes: 92945609 },
  },
  devin: {
    'win32-x64': { sha256: '23e723a68f4bebe4c5f57f42e0f9d8b069c91407d62584afefa05e246c51cf4d', downloadBytes: 87687963 },
    'darwin-arm64': { sha256: '46ef1a75d8bd851665179e136b7e39ad597d3d7913b95d67fd2b88e9c8af0061', downloadBytes: 80496229 },
    'darwin-x64': { sha256: 'e0ffc5fb0bc367270f20f15686bba74a2851959e782a37c016c68b91229ec0db', downloadBytes: 87867075 },
    'linux-x64': { sha256: '4dc43e3e4388bace60fe2aa8010cbb399402e724892d7175845b1cdef00e7ddb', downloadBytes: 88661435 },
    'linux-arm64': { sha256: '3deb8af6b026060e975ed371936e139818020e5dc5abbcba07cde039f473a5a5', downloadBytes: 82712471 },
  },
  copilot: {
    'win32-x64': { sha256: '9c79fb80caef9650983f599ed27e4adfab538ed7512f8f30d2163c2265f2d1d6', downloadBytes: 149716593 },
    'darwin-arm64': { sha256: 'e537eaa041563cde695d9b66c57c4af44000a7acf362fd0766fba221a94f0b07', downloadBytes: 161090541 },
    'darwin-x64': { sha256: '2f38578d8f54954b5e2187d06a37e58c25eca251d5d29a9bf1723d67d76552db', downloadBytes: 169171532 },
    'linux-x64': { sha256: 'c9ec5266742fda0c9f0bcdf7c68bb5a8cb85780ebbcbf58108f2070fd1f47de6', downloadBytes: 175489560 },
    'linux-arm64': { sha256: '64cd036c115c1accb2a4bf5225e2c1656b4afe46554d69004d12ab46b7c45db8', downloadBytes: 169512638 },
  },
  mistral: {
    'win32-x64': { sha256: '2b65e70d0dc5cc0a5edba0ae836b225edf2068b6aebd321f047ccfae32275416', downloadBytes: 68844142 },
    'darwin-arm64': { sha256: 'c56ec63bd6bcd60591bee441cf31f3fe555da493275a1756b2f5152039f65ec4', downloadBytes: 69104346 },
    'darwin-x64': { sha256: '6a7e3399f344e43ad38851b56cbff522cde5af714fca1139c5d04d778ba2dea9', downloadBytes: 70891457 },
    'linux-x64': { sha256: '31e03174516ddc1b8dc2a229a3085ba59a50f4b380753a510ebb204730da4def', downloadBytes: 117539856 },
    'linux-arm64': { sha256: '96276b6d7cc49473e48a79f95c397a05dc7f8b1d5c459893562e0dd533112074', downloadBytes: 111005824 },
  },
  pi: {
    'win32-x64': { sha256: '98e3a14e13685a4836a10865bd7887bdc2fcfa1086120313420dc935a401d3d6', downloadBytes: 45070089 },
    'darwin-arm64': { sha256: '3455b13de35c15a5893cdebc922678199e90a7ce99b06cbc23f37860e90d63c7', downloadBytes: 31029214 },
    'darwin-x64': { sha256: '8fdd9149ae27e7470a6a10ed8a7c0ed80738d55adec80a8d7764f6386d1e658b', downloadBytes: 33492986 },
    'linux-x64': { sha256: '3faa94666cd3849d37af320ff749407d0271b07a9b94f420c87e30866e10e289', downloadBytes: 42576785 },
    'linux-arm64': { sha256: 'f3b0cac459f9df5420e4e48b48e95d81bfab57b701dd3fe4b08fda7d11d27dab', downloadBytes: 42671309 },
  },
  muse: {
    'win32-x64': { sha256: '5caacb02eea2734405786e50cb42aeea3eeb46b4fa9801cfa666cda225101749', downloadBytes: 463368952 },
    'darwin-arm64': { sha256: '7f708414207d1665858baa6ef2ef0f5c69c727f5b3c00243fa398c2f5d5b5cc0', downloadBytes: 352745840 },
    'darwin-x64': { sha256: 'd88fc9da14cff06a5f40e209e8c3502451329d8d5143c147bb7b7609204d1aa2', downloadBytes: 374476208 },
    'linux-x64': { sha256: 'cfc9d068441ff46036ad6bbf30dd794043b25b7efb69648c92c022ccf65f7d19', downloadBytes: 352520408 },
    'linux-arm64': { sha256: 'bc1196793927baaf07535e9199d053ea3754b3bc658da1fec13d37f089cccd11', downloadBytes: 315168856 },
  },
  opencode: {
    'win32-x64': { sha256: 'ff0db34450e5f956b02398b6715d7a5ee64ec7a82fa5b8e0242426d9df7fd026', downloadBytes: 134901455 },
    'darwin-arm64': { sha256: '6d3574347b05616daca69153ea3b0e571893466582be60c29f50e7a651bc079a', downloadBytes: 117366346 },
    'darwin-x64': { sha256: '1d6a1adbefb1f7840a8fd97d0a33053c98ce17f8022b7d48c2a3bfbd9a328cfe', downloadBytes: 117617645 },
    'linux-x64': { sha256: 'b8267b620dc96ff1b093c25a601226e315c346b9eb9a5ab0a8be5849ac871c7e', downloadBytes: 132779833 },
    'linux-arm64': { sha256: '057ac6274a93efb63f6356d4f3f32b3c76873a787abcdbd913a540c841939bfa', downloadBytes: 130547971 },
  },
}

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
      const artifact = PINNED_ARTIFACTS.codex[target]
      const asset = `codex-package-${triple}.tar.gz`
      return {
        planId,
        target,
        version,
        url: `https://github.com/openai/codex/releases/download/rust-v${version}/${asset}`,
        format: 'tgz',
        assetSha256: artifact.sha256,
        downloadBytes: artifact.downloadBytes,
        executableRelativePath: `bin/codex${exe}`,
      }
    }

    case 'claude': {
      const version = '2.1.337'
      const sdkVersion = '0.3.337'
      const npmName = `@anthropic-ai/claude-agent-sdk-${target}`
      const artifact = PINNED_ARTIFACTS.claude[target]
      return {
        planId,
        target,
        version,
        url: `https://registry.npmjs.org/${npmName}/-/claude-agent-sdk-${target}-${sdkVersion}.tgz`,
        format: 'tgz',
        stripLeading: 'package',
        assetSha256: artifact.sha256,
        downloadBytes: artifact.downloadBytes,
        executableRelativePath: `claude${exe}`,
      }
    }

    case 'opencode': {
      const version = '2.4.5'
      const pkgSuffix = npmBinaryTargetSuffix(target)
      const pkgName = `@opencode/cli-${pkgSuffix}`
      const artifact = PINNED_ARTIFACTS.opencode[target]
      return {
        planId,
        target,
        version,
        url: `https://registry.npmjs.org/${pkgName}/-/cli-${pkgSuffix}-${version}.tgz`,
        format: 'tgz',
        stripLeading: 'package',
        assetSha256: artifact.sha256,
        downloadBytes: artifact.downloadBytes,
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
      const artifact = PINNED_ARTIFACTS.grok[target]
      return {
        planId,
        target,
        version,
        url: `https://x.ai/cli/grok-${version}-${assetSuffix}`,
        format: 'raw',
        assetSha256: artifact.sha256,
        downloadBytes: artifact.downloadBytes,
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
      const artifact = PINNED_ARTIFACTS.antigravity[target]
      return {
        planId,
        target,
        version,
        url: `https://github.com/google-antigravity/antigravity-cli/releases/download/${version}/${asset}`,
        format: target === 'win32-x64' ? 'zip' : 'tgz',
        extractInto: 'bin',
        assetSha256: artifact.sha256,
        downloadBytes: artifact.downloadBytes,
        executableRelativePath: `bin/antigravity${exe}`,
      }
    }

    case 'cursor': {
      const version = '2026.09.28-64d2043'
      const osDir = target === 'win32-x64' ? 'windows' : target.startsWith('darwin') ? 'darwin' : 'linux'
      const archDir = target.endsWith('arm64') ? 'arm64' : 'x64'
      const ext = target === 'win32-x64' ? 'zip' : 'tar.gz'
      const cmdName = target === 'win32-x64' ? 'cursor-agent.cmd' : 'cursor-agent'
      const artifact = PINNED_ARTIFACTS.cursor[target]
      return {
        planId,
        target,
        version,
        url: `https://downloads.cursor.com/lab/${version}/${osDir}/${archDir}/agent-cli-package.${ext}`,
        format: target === 'win32-x64' ? 'zip' : 'tgz',
        stripLeading: 'dist-package',
        assetSha256: artifact.sha256,
        downloadBytes: artifact.downloadBytes,
        executableRelativePath: cmdName,
      }
    }

    case 'cline': {
      const version = '3.0.76'
      const pkgSuffix = npmBinaryTargetSuffix(target)
      const pkgName = `@cline/cli-${pkgSuffix}`
      const artifact = PINNED_ARTIFACTS.cline[target]
      return {
        planId,
        target,
        version,
        url: `https://registry.npmjs.org/${pkgName}/-/cli-${pkgSuffix}-${version}.tgz`,
        format: 'tgz',
        stripLeading: 'package',
        assetSha256: artifact.sha256,
        downloadBytes: artifact.downloadBytes,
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
      const artifact = PINNED_ARTIFACTS.kimi[target]
      return {
        planId,
        target,
        version,
        url: `https://github.com/MoonshotAI/kimi-cli/releases/download/${version}/kimi-${version}-${triple}-onedir.${ext}`,
        format: target === 'win32-x64' ? 'zip' : 'tgz',
        stripLeading: 'kimi',
        assetSha256: artifact.sha256,
        downloadBytes: artifact.downloadBytes,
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
      const artifact = PINNED_ARTIFACTS.devin[target]
      return {
        planId,
        target,
        version,
        url: `https://static.devin.ai/cli/${version}/devin-${version}-${triple}.${ext}`,
        format: target === 'win32-x64' ? 'zip' : 'tgz',
        assetSha256: artifact.sha256,
        downloadBytes: artifact.downloadBytes,
        executableRelativePath: `bin/devin${exe}`,
      }
    }

    case 'copilot': {
      const version = '1.0.122'
      const asset = target === 'win32-x64'
        ? 'copilot-win32-x64.zip'
        : `copilot-${target}.tar.gz`
      const artifact = PINNED_ARTIFACTS.copilot[target]
      return {
        planId,
        target,
        version,
        url: `https://github.com/github/copilot-cli/releases/download/v${version}/${asset}`,
        format: target === 'win32-x64' ? 'zip' : 'tgz',
        extractInto: 'bin',
        assetSha256: artifact.sha256,
        downloadBytes: artifact.downloadBytes,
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
      const artifact = PINNED_ARTIFACTS.mistral[target]
      return {
        planId,
        target,
        version,
        url: `https://github.com/mistralai/mistral-vibe/releases/download/v${version}/vibe-acp-${triple}-${version}.${ext}`,
        format: target === 'win32-x64' ? 'zip' : 'tgz',
        extractInto: 'bin',
        assetSha256: artifact.sha256,
        downloadBytes: artifact.downloadBytes,
        executableRelativePath: `bin/vibe-acp${exe}`,
      }
    }

    case 'pi': {
      const version = '1.1.0'
      const ext = target === 'win32-x64' ? 'zip' : 'tar.gz'
      const assetTarget = npmBinaryTargetSuffix(target)
      const artifact = PINNED_ARTIFACTS.pi[target]
      return {
        planId,
        target,
        version,
        url: `https://github.com/earendil-works/pi/releases/download/v${version}/pi-${assetTarget}.${ext}`,
        format: target === 'win32-x64' ? 'zip' : 'tgz',
        stripLeading: target === 'win32-x64' ? undefined : 'pi',
        extractInto: 'bin',
        assetSha256: artifact.sha256,
        downloadBytes: artifact.downloadBytes,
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
      const artifact = PINNED_ARTIFACTS.muse[target]
      return {
        planId,
        target,
        version,
        url: `https://lookaside.facebook.com/lookaside/muse/download/?channel=muse&version=${version}&file=${fileName}`,
        format: 'raw',
        assetSha256: artifact.sha256,
        downloadBytes: artifact.downloadBytes,
        executableRelativePath: `bin/muse${exe}`,
      }
    }
  }
}

function quoteBatchArgument(argument: string): string {
  if (/^[\w\-.,/:=@+\\]+$/u.test(argument)) return argument
  let quoted = '"'
  let backslashes = 0
  for (const character of argument) {
    if (character === '\\') {
      backslashes += 1
    } else {
      if (character === '"') quoted += `${'\\'.repeat(backslashes)}"`
      backslashes = 0
    }
    quoted += character === '%' ? '%%cd:~,%' : character
  }
  return `${quoted}${'\\'.repeat(backslashes)}"`
}

/**
 * Resolve process spawn command, args, and verbatim flag for any executable or Windows `.cmd`/`.bat` shim.
 * Matches OpenBot's `cliSpawnTarget` so Node never triggers `DEP0190` (`shell: true`) or breaks spaces/`%`.
 * @param executable - executable or Windows batch wrapper path.
 * @param argv - argument list passed to the binary.
 * @param platform - target OS platform (defaults to `process.platform`).
 * @returns spawn target fields (`command`, `args`, `windowsVerbatimArguments`).
 */
export function cliSpawnTarget(
  executable: string,
  argv: readonly string[],
  platform: NodeJS.Platform = process.platform,
): {
  readonly command: string
  readonly args: string[]
  readonly windowsVerbatimArguments: boolean
} {
  const ext = extname(executable).toLowerCase()
  if (platform !== 'win32' || (ext !== '.cmd' && ext !== '.bat')) {
    return { command: executable, args: [...argv], windowsVerbatimArguments: false }
  }
  const commandLine = [`"${executable.replaceAll('%', '%%')}"`, ...argv.map(quoteBatchArgument)].join(' ')
  return {
    command: process.env['ComSpec']?.trim() || 'cmd.exe',
    args: ['/d', '/s', '/c', `"${commandLine}"`],
    windowsVerbatimArguments: true,
  }
}

function hasBrokenWindowsBatchTarget(planId: AiPlanId, batchPath: string): boolean {
  try {
    const script = readFileSync(batchPath, 'utf8')
    if (planId === 'antigravity' && /ELECTRON_RUN_AS_NODE|resources[\\/]app[\\/]out[\\/]cli\.js/iu.test(script)) {
      return true
    }
    const baseDir = dirname(batchPath)
    const dp0Matches = script.matchAll(/"%(?:~)?dp0%?[\\/]+([^"\r\n]+?\.(?:exe|js))"/giu)
    for (const match of dp0Matches) {
      const rel = match[1]?.trim()
      if (rel !== undefined && rel.length > 0 && !existsSync(resolve(baseDir, rel))) {
        return true
      }
    }
  } catch {
    return true
  }
  return false
}

/**
 * Verify that a candidate or persisted system CLI binary exists, resolves any `.cmd` shim target,
 * and responds cleanly to `--version` (rejecting broken npm shims and Electron desktop IDEs).
 * @param planId - plan identifier.
 * @param binaryPath - executable or batch shim path on disk.
 * @returns `true` when the binary is executable and matches the expected CLI runtime.
 */
export function validatePlanBinarySync(planId: AiPlanId, binaryPath: string): boolean {
  if (!existsSync(binaryPath)) return false
  try {
    if (!statSync(binaryPath).isFile()) return false
  } catch {
    return false
  }

  const ext = extname(binaryPath).toLowerCase()
  const isWinBatch = process.platform === 'win32' && (ext === '.cmd' || ext === '.bat')
  if (isWinBatch) {
    if (planId === 'muse') return false
    if (hasBrokenWindowsBatchTarget(planId, binaryPath)) return false
  }

  const target = cliSpawnTarget(binaryPath, ['--version'])
  const probe = spawnSync(target.command, target.args, {
    encoding: 'utf8',
    timeout: 4_000,
    shell: false,
    windowsHide: true,
    windowsVerbatimArguments: target.windowsVerbatimArguments,
    env: {
      ...process.env,
      AGY_CLI_DISABLE_AUTO_UPDATE: 'true',
      COPILOT_AUTO_UPDATE: 'false',
      KIMI_CLI_NO_AUTO_UPDATE: '1',
      MUSE_NO_AUTO_UPDATE: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  if (probe.error !== undefined || probe.status !== 0) {
    return false
  }
  if (planId === 'antigravity') {
    return /^\s*\d+\.\d+\.\d+\s*$/u.test(probe.stdout)
  }
  return true
}

/**
 * Probe standard system installation locations and `PATH` directories for a preinstalled CLI binary.
 * Mirrors OpenBot's `windowsFallbackPaths` + POSIX login search directories, skipping broken shims.
 * @param planId - plan identifier.
 * @param env - process environment snapshot (defaults to `process.env`).
 * @param homeDir - user home directory override.
 * @returns resolved executable path if found and validated on disk, otherwise `undefined`.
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
    if (validatePlanBinarySync(planId, candidate)) return candidate
  }
  return undefined
}
