import { expect, test, type Page } from '@playwright/test'
async function setup(page: Page) {
  const user = { id: 'member-1', nickname: '작성회원', role: 'MEMBER', profileCompleted: true }
  const base = {
    id: 'post-1',
    board: 'free',
    title: '원래 글',
    content: '원래 본문',
    contentHtml: '<p>원래 본문</p>',
    authorId: user.id,
    author: user.nickname,
    createdAt: new Date().toISOString(),
    likes: 0,
    commentCount: 0,
    comments: [],
    attachments: [],
  }
  const posts = new Map<string, any>([[base.id, base]])
  const pending: { body: any; method: string; finish: (mode?: 'fail' | 'lost') => void }[] = []
  const reads: string[] = []
  const file = {
    id: 'attachment-1',
    name: 'slides.pdf',
    contentType: 'application/pdf',
    size: 120,
    pages: 1,
    url: '/api/attachments/attachment-1/file',
  }
  await page.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname,
      method = req.method()
    const json = (value: unknown, status = 200) => route.fulfill({ json: value, status })
    if (method === 'GET') reads.push(path + url.search)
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
    if (path === '/api/attachments' && method === 'POST') return json(file, 201)
    if (
      (path === '/api/posts' && method === 'POST') ||
      (path === '/api/posts/post-1' && method === 'PATCH')
    ) {
      expect(req.headers()['x-csrf-token']).toBe('csrf')
      const body = req.postDataJSON()
      const mode = await new Promise<'fail' | 'lost' | undefined>((finish) =>
        pending.push({ body, method, finish }),
      )
      if (mode === 'fail') return json({ message: '테스트 저장 실패' }, 503)
      const id = method === 'POST' ? body.clientRequestId : 'post-1'
      const saved =
        method === 'POST' && posts.has(id)
          ? posts.get(id)
          : { ...base, ...body, id, attachments: body.attachmentIds?.length ? [file] : [] }
      posts.set(id, saved)
      if (mode === 'lost') return route.abort('failed')
      return json(saved, method === 'POST' ? 201 : 200)
    }
    if (path === '/api/posts')
      return json({
        posts: url.searchParams.has('popular') ? [] : [...posts.values()],
        total: url.searchParams.has('popular') ? 0 : posts.size,
      })
    if (path.startsWith('/api/posts/'))
      return posts.has(path.split('/').pop()!)
        ? json(posts.get(path.split('/').pop()!))
        : json({ message: '없음' }, 404)
    return json({ message: '없음' }, 404)
  })
  return { pending, posts, reads }
}
async function compose(page: Page, title = '먼저 보이는 새 글') {
  await page.goto('/free')
  await page.getByRole('main').getByRole('button', { name: '글쓰기', exact: true }).click()
  const form = page.locator('#post-composer')
  await form.getByLabel('제목', { exact: true }).fill(title)
  await form
    .getByRole('textbox', { name: '내용', exact: true })
    .fill('서버 응답 전부터 보이는 본문')
  await expect(form.getByRole('button', { name: '등록하기', exact: true })).toBeEnabled()
  return form
}
test('등록은 응답 전에 목록에 표시하고 중복 제출을 막으며 이동 후 서버 글로 교체', async ({
  page,
}, info) => {
  const state = await setup(page),
    form = await compose(page)
  await form.locator('form').evaluate((el) => {
    el.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    el.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
  await expect(form).toHaveCount(0)
  const row = page.locator('.post-list-row').filter({ hasText: '먼저 보이는 새 글' })
  await expect(row).toHaveAttribute('data-save-state', 'pending')
  await expect(row.getByText('저장 중…', { exact: true })).toBeVisible()
  await expect(page.locator('.loading-spinner-viewport')).toBeVisible()
  await expect.poll(() => state.pending.length).toBe(1)
  expect(state.posts.size).toBe(1)
  await page.screenshot({ path: info.outputPath('post-saving.png'), fullPage: true })
  await page.getByRole('main').getByRole('link', { name: '홈으로', exact: true }).click()
  await expect(page.locator('.post-save-notice')).toContainText('먼저 보이는 새 글')
  state.pending[0].finish()
  await expect(page.locator('.post-save-notice')).toHaveCount(0)
  await expect(page.locator('.board-preview').filter({ hasText: '먼저 보이는 새 글' })).toHaveCount(
    1,
  )
  await page.locator('.board-preview').filter({ hasText: '먼저 보이는 새 글' }).click()
  await expect(page.getByRole('heading', { name: '먼저 보이는 새 글', exact: true })).toBeVisible()
  expect(state.posts.size).toBe(2)
  expect(
    state.reads.filter((r) => r === `/api/posts/${state.pending[0].body.clientRequestId}`),
  ).toHaveLength(0)
})
test('실패한 글은 본문 서식과 첨부파일을 복구하며 재시도는 같은 요청 ID를 사용', async ({
  page,
}) => {
  const state = await setup(page),
    form = await compose(page, '복구할 새 글')
  const editor = form.getByRole('textbox', { name: '내용', exact: true })
  await editor.press('ControlOrMeta+A')
  await form.getByRole('button', { name: '굵게', exact: true }).click()
  await form.getByLabel('사진 또는 PDF 선택').setInputFiles({
    name: 'slides.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7\n%%EOF'),
  })
  await expect(form.locator('.attachment-file-list')).toContainText('slides.pdf')
  await form.getByRole('button', { name: '등록하기', exact: true }).click()
  await expect.poll(() => state.pending.length).toBe(1)
  state.pending[0].finish('fail')
  await expect(page.locator('.post-save-notice.is-failed')).toContainText('테스트 저장 실패')
  await expect(page.locator('.post-list-row[data-save-state=failed]')).toHaveCount(1)
  await page.getByRole('button', { name: '작성 내용 복구', exact: true }).click()
  await expect(form.getByLabel('제목', { exact: true })).toHaveValue('복구할 새 글')
  await expect(editor.locator('strong')).toContainText('서버 응답 전부터 보이는 본문')
  await expect(form.locator('.attachment-file-list')).toContainText('slides.pdf')
  await form.getByRole('button', { name: '등록하기', exact: true }).click()
  await expect.poll(() => state.pending.length).toBe(2)
  expect(state.pending[1].body.clientRequestId).toBe(state.pending[0].body.clientRequestId)
  expect(state.pending[1].body.attachmentIds).toEqual(['attachment-1'])
  state.pending[1].finish()
  await expect(page.locator('.post-save-notice')).toHaveCount(0)
  await expect(page.locator('.post-list-row').filter({ hasText: '복구할 새 글' })).toHaveCount(1)
})
test('수정은 즉시 반영하고 실패하면 원본으로 복구하며 수정 초안은 유지', async ({ page }) => {
  const state = await setup(page)
  await page.goto('/posts/post-1')
  await page.getByRole('button', { name: '글 수정', exact: true }).click()
  const form = page.locator('#post-composer')
  await form.getByLabel('제목', { exact: true }).fill('수정한 제목')
  await form.getByRole('button', { name: '수정 완료', exact: true }).click()
  await expect(page.locator('.post-list-row[data-save-state=pending]')).toContainText('수정한 제목')
  await expect.poll(() => state.pending.length).toBe(1)
  state.pending[0].finish('fail')
  await expect(page.locator('.post-save-notice.is-failed')).toBeVisible()
  await expect(page.locator('.post-list-row')).toContainText('원래 글')
  await page.getByRole('button', { name: '작성 내용 복구', exact: true }).click()
  await expect(form.getByLabel('제목', { exact: true })).toHaveValue('수정한 제목')
  await form.getByRole('button', { name: '수정 완료', exact: true }).click()
  await expect.poll(() => state.pending.length).toBe(2)
  state.pending[1].finish()
  await expect(page.locator('.post-save-notice')).toHaveCount(0)
  await expect(page.locator('.post-list-row')).toContainText('수정한 제목')
  expect(state.posts.size).toBe(1)
})
test('서버 저장 후 응답만 유실되어도 재시도 시 중복 게시글을 만들지 않음', async ({ page }) => {
  const state = await setup(page),
    form = await compose(page, '응답 유실 테스트')
  await form.getByRole('button', { name: '등록하기', exact: true }).click()
  await expect.poll(() => state.pending.length).toBe(1)
  state.pending[0].finish('lost')
  await expect(page.locator('.post-save-notice.is-failed')).toBeVisible()
  expect(state.posts.size).toBe(2)
  await page.getByRole('button', { name: '작성 내용 복구', exact: true }).click()
  await form.getByRole('button', { name: '등록하기', exact: true }).click()
  await expect.poll(() => state.pending.length).toBe(2)
  state.pending[1].finish()
  await expect(page.locator('.post-save-notice')).toHaveCount(0)
  expect(state.posts.size).toBe(2)
  await expect(page.locator('.post-list-row').filter({ hasText: '응답 유실 테스트' })).toHaveCount(
    1,
  )
})
test('게시글 최초 조회에는 원형 로더를 표시하고 완료 후 제거', async ({ page }) => {
  await setup(page)
  let finish!: () => void
  await page.route('**/api/posts/post-1', async (route) => {
    await new Promise<void>((resolve) => (finish = resolve))
    return route.fallback()
  })
  await page.goto('/posts/post-1')
  const loader = page.getByRole('status', { name: '게시글을 불러오는 중…' })
  await expect(loader).toBeVisible()
  await expect(loader.locator('[aria-hidden=true]')).toHaveCSS('border-radius', '100%')
  finish()
  await expect(loader).toHaveCount(0)
  await expect(page.getByRole('heading', { name: '원래 글', exact: true })).toBeVisible()
})

test('세션 종료 후 실패 초안과 작성창은 다음 로그인에 다시 나타나지 않음', async ({ page }) => {
  const state = await setup(page),
    form = await compose(page, '세션 전용 초안')
  await form.getByRole('button', { name: '등록하기', exact: true }).click()
  await expect.poll(() => state.pending.length).toBe(1)
  state.pending[0].finish('fail')
  await page.getByRole('button', { name: '작성 내용 복구', exact: true }).click()
  await expect(form).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('rokai-session-invalid')))
  await expect(form).toHaveCount(0)
  await expect(page.locator('.post-save-notice')).toHaveCount(0)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await expect(page.locator('.login-button')).toContainText('내 정보')
  await expect(form).toHaveCount(0)
  await expect(page.locator('.post-list-row')).not.toContainText('세션 전용 초안')
})
