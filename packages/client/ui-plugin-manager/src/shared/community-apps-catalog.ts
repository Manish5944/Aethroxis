/**
 * Static catalog of the 17 open-source ArtCraft Rust desktop/CLI platforms
 * integrated with Aethroxis via Model Context Protocol (MCP) over local stdio.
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

/** Static descriptor for an allowlisted Community ArtCraft MCP platform. */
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
  'Creative & Design',
  'Video, Audio & 3D',
  'Documents & Productivity',
] as const

/** Strictly validated SemVer pattern matching `v0.2.4` or `0.2.4-rc.1`. */
const SEMVER_TAG_RE = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/

/** Encode a compact rounded-square vector SVG emblem as a static data URI. */
function artIcon(bgTop: string, bgBottom: string, fgPaths: string): string {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" fill="none">'
    + '<defs><linearGradient id="g" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">'
    + `<stop offset="0%" stop-color="${bgTop}"/><stop offset="100%" stop-color="${bgBottom}"/></linearGradient></defs>`
    + '<rect width="40" height="40" rx="10" fill="url(#g)"/>'
    + fgPaths
    + '</svg>'
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

/**
 * All 17 open-source Rust applications from ArtCraft (`storytold/*`) with local MCP server integration.
 */
export const COMMUNITY_APPS_CATALOG: readonly CommunityAppSpec[] = [
  {
    id: 'artcraft-photocraft',
    name: 'PhotoCraft',
    description: 'Open-source Rust raster image editor and compositor with GPU layers, filters, and MCP canvas automation.',
    category: 'Creative & Design',
    url: 'https://github.com/storytold/photocraft',
    serverName: 'photocraft',
    cliCommand: 'photocraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/photocraft',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open PhotoCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#3B82F6',
      '#1D4ED8',
      '<path d="M12 28c2-7 5-12 8-14 3 2 6 7 8 14-3-2-5-2-8-1-3-1-5-1-8 1z" fill="#fff" opacity="0.92"/>'
      + '<circle cx="16.5" cy="14" r="2.2" fill="#E0F2FE"/><circle cx="23.5" cy="14" r="2.2" fill="#E0F2FE"/>'
      + '<path d="M15 11l2.5 3M25 11l-2.5 3" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>',
    ),
  },
  {
    id: 'artcraft-vectorcraft',
    name: 'VectorCraft',
    description: 'Native Rust vector illustration and SVG path editor connected via MCP for programmatic graphic authoring.',
    category: 'Creative & Design',
    url: 'https://github.com/storytold/vectorcraft',
    serverName: 'vectorcraft',
    cliCommand: 'vectorcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/vectorcraft',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open VectorCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#EF4444',
      '#B91C1C',
      '<path d="M13 28c0-8 4-15 12-16-2 4-1 7 2 8-5 1-7 4-6 8h-8z" fill="#fff" opacity="0.95"/>'
      + '<path d="M22 12l4-2-1 4" stroke="#FDE68A" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<circle cx="18" cy="21" r="1.8" fill="#B91C1C"/>',
    ),
  },
  {
    id: 'artcraft-designcraft',
    name: 'DesignCraft',
    description: 'Desktop publishing and multi-page layout studio in Rust for typography, print grids, and MCP layout tools.',
    category: 'Creative & Design',
    url: 'https://github.com/storytold/designcraft',
    serverName: 'designcraft',
    cliCommand: 'designcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/designcraft',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open DesignCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#84CC16',
      '#4D7C0F',
      '<rect x="10" y="10" width="9" height="12" rx="2" fill="#fff" opacity="0.95"/>'
      + '<rect x="21" y="10" width="9" height="7" rx="2" fill="#ECFCCB"/>'
      + '<rect x="21" y="19" width="9" height="11" rx="2" fill="#fff" opacity="0.88"/>'
      + '<rect x="10" y="24" width="9" height="6" rx="2" fill="#ECFCCB"/>',
    ),
  },
  {
    id: 'artcraft-figcraft',
    name: 'FigCraft',
    description: 'Fast Rust interface design and component prototyping tool with local design-token MCP access.',
    category: 'Creative & Design',
    url: 'https://github.com/storytold/figcraft',
    serverName: 'figcraft',
    cliCommand: 'figcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/figcraft',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open FigCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#10B981',
      '#047857',
      '<circle cx="15.5" cy="14" r="4" fill="#fff"/><circle cx="24.5" cy="14" r="4" fill="#A7F3D0"/>'
      + '<circle cx="15.5" cy="22" r="4" fill="#A7F3D0"/><circle cx="24.5" cy="22" r="4" fill="#fff"/>'
      + '<path d="M15.5 26a4 4 0 1 0 4 4v-4h-4z" fill="#fff"/>',
    ),
  },
  {
    id: 'artcraft-filmcraft',
    name: 'FilmCraft',
    description: 'Non-linear Rust video editor and timeline assembler with MCP tools for automated cuts and renders.',
    category: 'Video, Audio & 3D',
    url: 'https://github.com/storytold/filmcraft',
    serverName: 'filmcraft',
    cliCommand: 'filmcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/filmcraft',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open FilmCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#8B5CF6',
      '#5B21B6',
      '<rect x="9" y="11" width="22" height="18" rx="4" stroke="#fff" stroke-width="2" fill="rgba(255,255,255,0.12)"/>'
      + '<path d="M17 16l8 4-8 4v-8z" fill="#fff"/>'
      + '<path d="M13 11v18M27 11v18" stroke="#DDD6FE" stroke-width="1.5"/>',
    ),
  },
  {
    id: 'artcraft-lightcraft',
    name: 'LightCraft',
    description: 'RAW photography processor and non-destructive color grading workspace in Rust with MCP batch tools.',
    category: 'Video, Audio & 3D',
    url: 'https://github.com/storytold/lightcraft',
    serverName: 'lightcraft',
    cliCommand: 'lightcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/lightcraft',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open LightCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#F59E0B',
      '#B45309',
      '<circle cx="20" cy="20" r="6.5" fill="#fff" opacity="0.95"/>'
      + '<path d="M20 8v3M20 29v3M8 20h3M29 20h3M11.5 11.5l2.2 2.2M26.3 26.3l2.2 2.2M28.5 11.5l-2.2 2.2M13.7 26.3l-2.2 2.2" '
      + 'stroke="#FEF3C7" stroke-width="2" stroke-linecap="round"/>',
    ),
  },
  {
    id: 'artcraft-effectcraft',
    name: 'EffectCraft',
    description: 'Node-based motion graphics and visual effects compositor in Rust with MCP keyframe control.',
    category: 'Video, Audio & 3D',
    url: 'https://github.com/storytold/effectcraft',
    serverName: 'effectcraft',
    cliCommand: 'effectcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/effectcraft',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open EffectCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#EC4899',
      '#BE185D',
      '<path d="M20 9l2.8 7.6L30.5 19l-7.7 2.4L20 29l-2.8-7.6L9.5 19l7.7-2.4L20 9z" fill="#fff"/>'
      + '<circle cx="29.5" cy="11.5" r="2" fill="#FCE7F3"/>',
    ),
  },
  {
    id: 'artcraft-anicraft',
    name: 'AniCraft',
    description: '2D frame-by-frame animation, onion-skinning, and rigging workspace built in pure Rust with MCP integration.',
    category: 'Video, Audio & 3D',
    url: 'https://github.com/storytold/anicraft',
    serverName: 'anicraft',
    cliCommand: 'anicraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/anicraft',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open AniCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#EAB308',
      '#A16207',
      '<circle cx="15" cy="24" r="5" fill="#fff" opacity="0.45"/>'
      + '<circle cx="20" cy="21" r="5.5" fill="#fff" opacity="0.72"/>'
      + '<circle cx="25.5" cy="17" r="6" fill="#fff"/>',
    ),
  },
  {
    id: 'artcraft-texturecraft',
    name: 'TextureCraft',
    description: '3D model projection and multi-channel PBR texture painter in Rust with MCP brush automation.',
    category: 'Video, Audio & 3D',
    url: 'https://github.com/storytold/texturecraft',
    serverName: 'texturecraft',
    cliCommand: 'texturecraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/texturecraft',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open TextureCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#EA580C',
      '#9A3412',
      '<path d="M10 15l10-5 10 5v10l-10 5-10-5V15z" fill="#fff" opacity="0.22" stroke="#fff" stroke-width="1.8"/>'
      + '<path d="M10 15l10 5 10-5M20 20v10" stroke="#fff" stroke-width="1.8"/>'
      + '<path d="M13 18l5 2.5M13 22l5 2.5" stroke="#FED7AA" stroke-width="1.5" stroke-linecap="round"/>',
    ),
  },
  {
    id: 'artcraft-materialcraft',
    name: 'MaterialCraft',
    description: 'Procedural PBR shader graph and tileable surface generator in Rust with MCP parameter synthesis.',
    category: 'Video, Audio & 3D',
    url: 'https://github.com/storytold/materialcraft',
    serverName: 'materialcraft',
    cliCommand: 'materialcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/materialcraft',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open MaterialCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#38BDF8',
      '#0369A1',
      '<circle cx="20" cy="20" r="10" fill="#fff" opacity="0.92"/>'
      + '<path d="M11 20a9 9 0 0 0 18 0" fill="#0284C7" opacity="0.35"/>'
      + '<ellipse cx="16.5" cy="15.5" rx="3" ry="2" fill="#BAE6FD"/>',
    ),
  },
  {
    id: 'artcraft-soundcraft',
    name: 'SoundCraft',
    description: 'Rust multitrack audio editor and DAW with waveform mastering and MCP stem export.',
    category: 'Video, Audio & 3D',
    url: 'https://github.com/storytold/soundcraft',
    serverName: 'soundcraft',
    cliCommand: 'soundcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/soundcraft',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open SoundCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#06B6D4',
      '#0E7490',
      '<path d="M11 20v4M15.5 14v12M20 10v20M24.5 15v10M29 18v4" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>',
    ),
  },
  {
    id: 'artcraft-cadcraft',
    name: 'CADCraft',
    description: 'Precision 2D/3D parametric CAD drafting engine in Rust integrated via MCP for geometric part design.',
    category: 'Video, Audio & 3D',
    url: 'https://github.com/storytold/cadcraft',
    serverName: 'cadcraft',
    cliCommand: 'cadcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/cadcraft',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open CADCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#0EA5E9',
      '#0369A1',
      '<path d="M11 29V11l18 18H11z" stroke="#fff" stroke-width="2.2" stroke-linejoin="round" fill="rgba(255,255,255,0.2)"/>'
      + '<path d="M15 25v-6l6 6h-6z" fill="#0369A1"/>'
      + '<path d="M22 12a9 9 0 0 1 6 6" stroke="#E0F2FE" stroke-width="2" stroke-linecap="round"/>',
    ),
  },
  {
    id: 'artcraft-pdfcraft',
    name: 'PdfCraft',
    description: 'High-speed Rust PDF inspection, annotation, redaction, and form-editing tool with MCP document tools.',
    category: 'Documents & Productivity',
    url: 'https://github.com/storytold/pdfcraft',
    serverName: 'pdfcraft',
    cliCommand: 'pdfcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/pdfcraft',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open PdfCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#E11D48',
      '#9F1239',
      '<path d="M13 9h9l6 6v15a2 2 0 0 1-2 2H13a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2z" fill="#fff" opacity="0.95"/>'
      + '<path d="M22 9v6h6" fill="#FDA4AF"/>'
      + '<rect x="14.5" y="19" width="11" height="4" rx="1.2" fill="#E11D48"/>',
    ),
  },
  {
    id: 'artcraft-wordcraft',
    name: 'WordCraft',
    description: 'Native Rust structured word processor for DOCX/Markdown authoring, styles, and MCP text editing.',
    category: 'Documents & Productivity',
    url: 'https://github.com/storytold/wordcraft',
    serverName: 'wordcraft',
    cliCommand: 'wordcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/wordcraft',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open WordCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#2563EB',
      '#1E40AF',
      '<rect x="11" y="9" width="18" height="22" rx="2.5" fill="#fff" opacity="0.95"/>'
      + '<path d="M15 15h10M15 20h10M15 25h6" stroke="#1E40AF" stroke-width="2" stroke-linecap="round"/>'
      + '<path d="M25 22l5-5 2 2-5 5-3 1 1-3z" fill="#93C5FD" stroke="#1E3A8A" stroke-width="1"/>',
    ),
  },
  {
    id: 'artcraft-deckcraft',
    name: 'DeckCraft',
    description: 'Rust presentation builder for crisp technical slide decks with chart generation and MCP automation.',
    category: 'Documents & Productivity',
    url: 'https://github.com/storytold/deckcraft',
    serverName: 'deckcraft',
    cliCommand: 'deckcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/deckcraft',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open DeckCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#F97316',
      '#C2410C',
      '<rect x="10" y="10" width="20" height="14" rx="2" fill="#fff" opacity="0.95"/>'
      + '<path d="M20 24v6M15 30h10" stroke="#fff" stroke-width="2" stroke-linecap="round"/>'
      + '<rect x="13" y="17" width="3" height="4" fill="#EA580C"/><rect x="18" y="14" width="3" height="7" fill="#EA580C"/>'
      + '<rect x="23" y="15.5" width="3" height="5.5" fill="#EA580C"/>',
    ),
  },
  {
    id: 'artcraft-gridcraft',
    name: 'GridCraft',
    description: 'Formula-driven Rust spreadsheet engine for large workbooks, pivot tables, and MCP data workflows.',
    category: 'Documents & Productivity',
    url: 'https://github.com/storytold/gridcraft',
    serverName: 'gridcraft',
    cliCommand: 'gridcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/gridcraft',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open GridCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#22C55E',
      '#15803D',
      '<rect x="10" y="10" width="20" height="20" rx="2.5" fill="#fff" opacity="0.95"/>'
      + '<path d="M10 16.5h20M10 23.5h20M17 10v20M23.5 10v20" stroke="#15803D" stroke-width="1.6"/>',
    ),
  },
  {
    id: 'artcraft-craft-anything',
    name: 'Craft Anything',
    description: 'Extensible multi-modal Rust studio launcher coordinating all ArtCraft apps and MCP pipelines from one workspace.',
    category: 'Documents & Productivity',
    url: 'https://github.com/storytold/craft-anything',
    serverName: 'craft-anything',
    cliCommand: 'craft-anything-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/craft-anything',
    baselineVersion: '0.2.4',
    developer: 'ArtCraft · Aethroxis',
    commands: [{ name: 'open', description: 'Open Craft Anything and optionally a workspace file', usage: 'open [file]' }],
    iconUri: artIcon(
      '#6366F1',
      '#4338CA',
      '<circle cx="20" cy="20" r="9.5" stroke="#fff" stroke-width="2" fill="rgba(255,255,255,0.16)"/>'
      + '<path d="M20 13l2.2 4.8L27 20l-4.8 2.2L20 27l-2.2-4.8L13 20l4.8-2.2L20 13z" fill="#fff"/>',
    ),
  },
] as const

/** Strict allowlist map indexed by Community platform id (`artcraft-*`). */
export const COMMUNITY_APP_BY_ID: ReadonlyMap<string, CommunityAppSpec> = new Map(
  COMMUNITY_APPS_CATALOG.map(app => [app.id, app]),
)

/**
 * Look up a static Community ArtCraft app specification by id.
 * @param id - Catalog platform identifier.
 * @returns Matching `CommunityAppSpec` or `undefined`.
 */
export function findCommunityApp(id: string): CommunityAppSpec | undefined {
  return COMMUNITY_APP_BY_ID.get(id)
}

/**
 * Test whether a platform id belongs to the curated Community ArtCraft catalog.
 * @param id - Catalog platform identifier.
 * @returns True if `id` is in `COMMUNITY_APP_BY_ID`.
 */
export function isCommunityApp(id: string): boolean {
  return COMMUNITY_APP_BY_ID.has(id)
}

/**
 * Filter Community ArtCraft apps case-insensitively by name, description, category, or MCP server id.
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
 * Normalize and validate a remote SemVer release tag (e.g. `v0.2.4` -> `0.2.4`).
 * @param rawTag - Unvalidated GitHub release `tag_name`.
 * @returns Normalized semantic version string or `null` if invalid.
 */
export function parseValidSemverTag(rawTag: string): string | null {
  const match = SEMVER_TAG_RE.exec(rawTag.trim())
  return match?.[1] ?? null
}
