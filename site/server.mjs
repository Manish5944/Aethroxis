import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT_DIR = fileURLToPath(new URL('.', import.meta.url))
const REPO_ROOT = resolve(ROOT_DIR, '..')
const DOWNLOADS_DIR = join(ROOT_DIR, 'downloads')
const DESKTOP_TARGETS_DIR = join(REPO_ROOT, 'apps', 'desktop', '.desktop-build', 'targets')

const HOST = process.env.HOST ?? '127.0.0.1'
const PORT = Number(process.env.PORT ?? 4173)

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.exe': 'application/vnd.microsoft.portable-executable',
  '.dmg': 'application/x-apple-diskimage',
  '.zip': 'application/zip',
  '.gz': 'application/gzip',
  '.AppImage': 'application/octet-stream',
}

const BLOCKED_ROOT_PATHS = new Set(['server.mjs', 'scripts/prepare-downloads.mjs'])
const hashCache = new Map()

function sha256File(filePath, size, mtimeMs) {
  const cached = hashCache.get(filePath)
  if (cached && cached.size === size && cached.mtimeMs === mtimeMs) {
    return Promise.resolve(cached.hash)
  }
  return new Promise((resolvePromise, reject) => {
    const hash = createHash('sha256')
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => hash.update(chunk))
    stream.on('error', reject)
    stream.on('end', () => {
      const digest = hash.digest('hex')
      hashCache.set(filePath, { size, mtimeMs, hash: digest })
      resolvePromise(digest)
    })
  })
}

function collectCandidateFiles() {
  const found = []
  const pushDir = (dir, priority) => {
    if (!existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile()) continue
      const name = entry.name
      if (!/\.(exe|dmg|zip|tar\.gz|AppImage)$/i.test(name)) continue
      const fullPath = join(dir, name)
      const st = statSync(fullPath)
      found.push({ name, fullPath, size: st.size, mtimeMs: st.mtimeMs, priority })
    }
  }

  for (const target of ['win-x64', 'mac-arm64', 'mac-x64', 'linux-x64']) {
    for (const lane of ['artifacts', 'unnotarized-artifacts', 'unsigned-artifacts']) {
      pushDir(join(DESKTOP_TARGETS_DIR, target, lane), 2)
    }
  }
  pushDir(DOWNLOADS_DIR, 1)
  return found
}

function pickArtifact(files, predicate) {
  const matches = files.filter(predicate).sort((a, b) => b.priority - a.priority || b.mtimeMs - a.mtimeMs)
  return matches[0] ?? null
}

async function resolveInstallersCatalog() {
  const files = collectCandidateFiles()
  const descriptors = {
    'win-x64': pickArtifact(files, (f) => /win.*x64.*\.exe$/i.test(f.name) || (/\.exe$/i.test(f.name) && !/blockmap/i.test(f.name))),
    'mac-arm64': pickArtifact(files, (f) => /mac.*arm64.*\.dmg$/i.test(f.name))
      ?? pickArtifact(files, (f) => /mac.*arm64.*\.zip$/i.test(f.name)),
    'mac-x64': pickArtifact(files, (f) => /mac.*x64.*\.dmg$/i.test(f.name))
      ?? pickArtifact(files, (f) => /mac.*x64.*\.zip$/i.test(f.name)),
    'linux-x64': pickArtifact(files, (f) => /linux.*\.AppImage$/i.test(f.name))
      ?? pickArtifact(files, (f) => /linux.*\.(tar\.gz|zip)$/i.test(f.name)),
  }

  const result = {}
  const fileIndex = new Map()
  for (const [key, item] of Object.entries(descriptors)) {
    if (!item) {
      result[key] = null
      continue
    }
    const sha256 = await sha256File(item.fullPath, item.size, item.mtimeMs)
    const ext = item.name.endsWith('.tar.gz') ? '.tar.gz' : extname(item.name)
    const isNativeBinary = /\.(exe|dmg|AppImage)$/i.test(item.name)
    fileIndex.set(item.name, item)
    result[key] = {
      id: key,
      filename: item.name,
      url: `/downloads/${encodeURIComponent(item.name)}`,
      size: item.size,
      ext,
      kind: isNativeBinary ? 'native-installer' : 'setup-bundle',
      sha256,
    }
  }
  return { catalog: result, fileIndex }
}

function sendJson(response, statusCode, payload) {
  const body = JSON.stringify(payload)
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  })
  response.end(body)
}

const server = createServer(async (request, response) => {
  const method = request.method ?? 'GET'
  if (method !== 'GET' && method !== 'HEAD') {
    response.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Method Not Allowed')
    return
  }

  const url = new URL(request.url ?? '/', `http://${request.headers.host ?? `${HOST}:${String(PORT)}`}`)
  const pathname = decodeURIComponent(url.pathname)

  if (pathname === '/api/installers') {
    try {
      const { catalog } = await resolveInstallersCatalog()
      sendJson(response, 200, { version: '0.2.1-rc.2', installers: catalog })
    } catch (error) {
      sendJson(response, 500, { error: error instanceof Error ? error.message : String(error) })
    }
    return
  }

  if (pathname.startsWith('/downloads/')) {
    const requestedName = pathname.slice('/downloads/'.length)
    if (!requestedName || requestedName.includes('/') || requestedName.includes('\\')) {
      response.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' })
      response.end('Invalid download path')
      return
    }
    try {
      const { fileIndex } = await resolveInstallersCatalog()
      const file = fileIndex.get(requestedName)
      if (!file) {
        response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        response.end('Installer file not found')
        return
      }
      const ext = file.name.endsWith('.tar.gz') ? '.gz' : extname(file.name)
      const contentType = MIME_TYPES[ext] ?? 'application/octet-stream'
      response.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': file.size,
        'Content-Disposition': `attachment; filename="${file.name}"`,
        'Cache-Control': 'no-store',
      })
      if (method === 'HEAD') {
        response.end()
        return
      }
      createReadStream(file.fullPath).pipe(response)
    } catch {
      response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
      response.end('Download error')
    }
    return
  }

  const relativePath = (pathname === '/' ? 'index.html' : pathname.replace(/^\/+/u, '')).replace(/\\/gu, '/')
  if (BLOCKED_ROOT_PATHS.has(relativePath) || relativePath.startsWith('scripts/') || relativePath.startsWith('.stage')) {
    response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Forbidden')
    return
  }

  const targetPath = resolve(ROOT_DIR, relativePath)
  if (!targetPath.startsWith(ROOT_DIR)) {
    response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Forbidden')
    return
  }

  try {
    const body = await readFile(targetPath)
    const contentType = MIME_TYPES[extname(targetPath)] ?? 'application/octet-stream'
    response.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': body.byteLength,
      'Cache-Control': 'no-cache',
    })
    response.end(method === 'HEAD' ? undefined : body)
  } catch {
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Not Found')
  }
})

server.listen(PORT, HOST, () => {
  console.log(`Aethroxis website running at http://${HOST}:${String(PORT)}/`)
})
