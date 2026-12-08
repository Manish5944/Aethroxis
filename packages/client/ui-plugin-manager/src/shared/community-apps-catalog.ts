/**
 * Static catalog of curated open-source Community MCP applications integrated
 * with Aethroxis over local stdio Model Context Protocol (MCP).
 *
 * Shared between Host (strict allowlist for binary discovery, MCP process launch,
 * and GitHub release checks) and Client (Community catalog cards and detail views).
 */

import type { PlatformCatalogItem } from './platform-integrations-types.ts'

/** Command entry exposed by a Community MCP platform on its detail view. */
export interface CommunityAppCommand {
  /** Short command identifier shown in the Commands list (e.g. `open`). */
  readonly name: string
  /** Concise human description of what the command launches or performs. */
  readonly description: string
  /** Optional usage template shown in workspace instructions. */
  readonly usage?: string
}

/** Static descriptor for an allowlisted Community MCP platform. */
export interface CommunityAppSpec extends PlatformCatalogItem {
  /** Strictly allowlisted MCP server identifier mounted into `@aethroxis/mcp-client`. */
  readonly serverName: string
  /** Allowlisted executable basename for headless MCP mode (`<cli> mcp`). */
  readonly cliCommand: string
  /** Fixed CLI arguments passed without a shell when launching stdio MCP. */
  readonly cliArgs: readonly ['mcp']
  /** Allowlisted GitHub owner/repository slug (`storytold/<repo>`). */
  readonly repo: `storytold/${string}`
  /** Baseline semantic version shown when offline or before initial remote check. */
  readonly baselineVersion: string
  /** Developer attribution shown in Information facts. */
  readonly developer: string
  /** Workspace commands surfaced on the Community app detail view. */
  readonly commands: readonly CommunityAppCommand[]
}

/** Category order for grouping Community platforms into 2-column sections. */
export const COMMUNITY_APP_CATEGORIES = [
  'Design, Creative & Media',
] as const

/** Strictly validated SemVer pattern matching `v0.25.3` or `0.25.3-rc.1`. */
const SEMVER_TAG_RE = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/

/** Encode VectorCraft's rounded-square red dragon-crest vector icon as a static SVG data URI. */
function buildVectorCraftIconUri(): string {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" fill="none">'
    + '<defs><linearGradient id="vc_bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">'
    + '<stop offset="0%" stop-color="#EE4B38"/><stop offset="100%" stop-color="#C8281D"/>'
    + '</linearGradient></defs>'
    + '<rect width="40" height="40" rx="10" fill="url(#vc_bg)"/>'
    + '<path d="M12.5 31c-.8-4.8.7-9.6 4.2-13.2 1.6-1.6 3.5-2.6 5.6-3-1.4 2-1.6 4.2-.6 6.2-2.8-.2-4.8 1-5.8 3.4 2.1-1.1 4.6-.7 6.8.9 1.6-1.8 2.3-4.2 1.9-7-.2-1.8-.9-3.4-2.1-4.8 3.2.8 5.5 2.7 6.8 5.4-1.3-.3-2.6-.1-3.6.5 1.8.8 3.2 2.2 4 4.1-1.9-.6-3.7-.3-5.2.9 1.7.8 3.1 2.1 3.9 3.9-2.9-1-6.1-.8-9.2.6-1.8.8-3.2 1.9-4.1 3.2-.6-.2-2-.5-2.6-1.1z" fill="#FFF7ED"/>'
    + '<path d="M18.2 12.2l4.1-3.5-.6 4.6 3.4-1.4-2 3.3" stroke="#FDE68A" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<circle cx="19.5" cy="17.2" r="1.25" fill="#991B1B"/>'
    + '</svg>'
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

/**
 * Curated Community open-source Rust MCP platforms integrated via local stdio MCP.
 */
export const COMMUNITY_APPS_CATALOG: readonly CommunityAppSpec[] = [
  {
    id: 'artcraft-vectorcraft',
    name: 'VectorCraft',
    description: 'Open-source vector art tool written in pure Rust with native MCP server tools for programmatic paths, layers, and scenes.',
    category: 'Design, Creative & Media',
    url: 'https://github.com/storytold/vectorcraft',
    serverName: 'vectorcraft',
    cliCommand: 'vectorcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/vectorcraft',
    baselineVersion: '0.25.3',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open VectorCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: buildVectorCraftIconUri(),
  },
] as const

/** Strict allowlist map indexed by Community platform id (`artcraft-*`). */
export const COMMUNITY_APP_BY_ID: ReadonlyMap<string, CommunityAppSpec> = new Map(
  COMMUNITY_APPS_CATALOG.map(app => [app.id, app]),
)

/**
 * Look up a static Community MCP app specification by id.
 * @param id - Catalog platform identifier.
 * @returns Matching `CommunityAppSpec` or `undefined`.
 */
export function findCommunityApp(id: string): CommunityAppSpec | undefined {
  return COMMUNITY_APP_BY_ID.get(id)
}

/**
 * Test whether a platform id belongs to the curated Community MCP catalog.
 * @param id - Catalog platform identifier.
 * @returns True if `id` is in `COMMUNITY_APP_BY_ID`.
 */
export function isCommunityApp(id: string): boolean {
  return COMMUNITY_APP_BY_ID.has(id)
}

/**
 * Filter Community MCP apps case-insensitively by name, description, category, or MCP server id.
 * @param query - User search input.
 * @returns Filtered `CommunityAppSpec` items.
 */
export function filterCommunityAppsCatalog(query: string): readonly CommunityAppSpec[] {
  const q = query.trim().toLowerCase()
  if (!q) return COMMUNITY_APPS_CATALOG
  return COMMUNITY_APPS_CATALOG.filter(
    item =>
      item.name.toLowerCase().includes(q)
      || item.description.toLowerCase().includes(q)
      || item.category.toLowerCase().includes(q)
      || item.serverName.toLowerCase().includes(q),
  )
}

/**
 * Normalize and validate a remote SemVer release tag (e.g. `v0.25.3` -> `0.25.3`).
 * @param rawTag - Unvalidated GitHub release `tag_name`.
 * @returns Normalized semantic version string or `null` if invalid.
 */
export function parseValidSemverTag(rawTag: string): string | null {
  const match = SEMVER_TAG_RE.exec(rawTag.trim())
  return match?.[1] ?? null
}
