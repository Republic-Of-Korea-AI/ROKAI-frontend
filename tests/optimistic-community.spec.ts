import { test, expect, type Page } from '@playwright/test'

async function setup(page: Page, own = false) {
  const user = { id: 'member-1', nickname: '테스트회원', role: 'MEMBER', profileCompleted: true }
  let post = {
    id: 'post-1',
    board: 'ai',
    authorId: own ? user.id : 'other-author',
    author: user.nickname,
    title: '즉시 반영 테스트',
    content: '본문',
    createdAt: new Date().toISOString(),
    likes: 9,
    liked: false,
    saved: false,
    commented: false,
    commentCount: 0,
    comments: [] as any[],
  }
  let failure = '',
    detailReads = 0,
    pending = 0,
    completed = 0
  const requests: string[] = []
  await page.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname,
      method = req.method()
    requests.push(`${method} ${path}${url.search}`)
    const json = (value: unknown, status = 200) => route.fulfill({ json: value, status })
    if (path === '/api/auth/me') return json({ user })
    if (path === '/api/auth/csrf') return json({ token: 'csrf', headerName: 'X-CSRF-TOKEN' })
    if (path === '/api/auth/interests') return json({ interests: [] })
    if (path.endsWith('/preview')) return json([])
    if (path === '/api/posts/announcements') return json([])
    if (path === '/api/news/featured') return json({ articles: [], revision: 0 })
    if (path === '/api/notifications') return json({ notifications: [], unreadCount: 0 })
    if (path === '/api/notifications/stream')
      return route.fulfill({ contentType: 'text/event-stream', body: ':ready\n\n' })
    if (path === '/api/chat/socket-ticket') return json({ message: 'test' }, 503)
    if (path === '/api/posts' || path === '/api/posts/friends')
      return json({
        posts:
          url.searchParams.has('popular') && post.likes < 10 ? [] : [{ ...post, comments: [] }],
        total: 1,
      })
    if (path === '/api/posts/post-1' && method === 'GET') {
      detailReads++
      return json(post)
    }
    if (path.startsWith('/api/posts/post-1/') && method !== 'GET') {
      pending++
      await new Promise((resolve) => setTimeout(resolve, 800))
      pending--
      completed++
      if (failure && path.endsWith(failure)) return json({ message: '테스트 저장 실패' }, 503)
      const body = req.postDataJSON()
      if (path.endsWith('/like'))
        post = { ...post, liked: body.enabled, likes: body.enabled ? 10 : 9 }
      if (path.endsWith('/bookmark')) post = { ...post, saved: body.enabled }
      if (path.endsWith('/comments'))
        post = {
          ...post,
          comments: [
            ...post.comments,
            {
              id: crypto.randomUUID(),
              authorId: user.id,
              author: user.nickname,
              content: body.content,
              createdAt: new Date().toISOString(),
            },
          ],
          commentCount: post.commentCount + 1,
          commented: true,
        }
      return json(post)
    }
    return json({ message: '없음' }, 404)
  })
  return {
    fail: (value: string) => (failure = value),
    reads: () => detailReads,
    completed: () => completed,
    pending: () => pending,
    requests,
  }
}
async function detail(page: Page) {
  await page.goto('/posts/post-1')
  await expect(page.getByRole('heading', { name: '즉시 반영 테스트', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '좋아요 9', exact: true })).toBeEnabled()
}

test('좋아요·북마크·댓글이 응답 전에 반영되고 이전 응답이 덮어쓰지 않음', async ({ page }) => {
  const state = await setup(page)
  await detail(page)
  await page.clock.install()
  await page.getByRole('button', { name: '좋아요 9', exact: true }).click()
  await expect(page.getByRole('button', { name: '좋아요 10', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(state.completed()).toBe(0)
  await page.getByRole('button', { name: '스크랩', exact: true }).click()
  await expect(page.getByRole('button', { name: '스크랩됨', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  const input = page.getByRole('textbox', { name: '댓글 내용' })
  await input.fill('즉시 나타나는 댓글')
  await page.getByRole('button', { name: '댓글 등록', exact: true }).click()
  await expect(input).toHaveValue('')
  await expect(page.getByRole('button', { name: '댓글 등록 중…', exact: true })).toBeDisabled()
  await expect(page.locator('.comment[data-status=pending]')).toContainText('즉시 나타나는 댓글')
  await expect(page.getByRole('button', { name: '스크랩됨', exact: true })).toBeEnabled()
  await expect(page.locator('.comment[data-status=sent]')).toHaveCount(1)
  expect(state.completed()).toBe(1) // Comment does not wait for reaction debounce.
  await page.clock.fastForward(5000)
  await expect.poll(state.completed).toBe(3)
  await expect(page.getByRole('button', { name: '좋아요 10', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(state.requests.filter((r) => r.includes('popular')).length).toBe(1)
})
test('실패한 좋아요만 복구하고 북마크와 새 댓글 초안은 유지', async ({ page }) => {
  const state = await setup(page)
  await detail(page)
  await page.clock.install()
  state.fail('/like')
  await page.getByRole('button', { name: '좋아요 9', exact: true }).click()
  await page.getByRole('button', { name: '스크랩', exact: true }).click()
  await page.clock.fastForward(5000)
  await expect(page.getByRole('button', { name: '좋아요 9', exact: true })).toBeEnabled()
  await expect(page.getByRole('button', { name: '스크랩됨', exact: true })).toBeEnabled()
  state.fail('/comments')
  const input = page.getByRole('textbox', { name: '댓글 내용' })
  await input.fill('실패할 댓글')
  await page.getByRole('button', { name: '댓글 등록', exact: true }).click()
  await expect(page.locator('.comment[data-status=pending]')).toHaveCount(1)
  await input.fill('새 초안')
  await expect(page.getByRole('button', { name: '작성한 댓글 복구' })).toBeVisible()
  await expect(page.locator('.comment')).toHaveCount(0)
  await expect(input).toHaveValue('새 초안')
  await page.getByRole('button', { name: '작성한 댓글 복구' }).click()
  await expect(input).toHaveValue('새 초안\n실패할 댓글')
})
test('상세 재방문은 캐시를 사용하고 변경 후에는 다시 조회', async ({ page }) => {
  const state = await setup(page)
  await detail(page)
  await page.clock.install()
  expect(state.reads()).toBe(1)
  await page.getByRole('link', { name: /AI 게시판 목록으로/ }).click()
  await page
    .getByRole('main')
    .getByRole('heading', { name: '즉시 반영 테스트', exact: true })
    .click()
  await expect(page.getByRole('button', { name: '좋아요 9', exact: true })).toBeVisible()
  expect(state.reads()).toBe(1)
  await page.getByRole('button', { name: '좋아요 9', exact: true }).click()
  await expect(page.getByRole('button', { name: '좋아요 10', exact: true })).toBeEnabled()
  await page.getByRole('link', { name: /AI 게시판 목록으로/ }).click()
  await page
    .getByRole('main')
    .getByRole('heading', { name: '즉시 반영 테스트', exact: true })
    .click()
  await expect.poll(state.reads).toBe(2)
})

test('연타는 즉시 반영하고 마지막 클릭 5초 후 최종 상태만 전송하며 로딩·잠금 없음', async ({
  page,
}) => {
  const state = await setup(page)
  await detail(page)
  await page.clock.install()
  const like = page.locator('.detail-actions button').first()
  const bookmark = page.locator('.detail-actions button').nth(1)
  await like.click()
  await page.clock.fastForward(4000)
  await like.click()
  await page.clock.fastForward(4000)
  await like.click()
  await bookmark.click()
  await bookmark.click()
  await expect(like).toBeEnabled()
  await expect(like).toHaveAttribute('aria-pressed', 'true')
  await expect(bookmark).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.detail-actions .loading-spinner')).toHaveCount(0)
  await page.clock.fastForward(4999)
  expect(state.requests.filter((r) => r.startsWith('PUT'))).toHaveLength(0)
  await page.clock.fastForward(1)
  await expect.poll(() => state.requests.filter((r) => r.startsWith('PUT')).length).toBe(1)
  await expect.poll(state.completed).toBe(1)
  expect(state.requests.filter((r) => r.includes('/bookmark'))).toHaveLength(0)
})
test('게시판 이동 중에도 좋아요 대기는 유지되고 로그아웃 시 미전송 작업은 취소', async ({
  page,
}) => {
  const state = await setup(page)
  await detail(page)
  await page.clock.install()
  await page.getByRole('button', { name: '좋아요 9', exact: true }).click()
  await page.getByRole('link', { name: /AI 게시판 목록으로/ }).click()
  await page.clock.fastForward(5000)
  await expect.poll(state.completed).toBe(1)
  await page
    .getByRole('main')
    .getByRole('heading', { name: '즉시 반영 테스트', exact: true })
    .click()
  await page.getByRole('button', { name: '스크랩', exact: true }).click()
  await page.evaluate(() => window.dispatchEvent(new Event('rokai-session-invalid')))
  await page.clock.fastForward(6000)
  expect(state.requests.filter((r) => r.includes('/bookmark'))).toHaveLength(0)
})

test('내 글의 좋아요·스크랩은 비활성화하고 서버 요청을 보내지 않음', async ({ page }) => {
  const state = await setup(page, true)
  await page.goto('/posts/post-1')
  await expect(page.getByRole('heading', { name: '즉시 반영 테스트', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '좋아요 9', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: '스크랩', exact: true })).toBeDisabled()
  await expect(
    page.getByText('내 글에는 좋아요와 스크랩을 할 수 없습니다.', { exact: true }),
  ).toBeVisible()
  await page.clock.install()
  await page.clock.fastForward(6000)
  expect(state.requests.filter((r) => r.startsWith('PUT'))).toHaveLength(0)
})

test('삭제 완료 후 인기글 재조회가 지연되어도 바로 목록으로 이동', async ({ page }) => {
  await setup(page, true)
  await page.goto('/posts/post-1')
  await expect(page.getByRole('button', { name: '글 삭제', exact: true })).toBeEnabled()
  await page.route('**/api/posts/post-1', (route) =>
    route.request().method() === 'DELETE' ? route.fulfill({ status: 204 }) : route.fallback(),
  )
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/posts?popular*', async (route) => {
    await held
    await route.fulfill({ json: { posts: [], total: 0 } })
  })
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: '글 삭제', exact: true }).click()
  try {
    await expect(page).toHaveURL(/\/ai$/)
  } finally {
    release()
  }
})
