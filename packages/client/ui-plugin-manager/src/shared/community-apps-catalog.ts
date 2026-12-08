/**
 * Static catalog of curated open-source Community MCP applications integrated
 * with Aethroxis over local stdio Model Context Protocol (MCP).
 *
 * Shared between Host (strict allowlist for binary discovery, MCP process launch,
 * and GitHub release checks) and Client (Community catalog cards and detail views).
 */

import type { PlatformCatalogItem } from './platform-integrations-types.ts'
import { VECTORCRAFT_ICON_URI } from './vectorcraft-icon-data.ts'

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

/**
 * Curated Community open-source Rust MCP platforms integrated via local stdio MCP.
 */
export const COMMUNITY_APPS_CATALOG: readonly CommunityAppSpec[] = [
  {
    id: 'artcraft-vectorcraft',
    name: 'VectorCraft',
    description: 'VectorCraft vector illustration in Aethroxis, with workspace .vec/.svg creation, live MCP tools, and host-mediated exports.',
    category: 'Design, Creative & Media',
    url: 'https://github.com/storytold/vectorcraft',
    serverName: 'vectorcraft',
    cliCommand: 'vectorcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/vectorcraft',
    baselineVersion: '0.25.3',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open VectorCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: VECTORCRAFT_ICON_URI,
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
