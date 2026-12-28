import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { chromium, devices } from 'playwright'
import { expect } from '@playwright/test'

const output = path.resolve('dist/pages')
const site = 'https://rokai.kr'
const api = 'https://api.rokai.kr'
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
  'base64',
)
function pdfFixture() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 5 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 6 0 R >>',
    '<< /Length 23 >>\nstream\n0 0 1 rg 20 20 80 80 re f\nendstream',
    '<< /Length 23 >>\nstream\n1 0 0 rg 20 20 80 80 re f\nendstream',
  ]
  let body = '%PDF-1.4\n'
  const offsets = []
  for (const [i, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(body))
    body += `${i + 1} 0 obj\n${object}\nendobj\n`
  }
  const xref = Buffer.byteLength(body)
  body +=
    'xref\n0 7\n0000000000 65535 f \n' +
    offsets.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')
  return Buffer.from(body + `trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`)
}
const pdf = pdfFixture()
let browser
before(async () => {
  browser = await chromium.launch({ channel: 'chromium' })
})
after(async () => {
  await browser?.close()
})
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
}
async function setup(t, { mobile = false, loggedIn = false } = {}) {
  const context = await browser.newContext(mobile ? devices['iPhone 13'] : {})
  t.after(() => context.close())
  const seen = [],
    errors = []
  let member = loggedIn
  let post = {
    id: 'post-1',
    board: 'ai',
    title: '실시간 공개 글',
    content: '배포 파일에는 없는 본문',
    author: '작성자',
    authorId: 'writer-1',
    createdAt: '2026-12-24T00:00:00Z',
    likes: 0,
    commentCount: 0,
    comments: [],
    attachments: [
      {
        id: 'image-1',
        name: 'photo.png',
        contentType: 'image/png',
        size: png.length,
        pages: 1,
        url: '/api/attachments/image-1/file',
      },
      {
        id: 'pdf-1',
        name: 'slides.pdf',
        contentType: 'application/pdf',
        size: pdf.length,
        pages: 2,
        url: '/api/attachments/pdf-1/file',
      },
    ],
  }
  if (loggedIn)
    await context.addCookies([
      {
        name: 'ROKAI_ACCESS',
        value: 'test-session',
        domain: 'api.rokai.kr',
        path: '/',
        httpOnly: true,
        secure: true,
        sameSite: 'Lax',
      },
    ])
  await context.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
  await context.route('**/*', async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      p = url.pathname
    const headers = await request.allHeaders()
    if (url.origin === api) {
      seen.push({ path: p, method: request.method(), headers, body: request.postData() })
      const cors = {
        'access-control-allow-origin': site,
        'access-control-allow-credentials': 'true',
        'access-control-allow-headers': 'Content-Type, X-CSRF-TOKEN',
        'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      }
      const send = (json, status = 200) => route.fulfill({ json, status, headers: cors })
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      if (p === '/api/auth/me')
        return send({
          user: member
            ? {
                id: 'member-1',
                nickname: '회원',
                role: 'MEMBER',
                profileCompleted: true,
                banned: false,
                avatarUrl: '/api/profiles/member-1/avatar',
              }
            : null,
        })
      if (p === '/api/auth/csrf') return send({ token: 'masked-token', headerName: 'X-CSRF-TOKEN' })
      if (p === '/api/auth/interests') return send({ interests: [] })
      if (p === '/api/news/featured') return send({ articles: [], revision: 0 })
      if (p === '/api/posts')
        return send({
          posts: url.searchParams.has('popular') ? [] : [post],
          total: url.searchParams.has('popular') ? 0 : 1,
        })
      if (p === '/api/posts/post-1') return send(post)
      if (p === '/api/posts/post-1/like' && request.method() === 'PUT') {
        assert.equal(headers['x-csrf-token'], 'masked-token')
        assert.match(headers.cookie || '', /ROKAI_ACCESS=test-session/)
        post = { ...post, likes: 1, liked: true }
        return send(post)
      }
      if (p === '/api/notifications') return send({ notifications: [], unreadCount: 0 })
      if (p === '/api/notifications/stream')
        return route.fulfill({
          headers: cors,
          contentType: 'text/event-stream',
          body: 'event: notifications\ndata: {"notifications":[],"unreadCount":0}\n\n',
        })
      if (p === '/api/seminars') return send({ seminars: [], total: 0 })
      if (p === '/api/attachments/pdf-1/file')
        return route.fulfill({ headers: cors, contentType: 'application/pdf', body: pdf })
      if (p === '/api/attachments/image-1/file' || p.endsWith('/avatar'))
        return route.fulfill({ headers: cors, contentType: 'image/png', body: png })
      return send({ message: '찾을 수 없습니다.' }, 404)
    }
    if (url.origin !== site) return route.abort()
    assert.ok(!/^\/(api|oauth2)\//.test(p), `Backend request reached Pages: ${p}`)
    let target = path.resolve(output, '.' + decodeURIComponent(p))
    if (!target.startsWith(output + path.sep) && target !== output) return route.abort()
    let status = 200
    const info = await stat(target).catch(() => null)
    if (info?.isDirectory()) {
      // Serve the directory document after Pages' slash redirect. Playwright's
      // route.fulfill redirect chains can bypass interception and hit real DNS.
      target = path.join(target, 'index.html')
    } else if (!info) {
      status = 404
      target = path.join(output, '404.html')
    }
    return route.fulfill({
      status,
      body: await readFile(target),
      contentType: mime[path.extname(target)] || 'application/octet-stream',
    })
  })
  const page = await context.newPage()
  page.on('pageerror', (error) => errors.push(error.message))
  return { page, context, seen, errors }
}

test('Pages artifact contains public metadata, safe static shells and no private content', async () => {
  const html = await readFile(path.join(output, 'index.html'), 'utf8')
  assert.match(html, /https:\/\/rokai.kr/)
  assert.match(html, /<h2>게시판<\/h2>/)
  assert.doesNotMatch(html, /배포 파일에는 없는 본문|localhost:8080|ROKAI_ACCESS/)
  assert.match(html, /"staticShell":true/)
  const profile = await readFile(path.join(output, 'profile/index.html'), 'utf8')
  assert.match(profile, /noindex, follow/)
  const sitemap = await readFile(path.join(output, 'sitemap.xml'), 'utf8')
  assert.match(sitemap, /https:\/\/rokai.kr\/ai/)
  assert.doesNotMatch(sitemap, /\/profile|\/posts\/|\/admin/)
  assert.equal(await readFile(path.join(output, 'CNAME'), 'utf8'), 'rokai.kr\n')
})
for (const mobile of [false, true]) {
  test(`${mobile ? 'mobile' : 'desktop'}: direct routes, query strings, login link and unknown 404`, async (t) => {
    const { page, errors } = await setup(t, { mobile })
    assert.equal((await page.goto(site + '/seminars/'))?.status(), 200)
    await expect(page).toHaveURL(site + '/seminars')
    await expect(page.getByRole('heading', { name: '세미나', exact: true })).toBeVisible()
    assert.equal((await page.reload())?.status(), 200)
    await page.goto(site + '/search/?q=' + encodeURIComponent('실시간'))
    await expect(page).toHaveURL(/\/search\?q=/)
    await expect(page.getByRole('heading', { name: '실시간 공개 글', exact: true })).toBeVisible()
    await page.goto(site + '/profile')
    await expect(page.getByRole('link', { name: 'Google로 로그인', exact: true })).toHaveAttribute(
      'href',
      api + '/oauth2/authorization/google',
    )
    await page.goto(site + '/following')
    await expect(page).toHaveURL(site + '/boards/friends')
    assert.equal((await page.goto(site + '/unknown-page'))?.status(), 404)
    await expect(page.getByRole('heading', { name: '페이지를 찾을 수 없습니다' })).toBeVisible()
    assert.deepEqual(errors, [])
  })
  test(`${mobile ? 'mobile' : 'desktop'}: dynamic post reload, cross-origin cookies/CSRF/SSE, photo and PDF`, async (t) => {
    const { page, seen, errors } = await setup(t, { mobile, loggedIn: true })
    assert.equal((await page.goto(site + '/posts/post-1'))?.status(), 404)
    await expect(page.getByRole('heading', { name: '실시간 공개 글', exact: true })).toBeVisible()
    await expect(page).toHaveTitle('실시간 공개 글 | ROKAI')
    await page.getByRole('button', { name: '좋아요 0', exact: true }).click()
    await expect(page.getByRole('button', { name: '좋아요 1', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect
      .poll(
        () => seen.some((item) => item.path === '/api/posts/post-1/like' && item.method === 'PUT'),
        { timeout: 10000 },
      )
      .toBe(true)
    await expect
      .poll(() => seen.some((item) => item.path === '/api/notifications/stream'))
      .toBe(true)
    assert.match(
      seen.find((item) => item.path === '/api/notifications/stream').headers.cookie || '',
      /ROKAI_ACCESS=test-session/,
    )
    const gallery = page.getByRole('region', { name: '첨부파일 보기' })
    await expect(gallery.locator('img')).toHaveAttribute(
      'src',
      api + '/api/attachments/image-1/file',
    )
    await expect
      .poll(() => gallery.locator('img').evaluate((img) => img.naturalWidth))
      .toBeGreaterThan(0)
    await gallery.getByRole('button', { name: '다음 첨부 페이지' }).click()
    await expect(gallery.getByRole('img', { name: 'slides.pdf 1페이지' })).toBeVisible({
      timeout: 15000,
    })
    await gallery.getByRole('button', { name: '다음 첨부 페이지' }).click()
    await expect(gallery.getByRole('img', { name: 'slides.pdf 2페이지' })).toBeVisible({
      timeout: 15000,
    })
    await expect(gallery.getByRole('link', { name: 'slides.pdf 다운로드' })).toHaveAttribute(
      'href',
      api + '/api/attachments/pdf-1/file',
    )
    await page.reload()
    await expect(page.getByRole('heading', { name: '실시간 공개 글', exact: true })).toBeVisible()
    assert.deepEqual(errors, [])
  })
}

test('private report entry works on Pages and old portfolio route stays removed', async (t) => {
  const { page, seen, errors } = await setup(t)
  assert.equal((await page.goto(site + '/activity-report'))?.status(), 200)
  await expect(page.getByRole('button', { name: '로그인하고 시작하기' })).toBeVisible()
  assert.equal((await page.goto(site + '/portfolio/developer'))?.status(), 404)
  assert.equal(await page.locator('iframe').count(), 0)
  assert.ok(
    !seen.some(
      (x) => x.path.startsWith('/api/activity-reports') || x.path.startsWith('/api/portfolio'),
    ),
  )
  assert.deepEqual(errors, [])
})

test('Pages includes install assets and the .well-known directory without Jekyll filtering', async () => {
  await stat(path.join(output, '.nojekyll'))
  for (const file of [
    'sw.js',
    '_offline.html',
    '.well-known/assetlinks.json',
    'icons/rokai-192.png',
    'icons/rokai-512.png',
    'icons/rokai-maskable-512.png',
  ]) {
    assert.ok((await stat(path.join(output, file))).size > 0, file)
  }
  const manifest = JSON.parse(await readFile(path.join(output, 'manifest.webmanifest'), 'utf8'))
  assert.equal(manifest.scope, '/')
  assert.equal(manifest.start_url, '/')
  const html = await readFile(path.join(output, 'index.html'), 'utf8')
  assert.match(html, /rel="manifest"[^>]+href="\/manifest.webmanifest"/)
})
