import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'

const id = '11111111-1111-4111-8111-111111111111'
const oldId = '22222222-2222-4222-8222-222222222222'
const post = {
  id,
  board: 'ai',
  title: 'AI 모델 비교 <script>window.injected=true</script>',
  content:
    '서버에서 바로 읽을 수 있는 AI 게시글 본문입니다. </script><script>window.injected=true</script>',
  author: '테스트 작성자',
  createdAt: '2026-12-24T00:00:00Z',
  likes: 2,
  commentCount: 0,
  comments: [],
}
let frontend,
  backend,
  base,
  outage = false
const received = []
let sseClosed = false
before(async () => {
  backend = http.createServer((req, res) => {
    received.push({
      url: req.url,
      cookie: req.headers.cookie,
      authorization: req.headers.authorization,
    })
    res.setHeader('Content-Type', 'application/json')
    if (outage) {
      res.writeHead(503)
      return res.end('{}')
    }
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname === '/api/notifications/stream') {
      res.setHeader('Content-Type', 'text/event-stream')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Accel-Buffering', 'no')
      res.write('event: notifications\ndata: {"notifications":[],"unreadCount":0}\n\n')
      res.on('close', () => {
        sseClosed = true
      })
      return
    }
    if (url.pathname === '/api/posts' && url.searchParams.get('popular') === 'true')
      return res.end(
        JSON.stringify({
          total: 1,
          posts: [{ ...post, id: oldId, title: '오래된 AI 글', likes: 12 }],
        }),
      )
    if (url.pathname === '/api/posts')
      return res.end(
        JSON.stringify({
          total: 51,
          posts:
            url.searchParams.get('offset') === '50'
              ? [{ ...post, id: oldId, title: '오래된 AI 글' }]
              : [post],
        }),
      )
    if (url.pathname === `/api/posts/${id}`) return res.end(JSON.stringify(post))
    if (url.pathname === `/api/posts/${oldId}`)
      return res.end(
        JSON.stringify({
          ...post,
          id: oldId,
          title: '오래된 AI 글',
          contentHtml: '<h2>서식 있는 제목</h2><ul><li>서식 있는 항목</li></ul>',
        }),
      )
    if (url.pathname === '/api/news/featured')
      return res.end(
        JSON.stringify({
          articles: [
            {
              id: 'n1',
              title: '오늘의 AI 뉴스',
              url: 'https://example.com/story',
              publisher: '테스트 출처',
            },
          ],
          updatedAt: '2026-12-24T01:00:00Z',
          revision: 1,
        }),
      )
    if (url.pathname.startsWith('/api/pages/'))
      return res.end(
        JSON.stringify({
          key: url.pathname.split('/').pop(),
          html: '<h2>저장된 사이트 안내</h2><p>서버에서 읽는 안내 본문입니다.</p>',
          revision: 1,
          updatedAt: null,
        }),
      )
    if (url.pathname === '/api/auth/me') return res.end('{"user":null}')
    res.writeHead(404)
    res.end('{"code":"NOT_FOUND","message":"게시글이 없거나 삭제되었습니다."}')
  })
  backend.listen(0, '127.0.0.1')
  await once(backend, 'listening')
  frontend = spawn(process.execPath, ['server/index.mjs'], {
    env: {
      ...process.env,
      PORT: '0',
      HOST: '127.0.0.1',
      SITE_URL: 'https://rokai.example',
      BACKEND_URL: `http://127.0.0.1:${backend.address().port}`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  base = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Server did not start')), 10000)
    frontend.once('exit', (code) => {
      clearTimeout(timeout)
      reject(new Error(`Server exited ${code}`))
    })
    frontend.stdout.on('data', (chunk) => {
      const match = /http:\/\/localhost:(\d+)/.exec(chunk.toString())
      if (match) {
        clearTimeout(timeout)
        resolve(`http://127.0.0.1:${match[1]}`)
      }
    })
    frontend.stderr.on('data', (chunk) => process.stderr.write(chunk))
  })
})
after(async () => {
  if (frontend && frontend.exitCode === null) {
    frontend.kill('SIGTERM')
    await once(frontend, 'exit')
  }
  backend?.closeAllConnections()
  await new Promise((resolve) => (backend ? backend.close(resolve) : resolve()))
})

test('public HTML contains content, canonical, links and structured data without JavaScript or visitor credentials', async () => {
  received.length = 0
  const response = await fetch(base + `/posts/${id}`, {
    headers: { cookie: 'ROKAI_ACCESS=private-session', authorization: 'Bearer private' },
  })
  const html = await response.text()
  assert.equal(response.status, 200)
  assert.match(html, /서버에서 바로 읽을 수 있는 AI 게시글 본문/)
  assert.match(html, new RegExp(`rel="canonical" href="https://rokai.example/posts/${id}"`))
  assert.match(html, /DiscussionForumPosting/)
  assert.match(html, /BreadcrumbList/)
  assert.match(html, /og:image/)
  assert.ok(!html.includes('<script>window.injected=true</script>'))
  assert.ok(received.every((request) => !request.cookie && !request.authorization))
  assert.ok(
    received.every((request) => !request.url.includes('/admin') && !request.url.includes('/auth')),
  )
  const home = await (await fetch(base + '/')).text()
  assert.match(home, /오늘의 AI 뉴스/)
  assert.ok(home.includes(`href="/posts/${id}"`))
  assert.ok(home.includes('href="/ai"'))
})

test('rich post HTML is server rendered while metadata retains plain text', async () => {
  const response = await fetch(base + `/posts/${oldId}`)
  const html = await response.text()
  assert.equal(response.status, 200)
  assert.ok(html.includes('<h2>서식 있는 제목</h2><ul><li>서식 있는 항목</li></ul>'))
  assert.match(html, /서버에서 바로 읽을 수 있는 AI 게시글 본문/)
})

test('live sitemap covers older posts and excludes account/admin/search/unreleased pages', async () => {
  const index = await (await fetch(base + '/sitemap.xml')).text()
  assert.match(index, /sitemapindex/)
  assert.match(index, /posts-2.xml/)
  const pages = await (await fetch(base + '/sitemaps/pages.xml')).text()
  for (const privatePath of [
    '/news</loc>',
    '/admin-members',
    '/mine',
    '/profile',
    '/boards/friends',
    '/members/11111111-1111-1111-1111-111111111111',
    '/search',
    '/friends',
    '/seminars',
  ])
    assert.ok(!pages.includes('https://rokai.example' + privatePath))
  const older = await (await fetch(base + '/sitemaps/posts-2.xml')).text()
  assert.ok(older.includes(`/posts/${oldId}`))
  assert.equal((await fetch(base + '/sitemaps/posts-0.xml')).status, 404)
  const robots = await (await fetch(base + '/robots.txt')).text()
  assert.match(robots, /Sitemap: https:\/\/rokai.example\/sitemap.xml/)
})

test('private pages noindex; missing pages are 404; temporary upstream failures stay 503', async () => {
  for (const route of [
    '/news',
    '/admin-members',
    '/mine',
    '/profile',
    '/boards/friends',
    '/members/11111111-1111-1111-1111-111111111111',
    '/comments',
    '/bookmarks',
    '/interests',
    '/search?q=ai',
    '/friends',
    '/seminars',
  ]) {
    const response = await fetch(base + route)
    assert.match(response.headers.get('x-robots-tag'), /noindex/)
    const html = await response.text()
    assert.match(html, /name="robots" content="noindex, follow"/)
    assert.ok(!html.includes('private-session'))
  }
  for (const route of ['/not-a-page', '/posts/does-not-exist', '/assets/missing.js'])
    assert.equal((await fetch(base + route)).status, 404)
  outage = true
  try {
    const response = await fetch(base + `/posts/${id}`)
    assert.equal(response.status, 503)
    assert.equal(response.headers.get('retry-after'), '60')
    assert.equal((await fetch(base + '/sitemap.xml')).status, 503)
  } finally {
    outage = false
  }
})

test('browser hydration, post deep links/back/refresh, metadata updates and safe rendering', async () => {
  const browser = await chromium.launch({ headless: true })
  try {
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (/hydration|didn't match|hydrated/i.test(message.text())) errors.push(message.text())
    })
    await page.goto(base + '/')
    const intro = page.getByRole('dialog', { name: 'ROKAI 커뮤니티 소개' })
    await intro.getByRole('checkbox', { name: '6시간 동안 보지 않기' }).check()
    await intro.getByRole('button', { name: '닫기', exact: true }).click()
    await page.locator('.board-preview').first().click()
    await page.waitForURL(`**/posts/${id}`)
    await page.getByRole('article').waitFor()
    assert.ok((await page.title()).includes('AI 모델 비교'))
    assert.equal(
      await page.locator('link[rel="canonical"]').getAttribute('href'),
      `https://rokai.example/posts/${id}`,
    )
    await page.reload()
    await page.getByRole('article').waitFor()
    assert.equal(await page.evaluate(() => window.injected), undefined)
    await page.goBack()
    await page.waitForURL(base + '/')
    await page.getByRole('heading', { name: '오늘의 AI', exact: true }).waitFor()
    await page
      .getByRole('navigation', { name: '메인 메뉴' })
      .getByRole('link', { name: '친구', exact: true })
      .click()
    await page.waitForFunction(
      () => document.querySelector('meta[name="robots"]')?.content === 'noindex, follow',
    )
    assert.equal(await page.locator('script[type="application/ld+json"]').count(), 0)
    assert.deepEqual(errors, [])
    const noJs = await browser.newContext({ javaScriptEnabled: false })
    const staticPage = await noJs.newPage()
    await staticPage.goto(base + `/posts/${id}`)
    assert.equal(await staticPage.getByRole('article').isVisible(), true)
    assert.ok((await staticPage.locator('.detail-content').textContent()).includes('서버에서 바로'))
    await noJs.close()
    await page.goto(base + `/posts/${oldId}`)
    await page.getByRole('article').getByRole('heading', { name: '오래된 AI 글' }).waitFor()
    await page.waitForFunction(() => !document.querySelector('.loading-status'))
    assert.equal(
      await page.getByRole('article').getByRole('heading', { name: '오래된 AI 글' }).isVisible(),
      true,
    )
    await mkdir('test-results', { recursive: true })
    await page.screenshot({ path: 'test-results/seo-post-desktop.png', fullPage: true })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: 'test-results/seo-post-mobile.png', fullPage: true })
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    )
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
})

test('popular page SSR uses qualified posts beyond the recent list', async () => {
  const response = await fetch(base + '/hot')
  const html = await response.text()
  assert.equal(response.status, 200)
  assert.match(html, /인기게시판/)
  assert.match(html, /좋아요 10개 이상/)
  assert.match(html, /오래된 AI 글/)
  assert.ok(received.some((request) => request.url === '/api/posts?popular=true'))
})

test('SSE proxy delivers a live event before EOF and releases upstream on disconnect', async () => {
  sseClosed = false
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetch(base + '/api/notifications/stream', {
      signal: controller.signal,
      headers: { cookie: 'ROKAI_ACCESS=test-cookie' },
    })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), 'text/event-stream')
    assert.equal(response.headers.get('cache-control'), 'no-store')
    const reader = response.body.getReader()
    const { value } = await reader.read()
    assert.match(new TextDecoder().decode(value), /event: notifications/)
    assert.equal(received.at(-1).cookie, 'ROKAI_ACCESS=test-cookie')
    controller.abort()
    for (let i = 0; i < 50 && !sseClosed; i++)
      await new Promise((resolve) => setTimeout(resolve, 20))
    assert.equal(sseClosed, true)
  } finally {
    clearTimeout(timeout)
    controller.abort()
  }
})

test('saved information content is rendered in public HTML without loading Quill', async () => {
  for (const path of [
    '/community-info',
    '/developer-info',
    '/contact',
    '/terms',
    '/privacy',
    '/youth',
  ]) {
    const response = await fetch(base + path)
    assert.equal(response.status, 200)
    const html = await response.text()
    assert.match(html, /저장된 사이트 안내/)
    assert.match(html, /서버에서 읽는 안내 본문입니다/)
    assert.ok(!html.includes('ql-toolbar'))
    assert.ok(!html.includes('내용 수정'))
  }
})

test('PWA and Digital Asset Links are served directly with correct types and revalidation', async () => {
  for (const [pathname, type] of [
    ['/manifest.webmanifest', 'application/manifest+json'],
    ['/sw.js', 'javascript'],
    ['/_offline.html', 'text/html'],
    ['/.well-known/assetlinks.json', 'application/json'],
  ]) {
    const response = await fetch(base + pathname)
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
