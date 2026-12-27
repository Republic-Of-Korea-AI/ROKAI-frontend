import { expect, test, type Page } from '@playwright/test'
import { readFileSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { emptyPortfolio, type Portfolio, type Activity } from '../src/portfolio/model'

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6HsAAAAAASUVORK5CYII=',
  'base64',
)
async function setup(
  page: Page,
  options: { guest?: boolean; empty?: boolean; large?: boolean } = {},
) {
  let draft: Portfolio = {
    username: '',
    document: null,
    revision: 0,
    published: false,
    publishedRevision: null,
    updatedAt: null,
  }
  let published: Portfolio | null = null,
    fail = false,
    revoked = false
  const reads: string[] = [],
    writes: string[] = []
  const post: Activity = {
    kind: 'post',
    id: 'post-1',
    postId: 'post-1',
    title: '실제 React 프로젝트',
    body: '한글과 English 프로젝트 #React',
    category: 'articles',
    createdAt: '2026-12-01T05:00:00Z',
    likes: 3,
    hashtags: ['React'],
    links: [],
    attachments: [
      {
        id: 'file-1',
        sourceId: 'file-1',
        name: options.large ? '연구.pdf' : '프로젝트.png',
        contentType: options.large ? 'application/pdf' : 'image/png',
        size: options.large ? 7 * 1024 * 1024 : png.length,
        url: '/api/attachments/file-1/file',
      },
    ],
  }
  const comment: Activity = {
    ...post,
    kind: 'comment',
    id: 'comment-1',
    title: '내가 쓴 기술 답변',
    body: '실제 댓글 내용',
    category: 'qa',
    likes: 0,
    hashtags: [],
    attachments: [],
  }
  await page.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname,
      method = req.method()
    const reply = (value: unknown, status = 200) => route.fulfill({ json: value, status })
    if (method === 'GET') reads.push(path)
    else writes.push(path)
    if (path === '/api/auth/me')
      return reply({
        user: options.guest
          ? null
          : {
              id: 'author',
              nickname: '개발자',
              role: 'MEMBER',
              profileCompleted: true,
              banned: false,
            },
      })
    if (path === '/api/auth/csrf') return reply({ token: 'csrf', headerName: 'X-CSRF-TOKEN' })
    if (path === '/api/auth/interests') return reply({ interests: [] })
    if (path === '/api/posts') return reply({ posts: [], total: 0 })
    if (path === '/api/news/featured') return reply({ articles: [], updatedAt: null })
    if (path === '/api/notifications') return reply({ items: [], unreadCount: 0 })
    if (path === '/api/chat/conversations') return reply({ conversations: [] })
    if (path === '/api/portfolio/source/profile')
      return reply({
        nickname: '개발자',
        joinedAt: '2026-01-01',
        posts: options.empty ? 0 : 1,
        comments: options.empty ? 0 : 1,
        likes: options.empty ? 0 : 3,
      })
    if (path === '/api/portfolio/source/post')
      return reply({ items: options.empty ? [] : [post], hasMore: false, nextOffset: 1 })
    if (path === '/api/portfolio/source/comment')
      return reply({ items: options.empty ? [] : [comment], hasMore: false, nextOffset: 1 })
    if (path === '/api/portfolio/me/export')
      return revoked
        ? reply({ message: '원본 활동에 접근할 수 없습니다.' }, 400)
        : reply(draft.document)
    if (path === '/api/portfolio/me') {
      if (method === 'GET') return reply(draft)
      if (method === 'PUT') {
        if (fail) {
          fail = false
          return reply({ message: '저장 실패: 다시 시도해 주세요.' }, 503)
        }
        const body = req.postDataJSON()
        if (body.revision !== draft.revision)
          return reply({ message: '다른 창에서 수정되었습니다.' }, 409)
        draft = {
          ...draft,
          username: body.username,
          document: body.document,
          revision: draft.revision + 1,
        }
        return reply(draft)
      }
      if (method === 'DELETE') {
        draft = { ...draft, document: null, revision: 0 }
        published = null
        return route.fulfill({ status: 204 })
      }
    }
    if (path === '/api/portfolio/me/publish') {
      draft = { ...draft, published: true, revision: draft.revision + 1 }
      published = structuredClone(draft)
      return reply(draft)
    }
    if (path === '/api/portfolio/me/unpublish') {
      published = null
      draft = { ...draft, published: false, revision: draft.revision + 1 }
      return reply(draft)
    }
    if (path.startsWith('/api/portfolio/view/'))
      return published
        ? reply(published)
        : !options.guest && draft.document
          ? reply(draft)
          : reply({ message: '비공개이거나 없는 포트폴리오입니다.' }, 404)
    if (path === '/api/attachments/file-1/file')
      return route.fulfill({
        body: options.large
          ? Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(7 * 1024 * 1024)])
          : png,
        contentType: options.large ? 'application/pdf' : 'image/png',
      })
    return reply([], 200)
  })
  return {
    reads,
    writes,
    revokeExport: () => {
      revoked = true
    },
    failNext: () => {
      fail = true
    },
    draft: () => draft,
    seed: () => {
      draft = {
        ...draft,
        username: 'developer',
        document: emptyPortfolio('공개 개발자'),
        revision: 1,
        published: true,
      }
      published = structuredClone(draft)
    },
  }
}
async function area(page: Page, name: '항목·활동' | '미리보기' | '디자인') {
  const tab = page.getByRole('tab', { name, exact: true })
  if (await tab.isVisible()) await tab.click()
}
async function fill(page: Page) {
  await expect(page.getByRole('heading', { name: '나의 활동을, 나의 포트폴리오로' })).toBeVisible()
  await page.getByRole('textbox', { name: '포트폴리오 공개 주소' }).fill('developer')
  await page.getByLabel('자기소개 내용', { exact: true }).fill('안녕하세요. 개발하는 사람입니다.')
  await page
    .locator('.portfolio-source')
    .filter({ hasText: '실제 React 프로젝트' })
    .getByRole('checkbox')
    .check()
}
async function save(page: Page) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await page.getByRole('button', { name: '초안 저장', exact: true }).click()
  await expect(page.getByText('초안을 저장했습니다.', { exact: false })).toBeVisible()
}

test('home opens responsive builder; select, reorder, edit, theme, save and explicit publish', async ({
  page,
}) => {
  const server = await setup(page)
  await page.goto('/')
  await page.getByRole('button', { name: '포트폴리오 만들기' }).filter({ visible: true }).click()
  await expect(page).toHaveURL(/\/portfolio\/create$/)
  await fill(page)
  await page.getByRole('button', { name: '댓글', exact: true }).click()
  await page
    .locator('.portfolio-source')
    .filter({ hasText: '내가 쓴 기술 답변' })
    .getByRole('checkbox')
    .check()
  await page.getByRole('checkbox', { name: '기술 질문 및 답변', exact: true }).check()
  await page.getByRole('button', { name: '기술 게시글 위로', exact: true }).click()
  await page.locator('.portfolio-selected summary').first().click()
  await page.getByLabel('선택 활동 1 제목').fill('직접 수정한 제목')
  await area(page, '디자인')
  await page.getByLabel('템플릿', { exact: true }).selectOption('developer')
  await page.getByLabel('글꼴', { exact: true }).selectOption('mono')
  await page.getByLabel('레이아웃', { exact: true }).selectOption('split')
  await area(page, '미리보기')
  const frame = page.frameLocator('iframe[title="포트폴리오 실시간 미리보기"]')
  await expect(frame.getByRole('heading', { name: '직접 수정한 제목' })).toBeVisible()
  await expect(frame.locator('body')).toHaveClass('developer split')
  await expect(frame.locator('svg')).toHaveCount(3)
  await expect
    .poll(() =>
      frame
        .locator('img')
        .evaluateAll(
          (images) =>
            images.length === 1 &&
            images.every((image) => (image as HTMLImageElement).naturalWidth > 0),
        ),
    )
    .toBe(true)
  expect(server.reads.filter((x) => x === '/api/portfolio/source/post')).toHaveLength(1)
  expect(server.reads.filter((x) => x === '/api/portfolio/source/comment')).toHaveLength(1)
  await save(page)
  await page.getByRole('button', { name: '공개하기', exact: true }).click()
  await expect(page.getByText('저장된 포트폴리오를 공개했습니다.')).toBeVisible()
  expect(server.writes.filter((x) => x.endsWith('/publish'))).toHaveLength(1)
  await page.reload()
  await expect(page.getByRole('textbox', { name: '포트폴리오 공개 주소' })).toHaveValue('developer')
  await page.getByLabel('이름', { exact: true }).fill('초안 이름')
  await save(page)
  expect(server.writes.filter((x) => x.endsWith('/publish'))).toHaveLength(1)
  await page.goto('/portfolio/developer')
  await expect(
    page.frameLocator('iframe').getByRole('heading', { name: '개발자', exact: true }),
  ).toBeVisible()
})

test('standalone HTML and ZIP preserve UTF-8, images, SVG, and run without API calls', async ({
  page,
  browser,
}, info) => {
  await setup(page)
  await page.goto('/portfolio/create')
  await fill(page)
  await save(page)
  for (const ext of ['html', 'zip']) {
    const event = page.waitForEvent('download')
    await page
      .getByRole('button', { name: ext === 'html' ? 'HTML 다운로드' : 'ZIP 다운로드', exact: true })
      .click()
    const download = await event
    expect(download.suggestedFilename()).toMatch(new RegExp('\\.' + ext + '$'))
    const path = info.outputPath('portfolio.' + ext)
    await download.saveAs(path)
    let html: string,
      dir = info.outputPath('unpacked')
    if (ext === 'zip') {
      mkdirSync(dir, { recursive: true })
      execFileSync('python3', [
        '-c',
        'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; z.extractall(sys.argv[2])',
        path,
        dir,
      ])
      html = readFileSync(dir + '/portfolio.html', 'utf8')
      expect(html).toContain('assets/file-1.png')
    } else {
      html = readFileSync(path, 'utf8')
      expect(html).toContain('data:image/png;base64,')
    }
    expect(html).toContain('Created with ROKAI')
    expect(html).toContain('<svg')
    expect(html).toContain('한글과 English')
    expect(html).not.toContain('/api/')
    const offline = await browser.newContext()
    const tab = await offline.newPage()
    await offline.setOffline(true)
    await tab.goto('file://' + (ext === 'zip' ? dir + '/portfolio.html' : path))
    await expect(tab.getByRole('heading', { name: '실제 React 프로젝트' })).toBeVisible()
    await expect
      .poll(() =>
        tab
          .locator('img')
          .evaluateAll((imgs) => imgs.every((img) => (img as HTMLImageElement).naturalWidth > 0)),
      )
      .toBe(true)
    await offline.close()
  }
})

test('large embedded content automatically switches HTML download to ZIP', async ({ page }) => {
  await setup(page, { large: true })
  await page.goto('/portfolio/create')
  await fill(page)
  await save(page)
  const event = page.waitForEvent('download')
  await page.getByRole('button', { name: 'HTML 다운로드', exact: true }).click()
  expect((await event).suggestedFilename()).toMatch(/\.zip$/)
})

test('empty account, save failure retains edits, guest gate and public page', async ({ page }) => {
  const server = await setup(page, { empty: true })
  await page.goto('/portfolio/create')
  await expect(page.getByText('아직 선택할 게시글이 없습니다.', { exact: false })).toBeVisible()
  await page.getByRole('textbox', { name: '포트폴리오 공개 주소' }).fill('developer')
  await page.getByLabel('자기소개 내용').fill('유실되면 안 되는 초안')
  server.failNext()
  await page.getByRole('button', { name: '초안 저장', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('저장 실패')
  await expect(page.getByLabel('자기소개 내용')).toHaveValue('유실되면 안 되는 초안')
  await save(page)
  await page.unroute('**/api/**')
  const guest = await setup(page, { guest: true })
  await page.goto('/portfolio/create')
  await expect(page.getByRole('button', { name: '로그인하고 시작하기' })).toBeVisible()
  await page.goto('/portfolio/missing')
  await expect(page.getByRole('heading', { name: '포트폴리오를 불러올 수 없습니다' })).toBeVisible()
  guest.seed()
  await page.goto('/portfolio/developer')
  await expect(
    page.frameLocator('iframe').getByRole('heading', { name: '공개 개발자' }),
  ).toBeVisible()
})

test('renderer escapes hostile content and disabled content never enters downloads', async ({
  page,
}, info) => {
  await setup(page)
  await page.goto('/portfolio/create')
  await fill(page)
  await page
    .getByLabel('자기소개 내용')
    .fill('<img src=x onerror="alert(1)"><script>alert(1)</script>')
  await page.getByRole('checkbox', { name: '학력 및 경력', exact: true }).check()
  await page.getByLabel('학력 및 경력 내용').fill('숨겨야 하는 초안 경력')
  await page.getByRole('checkbox', { name: '학력 및 경력', exact: true }).uncheck()
  await save(page)
  const event = page.waitForEvent('download')
  await page.getByRole('button', { name: 'HTML 다운로드', exact: true }).click()
  const path = info.outputPath('safe.html')
  await (await event).saveAs(path)
  const html = readFileSync(path, 'utf8')
  expect(html).not.toContain('<script>')
  expect(html).toContain('&lt;script&gt;')
  expect(html).not.toContain('숨겨야 하는 초안 경력')
  await area(page, '미리보기')
  await page.screenshot({ path: info.outputPath('portfolio-preview.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
})

test('export permission rejection prevents a stale saved document from downloading', async ({
  page,
}) => {
  const server = await setup(page)
  await page.goto('/portfolio/create')
  await fill(page)
  await save(page)
  server.revokeExport()
  let downloads = 0
  page.on('download', () => downloads++)
  await page.getByRole('button', { name: 'HTML 다운로드', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('원본 활동에 접근할 수 없습니다.')
  expect(downloads).toBe(0)
  expect(server.reads).toContain('/api/portfolio/me/export')
})
