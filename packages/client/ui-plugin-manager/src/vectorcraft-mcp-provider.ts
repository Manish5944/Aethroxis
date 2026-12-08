/**
 * Built-in Host Model Context Protocol (MCP) tool engine for VectorCraft
 * (`serverName: 'vectorcraft'`).
 *
 * Registers real `mcp__vectorcraft__*` tools directly onto `@aethroxis/tools`
 * so coding agents can create, edit, inspect, open, and export multi-layer
 * `.vec` and `.svg` vector illustration projects inside the active workspace
 * even before an external `vectorcraft-cli` binary is installed locally.
 */

import fs from 'node:fs/promises'
import path from 'node:path'
import type { Context } from '@aethroxis/cordis'
import { createMcpToolDefinition } from '@aethroxis/mcp-client'

/** Minimal runtime view of `@aethroxis/tools` registry accessed through `Context.get`. */
interface ToolsRegistryLike {
  register(definition: ReturnType<typeof createMcpToolDefinition>): () => void
}

/** Minimal runtime view of `@aethroxis/working-directory` resolved per agent execution. */
interface WorkingDirectoryLike {
  ensure(agent: unknown, signal: AbortSignal): Promise<string>
}

interface VectorElementSpec {
  readonly id: string
  readonly type: 'rect' | 'circle' | 'ellipse' | 'line' | 'polyline' | 'polygon' | 'path' | 'text' | 'group'
  readonly layer?: string | undefined
  readonly attrs?: Readonly<Record<string, string | number>> | undefined
  readonly text?: string | undefined
  readonly children?: readonly VectorElementSpec[] | undefined
}

interface VectorGradientStop {
  readonly offset: string
  readonly color: string
  readonly opacity?: number | undefined
}

interface VectorGradientSpec {
  readonly id: string
  readonly kind?: 'linear' | 'radial' | undefined
  readonly x1?: string | undefined
  readonly y1?: string | undefined
  readonly x2?: string | undefined
  readonly y2?: string | undefined
  readonly cx?: string | undefined
  readonly cy?: string | undefined
  readonly r?: string | undefined
  readonly stops: readonly VectorGradientStop[]
}

interface VectorLayerSpec {
  readonly name: string
  readonly visible?: boolean | undefined
  readonly opacity?: number | undefined
  readonly elements: readonly VectorElementSpec[]
}

interface VectorDocument {
  readonly format: 'vectorcraft-vec-v1'
  readonly title: string
  readonly width: number
  readonly height: number
  readonly background?: string | undefined
  readonly gradients: readonly VectorGradientSpec[]
  readonly layers: readonly VectorLayerSpec[]
  readonly updatedAt: string
}

/** Active built-in VectorCraft MCP tool registration handle. */
export interface BuiltinMcpRegistration {
  readonly serverName: 'vectorcraft'
  readonly toolNames: readonly string[]
  readonly dispose: () => void
}

const VALID_ELEMENT_TYPES = new Set([
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'path',
  'text',
  'group',
])

const ATTR_NAME_RE = /^[A-Za-z_:][A-Za-z0-9_.:-]{0,63}$/

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function serializeAttrs(attrs: Readonly<Record<string, string | number>> | undefined): string {
  if (!attrs) return ''
  const parts: string[] = []
  for (const [key, val] of Object.entries(attrs)) {
    if (!ATTR_NAME_RE.test(key)) continue
    parts.push(`${key}="${escapeXml(String(val))}"`)
  }
  return parts.length > 0 ? ` ${parts.join(' ')}` : ''
}

function renderElementSvg(el: VectorElementSpec, indent: string): string {
  const safeType = VALID_ELEMENT_TYPES.has(el.type) ? el.type : 'rect'
  const idAttr = ` id="${escapeXml(el.id)}"`
  const extraAttrs = serializeAttrs(el.attrs)
  if (safeType === 'group') {
    const body = (el.children ?? []).map(child => renderElementSvg(child, `${indent}  `)).join('\n')
    return `${indent}<g${idAttr}${extraAttrs}>\n${body}\n${indent}</g>`
  }
  if (safeType === 'text') {
    return `${indent}<text${idAttr}${extraAttrs}>${escapeXml(el.text ?? '')}</text>`
  }
  return `${indent}<${safeType}${idAttr}${extraAttrs} />`
}

function renderGradientSvg(grad: VectorGradientSpec): string {
  const stops = grad.stops
    .map((s) => {
      const op = s.opacity !== undefined ? ` stop-opacity="${s.opacity}"` : ''
      return `      <stop offset="${escapeXml(s.offset)}" stop-color="${escapeXml(s.color)}"${op} />`
    })
    .join('\n')
  if (grad.kind === 'radial') {
    const attrs = serializeAttrs({
      cx: grad.cx ?? '50%',
      cy: grad.cy ?? '50%',
      r: grad.r ?? '50%',
    })
    return `    <radialGradient id="${escapeXml(grad.id)}"${attrs}>\n${stops}\n    </radialGradient>`
  }
  const attrs = serializeAttrs({
    x1: grad.x1 ?? '0%',
    y1: grad.y1 ?? '0%',
    x2: grad.x2 ?? '100%',
    y2: grad.y2 ?? '100%',
  })
  return `    <linearGradient id="${escapeXml(grad.id)}"${attrs}>\n${stops}\n    </linearGradient>`
}

/** Compile a structured `.vec` document into standalone production SVG markup. */
export function renderVectorDocumentToSvg(doc: VectorDocument): string {
  const lines: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${doc.width}" height="${doc.height}" viewBox="0 0 ${doc.width} ${doc.height}">`,
    `  <title>${escapeXml(doc.title)}</title>`,
  ]
  if (doc.gradients.length > 0) {
    lines.push('  <defs>')
    for (const grad of doc.gradients) {
      lines.push(renderGradientSvg(grad))
    }
    lines.push('  </defs>')
  }
  if (doc.background !== undefined && doc.background !== '' && doc.background !== 'transparent') {
    lines.push(`  <rect id="artboard-background" width="${doc.width}" height="${doc.height}" fill="${escapeXml(doc.background)}" />`)
  }
  for (const layer of doc.layers) {
    if (layer.visible === false) continue
    const opAttr = layer.opacity !== undefined ? ` opacity="${layer.opacity}"` : ''
    lines.push(`  <g id="layer-${escapeXml(layer.name)}" data-layer="${escapeXml(layer.name)}"${opAttr}>`)
    for (const el of layer.elements) {
      lines.push(renderElementSvg(el, '    '))
    }
    lines.push('  </g>')
  }
  lines.push('</svg>', '')
  return lines.join('\n')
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

function resolveSafeWorkspacePath(root: string, rawPath: string): { readonly abs: string; readonly rel: string } {
  const cleaned = rawPath.trim()
  if (cleaned === '' || cleaned.includes('\0')) {
    throw new Error('VectorCraft: invalid file path')
  }
  const absRoot = path.resolve(root)
  const absTarget = path.resolve(absRoot, cleaned)
  const prefix = absRoot.endsWith(path.sep) ? absRoot : `${absRoot}${path.sep}`
  if (absTarget !== absRoot && !absTarget.startsWith(prefix)) {
    throw new Error(`VectorCraft: path "${rawPath}" escapes workspace directory`)
  }
  return { abs: absTarget, rel: path.relative(absRoot, absTarget).replaceAll('\\', '/') }
}

function siblingSvgPath(vecAbsPath: string): string {
  return vecAbsPath.endsWith('.vec') ? `${vecAbsPath.slice(0, -4)}.svg` : `${vecAbsPath}.svg`
}

async function readOrCreateVectorDoc(vecAbsPath: string, title = 'Untitled Artwork', width = 800, height = 600): Promise<VectorDocument> {
  try {
    const raw = await fs.readFile(vecAbsPath, 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed === 'object' && parsed !== null && 'format' in parsed && parsed.format === 'vectorcraft-vec-v1') {
      return parsed as VectorDocument
    }
  } catch {
    // Missing or non-JSON file initializes a new clean multi-layer document.
  }
  return {
    format: 'vectorcraft-vec-v1',
    title,
    width,
    height,
    gradients: [],
    layers: [{ name: 'Layer 1', visible: true, elements: [] }],
    updatedAt: new Date().toISOString(),
  }
}

interface PersistedVectorResult {
  readonly vecPath: string
  readonly svgPath: string
  readonly svg: string
}

async function persistVectorAndSvg(vecAbsPath: string, doc: VectorDocument): Promise<PersistedVectorResult> {
  await fs.mkdir(path.dirname(vecAbsPath), { recursive: true })
  const nextDoc: VectorDocument = { ...doc, updatedAt: new Date().toISOString() }
  await fs.writeFile(vecAbsPath, `${JSON.stringify(nextDoc, null, 2)}\n`, 'utf8')
  const svgAbs = vecAbsPath.endsWith('.svg') ? vecAbsPath : siblingSvgPath(vecAbsPath)
  const svg = renderVectorDocumentToSvg(nextDoc)
  await fs.writeFile(svgAbs, svg, 'utf8')
  return { vecPath: vecAbsPath, svgPath: svgAbs, svg }
}

function asUnknownArray(value: unknown): readonly unknown[] | null {
  return Array.isArray(value) ? (value as readonly unknown[]) : null
}

function parseElementsInput(raw: unknown): VectorElementSpec[] {
  const items = asUnknownArray(raw)
  if (!items) return []
  const result: VectorElementSpec[] = []
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    if (typeof item !== 'object' || item === null) continue
    const obj = item as Record<string, unknown>
    const rawType = typeof obj.type === 'string' && VALID_ELEMENT_TYPES.has(obj.type) ? obj.type : 'rect'
    const elType = rawType as VectorElementSpec['type']
    const id = typeof obj.id === 'string' && obj.id.trim() !== '' ? obj.id.trim() : `${elType}-${Date.now()}-${i}`
    const attrs: Record<string, string | number> = {}
    if (typeof obj.attrs === 'object' && obj.attrs !== null) {
      for (const [k, v] of Object.entries(obj.attrs as Record<string, unknown>)) {
        if (typeof v === 'string' || typeof v === 'number') {
          attrs[k] = v
        }
      }
    }
    const children = parseElementsInput(obj.children)
    result.push({
      id,
      type: elType,
      ...(typeof obj.layer === 'string' && obj.layer.trim() !== '' ? { layer: obj.layer.trim() } : {}),
      attrs,
      ...(typeof obj.text === 'string' ? { text: obj.text } : {}),
      ...(children.length > 0 ? { children } : {}),
    })
  }
  return result
}

function parseGradientsInput(raw: unknown): VectorGradientSpec[] {
  const items = asUnknownArray(raw)
  if (!items) return []
  const out: VectorGradientSpec[] = []
  for (const item of items) {
    if (typeof item !== 'object' || item === null) continue
    const obj = item as Record<string, unknown>
    const rawStops = asUnknownArray(obj.stops)
    if (typeof obj.id !== 'string' || !rawStops) continue
    const stops: VectorGradientStop[] = []
    for (const st of rawStops) {
      if (typeof st !== 'object' || st === null) continue
      const s = st as Record<string, unknown>
      if (typeof s.offset === 'string' && typeof s.color === 'string') {
        stops.push({
          offset: s.offset,
          color: s.color,
          ...(typeof s.opacity === 'number' ? { opacity: s.opacity } : {}),
        })
      }
    }
    if (stops.length === 0) continue
    out.push({
      id: obj.id,
      ...(obj.kind === 'radial' || obj.kind === 'linear' ? { kind: obj.kind } : {}),
      ...(typeof obj.x1 === 'string' ? { x1: obj.x1 } : {}),
      ...(typeof obj.y1 === 'string' ? { y1: obj.y1 } : {}),
      ...(typeof obj.x2 === 'string' ? { x2: obj.x2 } : {}),
      ...(typeof obj.y2 === 'string' ? { y2: obj.y2 } : {}),
      ...(typeof obj.cx === 'string' ? { cx: obj.cx } : {}),
      ...(typeof obj.cy === 'string' ? { cy: obj.cy } : {}),
      ...(typeof obj.r === 'string' ? { r: obj.r } : {}),
      stops,
    })
  }
  return out
}

function mcpTextResult(payload: Record<string, unknown>, message: string) {
  return {
    content: [{ type: 'text', text: message }],
    structuredContent: payload,
  }
}

/**
 * Register the built-in `mcp__vectorcraft__*` toolset onto `toolsScope` so agents
 * can create and edit real vector artwork inside the workspace immediately.
 * @param toolsScope - Host Cordis scope providing `tools` and optional `workingDirectory`.
 * @returns Handle holding registered tool names and a cleanup disposer.
 */
export function registerBuiltinVectorCraftMcp(toolsScope: Context): BuiltinMcpRegistration {
  const tools = toolsScope.get('tools') as ToolsRegistryLike | undefined
  if (!tools || typeof tools.register !== 'function') {
    return { serverName: 'vectorcraft', toolNames: [], dispose: () => undefined }
  }

  const specs: {
    readonly rawName: string
    readonly description: string
    readonly inputSchema: Record<string, unknown>
    readonly call: (args: Record<string, unknown>, exec: { readonly signal: AbortSignal }) => Promise<unknown>
  }[] = [
    {
      rawName: 'new_document',
      description: 'Create a new multi-layer VectorCraft artwork document (.vec + synchronized .svg) inside the active workspace.',
      inputSchema: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative workspace file path (e.g. design/logo.vec). Defaults to vectorcraft-project.vec.' },
          title: { type: 'string', description: 'Document title.' },
          width: { type: 'number', description: 'Artboard width in pixels (default 800).' },
          height: { type: 'number', description: 'Artboard height in pixels (default 600).' },
          background: { type: 'string', description: 'Optional background color hex/gradient url or "transparent".' },
          gradients: { type: 'array', description: 'Optional linear/radial gradient definitions.', items: { type: 'object' } },
          layers: { type: 'array', description: 'Optional initial layers with vector elements.', items: { type: 'object' } },
        },
      },
      async call(args, exec) {
        const root = await resolveWorkspaceRoot(toolsScope, exec)
        const target = resolveSafeWorkspacePath(root, typeof args.path === 'string' && args.path.trim() !== '' ? args.path : 'vectorcraft-project.vec')
        const width = typeof args.width === 'number' && args.width > 0 ? Math.round(args.width) : 800
        const height = typeof args.height === 'number' && args.height > 0 ? Math.round(args.height) : 600
        const title = typeof args.title === 'string' && args.title.trim() !== '' ? args.title.trim() : 'VectorCraft Artwork'
        const background = typeof args.background === 'string' ? args.background : undefined
        const gradients = parseGradientsInput(args.gradients)
        const layers: VectorLayerSpec[] = []
        if (Array.isArray(args.layers)) {
          for (const item of args.layers) {
            if (typeof item !== 'object' || item === null) continue
            const l = item as Record<string, unknown>
            layers.push({
              name: typeof l.name === 'string' && l.name.trim() !== '' ? l.name.trim() : `Layer ${layers.length + 1}`,
              visible: l.visible !== false,
              ...(typeof l.opacity === 'number' ? { opacity: l.opacity } : {}),
              elements: parseElementsInput(l.elements),
            })
          }
        }
        const doc: VectorDocument = {
          format: 'vectorcraft-vec-v1',
          title,
          width,
          height,
          ...(background !== undefined ? { background } : {}),
          gradients,
          layers: layers.length > 0 ? layers : [{ name: 'Layer 1', visible: true, elements: [] }],
          updatedAt: new Date().toISOString(),
        }
        const saved = await persistVectorAndSvg(target.abs, doc)
        const svgRel = path.relative(root, saved.svgPath).replaceAll('\\', '/')
        return mcpTextResult(
          { vecPath: target.rel, svgPath: svgRel, width, height, layerCount: doc.layers.length },
          `Created VectorCraft project at ${target.rel} (${width}x${height}) with synchronized preview SVG at ${svgRel}.`,
        )
      },
    },
    {
      rawName: 'add_elements',
      description: 'Add vector shapes, paths, typography, groups, or gradients onto layers in a VectorCraft .vec document and re-export its synchronized .svg.',
      inputSchema: {
        type: 'object',
        required: ['path', 'elements'],
        properties: {
          path: { type: 'string', description: 'Workspace path to the .vec project.' },
          layer: { type: 'string', description: 'Target layer name (created automatically if missing; default "Layer 1").' },
          gradients: { type: 'array', description: 'Additional gradient definitions to merge.', items: { type: 'object' } },
          elements: {
            type: 'array',
            description: 'Elements to append ({ id?, type: rect|circle|ellipse|line|polyline|polygon|path|text|group, attrs, text?, children? }).',
            items: { type: 'object' },
          },
        },
      },
      async call(args, exec) {
        const root = await resolveWorkspaceRoot(toolsScope, exec)
        const rawPath = typeof args.path === 'string' ? args.path : ''
        const target = resolveSafeWorkspacePath(root, rawPath)
        const existing = await readOrCreateVectorDoc(target.abs)
        const incoming = parseElementsInput(args.elements)
        const newGradients = parseGradientsInput(args.gradients)
        const mergedGradients = [...existing.gradients]
        for (const g of newGradients) {
          const idx = mergedGradients.findIndex(prev => prev.id === g.id)
          if (idx >= 0) mergedGradients[idx] = g
          else mergedGradients.push(g)
        }
        const defaultLayer = typeof args.layer === 'string' && args.layer.trim() !== '' ? args.layer.trim() : 'Layer 1'
        const layerMap = new Map<string, VectorLayerSpec>(existing.layers.map(l => [l.name, { ...l, elements: [...l.elements] }]))
        for (const el of incoming) {
          const targetLayer = el.layer ?? defaultLayer
          const current = layerMap.get(targetLayer) ?? { name: targetLayer, visible: true, elements: [] }
          layerMap.set(targetLayer, { ...current, elements: [...current.elements, el] })
        }
        const updated: VectorDocument = {
          ...existing,
          gradients: mergedGradients,
          layers: [...layerMap.values()],
        }
        const saved = await persistVectorAndSvg(target.abs, updated)
        const svgRel = path.relative(root, saved.svgPath).replaceAll('\\', '/')
        return mcpTextResult(
          { vecPath: target.rel, svgPath: svgRel, addedCount: incoming.length, layerCount: updated.layers.length },
          `Added ${incoming.length} vector element(s) to ${target.rel} and updated ${svgRel}.`,
        )
      },
    },
    {
      rawName: 'update_elements',
      description: 'Update attributes/text of existing vector elements by id or remove elements by id inside a .vec document.',
      inputSchema: {
        type: 'object',
        required: ['path'],
        properties: {
          path: { type: 'string', description: 'Workspace path to the .vec document.' },
          updates: {
            type: 'array',
            description: 'Element patches: { id, attrs?, text? }.',
            items: { type: 'object' },
          },
          removeIds: {
            type: 'array',
            description: 'Element ids to delete from the document.',
            items: { type: 'string' },
          },
        },
      },
      async call(args, exec) {
        const root = await resolveWorkspaceRoot(toolsScope, exec)
        const target = resolveSafeWorkspacePath(root, typeof args.path === 'string' ? args.path : '')
        const existing = await readOrCreateVectorDoc(target.abs)
        const removeSet = new Set(Array.isArray(args.removeIds) ? args.removeIds.filter((x): x is string => typeof x === 'string') : [])
        const patchMap = new Map<string, { attrs?: Record<string, string | number>; text?: string }>()
        if (Array.isArray(args.updates)) {
          for (const rawPatch of args.updates) {
            if (typeof rawPatch !== 'object' || rawPatch === null) continue
            const p = rawPatch as Record<string, unknown>
            if (typeof p.id !== 'string') continue
            const attrs: Record<string, string | number> = {}
            if (typeof p.attrs === 'object' && p.attrs !== null) {
              for (const [k, v] of Object.entries(p.attrs as Record<string, unknown>)) {
                if (typeof v === 'string' || typeof v === 'number') attrs[k] = v
              }
            }
            patchMap.set(p.id, {
              ...(Object.keys(attrs).length > 0 ? { attrs } : {}),
              ...(typeof p.text === 'string' ? { text: p.text } : {}),
            })
          }
        }
        const applyList = (list: readonly VectorElementSpec[]): VectorElementSpec[] =>
          list
            .filter(el => !removeSet.has(el.id))
            .map((el) => {
              const patch = patchMap.get(el.id)
              const children = el.children ? applyList(el.children) : undefined
              return {
                ...el,
                ...(patch?.attrs ? { attrs: { ...(el.attrs ?? {}), ...patch.attrs } } : {}),
                ...(patch?.text !== undefined ? { text: patch.text } : {}),
                ...(children !== undefined ? { children } : {}),
              }
            })
        const updated: VectorDocument = {
          ...existing,
          layers: existing.layers.map(l => ({ ...l, elements: applyList(l.elements) })),
        }
        const saved = await persistVectorAndSvg(target.abs, updated)
        const svgRel = path.relative(root, saved.svgPath).replaceAll('\\', '/')
        return mcpTextResult(
          { vecPath: target.rel, svgPath: svgRel, removed: removeSet.size, updated: patchMap.size },
          `Updated ${target.rel} (patched ${patchMap.size}, removed ${removeSet.size}) and regenerated ${svgRel}.`,
        )
      },
    },
    {
      rawName: 'inspect_document',
      description: 'Inspect artboard dimensions, gradients, layers, element IDs, and geometry inside a workspace .vec or .svg file.',
      inputSchema: {
        type: 'object',
        required: ['path'],
        properties: {
          path: { type: 'string', description: 'Workspace path to the .vec or .svg file.' },
        },
      },
      async call(args, exec) {
        const root = await resolveWorkspaceRoot(toolsScope, exec)
        const target = resolveSafeWorkspacePath(root, typeof args.path === 'string' ? args.path : '')
        const content = await fs.readFile(target.abs, 'utf8')
        if (target.abs.endsWith('.svg')) {
          return mcpTextResult(
            { path: target.rel, format: 'svg', bytes: Buffer.byteLength(content, 'utf8'), content },
            `SVG "${target.rel}" (${Buffer.byteLength(content, 'utf8')} bytes):\n${content.slice(0, 4000)}`,
          )
        }
        const doc = await readOrCreateVectorDoc(target.abs)
        const totalElements = doc.layers.reduce((sum, l) => sum + l.elements.length, 0)
        return mcpTextResult(
          { path: target.rel, title: doc.title, width: doc.width, height: doc.height, layers: doc.layers, gradients: doc.gradients },
          `VectorCraft "${doc.title}" (${doc.width}x${doc.height}, ${doc.layers.length} layers, ${totalElements} elements):\n${JSON.stringify(doc, null, 2)}`,
        )
      },
    },
    {
      rawName: 'export_svg',
      description: 'Export or compile a workspace VectorCraft .vec document into a clean standalone .svg file.',
      inputSchema: {
        type: 'object',
        required: ['path'],
        properties: {
          path: { type: 'string', description: 'Source .vec path in workspace.' },
          outPath: { type: 'string', description: 'Optional destination .svg path (defaults beside the .vec file).' },
        },
      },
      async call(args, exec) {
        const root = await resolveWorkspaceRoot(toolsScope, exec)
        const source = resolveSafeWorkspacePath(root, typeof args.path === 'string' ? args.path : '')
        const doc = await readOrCreateVectorDoc(source.abs)
        const outTarget = typeof args.outPath === 'string' && args.outPath.trim() !== ''
          ? resolveSafeWorkspacePath(root, args.outPath)
          : resolveSafeWorkspacePath(root, siblingSvgPath(source.rel))
        const svg = renderVectorDocumentToSvg(doc)
        await fs.mkdir(path.dirname(outTarget.abs), { recursive: true })
        await fs.writeFile(outTarget.abs, svg, 'utf8')
        return mcpTextResult(
          { source: source.rel, outPath: outTarget.rel, bytes: Buffer.byteLength(svg, 'utf8') },
          `Exported standalone SVG to ${outTarget.rel} (${Buffer.byteLength(svg, 'utf8')} bytes).`,
        )
      },
    },
    {
      rawName: 'open',
      description: 'Open VectorCraft on an existing workspace .vec or .svg file (or create a fresh artwork file if requested) for inspection and side-panel preview.',
      inputSchema: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Workspace .vec or .svg path to open (defaults to vectorcraft-project.vec).' },
          createIfMissing: { type: 'boolean', description: 'Create a blank 800x600 canvas if the file does not exist yet.' },
        },
      },
      async call(args, exec) {
        const root = await resolveWorkspaceRoot(toolsScope, exec)
        const target = resolveSafeWorkspacePath(root, typeof args.path === 'string' && args.path.trim() !== '' ? args.path : 'vectorcraft-project.vec')
        let exists = true
        try {
          await fs.access(target.abs)
        } catch {
          exists = false
        }
        if (!exists && args.createIfMissing === true) {
          const doc = await readOrCreateVectorDoc(target.abs)
          await persistVectorAndSvg(target.abs, doc)
          exists = true
        }
        if (!exists) {
          throw new Error(`VectorCraft: workspace file "${target.rel}" not found. Call mcp__vectorcraft__new_document or pass createIfMissing: true.`)
        }
        const svgAbs = target.abs.endsWith('.svg') ? target.abs : siblingSvgPath(target.abs)
        const svgRel = path.relative(root, svgAbs).replaceAll('\\', '/')
        return mcpTextResult(
          { vecPath: target.rel, svgPath: svgRel, workspaceRoot: root },
          `VectorCraft opened "${target.rel}" (SVG preview file: "${svgRel}").`,
        )
      },
    },
  ]

  const disposers: (() => void)[] = []
  const toolNames: string[] = []
  for (const spec of specs) {
    const publicName = `mcp__vectorcraft__${spec.rawName}`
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
    serverName: 'vectorcraft',
    toolNames,
    dispose: () => {
      for (const dispose of disposers) dispose()
    },
  }
}
