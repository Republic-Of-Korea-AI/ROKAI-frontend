import { expect, test, type Page } from '@playwright/test'
const owner = '11111111-1111-1111-1111-111111111111'
const first = '22222222-2222-2222-2222-222222222222'
async function setup(page: Page, guest = false, emptyInterests = false) {
  let interests = emptyInterests ? [] : ['LLM', 'RAG']
  let fail = false
  const requests: string[] = []
  const people = Array.from({ length: 21 }, (_, i) => ({
    id: i === 0 ? first : `member-${i}`,
    nickname: `연구자 ${String(i + 1).padStart(2, '0')}`,
    avatarUrl: i === 0 ? `/api/profiles/${first}/avatar` : null,
    commonInterests: i < 2 ? ['LLM', 'RAG'] : i < 10 ? ['LLM'] : [],
    commonCount: i < 2 ? 2 : i < 10 ? 1 : 0,
    friendship: i === 1 ? 'INCOMING' : 'NONE',
  }))
  await page.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body })
    if (path === '/api/auth/me')
      return json({
        user: guest
          ? null
          : {
              id: owner,
              nickname: '나',
              email: 'me@example.com',
              role: 'MEMBER',
              profileCompleted: true,
            },
      })
    if (path === '/api/auth/csrf') return json({ token: 'csrf', headerName: 'X-CSRF-TOKEN' })
    if (path === '/api/auth/interests') {
      if (req.method() === 'PUT') interests = req.postDataJSON().interests
      return json({ interests })
    }
    if (path === '/api/posts' || path === '/api/posts/interests')
      return json({ posts: [], total: 0 })
    if (path.endsWith('/preview')) return json([])
    if (path === '/api/posts/announcements') return json([])
    if (path === '/api/news/featured') return json({ articles: [], revision: 0, updatedAt: null })
    if (path === '/api/notifications') return json({ notifications: [], unreadCount: 0 })
    if (path === '/api/notifications/stream')
      return route.fulfill({ contentType: 'text/event-stream', body: ': heartbeat\n\n' })
    if (path === '/api/friends/discover') {
      requests.push(req.url())
      if (fail) return json({ message: '친구 목록을 불러오지 못했습니다.' }, 503)
      const q = url.searchParams.get('q') || '',
        related = url.searchParams.get('related') === 'true',
        offset = Number(url.searchParams.get('page') || 0) * 20
      const filtered = people.filter(
        (p) =>
          p.friendship !== 'FRIEND' &&
          (!related || (interests.length > 0 && p.commonCount > 0)) &&
          (!q ||
            p.nickname.includes(q) ||
            p.commonInterests.some((t) => t.toLowerCase().includes(q.toLowerCase()))),
      )
      return json({
        people: filtered.slice(offset, offset + 20),
        total: filtered.length,
        interests,
      })
    }
    const match = /^\/api\/profiles\/([^/]+)(?:\/(friend|friends|posts|avatar))?$/.exec(path)
    if (match) {
      const p = people.find((p) => p.id === match[1])
      if (match[2] === 'friend') {
        expect(req.headers()['x-csrf-token']).toBe('csrf')
        const action = req.postDataJSON().action
        if (p)
          p.friendship = action === 'request' ? 'OUTGOING' : action === 'accept' ? 'FRIEND' : 'NONE'
        return json({ friendship: p?.friendship })
      }
      if (match[2] === 'friends')
        return json({
          people: people.filter((p) => p.friendship === 'FRIEND'),
          total: people.filter((p) => p.friendship === 'FRIEND').length,
        })
      if (match[2] === 'posts') return json({ posts: [], total: 0 })
      if (match[2] === 'avatar')
        return route.fulfill({
          contentType: 'image/png',
          body: Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBZkAAAAASUVORK5CYII=',
            'base64',
          ),
        })
      return json({
        id: match[1],
        nickname: p?.nickname || '나',
        avatarUrl: p?.avatarUrl,
        role: 'MEMBER',
        friendCount: 0,
        friendship: 'NONE',
        postCount: 0,
      })
    }
    return json({ message: '없음' }, 404)
  })
  return {
    requests,
    fail: (value: boolean) => {
      fail = value
    },
  }
}

test('관련 친구 20명과 공통 관심분야, 기본 사진, 프로필 이동', async ({ page }, info) => {
  await setup(page)
  await page.goto('/friends')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { name: '친구', exact: true })).toBeVisible()
  await expect(page.locator('.discovery-results .friend-card')).toHaveCount(20)
  const card = page.locator('.friend-discovery-card').first()
  await expect(card.getByText('공통 관심분야 2개')).toBeVisible()
  await expect(card.locator('img')).toBeVisible()
  await expect(
    page.locator('.friend-discovery-card').nth(1).locator('.friend-avatar svg'),
  ).toBeVisible()
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: `/tmp/rokai-discover-${info.project.name}.png`, fullPage: true })
  await expect(page.getByRole('main')).toHaveCount(1)
  const footer = page.getByRole('contentinfo')
  await expect(footer).toHaveCount(1)
  await footer.scrollIntoViewIfNeeded()
  await expect(footer.getByText('ROKAI', { exact: true })).toBeVisible()
  await page.screenshot({ path: `/tmp/rokai-discover-bottom-${info.project.name}.png` })
  await card.getByRole('link').click()
  await expect(page).toHaveURL(`/members/${first}`)
  await expect(main.getByRole('heading', { name: '연구자 01 님' })).toBeVisible()
})

test('페이지 이동과 닉네임·분야 검색, 필터 및 실패 재시도', async ({ page }) => {
  const fixture = await setup(page)
  await page.goto('/friends')
  await page.getByRole('button', { name: '다음 회원 페이지' }).click()
  await expect(page.locator('.friend-discovery-card')).toHaveCount(1)
  await expect(page.locator('.friend-discovery-card strong')).toHaveText('연구자 21')
  const search = page.getByRole('searchbox', { name: '닉네임 또는 관심분야 검색' })
  await search.fill('연구자 01')
  await expect(page.locator('.friend-discovery-card strong')).toHaveText('연구자 01')
  await search.fill('RAG')
  await expect(page.locator('.friend-discovery-card')).toHaveCount(2)
  await search.fill('없는회원')
  await expect(page.getByRole('main').getByRole('status')).toContainText('검색 결과가 없습니다.')
  await search.fill('')
  await expect(page.locator('.friend-discovery-card')).toHaveCount(20)
  fixture.fail(true)
  await page.getByRole('checkbox', { name: '공통 관심분야가 있는 회원만' }).check()
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    '친구 목록을 불러오지 못했습니다.',
  )
  await expect(page.locator('.friend-discovery-card')).toHaveCount(0)
  fixture.fail(false)
  await page.getByRole('main').getByRole('button', { name: '다시 불러오기' }).click()
  await expect(page.locator('.friend-discovery-card')).toHaveCount(10)
})

test('친구 요청·취소·받은 요청 수락 후 내 친구에서 확인', async ({ page }) => {
  await setup(page)
  await page.goto('/friends')
  await page.getByRole('button', { name: '연구자 01 친구 추가', exact: true }).click()
  await expect(page.getByRole('button', { name: '연구자 01 친구 요청 취소' })).toBeVisible()
  await page.getByRole('button', { name: '연구자 01 친구 요청 취소' }).click()
  await expect(page.getByRole('button', { name: '연구자 01 친구 추가', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '연구자 02 친구 요청 수락' }).click()
  await expect(page.locator('.friend-discovery-card').filter({ hasText: '연구자 02' })).toHaveCount(
    0,
  )
  await page.getByRole('button', { name: '내 친구·요청', exact: true }).click()
  await expect(page.locator('.profile-friends .friend-card strong')).toHaveText('연구자 02')
  await expect(page.getByRole('button', { name: '받은 요청', exact: true })).toBeVisible()
})

test('관심분야 미등록 안내와 관심분야 설정 이동', async ({ page }) => {
  await setup(page, false, true)
  await page.goto('/friends')
  await expect(
    page.getByText('관심분야를 등록하면 공통 분야가 많은 회원부터 볼 수 있어요.'),
  ).toBeVisible()
  await page.getByRole('checkbox', { name: '공통 관심분야가 있는 회원만' }).check()
  await expect(page.getByRole('main').getByRole('status')).toContainText(
    '공통 관심분야가 있는 회원이 아직 없습니다.',
  )
  await page.getByRole('link', { name: '내 관심분야 설정' }).click()
  await expect(page).toHaveURL('/interests')
})

test('비로그인 상태에서는 회원 목록 요청 없이 로그인 안내', async ({ page }) => {
  const fixture = await setup(page, true)
  await page.goto('/friends')
  await expect(page.getByRole('heading', { name: '로그인하고 친구를 찾아보세요.' })).toBeVisible()
  expect(fixture.requests).toEqual([])
  await page.getByRole('button', { name: '로그인하기', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'ROKAI 로그인' })).toBeVisible()
})
