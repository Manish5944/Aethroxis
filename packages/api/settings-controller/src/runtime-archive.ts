/**
 * Pure-Node safe archive extraction (`.tar.gz`, `.zip`) and SHA-256 hashing
 * modeled on OpenBot's provider runtime archive utilities.
 *
 * @module @aethroxis/api-settings-controller/src/runtime-archive.ts
 */

import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { gunzipSync, inflateRawSync } from 'node:zlib'

/** Options configuring archive tree extraction. */
export interface ExtractTreeOptions {
  /** Leading archive directory segment to strip (for example `package`). */
  readonly stripLeading?: string
  /** Optional relative entry filter predicate; accepts all safe entries when omitted. */
  readonly filter?: (entryPath: string) => boolean
}

/**
 * Compute lowercase hexadecimal SHA-256 digest for in-memory bytes.
 * @param bytes - input byte buffer.
 * @returns 64-character lowercase SHA-256 hex digest.
 */
export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

function normalizeArchiveEntry(rawPath: string): string | null {
  if (rawPath.includes('\0') || rawPath.includes('\\')) return null
  const normalized = rawPath.replace(/^(?:\.\/)+/u, '').replace(/\/+$/u, '')
  if (normalized.length === 0) return ''
  if (normalized.startsWith('/') || /^[A-Za-z]:/u.test(normalized)) return null
  const parts = normalized.split('/')
  if (parts.some(part => part.length === 0 || part === '.' || part === '..' || part.includes(':'))) {
    return null
  }
  return normalized
}

function applyStripLeading(entryPath: string, stripLeading: string | undefined): string {
  if (stripLeading === undefined || stripLeading.length === 0) return entryPath
  if (entryPath === stripLeading) return ''
  const prefix = `${stripLeading}/`
  return entryPath.startsWith(prefix) ? entryPath.slice(prefix.length) : entryPath
}

function decodeTarString(slice: Uint8Array): string {
  const zero = slice.indexOf(0)
  const used = zero === -1 ? slice : slice.subarray(0, zero)
  return Buffer.from(used).toString('utf8').trim()
}

function parsePaxPath(paxText: string): string | undefined {
  for (const line of paxText.split('\n')) {
    const eq = line.indexOf('=')
    if (eq === -1) continue
    const space = line.indexOf(' ')
    if (space === -1 || space >= eq) continue
    const key = line.slice(space + 1, eq)
    if (key === 'path') return line.slice(eq + 1)
  }
  return undefined
}

/**
 * Extract all safe regular files from a `.tar.gz` payload into `destDir`.
 * @param tgzBytes - raw compressed tarball bytes.
 * @param destDir - destination directory on disk.
 * @param options - optional prefix stripping and entry filtering.
 */
export async function extractTarGzTree(
  tgzBytes: Uint8Array,
  destDir: string,
  options: ExtractTreeOptions = {},
): Promise<void> {
  const tar = gunzipSync(tgzBytes)
  let offset = 0
  let paxPath: string | undefined

  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512)
    let allZero = true
    for (let i = 0; i < 512; i++) {
      if (header[i] !== 0) {
        allZero = false
        break
      }
    }
    if (allZero) break

    const rawName = decodeTarString(header.subarray(0, 100))
    const rawMode = decodeTarString(header.subarray(100, 108))
    const rawSize = decodeTarString(header.subarray(124, 136))
    const typeFlag = String.fromCharCode(header[156] ?? 0)
    const rawPrefix = decodeTarString(header.subarray(345, 500))
    const size = rawSize.length === 0 ? 0 : Number.parseInt(rawSize, 8)
    if (!Number.isFinite(size) || size < 0) {
      throw new Error(`Invalid tar entry size "${rawSize}"`)
    }

    const dataStart = offset + 512
    const dataEnd = dataStart + size
    if (dataEnd > tar.length) {
      throw new Error('Truncated tar archive while extracting runtime')
    }

    const paddedBlocks = Math.ceil(size / 512) * 512
    offset = dataStart + paddedBlocks

    if (typeFlag === 'x') {
      paxPath = parsePaxPath(tar.subarray(dataStart, dataEnd).toString('utf8'))
      continue
    }

    const combined = paxPath ?? (rawPrefix.length > 0 ? `${rawPrefix}/${rawName}` : rawName)
    paxPath = undefined

    const safe = normalizeArchiveEntry(combined.replaceAll('\\', '/'))
    if (safe === null) {
      throw new Error(`Unsafe tar archive path "${combined}"`)
    }
    if (safe.length === 0) continue

    const rel = applyStripLeading(safe, options.stripLeading)
    if (rel.length === 0) continue
    if (options.filter !== undefined && !options.filter(rel)) continue

    const targetPath = join(destDir, ...rel.split('/'))
    if (typeFlag === '5') {
      await mkdir(targetPath, { recursive: true })
      continue
    }
    if (typeFlag !== '0' && typeFlag !== '\0' && typeFlag !== '') {
      continue
    }

    await mkdir(dirname(targetPath), { recursive: true })
    const parsedMode = rawMode.length === 0 ? 0o644 : Number.parseInt(rawMode, 8)
    const fileMode = Number.isFinite(parsedMode) && (parsedMode & 0o111) !== 0 ? 0o755 : 0o644
    await writeFile(targetPath, tar.subarray(dataStart, dataEnd), { mode: fileMode })
  }
}

const ZIP_EOCD_SIG = 0x06054b50
const ZIP_CEN_SIG = 0x02014b50
const ZIP_LOC_SIG = 0x04034b50
const ZIP_END_MAX_BYTES = 22 + 0xffff

/**
 * Extract all safe regular files from a `.zip` archive into `destDir` using Node `zlib`.
 * Supports Stored (`0`) and Deflate (`8`) entries without shelling out.
 * @param zipBytes - raw `.zip` buffer.
 * @param destDir - destination directory on disk.
 * @param options - optional prefix stripping and entry filtering.
 */
export async function extractZipTree(
  zipBytes: Uint8Array,
  destDir: string,
  options: ExtractTreeOptions = {},
): Promise<void> {
  const buf = Buffer.from(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength)
  const tailStart = Math.max(0, buf.length - ZIP_END_MAX_BYTES)
  let eocdOffset = -1
  for (let index = buf.length - 22; index >= tailStart; index--) {
    if (buf.readUInt32LE(index) === ZIP_EOCD_SIG) {
      eocdOffset = index
      break
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Zip archive end-of-central-directory signature not found')
  }

  const entryCount = buf.readUInt16LE(eocdOffset + 10)
  const centralBytes = buf.readUInt32LE(eocdOffset + 12)
  const centralOffset = buf.readUInt32LE(eocdOffset + 16)
  if (entryCount === 0xffff || centralBytes === 0xffffffff || centralOffset === 0xffffffff) {
    throw new Error('Zip64 archives are not supported')
  }
  if (centralOffset + centralBytes > buf.length) {
    throw new Error('Truncated zip central directory')
  }

  let cursor = centralOffset
  for (let i = 0; i < entryCount; i++) {
    if (cursor + 46 > buf.length || buf.readUInt32LE(cursor) !== ZIP_CEN_SIG) {
      throw new Error('Corrupt zip central directory header')
    }
    const method = buf.readUInt16LE(cursor + 10)
    const compressedSize = buf.readUInt32LE(cursor + 20)
    const nameLen = buf.readUInt16LE(cursor + 28)
    const extraLen = buf.readUInt16LE(cursor + 30)
    const commentLen = buf.readUInt16LE(cursor + 32)
    const externalAttrs = buf.readUInt32LE(cursor + 38)
    const localOffset = buf.readUInt32LE(cursor + 42)
    const rawName = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8')
    cursor += 46 + nameLen + extraLen + commentLen

    const isDir = rawName.endsWith('/')
    const safe = normalizeArchiveEntry(rawName.replaceAll('\\', '/'))
    if (safe === null) {
      throw new Error(`Unsafe zip archive path "${rawName}"`)
    }
    if (safe.length === 0) continue

    const rel = applyStripLeading(safe, options.stripLeading)
    if (rel.length === 0) continue
    if (options.filter !== undefined && !options.filter(rel)) continue

    const targetPath = join(destDir, ...rel.split('/'))
    if (isDir) {
      await mkdir(targetPath, { recursive: true })
      continue
    }

    if (localOffset + 30 > buf.length || buf.readUInt32LE(localOffset) !== ZIP_LOC_SIG) {
      throw new Error(`Corrupt local header for zip entry "${rawName}"`)
    }
    const localNameLen = buf.readUInt16LE(localOffset + 26)
    const localExtraLen = buf.readUInt16LE(localOffset + 28)
    const dataStart = localOffset + 30 + localNameLen + localExtraLen
    const dataEnd = dataStart + compressedSize
    if (dataEnd > buf.length) {
      throw new Error(`Truncated payload for zip entry "${rawName}"`)
    }

    const compressed = buf.subarray(dataStart, dataEnd)
    let fileBytes: Uint8Array
    if (method === 0) {
      fileBytes = compressed
    } else if (method === 8) {
      fileBytes = inflateRawSync(compressed)
    } else {
      throw new Error(`Unsupported zip compression method ${String(method)} for "${rawName}"`)
    }

    const unixMode = (externalAttrs >>> 16) & 0o777
    const mode = (unixMode & 0o111) !== 0 || rel.endsWith('.exe') || rel.endsWith('.sh') ? 0o755 : 0o644
    await mkdir(dirname(targetPath), { recursive: true })
    await writeFile(targetPath, fileBytes, { mode })
  }
}
