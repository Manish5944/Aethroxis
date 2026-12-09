/**
 * Static catalog of curated open-source Community MCP applications integrated
 * with Aethroxis over local stdio Model Context Protocol (MCP).
 *
 * Shared between Host (strict allowlist for binary discovery, MCP process launch,
 * and GitHub release checks) and Client (Community catalog cards and detail views).
 */

import type { PlatformCatalogItem } from './platform-integrations-types.ts'
import { COMMUNITY_ICON_URIS } from './community-icons-data.ts'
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
  /** Allowlisted GitHub owner/repository slug (`<owner>/<repo>`). */
  readonly repo: `${string}/${string}`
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
  'Video, Audio & 3D',
  'Documents & Productivity',
] as const

/** Strictly validated SemVer pattern matching `v0.25.3` or `0.25.3-rc.1`. */
const SEMVER_TAG_RE = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/

/**
 * Curated Community open-source Rust MCP platforms integrated via local MCP.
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
  {
    id: 'artcraft-photocraft',
    name: 'PhotoCraft',
    description: 'PhotoCraft open-source photo editor written from scratch in pure Rust, with layered workspace compositions and MCP editing tools.',
    category: 'Design, Creative & Media',
    url: 'https://github.com/storytold/photocraft',
    serverName: 'photocraft',
    cliCommand: 'photocraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/photocraft',
    baselineVersion: '0.24.4',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open PhotoCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.photocraft,
  },
  {
    id: 'artcraft-figcraft',
    name: 'FigCraft',
    description: 'FigCraft interface design and prototyping in pure Rust, with collaborative frames, components, and MCP workflows.',
    category: 'Design, Creative & Media',
    url: 'https://github.com/storytold/figcraft',
    serverName: 'figcraft',
    cliCommand: 'figcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/figcraft',
    baselineVersion: '0.20.0',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open FigCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.figcraft,
  },
  {
    id: 'artcraft-designcraft',
    name: 'DesignCraft',
    description: 'DesignCraft page and layout design editor written from scratch in pure Rust, with spreads and MCP publishing exports.',
    category: 'Design, Creative & Media',
    url: 'https://github.com/storytold/designcraft',
    serverName: 'designcraft',
    cliCommand: 'designcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/designcraft',
    baselineVersion: '0.22.0',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open DesignCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.designcraft,
  },
  {
    id: 'artcraft-anicraft',
    name: 'AniCraft',
    description: 'AniCraft 2D animation editor written from scratch in pure Rust, with frame timelines, onion-skinning, and MCP animation tools.',
    category: 'Design, Creative & Media',
    url: 'https://github.com/storytold/anicraft',
    serverName: 'anicraft',
    cliCommand: 'anicraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/anicraft',
    baselineVersion: '0.3.0',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open AniCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.anicraft,
  },
  {
    id: 'artcraft-texturecraft',
    name: 'TextureCraft',
    description: 'TextureCraft 3D texture painting workflow written from scratch in pure Rust, with layered PBR maps and MCP automation.',
    category: 'Design, Creative & Media',
    url: 'https://github.com/storytold/texturecraft',
    serverName: 'texturecraft',
    cliCommand: 'texturecraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/texturecraft',
    baselineVersion: '0.7.2',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open TextureCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.texturecraft,
  },
  {
    id: 'artcraft-lightcraft',
    name: 'LightCraft',
    description: 'LightCraft non-destructive photo library and raw developer built in pure Rust, drivable end to end by AI agents over MCP.',
    category: 'Design, Creative & Media',
    url: 'https://github.com/storytold/lightcraft',
    serverName: 'lightcraft',
    cliCommand: 'lightcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/lightcraft',
    baselineVersion: '0.22.0',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open LightCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.lightcraft,
  },
  {
    id: 'artcraft-materialcraft',
    name: 'MaterialCraft',
    description: 'MaterialCraft node-based procedural material designer built in pure Rust, with live PBR maps and MCP automation.',
    category: 'Design, Creative & Media',
    url: 'https://github.com/storytold/materialcraft',
    serverName: 'materialcraft',
    cliCommand: 'materialcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/materialcraft',
    baselineVersion: '0.5.0',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open MaterialCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.materialcraft,
  },
  {
    id: 'artcraft-effectcraft',
    name: 'EffectCraft',
    description: 'EffectCraft motion graphics and compositing tool in pure Rust, with node pipelines, keyframes, and MCP composition tools.',
    category: 'Video, Audio & 3D',
    url: 'https://github.com/storytold/effectcraft',
    serverName: 'effectcraft',
    cliCommand: 'effectcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/effectcraft',
    baselineVersion: '0.26.0',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open EffectCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.effectcraft,
  },
  {
    id: 'artcraft-filmcraft',
    name: 'FilmCraft',
    description: 'FilmCraft nonlinear video editor written from scratch in pure Rust, with multi-track timelines, cuts, and MCP automation.',
    category: 'Video, Audio & 3D',
    url: 'https://github.com/storytold/filmcraft',
    serverName: 'filmcraft',
    cliCommand: 'filmcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/filmcraft',
    baselineVersion: '0.21.1',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open FilmCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.filmcraft,
  },
  {
    id: 'artcraft-soundcraft',
    name: 'SoundCraft',
    description: 'SoundCraft open-source digital audio workstation (DAW) in pure Rust, with multi-track sequencing and WAV export over MCP.',
    category: 'Video, Audio & 3D',
    url: 'https://github.com/storytold/soundcraft',
    serverName: 'soundcraft',
    cliCommand: 'soundcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/soundcraft',
    baselineVersion: '0.21.0',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open SoundCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.soundcraft,
  },
  {
    id: 'artcraft-cadcraft',
    name: 'CADCraft',
    description: 'CADCraft clean-room computer-aided design and drafting application in pure Rust, with 2D/3D blueprints and MCP exports.',
    category: 'Video, Audio & 3D',
    url: 'https://github.com/storytold/cadcraft',
    serverName: 'cadcraft',
    cliCommand: 'cadcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/cadcraft',
    baselineVersion: '0.21.0',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open CADCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.cadcraft,
  },
  {
    id: 'artcraft-solidcraft',
    name: 'SolidCraft',
    description: 'SolidCraft parametric 3D CAD application built in pure Rust, with desktop, web, STL mesh generation, and MCP automation.',
    category: 'Video, Audio & 3D',
    url: 'https://github.com/tangency-labs/solidcraft',
    serverName: 'solidcraft',
    cliCommand: 'solidcraft-cli',
    cliArgs: ['mcp'],
    repo: 'tangency-labs/solidcraft',
    baselineVersion: '0.59.0',
    developer: 'Tangency Labs',
    commands: [{ name: 'open', description: 'Open SolidCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.solidcraft,
  },
  {
    id: 'artcraft-wordcraft',
    name: 'WordCraft',
    description: 'WordCraft open-source clean-room word processor in pure Rust, with structured documents, sections, and MCP formatting tools.',
    category: 'Documents & Productivity',
    url: 'https://github.com/storytold/wordcraft',
    serverName: 'wordcraft',
    cliCommand: 'wordcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/wordcraft',
    baselineVersion: '0.21.0',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open WordCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.wordcraft,
  },
  {
    id: 'artcraft-pdfcraft',
    name: 'PdfCraft',
    description: 'PdfCraft PDF reader and editor written from scratch in pure Rust, with multi-page PDF generation, inspection, and MCP tools.',
    category: 'Documents & Productivity',
    url: 'https://github.com/storytold/pdfcraft',
    serverName: 'pdfcraft',
    cliCommand: 'pdfcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/pdfcraft',
    baselineVersion: '0.23.2',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open PdfCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.pdfcraft,
  },
  {
    id: 'artcraft-deckcraft',
    name: 'DeckCraft',
    description: 'DeckCraft presentations and slide shows in pure Rust, with slide decks, speaker notes, HTML export, and MCP tools.',
    category: 'Documents & Productivity',
    url: 'https://github.com/storytold/deckcraft',
    serverName: 'deckcraft',
    cliCommand: 'deckcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/deckcraft',
    baselineVersion: '0.20.0',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open DeckCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.deckcraft,
  },
  {
    id: 'artcraft-gridcraft',
    name: 'GridCraft',
    description: 'GridCraft clean-room spreadsheet in pure Rust, with sheets, formulas, CSV export, and MCP automation.',
    category: 'Documents & Productivity',
    url: 'https://github.com/storytold/gridcraft',
    serverName: 'gridcraft',
    cliCommand: 'gridcraft-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/gridcraft',
    baselineVersion: '0.20.0',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open GridCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.gridcraft,
  },
  {
    id: 'artcraft-notecraft',
    name: 'NoteCraft',
    description: 'NoteCraft note taking and organization app rebuilt in pure Rust, with notebooks, sections, pages, and MCP tools.',
    category: 'Documents & Productivity',
    url: 'https://github.com/AlienTechSoftware/notecraft',
    serverName: 'notecraft',
    cliCommand: 'notecraft-cli',
    cliArgs: ['mcp'],
    repo: 'AlienTechSoftware/notecraft',
    baselineVersion: '0.0.31',
    developer: 'AlienTech Software',
    commands: [{ name: 'open', description: 'Open NoteCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.notecraft,
  },
  {
    id: 'artcraft-mailcraft',
    name: 'MailCraft',
    description: 'MailCraft mail, calendar, and contacts client in pure Rust, with draft composition, EML export, and MCP automation.',
    category: 'Documents & Productivity',
    url: 'https://github.com/UCSLabs/mailcraft',
    serverName: 'mailcraft',
    cliCommand: 'mailcraft-cli',
    cliArgs: ['mcp'],
    repo: 'UCSLabs/mailcraft',
    baselineVersion: '0.17.0',
    developer: 'UCSLabs',
    commands: [{ name: 'open', description: 'Open MailCraft and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS.mailcraft,
  },
  {
    id: 'artcraft-craft-anything',
    name: 'Craft Anything',
    description: 'Craft Anything studio for understanding software workflows and crafting custom multi-modal tools and MCP pipelines.',
    category: 'Documents & Productivity',
    url: 'https://github.com/storytold/craft-anything',
    serverName: 'craft-anything',
    cliCommand: 'craft-anything-cli',
    cliArgs: ['mcp'],
    repo: 'storytold/craft-anything',
    baselineVersion: '0.7.0',
    developer: 'ArtCraft · Storytold',
    commands: [{ name: 'open', description: 'Open Craft Anything and optionally a workspace file', usage: 'open [file]' }],
    iconUri: COMMUNITY_ICON_URIS['craft-anything'],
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
