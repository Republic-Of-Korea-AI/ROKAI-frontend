import http from 'node:http'
import https from 'node:https'
import { readFile, stat } from 'node:fs/promises'
import { createReadStream, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
// Node 22+, existing environment values take priority over .env.
if (existsSync(path.join(root, '.env'))) process.loadEnvFile(path.join(root, '.env'))
const dev = process.argv.includes('--dev')
const port = Number(process.env.PORT || 5173)
const site = process.env.SITE_URL ? new URL(process.env.SITE_URL) : null
if (
  site &&
  (!['http:', 'https:'].includes(site.protocol) ||
    site.username ||
    site.password ||
    site.pathname !== '/' ||
    site.search ||
    site.hash)
)
  throw new Error('SITE_URL must be a bare http(s) origin.')
if (!dev && !site) throw new Error('Set SITE_URL to the public website origin before npm start.')
const backend = new URL(process.env.BACKEND_URL || 'http://localhost:8080')
if (
  !['http:', 'https:'].includes(backend.protocol) ||
  backend.username ||
  backend.password ||
  backend.pathname !== '/'
)
  throw new Error('BACKEND_URL must be a bare http(s) origin.')
const config = { siteUrl: site?.origin || '', backendUrl: backend.origin }
const clientDir = path.join(root, 'dist/client')
const mime = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.html': 'text/html',
}
const server = http.createServer()
let vite
if (dev) {
  const { createServer } = await import('vite')
  vite = await createServer({
    root,
    appType: 'custom',
    server: { middlewareMode: true, hmr: { server } },
  })
}
function send(res, status, contentType, body) {
  res.writeHead(status, {
    'Content-Type': `${contentType}; charset=utf-8`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(body)
}
function proxy(req, res) {
  const upstream = (backend.protocol === 'https:' ? https : http).request(
    new URL(req.url, backend.origin),
    {
      method: req.method,
      headers: {
        ...req.headers,
        host: backend.host,
        'x-forwarded-host': site?.host || `localhost:${port}`,
        'x-forwarded-proto': site?.protocol.slice(0, -1) || 'http',
      },
    },
    (response) => {
      res.writeHead(response.statusCode || 502, response.headers)
      response.pipe(res)
    },
  )
  upstream.on('error', () => {
    if (!res.headersSent)
      send(
        res,
        503,
        'application/json',
        JSON.stringify({
          code: 'BACKEND_UNAVAILABLE',
          message: '백엔드 서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.',
        }),
      )
    else res.destroy()
  })
  upstream.setTimeout(120000, () => upstream.destroy())
  req.on('aborted', () => upstream.destroy())
  // Closing a browser EventSource must also release its upstream SSE connection.
  res.on('close', () => upstream.destroy())
  req.pipe(upstream)
}
// The local Node proxy forwards only the authenticated chat upgrade; Vite owns HMR.
server.on('upgrade', (req, socket, head) => {
  if (new URL(req.url, 'http://localhost').pathname !== '/api/chat/socket') return
  const upstream = (backend.protocol === 'https:' ? https : http).request(
    new URL(req.url, backend),
    {
      headers: { ...req.headers, host: backend.host },
    },
  )
  upstream.on('upgrade', (response, remote, remoteHead) => {
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\n${Object.entries(response.headers)
        .map(([key, value]) => `${key}: ${value}\r\n`)
        .join('')}\r\n`,
    )
    if (head.length) remote.write(head)
    if (remoteHead.length) socket.write(remoteHead)
    remote.pipe(socket)
    socket.pipe(remote)
    remote.on('error', () => socket.destroy())
    socket.on('error', () => remote.destroy())
    socket.on('close', () => remote.destroy())
    remote.on('close', () => socket.destroy())
  })
  upstream.on('response', (response) => {
    socket.end(
      `HTTP/1.1 ${response.statusCode || 502} Rejected\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
    )
    response.resume()
  })
  upstream.on('error', () => socket.destroy())
  socket.on('close', () => upstream.destroy())
  upstream.end()
})
async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost')
  const pathname = url.pathname
  const boardRedirect = { '/boards/news': '/software', '/boards': '/' }[
    pathname.replace(/\/+$/, '')
  ]
  if (boardRedirect) {
    res.writeHead(308, { Location: boardRedirect + url.search })
    return res.end()
  }
  if (pathname === '/following' || pathname === '/following/') {
    res.writeHead(308, { Location: '/boards/friends' + url.search })
    return res.end()
  }
  if (pathname === '/robots.txt') {
    const body = site
      ? `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /oauth2/\nDisallow: /login/\n\nSitemap: ${site.origin}/sitemap.xml\n`
      : 'User-agent: *\nDisallow: /\n'
    return send(res, 200, 'text/plain', body)
  }
  const renderer = dev
    ? await vite.ssrLoadModule('/src/entry-server.tsx')
    : await import('../dist/server/entry-server.js')
  if (pathname === '/sitemap.xml' || pathname.startsWith('/sitemaps/')) {
    const result = await renderer.sitemap(pathname, config)
    return send(
      res,
      result.status,
      result.status === 200 ? 'application/xml' : 'text/plain',
      result.body,
    )
  }
  if (req.method !== 'GET' && req.method !== 'HEAD')
    return send(res, 405, 'text/plain', 'Method not allowed')
  // Do not return the application shell for missing static files.
  if (/\.[a-z0-9]+$/i.test(pathname)) return send(res, 404, 'text/plain', 'Not found')
  if (pathname !== '/' && pathname.endsWith('/')) {
    res.writeHead(308, { Location: pathname.replace(/\/+$/, '') + url.search })
    return res.end()
  }
  let template = await readFile(
    dev ? path.join(root, 'index.html') : path.join(clientDir, 'index.html'),
    'utf8',
  )
  if (dev) template = await vite.transformIndexHtml(req.url, template)
  const result = await renderer.render(url.pathname + url.search, config)
  const html = template
    .replace('<!--seo-head-->', () => result.head)
    .replace('<!--app-html-->', () => result.html)
    .replace('<!--app-state-->', () => result.state)
  res.setHeader('X-Robots-Tag', result.noindex ? 'noindex, follow' : 'index, follow')
  if (result.status === 503) res.setHeader('Retry-After', '60')
  send(res, result.status, 'text/html', req.method === 'HEAD' ? '' : html)
}
async function dispatch(req, res) {
  if (!req.url || !req.url.startsWith('/') || req.url.startsWith('//'))
    return send(res, 400, 'text/plain', 'Bad request')
  const pathname = new URL(req.url, 'http://localhost').pathname
  if (/^\/(api(?:\/|$)|oauth2(?:\/|$)|login\/oauth2(?:\/|$))/.test(pathname)) return proxy(req, res)
  if (dev)
    return vite.middlewares(req, res, () => {
      void handle(req, res).catch((error) => fail(error, res))
    })
  const filename = path.resolve(clientDir, '.' + decodeURIComponent(pathname))
  if (
    filename.startsWith(clientDir + path.sep) &&
    (!filename.endsWith('.html') || pathname === '/_offline.html') &&
    !filename.endsWith('.map')
  ) {
    const file = await stat(filename).catch(() => null)
    if (file?.isFile()) {
      if (!['GET', 'HEAD'].includes(req.method))
        return send(res, 405, 'text/plain', 'Method not allowed')
      res.writeHead(200, {
        'Content-Type': mime[path.extname(filename)] || 'application/octet-stream',
        'Cache-Control': ['/sw.js', '/manifest.webmanifest', '/_offline.html'].includes(pathname)
          ? 'no-cache'
          : pathname === '/.well-known/assetlinks.json'
            ? 'public, max-age=300'
            : pathname.startsWith('/assets/')
              ? 'public, max-age=31536000, immutable'
              : 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      })
      return req.method === 'HEAD' ? res.end() : createReadStream(filename).pipe(res)
    }
  }
  await handle(req, res)
}
function fail(error, res) {
  if (dev) vite.ssrFixStacktrace(error)
  console.error('Frontend request failed:', error.message)
  if (!res.headersSent) {
    res.setHeader('X-Robots-Tag', 'noindex')
    send(res, 503, 'text/plain', '잠시 후 다시 시도해 주세요.')
  } else res.destroy()
}
server.on('request', (req, res) => {
  void dispatch(req, res).catch((error) => fail(error, res))
})
server.listen(port, process.env.HOST || '0.0.0.0', () =>
  console.log(`ROKAI ${dev ? 'development' : 'SSR'}: http://localhost:${server.address().port}`),
)
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, async () => {
    server.close()
    await vite?.close()
    process.exit(0)
  })
