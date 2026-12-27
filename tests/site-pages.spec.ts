import { expect, test, type Page } from '@playwright/test'

type Content = { key: string; html: string; revision: number; updatedAt: string | null }
async function setup(page: Page, role: 'ADMIN' | 'MEMBER' | null) {
  await page.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
  const pages = new Map<string, Content>(
    ['community-info', 'developer-info', 'contact', 'terms', 'privacy', 'youth'].map((key) => [
      key,
      { key, html: '', revision: 0, updatedAt: null },
    ]),
  )
  const user = role
    ? {
        id: role === 'ADMIN' ? 'admin-1' : 'member-1',
        nickname: '테스트회원',
        email: 'test@example.com',
        role,
        banned: false,
        profileCompleted: true,
      }
    : null
  await page.route('**/api/**', async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname
    const reply = (json: unknown, status = 200) => route.fulfill({ status, json })
    if (path === '/api/auth/me') return reply({ user })
    if (path === '/api/auth/csrf') return reply({ token: 'csrf', headerName: 'X-CSRF-TOKEN' })
    if (path === '/api/posts') return reply({ posts: [], total: 0 })
    if (path === '/api/auth/interests') return reply({ interests: [] })
    if (path.endsWith('/preview')) return reply([])
    if (path === '/api/posts/announcements') return reply([])
    if (path === '/api/news/featured') return reply({ articles: [], revision: 0, updatedAt: null })
    if (path === '/api/notifications') return reply({ notifications: [], unreadCount: 0 })
    if (path === '/api/notifications/stream')
      return route.fulfill({ contentType: 'text/event-stream', body: ': heartbeat\n\n' })
    const match = /^\/api\/(admin\/)?pages\/([^/]+)$/.exec(path)
    if (match && pages.has(match[2])) {
      const current = pages.get(match[2])!
      if (request.method() === 'GET') return reply(current)
      if (role !== 'ADMIN' || request.headers()['x-csrf-token'] !== 'csrf')
        return reply({ message: '권한이 없습니다.' }, 403)
      const body = request.postDataJSON()
      if (body.revision !== current.revision) return reply({ message: '내용이 변경됐습니다.' }, 409)
      const updated = {
        ...current,
        html: body.html,
        revision: current.revision + 1,
        updatedAt: new Date().toISOString(),
      }
      pages.set(match[2], updated)
      return reply(updated)
    }
    return reply({ message: '없음' }, 404)
  })
  return pages
}

for (const [key, title] of [
  ['community-info', '커뮤니티 정보'],
  ['developer-info', '개발자 정보'],
  ['contact', '문의하기'],
  ['terms', '이용약관'],
  ['privacy', '개인정보처리방침'],
  ['youth', '청소년보호정책'],
]) {
  test(`${title} 관리자 Quill 작성·서식·저장·새로고침`, async ({ page }) => {
    const pages = await setup(page, 'ADMIN')
    await page.goto(`/${key}`)
    const main = page.getByRole('main')
    await main.getByRole('button', { name: '내용 작성', exact: true }).click()
    const editor = main.getByRole('textbox', { name: '안내 내용' })
    if (['terms', 'privacy', 'youth'].includes(key)) await expect(editor).toHaveText('')
    await editor.fill(`${title} 안내 내용`)
    await editor.press('ControlOrMeta+A')
    await main.getByRole('button', { name: '굵게', exact: true }).click()
    await main.getByRole('button', { name: '저장하기', exact: true }).click()
    await expect(main.getByRole('status')).toHaveText('저장했습니다.')
    await expect(main.locator('.site-page-content strong')).toHaveText(`${title} 안내 내용`)
    expect(pages.get(key)?.revision).toBe(1)
    await page.reload()
    await expect(main.locator('.site-page-content strong')).toHaveText(`${title} 안내 내용`)
    await main.getByRole('button', { name: '내용 수정', exact: true }).click()
    await expect(editor).toHaveText(`${title} 안내 내용`)
    await editor.fill('취소할 내용')
    await main.getByRole('button', { name: '취소', exact: true }).click()
    await expect(main.locator('.site-page-content strong')).toHaveText(`${title} 안내 내용`)
    await expect(main.locator('.ql-toolbar')).toHaveCount(0)
  })
}

test('회원·비로그인 방문자는 저장된 안내만 읽기', async ({ page }) => {
  const pages = await setup(page, 'MEMBER')
  pages.set('contact', {
    key: 'contact',
    html: '<h2>문의 안내</h2><p>문의 채널입니다.</p>',
    revision: 1,
    updatedAt: null,
  })
  await page.goto('/contact')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { name: '문의 안내' })).toBeVisible()
  await expect(main.getByRole('button', { name: /내용 작성|내용 수정/ })).toHaveCount(0)
  await expect(main.locator('.ql-container')).toHaveCount(0)
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: { user: null } }))
  await page.reload()
  await expect(main.getByRole('heading', { name: '문의 안내' })).toBeVisible()
  await expect(main.getByRole('button', { name: /내용 작성|내용 수정/ })).toHaveCount(0)
})

test('저장 실패 시 Quill 내용 유지하고 재시도; 일반 글도 Quill 작성창', async ({ page }) => {
  await setup(page, 'ADMIN')
  let fail = true
  await page.route('**/api/admin/pages/developer-info', (route) =>
    fail
      ? route.fulfill({ status: 409, json: { message: '다른 화면에서 변경되었습니다.' } })
      : route.fallback(),
  )
  await page.goto('/developer-info')
  const main = page.getByRole('main')
  await main.getByRole('button', { name: '내용 작성', exact: true }).click()
  const editor = main.getByRole('textbox', { name: '안내 내용' })
  await editor.fill('저장할 소개 내용')
  await main.getByRole('button', { name: '저장하기', exact: true }).click()
  await expect(main.getByRole('alert')).toContainText('다른 화면에서 변경되었습니다.')
  await expect(editor).toHaveText('저장할 소개 내용')
  fail = false
  await main.getByRole('button', { name: '저장하기', exact: true }).click()
  await expect(main.locator('.site-page-content')).toHaveText('저장할 소개 내용')
  await page.goto('/ai')
  await page.getByRole('main').getByRole('button', { name: '글쓰기', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('#post-composer')).toBeVisible()
  await expect(
    page.locator('#post-composer').getByRole('textbox', { name: '내용', exact: true }),
  ).toBeVisible()
  await expect(page.locator('#post-composer').locator('textarea')).toHaveCount(0)
})

for (const role of ['MEMBER', null] as const) {
  test(`${role || '비회원'} 정책 링크는 본문 페이지로 열리고 수정할 수 없음`, async ({ page }) => {
    const pages = await setup(page, role)
    for (const key of ['terms', 'privacy', 'youth'])
      pages.set(key, {
        key,
        html: `<h2>${key} 저장된 정책</h2><p>등록한 본문</p>`,
        revision: 1,
        updatedAt: null,
      })
    await page.goto('/')
    const footer = page.getByRole('contentinfo')
    await expect(footer.getByText('커뮤니티이용규칙', { exact: true })).toHaveCount(0)
    for (const [key, title] of [
      ['terms', '이용약관'],
      ['privacy', '개인정보처리방침'],
      ['youth', '청소년보호정책'],
    ]) {
      await footer.getByRole('link', { name: title, exact: true }).click()
      await expect(page).toHaveURL(new RegExp(`/${key}$`))
      await expect(page).toHaveTitle(`${title} | ROKAI`)
      await expect(page.getByRole('dialog')).toHaveCount(0)
      const main = page.getByRole('main')
      await expect(main.getByRole('heading', { name: title, exact: true, level: 1 })).toBeVisible()
      await expect(main.locator('.site-page-content')).toContainText(`${key} 저장된 정책`)
      await expect(main.getByRole('button', { name: /내용 작성|내용 수정/ })).toHaveCount(0)
      await page.reload()
      await expect(main.locator('.site-page-content')).toContainText(`${key} 저장된 정책`)
      await page.goBack()
    }
  })
}
