import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import type { Report, Snapshot } from '../src/activity-report/model'

const snapshot: Snapshot = {
  nickname: '분석회원',
  days: 90,
  from: '2026-09-01T00:00:00Z',
  capturedAt: '2026-12-28T00:00:00Z',
  stats: { posts: 1, comments: 1, likes: 3 },
  months: [{ month: '2026-12', posts: 1, comments: 1 }],
  sampled: false,
  sources: [
    {
      key: 'P1',
      kind: 'post',
      title: 'React 실험',
      text: '한국어 English 컴포넌트 실험',
      createdAt: '2026-12-01T00:00:00Z',
      truncated: false,
    },
    {
      key: 'C1',
      kind: 'comment',
      title: '내 댓글',
      text: '질문에 기술적인 답변을 남겼습니다.',
      createdAt: '2026-12-02T00:00:00Z',
      truncated: false,
    },
  ],
}
const finding = {
  title: '실험하며 학습',
  description: '이 기간의 글에서 실험을 기록하는 경향이 관찰됩니다.',
  evidenceIds: ['P1'],
}
const completed: Report = {
  id: 'report-1',
  status: 'READY',
  createdAt: '2026-12-28T00:00:00Z',
  completedAt: '2026-12-28T00:00:01Z',
  model: 'test-model',
  error: null,
  snapshot,
  analysis: {
    summary: '내 실제 활동 요약 <img src=x onerror="window.XSS=1">',
    tendencies: [finding],
    strengths: [finding],
    growthAreas: [],
    nextSteps: [finding],
    limitations: ['자료가 적어 해석에 제한이 있습니다.'],
  },
}
async function setup(
  page: Page,
  options: {
    guest?: boolean
    empty?: boolean
    configured?: boolean
    ready?: boolean
    young?: boolean
    used?: boolean
    postCount?: number
    commentCount?: number
  } = {},
) {
  const user = { id: 'report-member', nickname: '분석회원', role: 'MEMBER', profileCompleted: true }
  const reports = new Map<string, Report>()
  if (options.ready) reports.set(completed.id, structuredClone(completed))
  let postCount = options.postCount ?? 3,
    commentCount = options.commentCount ?? 5
  let usedToday = !!options.ready || !!options.used
  const posts: any[] = []
  const reads: string[] = []
  let loseNext = false,
    blockNext = false,
    release: (() => void) | null = null
  await page.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname,
      method = req.method()
    const reply = (value: unknown, status = 200) => route.fulfill({ json: value, status })
    if (method === 'GET') reads.push(path)
    if (path === '/api/auth/me') return reply({ user: options.guest ? null : user })
    if (path === '/api/auth/csrf') return reply({ token: 'csrf', headerName: 'X-CSRF-TOKEN' })
    if (path === '/api/auth/interests') return reply({ interests: [] })
    if (path.endsWith('/preview') || path === '/api/posts/announcements') return reply([])
    if (path === '/api/posts') return reply({ posts: [], total: 0 })
    if (path === '/api/news/featured') return reply({ articles: [], revision: 0 })
    if (path === '/api/notifications') return reply({ notifications: [], unreadCount: 0 })
    if (path === '/api/notifications/stream')
      return route.fulfill({ contentType: 'text/event-stream', body: ':ready\n\n' })
    if (path === '/api/activity-reports/source')
      return reply(
        options.empty
          ? { ...snapshot, sources: [], stats: { posts: 0, comments: 0, likes: 0 } }
          : { ...snapshot, days: Number(url.searchParams.get('days')) },
      )
    if (path === '/api/activity-reports' && method === 'GET')
      return reply({
        configured: options.configured !== false,
        model: 'test-model',
        eligibility: {
          canGenerate: !options.young && !usedToday && postCount >= 3 && commentCount >= 5,
          reason:
            postCount < 3 || commentCount < 5
              ? 'INSUFFICIENT_ACTIVITY'
              : options.young
                ? 'ACCOUNT_TOO_NEW'
                : usedToday
                  ? 'DAILY_LIMIT'
                  : null,
          postCount,
          commentCount,
          requiredPosts: 3,
          requiredComments: 5,
          availableAt:
            postCount >= 3 && commentCount >= 5 && (options.young || usedToday)
              ? new Date(Date.now() + 86400000).toISOString()
              : null,
        },
        reports: [...reports.values()].map((r) => ({
          id: r.id,
          status: r.status,
          days: r.snapshot.days,
          createdAt: r.createdAt,
          error: r.error,
        })),
      })
    if (path === '/api/activity-reports' && method === 'POST') {
      expect(req.headers()['x-csrf-token']).toBe('csrf')
      posts.push(req.postDataJSON())
      if (blockNext) {
        blockNext = false
        await new Promise<void>((resolve) => {
          release = resolve
        })
      }
      const job = {
        ...structuredClone(completed),
        status: 'RUNNING' as const,
        analysis: null,
        completedAt: null,
      }
      if (!reports.has(job.id)) reports.set(job.id, job)
      usedToday = true
      if (loseNext) {
        loseNext = false
        return route.abort('failed')
      }
      return reply(reports.get(job.id), 202)
    }
    if (path.startsWith('/api/activity-reports/')) {
      const id = path.split('/').pop()!
      if (method === 'DELETE') {
        expect(req.headers()['x-csrf-token']).toBe('csrf')
        reports.delete(id)
        return route.fulfill({ status: 204 })
      }
      return reports.has(id) ? reply(reports.get(id)) : reply({ message: '없음' }, 404)
    }
    return reply({ message: '테스트 경로 없음' }, 404)
  })
  return {
    setActivity: (posts: number, comments: number) => {
      postCount = posts
      commentCount = comments
    },
    resetDay: () => {
      usedToday = false
    },
    reports,
    reads,
    posts,
    lose: () => {
      loseNext = true
    },
    block: () => {
      blockNext = true
    },
    release: () => release?.(),
  }
}

test('immediate progress, saved completion, offline HTML download and deletion', async ({
  page,
}, testInfo) => {
  const state = await setup(page)
  await page.goto('/activity-report')
  await page.getByText('Groq에 전달할 자료 보기').click()
  await expect(page.getByText('한국어 English 컴포넌트 실험')).toBeVisible()
  state.block()
  await page.getByRole('button', { name: 'AI 분석보고서 생성' }).click()
  await expect(page.getByText('분석 요청을 접수하고 있습니다.')).toBeVisible()
  await expect.poll(() => state.posts.length).toBe(1)
  state.release()
  await expect(page.getByRole('heading', { name: '내 활동을 분석하고 있어요' })).toBeVisible()
  if (testInfo.project.name === 'mobile')
    await expect(page.getByRole('heading', { name: '내 활동을 분석하고 있어요' })).toBeInViewport()
  state.reports.set(completed.id, structuredClone(completed))
  await expect(
    page.frameLocator('iframe').getByRole('heading', { name: 'AI 활동 요약' }),
  ).toBeVisible({ timeout: 10000 })
  const preview = page.frameLocator('iframe')
  await expect(preview.locator('img')).toHaveCount(0)
  await expect(preview.getByText(completed.analysis!.summary, { exact: true })).toBeVisible()
  const before = state.reads.filter((p) => p === '/api/activity-reports/report-1').length
  const downloadButton = page.getByRole('button', { name: 'HTML 다운로드' })
  await downloadButton.scrollIntoViewIfNeeded()
  await expect(downloadButton).toBeInViewport()
  const pending = page.waitForEvent('download')
  await downloadButton.click()
  const file = await pending
  const html = readFileSync((await file.path())!, 'utf8')
  expect(html).toContain('charset="utf-8"')
  expect(html).toContain('Created with ROKAI')
  expect(html).toContain('한국어 English')
  expect(html).not.toMatch(/<script|<img|<iframe/)
  const offline = await page.context().newPage()
  await offline.route('**/*', (route) => route.abort())
  await offline.setContent(html)
  await expect(offline.getByRole('heading', { name: 'AI 활동 요약' })).toBeVisible()
  expect(await offline.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
  await offline.screenshot({ path: testInfo.outputPath('standalone-report.png'), fullPage: true })
  await offline.close()
  await page.screenshot({ path: testInfo.outputPath('report-page.png'), fullPage: true })

  expect(state.reads.filter((p) => p === '/api/activity-reports/report-1').length).toBeGreaterThan(
    before,
  )
  await page.reload()
  await expect(
    page.frameLocator('iframe').getByRole('heading', { name: 'AI 활동 요약' }),
  ).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  )
  await page.getByRole('button', { name: '보고서 삭제' }).click()
  await expect(page.getByText('아직 생성한 보고서가 없습니다.')).toBeVisible()
})

test('lost response retries with same request UUID and resumes existing job', async ({ page }) => {
  const state = await setup(page)
  state.lose()
  await page.goto('/activity-report')
  await page.getByRole('button', { name: 'AI 분석보고서 생성' }).click()
  await expect(page.getByRole('button', { name: '생성 요청 다시 확인' })).toBeEnabled()
  await page.getByRole('button', { name: '생성 요청 다시 확인' }).click()
  await expect(page.getByRole('heading', { name: '내 활동을 분석하고 있어요' })).toBeVisible()
  expect(state.posts).toHaveLength(2)
  expect(state.posts[0].requestId).toBe(state.posts[1].requestId)
  expect(state.reports.size).toBe(1)
  state.reports.set(completed.id, {
    ...completed,
    status: 'FAILED',
    analysis: null,
    error: 'AI 분석 시간이 초과되었습니다.',
  })
  await expect(page.getByText('AI 분석 시간이 초과되었습니다.', { exact: true })).toBeVisible({
    timeout: 10000,
  })
  await expect(page.getByRole('button', { name: 'AI 분석보고서 생성' })).toBeDisabled()
  await expect(page.getByText('오늘의 활동보고서 생성 기회를 사용했어요.')).toBeVisible()
})

test('guest cannot load activity and removed portfolio is not public', async ({ page }) => {
  const state = await setup(page, { guest: true })
  await page.goto('/activity-report')
  await expect(page.getByRole('button', { name: '로그인하고 시작하기' })).toBeVisible()
  expect(state.reads.some((p) => p.startsWith('/api/activity-reports'))).toBe(false)
  await page.goto('/portfolio/developer')
  await expect(page.locator('iframe')).toHaveCount(0)
  expect(state.reads.some((p) => p.startsWith('/api/portfolio'))).toBe(false)
})

test('empty activity and missing key provide actionable disabled states', async ({ page }) => {
  const state = await setup(page, { empty: true, configured: false })
  await page.goto('/activity-report')
  await expect(
    page.getByText('아직 분석할 글이나 댓글이 없습니다.', { exact: false }),
  ).toBeVisible()
  await expect(page.getByText('AI 분석 설정을 준비 중입니다.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'AI 분석보고서 생성' })).toBeDisabled()
  await page.getByLabel('분석 기간').selectOption('0')
  expect(state.posts).toHaveLength(0)
})

test('home CTA opens report and period selection changes source', async ({ page }) => {
  await setup(page)
  await page.goto('/')
  await page.locator('button:visible').filter({ hasText: '분석보고서 뽑기' }).first().click()
  await expect(page).toHaveURL(/\/activity-report$/)
  const next = page.waitForRequest('**/api/activity-reports/source?days=30')
  await page.getByLabel('분석 기간').selectOption('30')
  await next
})

test('new accounts see the eligibility date and cannot generate', async ({ page }) => {
  const state = await setup(page, { young: true })
  await page.goto('/activity-report')
  await expect(page.getByText('가입 후 7일이 지나면 활동보고서를 만들 수 있어요.')).toBeVisible()
  await expect(page.getByText('다음 생성 가능:', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'AI 분석보고서 생성' })).toBeDisabled()
  expect(state.posts).toHaveLength(0)
})

test('daily allowance survives report deletion and refresh; next day is server confirmed', async ({
  page,
}) => {
  const state = await setup(page, { ready: true })
  await page.goto('/activity-report')
  await expect(page.getByRole('button', { name: 'HTML 다운로드' })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'AI 분석보고서 생성' })).toBeDisabled()
  await page.getByRole('button', { name: '보고서 삭제' }).click()
  await expect(page.getByText('아직 생성한 보고서가 없습니다.')).toBeVisible()
  await page.reload()
  await expect(page.getByText('오늘의 활동보고서 생성 기회를 사용했어요.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'AI 분석보고서 생성' })).toBeDisabled()
  expect(state.posts).toHaveLength(0)
  state.resetDay()
  await page.getByRole('button', { name: '목록 새로고침' }).click()
  await expect(page.getByRole('button', { name: 'AI 분석보고서 생성' })).toBeEnabled()
})

test('both lifetime activity requirements show missing counts and block generation', async ({
  page,
}) => {
  const state = await setup(page, { postCount: 2, commentCount: 4 })
  await page.goto('/activity-report')
  const counts = page.getByRole('region', { name: '보고서 생성 활동 조건' })
  await expect(counts.getByText('게시글 2/3개 · 1개 더 필요')).toBeVisible()
  await expect(counts.getByText('댓글 4/5개 · 1개 더 필요')).toBeVisible()
  await expect(page.getByRole('button', { name: 'AI 분석보고서 생성' })).toBeDisabled()
  await expect(page.getByText('다음 생성 가능:', { exact: false })).toHaveCount(0)
  await page.getByLabel('분석 기간').selectOption('0')
  await expect(page.getByRole('button', { name: 'AI 분석보고서 생성' })).toBeDisabled()
  state.setActivity(3, 4)
  await page.getByRole('button', { name: '목록 새로고침' }).click()
  await expect(counts.getByText('게시글 3/3개 · 충족')).toBeVisible()
  await expect(page.getByRole('button', { name: 'AI 분석보고서 생성' })).toBeDisabled()
  state.setActivity(3, 5)
  await page.getByRole('button', { name: '목록 새로고침' }).click()
  await expect(counts.getByText('댓글 5/5개 · 충족')).toBeVisible()
  await expect(page.getByRole('button', { name: 'AI 분석보고서 생성' })).toBeEnabled()
  expect(state.posts).toHaveLength(0)
})
