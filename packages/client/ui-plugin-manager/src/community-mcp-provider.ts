/**
 * Built-in Host Model Context Protocol (MCP) tool engine for curated Community
 * Rust applications (`serverName`: `anicraft`, `cadcraft`, `craft-anything`,
 * `deckcraft`, `designcraft`, `effectcraft`, `figcraft`, `filmcraft`, `gridcraft`,
 * `lightcraft`, `mailcraft`, `materialcraft`, `notecraft`, `pdfcraft`, `photocraft`,
 * `solidcraft`, `soundcraft`, `texturecraft`, `wordcraft`).
 *
 * Registers workspace-confined `mcp__<serverName>__*` tools directly onto
 * `@aethroxis/tools` so coding agents can create, edit, inspect, export, and
 * open native project documents inside the active workspace immediately upon install.
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import type { Context } from '@aethroxis/cordis'
import { createMcpToolDefinition } from '@aethroxis/mcp-client'

interface ToolsRegistryLike {
  register(definition: ReturnType<typeof createMcpToolDefinition>): () => void
}

interface WorkingDirectoryLike {
  ensure(agent: unknown, signal: AbortSignal): Promise<string>
}

/** Active built-in Community MCP tool registration handle. */
export interface BuiltinCommunityMcpRegistration {
  readonly serverName: string
  readonly toolNames: readonly string[]
  readonly dispose: () => void
}

interface CommunityDomainProfile {
  readonly platformId: string
  readonly serverName: string
  readonly displayName: string
  readonly projectExt: string
  readonly exportExt: string
  readonly itemNoun: string
  readonly defaultTitle: string
}

interface CommunityDocument {
  readonly format: string
  readonly appId: string
  readonly title: string
  readonly metadata: Readonly<Record<string, unknown>>
  readonly items: readonly Readonly<Record<string, unknown>>[]
  readonly updatedAt: string
}

const COMMUNITY_PROFILES: readonly CommunityDomainProfile[] = [
  { platformId: 'artcraft-photocraft', serverName: 'photocraft', displayName: 'PhotoCraft', projectExt: '.photo', exportExt: '.svg', itemNoun: 'layer', defaultTitle: 'PhotoCraft Composition' },
  { platformId: 'artcraft-figcraft', serverName: 'figcraft', displayName: 'FigCraft', projectExt: '.fig', exportExt: '.svg', itemNoun: 'node', defaultTitle: 'FigCraft Prototype' },
  { platformId: 'artcraft-designcraft', serverName: 'designcraft', displayName: 'DesignCraft', projectExt: '.des', exportExt: '.svg', itemNoun: 'spread', defaultTitle: 'DesignCraft Layout' },
  { platformId: 'artcraft-anicraft', serverName: 'anicraft', displayName: 'AniCraft', projectExt: '.ani', exportExt: '.svg', itemNoun: 'keyframe', defaultTitle: 'AniCraft Animation' },
  { platformId: 'artcraft-texturecraft', serverName: 'texturecraft', displayName: 'TextureCraft', projectExt: '.tex', exportExt: '.svg', itemNoun: 'channel', defaultTitle: 'TextureCraft Material' },
  { platformId: 'artcraft-lightcraft', serverName: 'lightcraft', displayName: 'LightCraft', projectExt: '.light', exportExt: '.svg', itemNoun: 'adjustment', defaultTitle: 'LightCraft Catalog' },
  { platformId: 'artcraft-materialcraft', serverName: 'materialcraft', displayName: 'MaterialCraft', projectExt: '.mat', exportExt: '.svg', itemNoun: 'node', defaultTitle: 'MaterialCraft Graph' },
  { platformId: 'artcraft-effectcraft', serverName: 'effectcraft', displayName: 'EffectCraft', projectExt: '.efx', exportExt: '.svg', itemNoun: 'effect', defaultTitle: 'EffectCraft Comp' },
  { platformId: 'artcraft-filmcraft', serverName: 'filmcraft', displayName: 'FilmCraft', projectExt: '.film', exportExt: '.json', itemNoun: 'clip', defaultTitle: 'FilmCraft Timeline' },
  { platformId: 'artcraft-soundcraft', serverName: 'soundcraft', displayName: 'SoundCraft', projectExt: '.daw', exportExt: '.wav', itemNoun: 'track', defaultTitle: 'SoundCraft Session' },
  { platformId: 'artcraft-cadcraft', serverName: 'cadcraft', displayName: 'CADCraft', projectExt: '.cad', exportExt: '.svg', itemNoun: 'entity', defaultTitle: 'CADCraft Blueprint' },
  { platformId: 'artcraft-solidcraft', serverName: 'solidcraft', displayName: 'SolidCraft', projectExt: '.solid', exportExt: '.stl', itemNoun: 'solid', defaultTitle: 'SolidCraft Assembly' },
  { platformId: 'artcraft-wordcraft', serverName: 'wordcraft', displayName: 'WordCraft', projectExt: '.word', exportExt: '.md', itemNoun: 'section', defaultTitle: 'WordCraft Document' },
  { platformId: 'artcraft-pdfcraft', serverName: 'pdfcraft', displayName: 'PdfCraft', projectExt: '.pdfc', exportExt: '.pdf', itemNoun: 'page', defaultTitle: 'PdfCraft Document' },
  { platformId: 'artcraft-deckcraft', serverName: 'deckcraft', displayName: 'DeckCraft', projectExt: '.deck', exportExt: '.html', itemNoun: 'slide', defaultTitle: 'DeckCraft Presentation' },
  { platformId: 'artcraft-gridcraft', serverName: 'gridcraft', displayName: 'GridCraft', projectExt: '.grid', exportExt: '.csv', itemNoun: 'row', defaultTitle: 'GridCraft Workbook' },
  { platformId: 'artcraft-notecraft', serverName: 'notecraft', displayName: 'NoteCraft', projectExt: '.note', exportExt: '.md', itemNoun: 'note', defaultTitle: 'NoteCraft Notebook' },
  { platformId: 'artcraft-mailcraft', serverName: 'mailcraft', displayName: 'MailCraft', projectExt: '.mail', exportExt: '.eml', itemNoun: 'message', defaultTitle: 'MailCraft Draft' },
  { platformId: 'artcraft-craft-anything', serverName: 'craft-anything', displayName: 'Craft Anything', projectExt: '.craft', exportExt: '.md', itemNoun: 'step', defaultTitle: 'Craft Anything Pipeline' },
]

const PROFILE_BY_PLATFORM_ID = new Map(COMMUNITY_PROFILES.map(profile => [profile.platformId, profile]))

function valueToText(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  if (value === null || value === undefined || typeof value === 'function' || typeof value === 'symbol') return ''
  return JSON.stringify(value)
}

function escapeXml(value: unknown): string {
  return valueToText(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function escapeHtml(value: unknown): string {
  return escapeXml(value).replaceAll("'", '&#39;')
}

function defaultProjectRelPath(profile: CommunityDomainProfile): string {
  return `${profile.serverName}-project${profile.projectExt}`
}

function siblingExportPath(profile: CommunityDomainProfile, projectAbsPath: string): string {
  if (projectAbsPath.endsWith(profile.projectExt)) {
    return `${projectAbsPath.slice(0, -profile.projectExt.length)}${profile.exportExt}`
  }
  return `${projectAbsPath}${profile.exportExt}`
}

async function resolveWorkspaceRoot(
  toolsScope: Context,
  execution: { readonly signal: AbortSignal },
): Promise<string> {
  const holder = execution as { readonly signal: AbortSignal; readonly agent?: unknown }
  if (holder.agent !== undefined) {
    const wd = toolsScope.get('workingDirectory') as WorkingDirectoryLike | undefined
    if (wd !== undefined && typeof wd.ensure === 'function') {
      return wd.ensure(holder.agent, execution.signal)
    }
  }
  return process.cwd()
}

function resolveSafeWorkspacePath(
  displayName: string,
  root: string,
  rawPath: string,
): { readonly abs: string; readonly rel: string } {
  const cleaned = rawPath.trim()
  if (cleaned === '' || cleaned.includes('\0')) {
    throw new Error(`${displayName}: invalid file path`)
  }
  const absRoot = path.resolve(root)
  const absTarget = path.resolve(absRoot, cleaned)
  const prefix = absRoot.endsWith(path.sep) ? absRoot : `${absRoot}${path.sep}`
  if (absTarget !== absRoot && !absTarget.startsWith(prefix)) {
    throw new Error(`${displayName}: path "${rawPath}" escapes workspace directory`)
  }
  return { abs: absTarget, rel: path.relative(absRoot, absTarget).replaceAll('\\', '/') }
}

function sanitizeItems(rawItems: unknown, prefix: string): readonly Readonly<Record<string, unknown>>[] {
  if (!Array.isArray(rawItems)) return []
  const items: Record<string, unknown>[] = []
  for (const item of rawItems) {
    if (typeof item !== 'object' || item === null) continue
    const obj = item as Record<string, unknown>
    const id = typeof obj.id === 'string' && obj.id.trim() !== ''
      ? obj.id.trim()
      : `${prefix}-${String(items.length + 1)}`
    items.push({ ...obj, id })
  }
  return items
}

function sanitizeMetadata(raw: unknown): Readonly<Record<string, unknown>> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
  return { ...(raw as Record<string, unknown>) }
}

function renderMinimalPdf(title: string, items: readonly Readonly<Record<string, unknown>>[]): Buffer {
  const lines = [title, ...items.map((item, idx) => {
    const text = typeof item.text === 'string'
      ? item.text
      : (typeof item.title === 'string' ? item.title : JSON.stringify(item))
    return `${String(idx + 1)}. ${text}`
  })]
  const escaped = lines
    .slice(0, 24)
    .map((line, i) => `BT /F1 12 Tf 54 ${String(740 - i * 24)} Td (${line.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)')}) Tj ET`)
    .join('\n')
  const stream = `${escaped}\n`
  const objs = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj\n',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
    `5 0 obj << /Length ${String(Buffer.byteLength(stream, 'utf8'))} >> stream\n${stream}endstream\nendobj\n`,
  ]
  const header = '%PDF-1.4\n'
  const offsets: number[] = []
  let offset = Buffer.byteLength(header, 'utf8')
  for (const obj of objs) {
    offsets.push(offset)
    offset += Buffer.byteLength(obj, 'utf8')
  }
  const xref = [
    'xref',
    `0 ${String(objs.length + 1)}`,
    '0000000000 65535 f ',
    ...offsets.map(o => `${String(o).padStart(10, '0')} 00000 n `),
    `trailer << /Size ${String(objs.length + 1)} /Root 1 0 R >>`,
    'startxref',
    String(offset),
    '%%EOF\n',
  ].join('\n')
  return Buffer.from(header + objs.join('') + xref, 'utf8')
}

function renderMinimalWav(doc: CommunityDocument): Buffer {
  const sampleRate = 22050
  const durationSec = Math.max(0.25, Math.min(2, Number(doc.metadata.durationSeconds ?? 0.5)))
  const sampleCount = Math.floor(sampleRate * durationSec)
  const dataSize = sampleCount * 2
  const buf = Buffer.alloc(44 + dataSize)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + dataSize, 4)
  buf.write('WAVE', 8)
  buf.write('fmt ', 12)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(sampleRate, 24)
  buf.writeUInt32LE(sampleRate * 2, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(dataSize, 40)
  const baseHz = typeof doc.items[0]?.freq === 'number' ? doc.items[0].freq : 440
  for (let i = 0; i < sampleCount; i += 1) {
    const sample = Math.round(Math.sin((2 * Math.PI * baseHz * i) / sampleRate) * 0.25 * 32767)
    buf.writeInt16LE(sample, 44 + i * 2)
  }
  return buf
}

const SVG_SHAPE_TAGS = new Set(['rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'text', 'group', 'frame'])
const SAFE_SVG_ATTR_NAME = /^[A-Za-z_:-][A-Za-z0-9_.:-]*$/
const MAX_SVG_DEPTH = 16

function serializeSvgAttrs(attrs: Readonly<Record<string, unknown>>): string {
  const parts: string[] = []
  for (const [key, val] of Object.entries(attrs)) {
    if (!SAFE_SVG_ATTR_NAME.test(key) || key.toLowerCase().startsWith('on')) continue
    if (typeof val === 'string' || typeof val === 'number') {
      parts.push(`${key}="${escapeXml(val)}"`)
    }
  }
  return parts.length > 0 ? ` ${parts.join(' ')}` : ''
}

function renderSvgShapeItem(
  item: Readonly<Record<string, unknown>>,
  indent: string,
  depth: number,
): string | null {
  if (depth > MAX_SVG_DEPTH) return null
  const rawType = typeof item.type === 'string' ? item.type.toLowerCase() : (typeof item.d === 'string' ? 'path' : '')
  if (!SVG_SHAPE_TAGS.has(rawType)) return null

  const attrsSource: Record<string, unknown> = {}
  const nestedAttrs = sanitizeMetadata(item.attrs)
  for (const [k, v] of Object.entries(nestedAttrs)) {
    attrsSource[k] = v
  }
  for (const field of ['x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'points', 'd', 'fill', 'stroke', 'stroke-width', 'strokeWidth', 'opacity', 'transform', 'font-size', 'fontSize', 'font-family', 'text-anchor']) {
    if (item[field] !== undefined && attrsSource[field] === undefined) {
      const normalizedKey = field === 'strokeWidth' ? 'stroke-width' : (field === 'fontSize' ? 'font-size' : field)
      attrsSource[normalizedKey] = item[field]
    }
  }
  if (typeof item.id === 'string' && attrsSource.id === undefined) {
    attrsSource.id = item.id
  }

  const tag = rawType === 'group' || rawType === 'frame' ? 'g' : rawType
  const attrText = serializeSvgAttrs(attrsSource)
  if (tag === 'text') {
    const label = typeof item.text === 'string' ? item.text : (typeof item.title === 'string' ? item.title : '')
    return `${indent}<text${attrText}>${escapeXml(label)}</text>`
  }
  if (tag === 'g') {
    const children: string[] = []
    if (rawType === 'frame' && (typeof attrsSource.width === 'number' || typeof attrsSource.fill === 'string')) {
      const fx = typeof attrsSource.x === 'number' ? attrsSource.x : 0
      const fy = typeof attrsSource.y === 'number' ? attrsSource.y : 0
      const fw = typeof attrsSource.width === 'number' ? attrsSource.width : 320
      const fh = typeof attrsSource.height === 'number' ? attrsSource.height : 200
      const ffill = typeof attrsSource.fill === 'string' ? attrsSource.fill : '#ffffff'
      const fstroke = typeof attrsSource.stroke === 'string' ? attrsSource.stroke : '#e5e7eb'
      children.push(`${indent}  <rect x="${String(fx)}" y="${String(fy)}" width="${String(fw)}" height="${String(fh)}" rx="8" fill="${escapeXml(ffill)}" stroke="${escapeXml(fstroke)}"/>`)
    }
    if (Array.isArray(item.children)) {
      const list: unknown[] = item.children
      for (const childRaw of list) {
        const childObj = sanitizeMetadata(childRaw)
        const rendered = renderSvgShapeItem(childObj, `${indent}  `, depth + 1)
        if (rendered !== null) children.push(rendered)
      }
    }
    return `${indent}<g${attrText}>\n${children.join('\n')}\n${indent}</g>`
  }
  return `${indent}<${tag}${attrText}/>`
}

function appendStlBox(lines: string[], x0: number, y0: number, z0: number, w: number, h: number, d: number): void {
  const x1 = x0 + w
  const y1 = y0 + h
  const z1 = z0 + d
  type Vec3 = readonly [number, number, number]
  const tri = (nx: number, ny: number, nz: number, a: Vec3, b: Vec3, c: Vec3): void => {
    lines.push(
      `  facet normal ${String(nx)} ${String(ny)} ${String(nz)}`,
      '    outer loop',
      `      vertex ${String(a[0])} ${String(a[1])} ${String(a[2])}`,
      `      vertex ${String(b[0])} ${String(b[1])} ${String(b[2])}`,
      `      vertex ${String(c[0])} ${String(c[1])} ${String(c[2])}`,
      '    endloop',
      '  endfacet',
    )
  }
  tri(0, 0, -1, [x0, y0, z0], [x1, y1, z0], [x1, y0, z0])
  tri(0, 0, -1, [x0, y0, z0], [x0, y1, z0], [x1, y1, z0])
  tri(0, 0, 1, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1])
  tri(0, 0, 1, [x0, y0, z1], [x1, y1, z1], [x0, y1, z1])
  tri(0, -1, 0, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1])
  tri(0, -1, 0, [x0, y0, z0], [x1, y0, z1], [x0, y0, z1])
  tri(0, 1, 0, [x0, y1, z0], [x1, y1, z1], [x1, y1, z0])
  tri(0, 1, 0, [x0, y1, z0], [x0, y1, z1], [x1, y1, z1])
  tri(-1, 0, 0, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1])
  tri(-1, 0, 0, [x0, y0, z0], [x0, y1, z1], [x0, y1, z0])
  tri(1, 0, 0, [x1, y0, z0], [x1, y1, z1], [x1, y0, z1])
  tri(1, 0, 0, [x1, y0, z0], [x1, y1, z0], [x1, y1, z1])
}

function renderMinimalStl(doc: CommunityDocument): Buffer {
  const label = doc.title.replace(/[^A-Za-z0-9_-]/g, '_') || 'solidcraft'
  const lines = [`solid ${label}`]
  if (doc.items.length === 0) {
    appendStlBox(lines, 0, 0, 0, 10, 10, 10)
  } else {
    doc.items.forEach((item, idx) => {
      const w = typeof item.width === 'number' && item.width > 0 ? item.width : 10
      const h = typeof item.height === 'number' && item.height > 0 ? item.height : 10
      const d = typeof item.depth === 'number' && item.depth > 0 ? item.depth : 10
      const x = typeof item.x === 'number' ? item.x : idx * (w + 4)
      const y = typeof item.y === 'number' ? item.y : 0
      const z = typeof item.z === 'number' ? item.z : 0
      appendStlBox(lines, x, y, z, w, h, d)
    })
  }
  lines.push(`endsolid ${label}`, '')
  return Buffer.from(lines.join('\n'), 'utf8')
}

function renderDomainExport(profile: CommunityDomainProfile, doc: CommunityDocument): Buffer {
  if (profile.exportExt === '.pdf') {
    return renderMinimalPdf(doc.title, doc.items)
  }
  if (profile.exportExt === '.wav') {
    return renderMinimalWav(doc)
  }
  if (profile.exportExt === '.stl') {
    return renderMinimalStl(doc)
  }
  if (profile.exportExt === '.csv') {
    const rows = doc.items.length > 0
      ? doc.items.map(item => Object.values(item).map(v => `"${valueToText(v).replaceAll('"', '""')}"`).join(','))
      : ['id,value']
    return Buffer.from(`${rows.join('\n')}\n`, 'utf8')
  }
  if (profile.exportExt === '.eml') {
    const from = typeof doc.metadata.from === 'string' ? doc.metadata.from : 'agent@aethroxis.local'
    const to = typeof doc.metadata.to === 'string' ? doc.metadata.to : 'recipient@aethroxis.local'
    const body = doc.items.map(i => valueToText(i.body ?? i.text ?? '')).filter(Boolean).join('\n\n') || doc.title
    return Buffer.from(`From: ${from}\r\nTo: ${to}\r\nSubject: ${doc.title}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${body}\r\n`, 'utf8')
  }
  if (profile.exportExt === '.html') {
    const slides = doc.items.map((item, idx) =>
      `<section data-slide="${String(idx + 1)}"><h2>${escapeHtml(item.title ?? `${profile.itemNoun} ${String(idx + 1)}`)}</h2><p>${escapeHtml(item.text ?? item.content ?? '')}</p></section>`,
    ).join('\n')
    return Buffer.from(`<!doctype html>\n<html><head><meta charset="utf-8"><title>${escapeHtml(doc.title)}</title></head><body><h1>${escapeHtml(doc.title)}</h1>\n${slides}\n</body></html>\n`, 'utf8')
  }
  if (profile.exportExt === '.md') {
    const body = doc.items.map((item, idx) => {
      const heading = typeof item.title === 'string' ? item.title : `${profile.itemNoun} ${String(idx + 1)}`
      const text = typeof item.text === 'string' ? item.text : (typeof item.content === 'string' ? item.content : JSON.stringify(item))
      return `## ${heading}\n\n${text}\n`
    }).join('\n')
    return Buffer.from(`# ${doc.title}\n\n${body}`, 'utf8')
  }
  if (profile.exportExt === '.json') {
    return Buffer.from(`${JSON.stringify(doc, null, 2)}\n`, 'utf8')
  }

  // Visual apps (.svg preview export): render vector/UI primitives when specified, else item cards
  const width = typeof doc.metadata.width === 'number' && doc.metadata.width > 0 ? Math.round(doc.metadata.width) : 800
  const height = typeof doc.metadata.height === 'number' && doc.metadata.height > 0 ? Math.round(doc.metadata.height) : 600
  const bg = typeof doc.metadata.background === 'string' ? doc.metadata.background : '#ffffff'
  const hasShapes = doc.items.some((item) => {
    const rawType = typeof item.type === 'string' ? item.type.toLowerCase() : (typeof item.d === 'string' ? 'path' : '')
    return SVG_SHAPE_TAGS.has(rawType)
  })
  const nodes = doc.items.map((item, idx) => {
    const shapeSvg = renderSvgShapeItem(item, '  ', 0)
    if (shapeSvg !== null) return shapeSvg
    const label = escapeXml(item.name ?? item.title ?? item.id ?? `${profile.itemNoun}-${String(idx + 1)}`)
    const y = (hasShapes ? 44 : 72) + idx * 36
    return `  <g data-item-id="${escapeXml(item.id)}"><rect x="32" y="${String(y - 20)}" width="${String(Math.max(160, width - 64))}" height="28" rx="6" fill="#f3f4f6" stroke="#d1d5db"/><text x="48" y="${String(y)}" font-family="sans-serif" font-size="13" fill="#111827">${label}</text></g>`
  }).join('\n')
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}" viewBox="0 0 ${String(width)} ${String(height)}">`,
    `  <title>${escapeXml(doc.title)}</title>`,
    `  <rect width="${String(width)}" height="${String(height)}" fill="${escapeXml(bg)}"/>`,
    ...(hasShapes ? [] : [`  <text x="32" y="36" font-family="sans-serif" font-size="18" font-weight="600" fill="#111827">${escapeXml(doc.title)}</text>`]),
    nodes,
    '</svg>',
    '',
  ].join('\n')
  return Buffer.from(svg, 'utf8')
}

async function readOrCreateDoc(profile: CommunityDomainProfile, absPath: string, title?: string): Promise<CommunityDocument> {
  try {
    const raw = await fs.readFile(absPath, 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed === 'object' && parsed !== null && 'appId' in parsed && parsed.appId === profile.platformId) {
      return parsed as CommunityDocument
    }
  } catch {
    // Missing or non-JSON project initializes a fresh document cleanly.
  }
  return {
    format: `${profile.serverName}-v1`,
    appId: profile.platformId,
    title: title ?? profile.defaultTitle,
    metadata: {},
    items: [],
    updatedAt: new Date().toISOString(),
  }
}

async function persistProjectAndExport(
  profile: CommunityDomainProfile,
  absPath: string,
  doc: CommunityDocument,
): Promise<{ readonly exportAbsPath: string }> {
  await fs.mkdir(path.dirname(absPath), { recursive: true })
  await fs.writeFile(absPath, `${JSON.stringify(doc, null, 2)}\n`, 'utf8')
  const exportAbsPath = siblingExportPath(profile, absPath)
  await fs.writeFile(exportAbsPath, renderDomainExport(profile, doc))
  return { exportAbsPath }
}

function mcpTextResult(payload: Record<string, unknown>, message: string) {
  return {
    content: [{ type: 'text', text: message }],
    structuredContent: payload,
  }
}

/**
 * Register built-in workspace-confined `mcp__<serverName>__*` tools onto `toolsScope`
 * for an allowlisted Community Rust application other than VectorCraft.
 * @param toolsScope - Host Cordis scope providing `tools` and optional `workingDirectory`.
 * @param platformId - Allowlisted Community platform id (e.g. `artcraft-photocraft`).
 * @returns Handle holding registered tool names and a cleanup disposer.
 */
export function registerBuiltinCommunityMcp(toolsScope: Context, platformId: string): BuiltinCommunityMcpRegistration {
  const profile = PROFILE_BY_PLATFORM_ID.get(platformId)
  if (!profile) {
    return { serverName: platformId, toolNames: [], dispose: () => undefined }
  }
  const tools = toolsScope.get('tools') as ToolsRegistryLike | undefined
  if (!tools || typeof tools.register !== 'function') {
    return { serverName: profile.serverName, toolNames: [], dispose: () => undefined }
  }

  const defaultPath = defaultProjectRelPath(profile)
  const specs: {
    readonly rawName: string
    readonly description: string
    readonly inputSchema: Record<string, unknown>
    readonly call: (args: Record<string, unknown>, exec: { readonly signal: AbortSignal }) => Promise<unknown>
  }[] = [
    {
      rawName: 'new_document',
      description: `Create a new ${profile.displayName} workspace project (${profile.projectExt} + exported ${profile.exportExt}).`,
      inputSchema: {
        type: 'object',
        properties: {
          path: { type: 'string', description: `Relative workspace path (defaults to ${defaultPath}).` },
          title: { type: 'string', description: 'Document or project title.' },
          metadata: { type: 'object', description: 'Optional project settings/dimensions metadata.' },
          items: { type: 'array', description: `Optional initial ${profile.itemNoun} entries.`, items: { type: 'object' } },
        },
      },
      async call(args, exec) {
        const root = await resolveWorkspaceRoot(toolsScope, exec)
        const target = resolveSafeWorkspacePath(
          profile.displayName,
          root,
          typeof args.path === 'string' && args.path.trim() !== '' ? args.path : defaultPath,
        )
        const doc: CommunityDocument = {
          format: `${profile.serverName}-v1`,
          appId: profile.platformId,
          title: typeof args.title === 'string' && args.title.trim() !== '' ? args.title.trim() : profile.defaultTitle,
          metadata: sanitizeMetadata(args.metadata),
          items: sanitizeItems(args.items, profile.itemNoun),
          updatedAt: new Date().toISOString(),
        }
        const saved = await persistProjectAndExport(profile, target.abs, doc)
        const exportRel = path.relative(root, saved.exportAbsPath).replaceAll('\\', '/')
        return mcpTextResult(
          { projectPath: target.rel, exportPath: exportRel, itemCount: doc.items.length },
          `Created ${profile.displayName} project at ${target.rel} with ${profile.exportExt} export at ${exportRel}.`,
        )
      },
    },
    {
      rawName: 'add_items',
      description: `Append ${profile.itemNoun} entries into a ${profile.displayName} workspace project and regenerate ${profile.exportExt}.`,
      inputSchema: {
        type: 'object',
        required: ['path', 'items'],
        properties: {
          path: { type: 'string', description: `Workspace path to the ${profile.projectExt} file.` },
          items: { type: 'array', description: `${profile.itemNoun} objects to add.`, items: { type: 'object' } },
        },
      },
      async call(args, exec) {
        const root = await resolveWorkspaceRoot(toolsScope, exec)
        const target = resolveSafeWorkspacePath(profile.displayName, root, typeof args.path === 'string' ? args.path : defaultPath)
        const doc = await readOrCreateDoc(profile, target.abs)
        const appended = sanitizeItems(args.items, `${profile.itemNoun}-${String(doc.items.length + 1)}`)
        const nextDoc: CommunityDocument = {
          ...doc,
          items: [...doc.items, ...appended],
          updatedAt: new Date().toISOString(),
        }
        const saved = await persistProjectAndExport(profile, target.abs, nextDoc)
        const exportRel = path.relative(root, saved.exportAbsPath).replaceAll('\\', '/')
        return mcpTextResult(
          { projectPath: target.rel, exportPath: exportRel, addedCount: appended.length, totalItems: nextDoc.items.length },
          `Added ${String(appended.length)} ${profile.itemNoun}(s) to ${target.rel} and updated ${exportRel}.`,
        )
      },
    },
    {
      rawName: 'update_document',
      description: `Update title, metadata, or replace/remove ${profile.itemNoun} entries by id in a ${profile.displayName} workspace project.`,
      inputSchema: {
        type: 'object',
        required: ['path'],
        properties: {
          path: { type: 'string', description: `Workspace path to the ${profile.projectExt} file.` },
          title: { type: 'string', description: 'Optional updated document title.' },
          metadata: { type: 'object', description: 'Metadata fields to merge.' },
          updates: { type: 'array', description: 'Patch objects matching { id, ...fields }.', items: { type: 'object' } },
          removeIds: { type: 'array', description: 'Item ids to remove.', items: { type: 'string' } },
        },
      },
      async call(args, exec) {
        const root = await resolveWorkspaceRoot(toolsScope, exec)
        const target = resolveSafeWorkspacePath(profile.displayName, root, typeof args.path === 'string' ? args.path : defaultPath)
        const doc = await readOrCreateDoc(profile, target.abs)
        const removeSet = new Set(Array.isArray(args.removeIds) ? args.removeIds.filter((x): x is string => typeof x === 'string') : [])
        const patchMap = new Map<string, Readonly<Record<string, unknown>>>()
        if (Array.isArray(args.updates)) {
          const updates: unknown[] = args.updates
          for (const raw of updates) {
            const entry = sanitizeMetadata(raw)
            if (typeof entry.id === 'string') {
              patchMap.set(entry.id, entry)
            }
          }
        }
        const nextItems = doc.items
          .filter(item => typeof item.id !== 'string' || !removeSet.has(item.id))
          .map((item) => {
            const patch = typeof item.id === 'string' ? patchMap.get(item.id) : undefined
            return patch ? { ...item, ...patch, id: item.id } : item
          })
        const nextDoc: CommunityDocument = {
          ...doc,
          ...(typeof args.title === 'string' && args.title.trim() !== '' ? { title: args.title.trim() } : {}),
          metadata: { ...doc.metadata, ...sanitizeMetadata(args.metadata) },
          items: nextItems,
          updatedAt: new Date().toISOString(),
        }
        const saved = await persistProjectAndExport(profile, target.abs, nextDoc)
        const exportRel = path.relative(root, saved.exportAbsPath).replaceAll('\\', '/')
        return mcpTextResult(
          { projectPath: target.rel, exportPath: exportRel, totalItems: nextItems.length },
          `Updated ${target.rel} (${String(nextItems.length)} ${profile.itemNoun}(s)) and regenerated ${exportRel}.`,
        )
      },
    },
    {
      rawName: 'inspect_document',
      description: `Inspect ${profile.displayName} project structure, metadata, ${profile.itemNoun} entries, or exported ${profile.exportExt} files in the workspace.`,
      inputSchema: {
        type: 'object',
        required: ['path'],
        properties: {
          path: { type: 'string', description: `Workspace path to the ${profile.projectExt} or exported ${profile.exportExt} file.` },
        },
      },
      async call(args, exec) {
        const root = await resolveWorkspaceRoot(toolsScope, exec)
        const target = resolveSafeWorkspacePath(profile.displayName, root, typeof args.path === 'string' ? args.path : defaultPath)
        await fs.access(target.abs)
        if (target.abs.endsWith(profile.exportExt)) {
          const buf = await fs.readFile(target.abs)
          const isBinary = profile.exportExt === '.pdf' || profile.exportExt === '.wav'
          const preview = isBinary ? `<binary ${profile.exportExt} ${String(buf.byteLength)} bytes>` : buf.toString('utf8').slice(0, 4000)
          return mcpTextResult(
            { path: target.rel, format: profile.exportExt.slice(1), bytes: buf.byteLength, ...(isBinary ? {} : { content: preview }) },
            `${profile.displayName} export "${target.rel}" (${String(buf.byteLength)} bytes):\n${preview}`,
          )
        }
        const doc = await readOrCreateDoc(profile, target.abs)
        return mcpTextResult(
          { path: target.rel, title: doc.title, metadata: doc.metadata, items: doc.items },
          `${profile.displayName} "${doc.title}" (${String(doc.items.length)} ${profile.itemNoun}(s)):\n${JSON.stringify(doc, null, 2)}`,
        )
      },
    },
    {
      rawName: 'export_output',
      description: `Export a workspace ${profile.displayName} ${profile.projectExt} project to ${profile.exportExt}.`,
      inputSchema: {
        type: 'object',
        required: ['path'],
        properties: {
          path: { type: 'string', description: `Source ${profile.projectExt} path in workspace.` },
          outPath: { type: 'string', description: `Optional destination ${profile.exportExt} path.` },
        },
      },
      async call(args, exec) {
        const root = await resolveWorkspaceRoot(toolsScope, exec)
        const source = resolveSafeWorkspacePath(profile.displayName, root, typeof args.path === 'string' ? args.path : defaultPath)
        const doc = await readOrCreateDoc(profile, source.abs)
        const outTarget = typeof args.outPath === 'string' && args.outPath.trim() !== ''
          ? resolveSafeWorkspacePath(profile.displayName, root, args.outPath)
          : resolveSafeWorkspacePath(profile.displayName, root, path.relative(root, siblingExportPath(profile, source.abs)))
        const bytes = renderDomainExport(profile, doc)
        await fs.mkdir(path.dirname(outTarget.abs), { recursive: true })
        await fs.writeFile(outTarget.abs, bytes)
        return mcpTextResult(
          { source: source.rel, outPath: outTarget.rel, bytes: bytes.byteLength },
          `Exported ${profile.displayName} output to ${outTarget.rel} (${String(bytes.byteLength)} bytes).`,
        )
      },
    },
    {
      rawName: 'open',
      description: `Open a ${profile.displayName} workspace file (or initialize it when createIfMissing is true).`,
      inputSchema: {
        type: 'object',
        properties: {
          path: { type: 'string', description: `Workspace path to open (defaults to ${defaultPath}).` },
          createIfMissing: { type: 'boolean', description: 'Create an initial project file if missing.' },
        },
      },
      async call(args, exec) {
        const root = await resolveWorkspaceRoot(toolsScope, exec)
        const target = resolveSafeWorkspacePath(
          profile.displayName,
          root,
          typeof args.path === 'string' && args.path.trim() !== '' ? args.path : defaultPath,
        )
        let exists = true
        try {
          await fs.access(target.abs)
        } catch {
          exists = false
        }
        if (!exists && args.createIfMissing === true) {
          const doc = await readOrCreateDoc(profile, target.abs)
          await persistProjectAndExport(profile, target.abs, doc)
          exists = true
        }
        if (!exists) {
          throw new Error(`${profile.displayName}: workspace file "${target.rel}" not found. Call mcp__${profile.serverName}__new_document or pass createIfMissing: true.`)
        }
        const exportRel = path.relative(root, siblingExportPath(profile, target.abs)).replaceAll('\\', '/')
        return mcpTextResult(
          { projectPath: target.rel, exportPath: exportRel, workspaceRoot: root },
          `${profile.displayName} opened "${target.rel}" (export: "${exportRel}").`,
        )
      },
    },
  ]

  const disposers: (() => void)[] = []
  const toolNames: string[] = []
  for (const spec of specs) {
    const publicName = `mcp__${profile.serverName}__${spec.rawName}`
    const def = createMcpToolDefinition(toolsScope, {
      name: publicName,
      rawName: spec.rawName,
      description: spec.description,
      inputSchema: spec.inputSchema,
      call: spec.call,
    })
    disposers.push(tools.register(def))
    toolNames.push(publicName)
  }

  return {
    serverName: profile.serverName,
    toolNames,
    dispose: () => {
      for (const dispose of disposers) dispose()
    },
  }
}
