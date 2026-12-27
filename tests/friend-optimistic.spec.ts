import { expect, test, type Page } from '@playwright/test'

const me = '11111111-1111-1111-1111-111111111111'
const friend = '22222222-2222-2222-2222-222222222222'
async function setup(page: Page) {
  let accepted = true
  let finish: ((success: boolean) => void) | undefined
  let writes = 0
  let listReads = 0
  const profile = (id: string) => ({
    id,
    nickname: id === me ? '나' : '친구회원',
    role: 'MEMBER',
    own: id === me,
    avatarUrl: null,
    coverUrl: null,
    friendCount: accepted ? 1 : 0,
    friendship: id === friend && accepted ? 'FRIEND' : 'NONE',
    postCount: 0,
  })
  await page.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname
    const json = (data: unknown, status = 200) => route.fulfill({ json: data, status })
    if (path === '/api/auth/me')
      return json({
        user: {
          id: me,
          nickname: '나',
          email: 'me@example.com',
          role: 'MEMBER',
          profileCompleted: true,
        },
      })
    if (path === '/api/auth/csrf') return json({ token: 'csrf', headerName: 'X-CSRF-TOKEN' })
    if (path === '/api/auth/interests') return json({ interests: [] })
    if (path.endsWith('/preview')) return json([])
    if (path === '/api/posts/announcements') return json([])
    if (path === '/api/news/featured') return json({ articles: [] })
    if (path === '/api/notifications') return json({ notifications: [], unreadCount: 0 })
    if (path === '/api/notifications/stream')
      return route.fulfill({ contentType: 'text/event-stream', body: ': heartbeat\n\n' })
    if (path === '/api/chat/requests')
      return json({ requests: [], incomingCount: 0, hasMore: false })
    if (path.startsWith('/api/posts')) return json({ posts: [], total: 0 })
    if (path === `/api/profiles/${friend}/friend`) {
      writes++
      expect(req.postDataJSON()).toEqual({ action: 'remove' })
      expect(req.headers()['x-csrf-token']).toBe('csrf')
      const success = await new Promise<boolean>((resolve) => {
        finish = resolve
      })
      if (!success) return json({ message: '친구 삭제에 실패했습니다.' }, 500)
      accepted = false
      return json(profile(friend))
    }
    if (path.endsWith('/friends')) {
      listReads++
      const people = accepted ? [{ id: friend, nickname: '친구회원', avatarUrl: null }] : []
      return json({ people, total: people.length })
    }
    if (path.endsWith('/posts')) return json({ posts: [], total: 0 })
    if (path.startsWith('/api/profiles/')) return json(profile(path.split('/')[3]))
    return json({ message: '없음' }, 404)
  })
  return {
    writes: () => writes,
    listReads: () => listReads,
    settle: (success: boolean) => {
      finish!(success)
    },
  }
}
async function centered(page: Page) {
  const spinner = page.locator('.loading-spinner-viewport > .loading-spinner')
  await expect(spinner).toHaveCount(1)
  await expect(spinner).toBeVisible()
  const box = (await spinner.boundingBox())!,
    size = page.viewportSize()!
  expect(Math.abs(box.x + box.width / 2 - size.width / 2)).toBeLessThan(2)
  expect(Math.abs(box.y + box.height / 2 - size.height / 2)).toBeLessThan(2)
  await expect(spinner.locator('span').first()).toHaveCSS('animation-duration', '0.75s')
}

test('친구 목록 삭제 즉시 반영·실패 복구·재시도 및 처리 스피너 없음', async ({ page }) => {
  const state = await setup(page)
  await page.goto('/profile')
  await page.getByRole('tab', { name: '친구', exact: true }).click()
  await expect(page.locator('.friend-card')).toHaveCount(1)
  await page.getByRole('button', { name: '친구회원 친구 삭제' }).click()
  await expect.poll(state.writes).toBe(1)
  await expect(page.locator('.friend-card')).toHaveCount(0)
  await expect(page.locator('.profile-friend-count')).toHaveText('친구 0명')
  await expect(page.locator('.loading-spinner-viewport')).toHaveCount(0)
  state.settle(false)
  await expect(page.locator('.friend-card')).toHaveCount(1)
  await expect(page.locator('.profile-friend-count')).toHaveText('친구 1명')
  await expect(page.getByRole('alert')).toContainText('친구 삭제에 실패했습니다.')
  await expect(page.locator('.loading-spinner-viewport')).toHaveCount(0)
  await page.getByRole('button', { name: '친구회원 친구 삭제' }).click()
  await expect.poll(state.writes).toBe(2)
  state.settle(true)
  await expect(page.locator('.loading-spinner-viewport')).toHaveCount(0)
  await expect(page.locator('.friend-card')).toHaveCount(0)
  await expect(page.locator('.profile-friend-count')).toHaveText('친구 0명')
  expect(state.listReads()).toBe(1)
})

test('상대 프로필 친구 삭제도 서버 응답 전 변경하고 실패하면 복구', async ({ page }) => {
  const state = await setup(page)
  await page.goto(`/members/${friend}`)
  await page.getByRole('button', { name: '친구 삭제', exact: true }).click()
  await expect.poll(state.writes).toBe(1)
  await expect(page.getByRole('button', { name: '친구 추가', exact: true })).toBeEnabled()
  await expect(page.locator('.profile-friend-count')).toHaveText('친구 0명')
  await expect(page.locator('.loading-spinner-viewport')).toHaveCount(0)
  state.settle(false)
  await expect(page.getByRole('button', { name: '친구 삭제', exact: true })).toBeEnabled()
  await expect(page.locator('.profile-friend-count')).toHaveText('친구 1명')
  await page.getByRole('button', { name: '친구 삭제', exact: true }).click()
  await expect.poll(state.writes).toBe(2)
  state.settle(true)
  await expect(page.getByRole('button', { name: '친구 추가', exact: true })).toBeEnabled()
  await expect(page.locator('.loading-spinner-viewport')).toHaveCount(0)
})

test('동시 로딩에도 중앙 스피너 하나 유지 후 모두 완료하면 사라짐', async ({ page }) => {
  await setup(page)
  let releaseProfile!: () => void, releasePosts!: () => void
  const profileGate = new Promise<void>((resolve) => {
    releaseProfile = resolve
  })
  const postsGate = new Promise<void>((resolve) => {
    releasePosts = resolve
  })
  await page.route(`**/api/profiles/${me}`, async (route) => {
    await profileGate
    await route.fulfill({
      json: { id: me, nickname: '나', role: 'MEMBER', friendCount: 0, postCount: 0 },
    })
  })
  await page.route(`**/api/profiles/${me}/posts`, async (route) => {
    await postsGate
    await route.fulfill({ json: { posts: [], total: 0 } })
  })
  await page.goto('/profile')
  await centered(page)
  releaseProfile()
  await expect(page.locator('.profile-friend-count')).toBeVisible()
  await centered(page)
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await centered(page)
  releasePosts()
  await expect(page.locator('.loading-spinner-viewport')).toHaveCount(0)
})

test('삭제 중 검색 재조회가 삭제한 친구를 다시 표시하지 않음', async ({ page }) => {
  const state = await setup(page)
  await page.goto('/profile')
  await page.getByRole('tab', { name: '친구', exact: true }).click()
  await expect(page.locator('.friend-card')).toHaveCount(1)
  // Change search and delete in the same task, before the search debounce expires.
  await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>('input[aria-label="친구 검색"]')!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(
      input,
      '친구회원',
    )
    input.dispatchEvent(new Event('input', { bubbles: true }))
    document.querySelector<HTMLButtonElement>('button[aria-label="친구회원 친구 삭제"]')!.click()
  })
  await expect.poll(state.writes).toBe(1)
  await page.waitForTimeout(400)
  expect(state.listReads()).toBe(2)
  await expect(page.locator('.friend-card')).toHaveCount(0)
  state.settle(true)
  await expect.poll(state.listReads).toBe(2)
  await expect(page.locator('.friend-card')).toHaveCount(0)
  await expect(page.locator('.loading-spinner-viewport')).toHaveCount(0)
})

test('전역 오류 안내에서 친구 삭제 재시도 시 목록과 친구 수를 다시 즉시 반영', async ({ page }) => {
  const state = await setup(page)
  await page.goto('/profile')
  await page.getByRole('tab', { name: '친구', exact: true }).click()
  await page.getByRole('button', { name: '친구회원 친구 삭제' }).click()
  await expect.poll(state.writes).toBe(1)
  state.settle(false)
  await expect(page.locator('.profile-friend-count')).toHaveText('친구 1명')
  await page.getByRole('button', { name: '다시 시도', exact: true }).click()
  await expect(page.locator('.profile-friend-count')).toHaveText('친구 0명')
  await expect(page.locator('.friend-card')).toHaveCount(0)
  await expect.poll(state.writes).toBe(2)
  state.settle(true)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.locator('.profile-friend-count')).toHaveText('친구 0명')
})
