import { expect, test, type Page, type Route } from '@playwright/test'
const me = '11111111-1111-1111-1111-111111111111'
const peer = '22222222-2222-2222-2222-222222222222'
const second = '33333333-3333-3333-3333-333333333333'
async function setup(page: Page) {
  const people = [
    {
      id: peer,
      nickname: '첫회원',
      avatarUrl: null,
      friendship: 'NONE',
      commonCount: 0,
      commonInterests: [],
    },
    {
      id: second,
      nickname: '둘째회원',
      avatarUrl: null,
      friendship: 'INCOMING',
      commonCount: 0,
      commonInterests: [],
    },
  ]
  const writes: { id: string; action: string; route: Route }[] = []
  let reads = 0
  let guest = false
  let stale: { route: Route; data: unknown } | undefined
  const profile = (id: string) => ({
    ...people.find((p) => p.id === id),
    id,
    nickname: id === me ? '나' : people.find((p) => p.id === id)?.nickname,
    role: 'MEMBER',
    own: id === me,
    friendCount: 0,
    postCount: 0,
  })
  await page.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname
    const json = (data: unknown) => route.fulfill({ json: data })
    if (path === '/api/auth/me')
      return json({
        user: guest ? null : { id: me, nickname: '나', role: 'MEMBER', profileCompleted: true },
      })
    if (path === '/api/auth/csrf') return json({ token: 'csrf', headerName: 'X-CSRF-TOKEN' })
    if (path === '/api/auth/interests') return json({ interests: [] })
    if (path === '/api/friends/discover') {
      reads++
      const q = url.searchParams.get('q') || ''
      const filtered = people.filter(
        (p) => p.friendship !== 'FRIEND' && (!q || p.nickname.includes(q)),
      )
      const data = JSON.parse(
        JSON.stringify({ people: filtered, total: filtered.length, interests: [] }),
      )
      if (q === '첫') {
        stale = { route, data }
        return
      }
      return json(data)
    }
    if (path.endsWith('/friend')) {
      expect(req.headers()['x-csrf-token']).toBe('csrf')
      writes.push({ id: path.split('/')[3], action: req.postDataJSON().action, route })
      return
    }
    if (path.endsWith('/friends')) {
      const kind = url.searchParams.get('kind'),
        state = kind === 'friends' ? 'FRIEND' : kind === 'incoming' ? 'INCOMING' : 'OUTGOING'
      const rows = people.filter((p) => p.friendship === state)
      return json({ people: rows, total: rows.length })
    }
    if (path.startsWith('/api/profiles/') && !path.endsWith('/posts'))
      return json(profile(path.split('/')[3]))
    if (path === '/api/news/featured') return json({ articles: [] })
    if (path.endsWith('/preview') || path.endsWith('/announcements')) return json([])
    if (path === '/api/notifications') return json({ notifications: [], unreadCount: 0 })
    if (path === '/api/notifications/stream')
      return route.fulfill({ contentType: 'text/event-stream', body: ': heartbeat\n\n' })
    if (path === '/api/chat/requests')
      return json({ requests: [], incomingCount: 0, hasMore: false })
    if (path.endsWith('/posts') || path.startsWith('/api/posts'))
      return json({ posts: [], total: 0 })
    return route.fulfill({ status: 404, json: { message: '없음' } })
  })
  return {
    writes,
    reads: () => reads,
    stale: () => !!stale,
    releaseRead: () => stale!.route.fulfill({ json: stale!.data }),
    guest: () => {
      guest = true
    },
    settle: async (index: number, success = true) => {
      const write = writes[index]
      if (!success)
        return write.route.fulfill({ status: 500, json: { message: '친구 요청 저장 실패' } })
      people.find((p) => p.id === write.id)!.friendship =
        write.action === 'request' ? 'OUTGOING' : write.action === 'accept' ? 'FRIEND' : 'NONE'
      return write.route.fulfill({ json: profile(write.id) })
    },
  }
}

test('신청·취소는 즉시 표시, 같은 회원은 순서대로 전송하고 다른 회원은 독립 처리', async ({
  page,
}) => {
  const state = await setup(page)
  await page.goto('/friends')
  await expect(page.getByRole('button', { name: '첫회원 친구 추가', exact: true })).toBeEnabled()
  const baselineReads = state.reads()
  await page.getByRole('button', { name: '첫회원 친구 추가', exact: true }).click()
  await expect(page.getByText('친구 신청됨 · 수락 대기')).toBeVisible()
  await expect.poll(() => state.writes.length).toBe(1)
  await expect(page.locator('.loading-spinner-viewport')).toHaveCount(0)
  await page.getByRole('button', { name: '첫회원 친구 요청 취소' }).click()
  await expect(page.getByRole('button', { name: '첫회원 친구 추가', exact: true })).toBeEnabled()
  expect(state.writes.map((w) => w.action)).toEqual(['request'])
  await page.getByRole('button', { name: '둘째회원 친구 요청 수락' }).click()
  await expect(page.locator('.friend-discovery-card').filter({ hasText: '둘째회원' })).toHaveCount(
    0,
  )
  await expect.poll(() => state.writes.length).toBe(2)
  await state.settle(0)
  await expect.poll(() => state.writes.length).toBe(3)
  expect(state.writes.map((w) => w.action)).toEqual(['request', 'accept', 'cancel'])
  await state.settle(1)
  await state.settle(2)
  expect(state.reads()).toBe(baselineReads)
  await expect(page.getByRole('button', { name: '첫회원 친구 추가', exact: true })).toBeEnabled()
})

test('페이지 이동 후에도 신청 상태 유지, 실패 복구와 전역 재시도', async ({ page }) => {
  const state = await setup(page)
  await page.goto('/friends')
  await page.getByRole('button', { name: '첫회원 친구 추가', exact: true }).click()
  await expect.poll(() => state.writes.length).toBe(1)
  await page
    .locator('.friend-discovery-card')
    .filter({ hasText: '첫회원' })
    .getByRole('link')
    .click()
  await expect(page).toHaveURL(`/members/${peer}`)
  await expect(page.getByRole('button', { name: '친구 요청 취소', exact: true })).toBeEnabled()
  await state.settle(0, false)
  await expect(page.getByRole('button', { name: '친구 추가', exact: true })).toBeEnabled()
  await expect(page.getByRole('alert')).toContainText('친구 요청 저장 실패')
  await page.getByRole('button', { name: '다시 시도', exact: true }).click()
  await expect(page.getByRole('button', { name: '친구 요청 취소', exact: true })).toBeEnabled()
  await expect.poll(() => state.writes.length).toBe(2)
  await state.settle(1)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('서버 응답 전 보낸 요청 탭에서 신청을 확인하고 취소 가능', async ({ page }) => {
  const state = await setup(page)
  await page.goto('/friends')
  await page.getByRole('button', { name: '첫회원 친구 추가', exact: true }).click()
  await expect.poll(() => state.writes.length).toBe(1)
  await page.getByRole('button', { name: '내 친구·요청', exact: true }).click()
  await page.getByRole('button', { name: '보낸 요청', exact: true }).click()
  await expect(page.locator('.profile-friends .friend-card')).toContainText('첫회원')
  await state.settle(0)
  await page.getByRole('button', { name: '첫회원 요청 취소' }).click()
  await expect(page.locator('.profile-friends .friend-card')).toHaveCount(0)
  await expect.poll(() => state.writes.length).toBe(2)
  await state.settle(1)
})

test('오래 걸린 목록 응답이 완료된 친구 신청 상태를 덮어쓰지 않음', async ({ page }) => {
  const state = await setup(page)
  await page.goto('/friends')
  await page.getByRole('button', { name: '첫회원 친구 추가', exact: true }).click()
  await expect.poll(() => state.writes.length).toBe(1)
  await page.getByRole('searchbox', { name: '닉네임 또는 관심분야 검색' }).fill('첫')
  await expect.poll(state.stale).toBe(true)
  await state.settle(0)
  await page.waitForTimeout(150)
  await state.releaseRead()
  await expect(page.getByRole('button', { name: '첫회원 친구 요청 취소' })).toBeEnabled()
})

test('세션 만료 후 이전 회원의 대기 작업은 전송되지 않음', async ({ page }) => {
  const state = await setup(page)
  await page.goto('/friends')
  await page.getByRole('button', { name: '첫회원 친구 추가', exact: true }).click()
  await expect.poll(() => state.writes.length).toBe(1)
  await page.getByRole('button', { name: '첫회원 친구 요청 취소' }).click()
  state.guest()
  await page.evaluate(() => window.dispatchEvent(new Event('rokai-session-invalid')))
  await state.settle(0)
  await expect(page.getByRole('heading', { name: '로그인하고 친구를 찾아보세요.' })).toBeVisible()
  await page.waitForTimeout(200)
  expect(state.writes.map((w) => w.action)).toEqual(['request'])
  await expect(page.locator('.friend-sync-feedback')).toHaveCount(0)
})

test('CSRF 조회 중 세션이 종료되면 대기 중이던 쓰기를 보내지 않음', async ({ page }) => {
  const state = await setup(page)
  let tokenRoute: Route | undefined
  await page.route('**/api/auth/csrf', (route) => {
    tokenRoute = route
  })
  await page.goto('/friends')
  await page.getByRole('button', { name: '첫회원 친구 추가', exact: true }).click()
  await expect(page.getByText('친구 신청됨 · 수락 대기')).toBeVisible()
  await expect.poll(() => !!tokenRoute).toBe(true)
  state.guest()
  await page.evaluate(() => window.dispatchEvent(new Event('rokai-session-invalid')))
  await tokenRoute!.fulfill({ json: { token: 'csrf', headerName: 'X-CSRF-TOKEN' } })
  await expect(page.getByRole('heading', { name: '로그인하고 친구를 찾아보세요.' })).toBeVisible()
  await page.waitForTimeout(200)
  expect(state.writes).toHaveLength(0)
})

test('친구 신청 연타는 최종 상태로 합쳐 불필요한 쓰기를 줄임', async ({ page }) => {
  const state = await setup(page)
  await page.goto('/friends')
  await page.getByRole('button', { name: '첫회원 친구 추가', exact: true }).click()
  await expect.poll(() => state.writes.length).toBe(1)
  for (let i = 0; i < 4; i++) {
    await page.getByRole('button', { name: '첫회원 친구 요청 취소' }).click()
    await page.getByRole('button', { name: '첫회원 친구 추가', exact: true }).click()
  }
  await page.getByRole('button', { name: '첫회원 친구 요청 취소' }).click()
  expect(state.writes).toHaveLength(1)
  await state.settle(0)
  await expect.poll(() => state.writes.length).toBe(2)
  expect(state.writes.map((w) => w.action)).toEqual(['request', 'cancel'])
  await state.settle(1)
  await expect(page.getByRole('button', { name: '첫회원 친구 추가', exact: true })).toBeEnabled()
  await page.waitForTimeout(150)
  expect(state.writes).toHaveLength(2)
})

test('마지막 페이지의 요청을 수락하면 빈 페이지에 멈추지 않고 앞 페이지로 이동', async ({
  page,
}) => {
  const state = await setup(page)
  await page.route('**/api/friends/discover?*', (route) => {
    const index = Number(new URL(route.request().url()).searchParams.get('page'))
    const people = index
      ? [
          {
            id: peer,
            nickname: '첫회원',
            friendship: 'INCOMING',
            avatarUrl: null,
            commonCount: 0,
            commonInterests: [],
          },
        ]
      : Array.from({ length: 20 }, (_, n) => ({
          id: `other-${n}`,
          nickname: `회원 ${n}`,
          friendship: 'NONE',
          avatarUrl: null,
          commonCount: 0,
          commonInterests: [],
        }))
    return route.fulfill({ json: { people, total: 21, interests: [] } })
  })
  await page.goto('/friends')
  await page.getByRole('button', { name: '다음 회원 페이지' }).click()
  await expect(page.locator('.friend-discovery-card')).toHaveCount(1)
  await page.getByRole('button', { name: '첫회원 친구 요청 수락' }).click()
  await expect.poll(() => state.writes.length).toBe(1)
  await expect(page.locator('.friend-discovery-card')).toHaveCount(20)
  await state.settle(0)
})

test('신청 후 취소한 상태에서 실패해도 재시도는 마지막 취소 의도를 유지', async ({ page }) => {
  const state = await setup(page)
  await page.goto('/friends')
  await page.getByRole('button', { name: '첫회원 친구 추가', exact: true }).click()
  await expect.poll(() => state.writes.length).toBe(1)
  await page.getByRole('button', { name: '첫회원 친구 요청 취소' }).click()
  await state.settle(0, false)
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: '다시 시도', exact: true }).click()
  await expect.poll(() => state.writes.length).toBe(2)
  expect(state.writes.map((write) => write.action)).toEqual(['request', 'cancel'])
  await state.settle(1)
  await expect(page.getByRole('button', { name: '첫회원 친구 추가', exact: true })).toBeEnabled()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
