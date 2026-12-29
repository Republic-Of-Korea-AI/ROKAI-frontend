import { legacyBoardPaths } from '../src/seo/routes'
import { render, sitemap } from '../src/entry-server'
import template from '../dist/cloudflare/client/index.html?raw'

interface Environment {
  ASSETS: { fetch(request: Request): Promise<Response> }
  SITE_URL: string
  BACKEND_URL: string
}

function origin(value: string) {
  const url = new URL(value)
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (
    (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error('Expected an HTTPS origin (HTTP is allowed only for local testing)')
  return url.origin
}

function reply(body: string, status = 200, type = 'text/plain', extra?: HeadersInit) {
  const headers = new Headers(extra)
  headers.set('Content-Type', `${type}; charset=utf-8`)
  headers.set('Cache-Control', 'no-store')
  headers.set('X-Content-Type-Options', 'nosniff')
  return new Response(body, { status, headers })
}

export default {
  async fetch(request: Request, env: Environment): Promise<Response> {
    try {
      const url = new URL(request.url)
      const config = { siteUrl: origin(env.SITE_URL), backendUrl: origin(env.BACKEND_URL) }
      const canonicalHost = url.origin === config.siteUrl
      // Preview hosts must not create duplicate indexed pages or claim to be production.
      const noindex: Record<string, string> = canonicalHost
        ? {}
        : { 'X-Robots-Tag': 'noindex, nofollow' }
      if (url.hostname === 'www.rokai.kr') {
        return Response.redirect(config.siteUrl + url.pathname + url.search, 308)
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return reply('Method not allowed', 405, 'text/plain', { Allow: 'GET, HEAD' })
      }
      const pathname = url.pathname
      const boardRedirect = legacyBoardPaths[pathname.replace(/\/+$/, '')]
      if (boardRedirect) return Response.redirect(url.origin + boardRedirect + url.search, 308)
      if (/^\/(api(?:\/|$)|oauth2(?:\/|$)|login\/oauth2(?:\/|$))/.test(pathname)) {
        // Browser API/OAuth/SSE requests go directly to api.rokai.kr. Do not
        // forward credentials to a second hostname or cache authenticated data.
        return reply('Not found', 404)
      }
      if (pathname === '/following' || pathname === '/following/') {
        return Response.redirect(url.origin + '/boards/friends' + url.search, 308)
      }
      if (pathname === '/robots.txt') {
        return reply(
          canonicalHost
            ? `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /oauth2/\nDisallow: /login/\n\nSitemap: ${config.siteUrl}/sitemap.xml\n`
            : 'User-agent: *\nDisallow: /\n',
        )
      }
      if (pathname === '/sitemap.xml' || pathname.startsWith('/sitemaps/')) {
        const result = await sitemap(pathname, config)
        return reply(
          request.method === 'HEAD' ? '' : result.body,
          result.status,
          result.status === 200 ? 'application/xml' : 'text/plain',
          noindex,
        )
      }
      // Static assets never fall back to the React shell. The template itself
      // is embedded in this Worker and is not a public, unrendered index page.
      if (/\.[a-z0-9]+$/i.test(pathname)) {
        if (/\.(?:html|map)$/i.test(pathname) && pathname !== '/_offline.html')
          return reply('Not found', 404)
        const asset = await env.ASSETS.fetch(request)
        const response = new Response(asset.body, asset)
        if (['/sw.js', '/manifest.webmanifest', '/_offline.html'].includes(pathname))
          response.headers.set('Cache-Control', 'no-cache')
        if (pathname === '/.well-known/assetlinks.json') {
          response.headers.set('Cache-Control', 'public, max-age=300')
          if (asset.ok) response.headers.set('Content-Type', 'application/json; charset=utf-8')
        }
        if (pathname === '/manifest.webmanifest' && asset.ok)
          response.headers.set('Content-Type', 'application/manifest+json; charset=utf-8')
        return response
      }
      if (pathname !== '/' && pathname.endsWith('/')) {
        return Response.redirect(url.origin + pathname.replace(/\/+$/, '') + url.search, 308)
      }
      // The renderer fetches only public endpoints, without visitor cookies.
      const result = await render(pathname + url.search, config)
      const html = template
        .replace('<!--seo-head-->', () => result.head)
        .replace('<!--app-html-->', () => result.html)
        .replace('<!--app-state-->', () => result.state)
      return reply(request.method === 'HEAD' ? '' : html, result.status, 'text/html', {
        'X-Robots-Tag': result.noindex || !canonicalHost ? 'noindex, follow' : 'index, follow',
        ...(result.status === 503 ? { 'Retry-After': '60' } : {}),
      })
    } catch {
      return reply('잠시 후 다시 시도해 주세요.', 503, 'text/plain', {
        'X-Robots-Tag': 'noindex',
        'Retry-After': '60',
      })
    }
  },
}
