import { expect, test, type Page } from '@playwright/test'
async function setup(page: Page) {
  const user = {
    id: 'member-1',
    nickname: '일반회원',
    email: 'member@example.com',
    role: 'MEMBER',
    profileCompleted: true,
  }
  const base = {
    id: 'post-1',
    authorId: user.id,
    author: user.nickname,
    board: 'ai',
    title: '기존 글',
    content: '일반 텍스트\n<script>이것도 글자입니다</script>',
    createdAt: new Date().toISOString(),
    comments: [],
    commentCount: 0,
    likes: 0,
  }
  let post: typeof base & { contentHtml?: string } = base,
    fail = false,
    writes = 0
  await page.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
  await page.route('**/api/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname
    const json = (body: unknown, status = 200) => route.fulfill({ json: body, status })
    if (path === '/api/auth/me') return json({ user })
    if (path === '/api/auth/csrf') return json({ token: 'csrf', headerName: 'X-CSRF-TOKEN' })
    if (path === '/api/auth/interests') return json({ interests: [] })
    if (path.endsWith('/preview')) return json([])
    if (path === '/api/posts/announcements') return json([])
    if (path === '/api/news/featured') return json({ articles: [], revision: 0, updatedAt: null })
    if (path === '/api/notifications') return json({ notifications: [], unreadCount: 0 })
    if (path === '/api/notifications/stream')
      return route.fulfill({ contentType: 'text/event-stream', body: ': keepalive\n\n' })
    if (
      (path === '/api/posts' && request.method() === 'POST') ||
      (path === '/api/posts/post-1' && request.method() === 'PATCH')
    ) {
      writes++
      expect(request.headers()['x-csrf-token']).toBe('csrf')
      if (fail) return json({ message: '저장 실패. 다시 시도해 주세요.' }, 503)
      post = { ...post, ...request.postDataJSON() }
      return json(post, request.method() === 'POST' ? 201 : 200)
    }
    if (path === '/api/posts/post-1') return json(post)
    if (path === '/api/posts') return json({ posts: [post], total: 1 })
    return json({ message: '없음' }, 404)
  })
  return {
    post: () => post,
    writes: () => writes,
    fail: (value: boolean) => {
      fail = value
    },
  }
}

for (const [board, path] of [
  ['ai', '/ai'],
  ['news', '/boards/news'],
  ['promo', '/promo'],
  ['free', '/free'],
]) {
  test(`일반 회원 ${board} 게시판 Quill 제목·목록 자동 변환과 저장·수정`, async ({ page }) => {
    const fixture = await setup(page)
    await page.goto(path)
    await page.getByRole('main').getByRole('button', { name: '글쓰기', exact: true }).click()
    const dialog = page.locator('#post-composer'),
      editor = dialog.getByRole('textbox', { name: '내용', exact: true })
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('.post-list-row')).toHaveCount(board === 'ai' ? 1 : 0)
    await dialog.getByLabel('제목', { exact: true }).fill('서식 있는 게시글')
    await editor.click()
    await editor.pressSequentially('# ')
    await expect(editor.locator('h1')).toHaveCount(1)
    await editor.pressSequentially('큰 제목')
    await editor.press('Enter')
    await editor.pressSequentially('- ')
    await expect(editor.locator('li[data-list="bullet"]')).toHaveCount(1)
    await editor.pressSequentially('항목 하나')
    await dialog.getByRole('button', { name: '등록하기', exact: true }).click()
    await expect(page.locator('#post-composer')).toHaveCount(0)
    await expect(page.locator('.post-save-notice')).toHaveCount(0)
    await page
      .getByRole('main')
      .getByRole('heading', { name: '서식 있는 게시글', exact: true })
      .click()
    await expect(page.locator('.post-rich-content h1')).toHaveText('큰 제목')
    await expect(page.locator('.post-rich-content ul li')).toHaveText('항목 하나')
    expect(fixture.post().board).toBe(board)
    expect(fixture.post().content).toContain('큰 제목')
    expect(fixture.post().content).not.toContain('<h1>')
    await page.reload()
    await expect(page.locator('.post-rich-content ul li')).toHaveText('항목 하나')
    await page.getByRole('button', { name: '글 수정', exact: true }).click()
    await expect(editor.locator('h1')).toHaveText('큰 제목')
    await expect(editor.locator('li')).toHaveText('항목 하나')
    await editor.press('ControlOrMeta+A')
    await editor.press('ArrowRight')
    await editor.pressSequentially(' 수정')
    await dialog.getByRole('button', { name: '수정 완료', exact: true }).click()
    await expect(page.locator('.post-save-notice')).toHaveCount(0)
    await page
      .getByRole('main')
      .getByRole('heading', { name: '서식 있는 게시글', exact: true })
      .click()
    await expect(page.locator('.post-rich-content ul li')).toHaveText('항목 하나 수정')
  })
}

test('빈 글 검증·서식 버튼의 제출 방지·실패 시 초안 유지', async ({ page }, info) => {
  const fixture = await setup(page)
  await page.goto('/ai')
  await page.getByRole('main').getByRole('button', { name: '글쓰기', exact: true }).click()
  const dialog = page.locator('#post-composer'),
    editor = dialog.getByRole('textbox', { name: '내용', exact: true })
  await dialog.getByLabel('제목', { exact: true }).fill('검증할 글')
  await expect(editor).toBeVisible()
  await dialog.getByRole('button', { name: '등록하기', exact: true }).click()
  await expect(dialog.getByRole('alert')).toHaveText('내용을 입력해 주세요.')
  expect(fixture.writes()).toBe(0)
  await editor.fill('보존할 초안')
  await editor.press('ControlOrMeta+A')
  await dialog.getByRole('button', { name: '굵게', exact: true }).click()
  expect(fixture.writes()).toBe(0)
  await expect(editor.locator('strong')).toHaveText('보존할 초안')
  fixture.fail(true)
  await dialog.getByRole('button', { name: '등록하기', exact: true }).click()
  await expect(page.locator('.post-save-notice.is-failed')).toContainText('저장 실패')
  await page.getByRole('button', { name: '작성 내용 복구', exact: true }).click()
  await expect(editor.locator('strong')).toHaveText('보존할 초안')
  await page.screenshot({ path: `/tmp/rokai-post-editor-${info.project.name}.png` })
  fixture.fail(false)
  await dialog.getByRole('button', { name: '등록하기', exact: true }).click()
  await expect(page.locator('.post-save-notice')).toHaveCount(0)
  await page.getByRole('main').getByRole('heading', { name: '검증할 글', exact: true }).click()
  await expect(page.locator('.post-rich-content strong')).toHaveText('보존할 초안')
})

test('기존 일반 텍스트 보존과 줄 시작에서만 Markdown 변환·실행 취소', async ({ page }) => {
  await setup(page)
  await page.goto('/posts/post-1')
  await expect(page.locator('.detail-content')).toContainText('<script>이것도 글자입니다</script>')
  await page.getByRole('button', { name: '글 수정', exact: true }).click()
  const editor = page.locator('#post-composer').getByRole('textbox', { name: '내용', exact: true })
  await expect(editor).toContainText('<script>이것도 글자입니다</script>')
  await expect(editor.locator('script')).toHaveCount(0)
  await editor.fill('문장 중간 #')
  await editor.press('End')
  await editor.press('Space')
  await expect(editor.locator('h1')).toHaveCount(0)
  await editor.fill('')
  await editor.pressSequentially('## ')
  await expect(editor.locator('h2')).toHaveCount(1)
  await editor.press('ControlOrMeta+Z')
  await expect(editor.locator('h2')).toHaveCount(0)
  await editor.fill('')
  await editor.pressSequentially('> ')
  await expect(editor.locator('blockquote')).toHaveCount(1)
  await editor.press('Enter')
  await expect(editor.locator('blockquote')).toHaveCount(0)
  await editor.pressSequentially('1. ')
  await expect(editor.locator('li[data-list="ordered"]')).toHaveCount(1)
})

test('본문 작성창 취소와 게시판 이동, 중복 글쓰기 클릭 시 초안 유지', async ({ page }) => {
  await setup(page)
  await page.goto('/')
  await page.locator('.new-post-button:visible, .mobile-compose:visible').click()
  await expect(page).toHaveURL(/\/ai$/)
  const composer = page.getByRole('region', { name: '새 글 쓰기', exact: true })
  await expect(composer).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await composer.getByLabel('제목', { exact: true }).fill('보존할 제목')
  await page.getByRole('main').getByRole('button', { name: '글쓰기', exact: true }).click()
  await expect(composer.getByLabel('제목', { exact: true })).toHaveValue('보존할 제목')
  await composer.getByRole('button', { name: '취소', exact: true }).click()
  await expect(composer).toHaveCount(0)
  await expect(page.locator('.post-list-row')).toHaveCount(1)
  await page.getByRole('main').getByRole('button', { name: '글쓰기', exact: true }).click()
  await expect(composer.getByLabel('제목', { exact: true })).toHaveValue('')
  await page.getByRole('main').getByRole('link', { name: '홈으로', exact: true }).click()
  await expect(composer).toHaveCount(0)
  await page.goBack()
  await expect(page).toHaveURL(/\/ai$/)
  await expect(composer).toHaveCount(0)
})
