import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { chromium } from 'playwright'
import { expect } from '@playwright/test'
import ts from 'typescript'

let worker,
  backend,
  outage = false
const requests = []
const post = {
  id: 'post-1',
  board: 'ai',
  title: 'Cloudflare 실시간 글',
  content: 'Railway 공개 API에서 읽은 본문',
  author: '작성자',
  createdAt: '2026-12-24T00:00:00Z',
  likes: 12,
  comments: [],
  commentCount: 0,
}
before(async () => {
  backend = http
    .createServer((req, res) => {
      requests.push({
        url: req.url,
        cookie: req.headers.cookie,
        authorization: req.headers.authorization,
      })
      res.setHeader('Content-Type', 'application/json')
      if (outage) {
        res.writeHead(503)
        res.end('{}')
        return
      }
      const url = new URL(req.url, 'http://localhost')
      if (url.pathname === '/api/posts') return res.end(JSON.stringify({ posts: [post], total: 1 }))
      if (url.pathname === '/api/posts/post-1') return res.end(JSON.stringify(post))
      if (url.pathname.startsWith('/api/posts/')) {
        res.writeHead(404)
        return res.end('{}')
      }
      if (url.pathname === '/api/news/featured')
        return res.end(JSON.stringify({ articles: [], revision: 0 }))
      if (url.pathname.startsWith('/api/pages/'))
        return res.end(
          JSON.stringify({
            key: url.pathname.split('/').pop(),
            contentHtml: '<p>커뮤니티 안내</p>',
            revision: 0,
          }),
        )
      res.writeHead(404)
      res.end('{}')
    })
    .listen(0, '127.0.0.1')
  await once(backend, 'listening')
  const { config, error } = ts.parseConfigFileTextToJson(
    'wrangler.jsonc',
    await readFile('wrangler.jsonc', 'utf8'),
  )
  assert.equal(error, undefined)
  worker = new Miniflare(
    convertV4MiniflareOptions({
      workers: [
        {
          name: 'rokai-test',
          modules: true,
          scriptPath: config.main,
          compatibilityDate: config.compatibility_date,
          compatibilityFlags: config.compatibility_flags,
          bindings: {
            SITE_URL: config.vars.SITE_URL,
            BACKEND_URL: `http://127.0.0.1:${backend.address().port}`,
          },
          assets: {
            directory: config.assets.directory,
            binding: 'ASSETS',
            run_worker_first: true,
            routerConfig: { has_user_worker: true },
            assetConfig: { html_handling: 'none', not_found_handling: 'none' },
          },
        },
      ],
    }),
  )
  await worker.ready
})
after(async () => {
  await worker?.dispose().catch(() => {})
  backend?.closeAllConnections()
  await new Promise((resolve) => (backend ? backend.close(resolve) : resolve()))
})
const get = (path, init) => worker.dispatchFetch('https://rokai.kr' + path, init)

test('Workers renders public post HTML and current sitemap without visitor credentials', async () => {
  const response = await get('/posts/post-1', {
    headers: { Cookie: 'ROKAI_ACCESS=never-forward', Authorization: 'Bearer never-forward' },
  })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const html = await response.text()
  assert.match(html, /Railway 공개 API에서 읽은 본문/)
  assert.match(html, /https:\/\/rokai.kr\/posts\/post-1/)
  assert.doesNotMatch(html, /never-forward|staticShell/)
  assert.ok(requests.every((req) => !req.cookie && !req.authorization))
  const sitemap = await get('/sitemaps/posts-1.xml')
  assert.equal(sitemap.status, 200)
  assert.match(await sitemap.text(), /https:\/\/rokai.kr\/posts\/post-1/)
})
test('unknown/private paths, outages, previews, HEAD and redirects preserve status and SEO', async () => {
  assert.equal((await get('/missing')).status, 404)
  assert.equal((await get('/posts/private')).status, 404)
  assert.equal((await get('/profile')).headers.get('x-robots-tag'), 'noindex, follow')
  const alias = await get('/following?q=LLM', { redirect: 'manual' })
  assert.equal(alias.status, 308)
  assert.equal(alias.headers.get('location'), 'https://rokai.kr/boards/friends?q=LLM')
  const slash = await get('/ai/?q=LLM', { redirect: 'manual' })
  assert.equal(slash.headers.get('location'), 'https://rokai.kr/ai?q=LLM')
  assert.equal((await get('/', { method: 'HEAD' })).status, 200)
  assert.equal(await (await get('/', { method: 'HEAD' })).text(), '')
  assert.equal((await get('/api/posts', { method: 'POST' })).status, 405)
  assert.equal((await get('/api/posts')).status, 404)
  const preview = await worker.dispatchFetch('https://preview.workers.dev/robots.txt')
  assert.match(await preview.text(), /Disallow: \//)
  const www = await worker.dispatchFetch('https://www.rokai.kr/ai?q=LLM', { redirect: 'manual' })
  assert.equal(www.headers.get('location'), 'https://rokai.kr/ai?q=LLM')
  outage = true
  try {
    const failed = await get('/')
    assert.equal(failed.status, 503)
    assert.equal(failed.headers.get('retry-after'), '60')
    assert.match(failed.headers.get('x-robots-tag'), /noindex/)
  } finally {
    outage = false
  }
})
test('static files use asset binding; missing files and raw template are not SPA HTML', async () => {
  const html = await (await get('/')).text()
  const script = html.match(/src="(\/assets\/index-[^"]+\.js)"/)[1]
  const asset = await get(script)
  assert.equal(asset.status, 200)
  assert.match(asset.headers.get('content-type'), /javascript/)
  assert.equal((await get('/images/rokai-social.png')).status, 200)
  assert.equal((await get('/assets/missing.js')).status, 404)
  assert.equal((await get('/index.html')).status, 404)
})
test('browser hydrates SSR, refreshes a direct post and calls the separate API origin', async () => {
  const browser = await chromium.launch({ channel: 'chromium' })
  try {
    const context = await browser.newContext()
    const errors = []
    const page = await context.newPage()
    page.on('pageerror', (error) => errors.push(error.message))
    await page.addInitScript(() =>
      localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
    )
    await context.route('**/*', async (route) => {
      const request = route.request(),
        url = new URL(request.url())
      if (url.origin === 'https://api.rokai.kr') {
        const headers = {
          'access-control-allow-origin': 'https://rokai.kr',
          'access-control-allow-credentials': 'true',
        }
        const json =
          url.pathname === '/api/auth/me'
            ? { user: null }
            : url.pathname === '/api/posts/post-1'
              ? post
              : url.pathname === '/api/posts'
                ? { posts: [post], total: 1 }
                : { articles: [], revision: 0 }
        return route.fulfill({ json, headers })
      }
      if (url.origin !== 'https://rokai.kr') return route.abort()
      const response = await worker.dispatchFetch(request.url())
      return route.fulfill({
        status: response.status,
        headers: Object.fromEntries(response.headers),
        body: Buffer.from(await response.arrayBuffer()),
      })
    })
    assert.equal((await page.goto('https://rokai.kr/posts/post-1')).status(), 200)
    await expect(
      page.getByRole('heading', { name: post.title, exact: true, level: 1 }),
    ).toBeVisible()
    await expect(page).toHaveTitle(post.title + ' | ROKAI')
    assert.equal((await page.reload()).status(), 200)
    await expect(
      page.getByRole('heading', { name: post.title, exact: true, level: 1 }),
    ).toBeVisible()
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
})

test('PWA and Digital Asset Links are served directly with correct types and revalidation', async () => {
  for (const [pathname, type] of [
    ['/manifest.webmanifest', 'application/manifest+json'],
    ['/sw.js', 'javascript'],
    ['/_offline.html', 'text/html'],
    ['/.well-known/assetlinks.json', 'application/json'],
  ]) {
    const response = await get(pathname)
    assert.equal(response.status, 200, pathname)
    assert.ok(response.headers.get('content-type')?.includes(type), pathname)
    assert.match(
      response.headers.get('cache-control'),
      pathname.includes('assetlinks') ? /max-age=300/ : /no-cache/,
    )
    const body = await response.text()
    if (pathname.endsWith('webmanifest')) assert.equal(JSON.parse(body).display, 'standalone')
    if (pathname.endsWith('assetlinks.json')) assert.ok(Array.isArray(JSON.parse(body)))
    if (pathname === '/_offline.html') {
      assert.match(body, /인터넷 연결을 확인해 주세요/)
      assert.doesNotMatch(body, /<script|__ROKAI/)
    }
  }
})
