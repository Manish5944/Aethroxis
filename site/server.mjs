/**
 * Minimal zero-dependency static HTTP server for the Aethroxis download website.
 * Binds to loopback (127.0.0.1) on PORT (default 4173).
 */
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)))
const HOST = process.env.HOST ?? '127.0.0.1'
const PORT = Number(process.env.PORT ?? 4173)

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
}

function resolveSafePath(urlPathname) {
  const cleanPath = decodeURIComponent(urlPathname.split('?')[0] ?? '/')
  const relative = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '')
  const candidate = resolve(ROOT, relative)
  if (candidate !== ROOT && !candidate.startsWith(`${ROOT}${sep}`)) {
    return null
  }
  return candidate
}

const server = createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('Method Not Allowed')
    return
  }

  let filePath
  try {
    filePath = resolveSafePath(req.url ?? '/')
  } catch {
    res.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('Bad Request')
    return
  }

  if (filePath === null || filePath.endsWith('server.mjs')) {
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('Forbidden')
    return
  }

  try {
    const info = await stat(filePath)
    if (info.isDirectory()) {
      filePath = join(filePath, 'index.html')
    }
    const data = await readFile(filePath)
    const contentType = MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream'
    res.writeHead(200, {
      'content-type': contentType,
      'cache-control': 'no-cache',
    })
    res.end(req.method === 'HEAD' ? undefined : data)
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('Not Found')
  }
})

server.listen(PORT, HOST, () => {
  console.log(`Aethroxis website running at http://${HOST}:${String(PORT)}/`)
})
