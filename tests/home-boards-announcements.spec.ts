import { expect, test, type Page } from '@playwright/test'

async function setup(page: Page, role: 'ADMIN' | 'MEMBER' | 'GUEST' = 'ADMIN') {
  const user =
    role === 'GUEST'
      ? null
      : { id: 'author', nickname: '작성자', role, profileCompleted: true, banned: false }
  const post = (id: string, board = 'free', authorId = 'author') => ({
    id,
    board,
    authorId,
    author: '작성자',
    title: `${id} 제목`,
    content: '본문',
    createdAt: new Date().toISOString(),
    likes: 0,
    commentCount: 0,
    comments: [],
    attachments: [],
  })
  const posts = [
    post('first'),
    post('second'),
    post('third', 'ai'),
    post('fourth', 'news'),
    post('other', 'news', 'someone'),
  ]
  const reads: string[] = []
  const writes: { id: string; enabled: boolean }[] = []
  let notices: typeof posts = []
  await page.addInitScript(() => {
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000))
    localStorage.setItem('rokai-guest-interests-v1', '["LLM"]')
  })
  await page.route('**/api/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname
    const json = (data: unknown, status = 200) => route.fulfill({ json: data, status })
    if (request.method() === 'GET') reads.push(path + url.search)
    if (path === '/api/auth/me') return json({ user })
    if (path === '/api/auth/csrf') return json({ token: 'csrf', headerName: 'X-CSRF-TOKEN' })
    if (path === '/api/auth/interests') return json({ interests: ['LLM'] })
    if (path === '/api/posts/friends/preview')
      return json([post('friend-3'), post('friend-2'), post('friend-1')])
    if (path === '/api/posts/interests/preview')
      return json([post('interest-3'), post('interest-2'), post('interest-1')])
    if (path === '/api/posts/announcements') return json(notices)
    const announcement = path.match(/^\/api\/posts\/([^/]+)\/announcement$/)
    if (announcement) {
      const id = announcement[1],
        enabled = request.postDataJSON().enabled
      writes.push({ id, enabled })
      if (enabled && notices.length === 3)
        return json(
          { code: 'ANNOUNCEMENT_LIMIT', message: '공지는 최대 3개까지 지정할 수 있습니다.' },
          409,
        )
      notices = enabled
        ? [posts.find((post) => post.id === id)!, ...notices]
        : notices.filter((post) => post.id !== id)
      return json(notices)
    }
    if (path === '/api/posts') return json({ posts, total: posts.length })
    const detail = path.match(/^\/api\/posts\/([^/]+)$/)
    if (detail) return json(posts.find((post) => post.id === detail[1]) || post(detail[1]))
    if (path === '/api/news/featured') return json({ articles: [], updatedAt: null, revision: 0 })
    if (path === '/api/notifications') return json({ items: [], unreadCount: 0 })
    if (path === '/api/chat/conversations') return json({ conversations: [] })
    return json({}, 404)
  })
  return {
    reads,
    writes,
    setNotices: (ids: string[]) => {
      notices = posts.filter((post) => ids.includes(post.id))
    },
  }
}

function card(page: Page, name: string) {
  return page
    .locator('.board-card')
    .filter({ has: page.getByRole('heading', { name, exact: true }) })
}

test('home shows three friend and interest posts; empty promo footer stays at card bottom', async ({
  page,
}) => {
  await setup(page)
  await page.goto('/')
  const friends = card(page, '친구 게시판'),
    interests = card(page, '개인 관심분야 게시판')
  await expect(friends.locator('.board-preview')).toHaveCount(3)
  await expect(interests.locator('.board-preview')).toHaveCount(3)
  await expect(friends.locator('.board-preview').first()).toContainText('friend-3 제목')
  await expect(interests.locator('.board-preview').first()).toContainText('interest-3 제목')
  const promo = card(page, '홍보게시판'),
    free = card(page, '자유게시판')
  await expect(promo.getByText('첫 이야기를 기다리고 있어요.')).toBeVisible()
  for (const item of [promo, free, friends, interests]) {
    const bounds = await item.boundingBox(),
      footer = await item.locator('.board-more').boundingBox()
    expect(Math.abs(bounds!.y + bounds!.height - footer!.y - footer!.height)).toBeLessThanOrEqual(2)
  }
  if (page.viewportSize()!.width > 700) {
    const a = await promo.locator('.board-more').boundingBox(),
      b = await free.locator('.board-more').boundingBox()
    expect(Math.abs(a!.y - b!.y)).toBeLessThanOrEqual(1)
  }
  await friends.locator('.board-preview').first().click()
  await expect(page).toHaveURL(/\/posts\/friend-3$/)
  await expect(page.getByRole('heading', { name: 'friend-3 제목' })).toBeVisible()
})

test('guest receives interest previews but no private friend request or welcome announcement', async ({
  page,
}) => {
  const server = await setup(page, 'GUEST')
  await page.goto('/')
  await expect(card(page, '개인 관심분야 게시판').locator('.board-preview')).toHaveCount(3)
  await expect(card(page, '친구 게시판')).toContainText('로그인 후 친구들의 최근 글')
  expect(server.reads.some((path) => path.includes('/friends/preview'))).toBe(false)
  await expect(page.locator('.announcement')).toHaveCount(0)
  await expect(page.getByText('반가워요! ROKAI에서 새로운 AI 이야기를 시작해 보세요.')).toHaveCount(
    0,
  )
})

test('admin can promote own posts, limit to three, remove all and follow announcements', async ({
  page,
}) => {
  const server = await setup(page)
  for (const id of ['first', 'second', 'third']) {
    await page.goto(`/posts/${id}`)
    await page.getByRole('button', { name: '공지로 지정', exact: true }).click()
    await expect(page.getByRole('button', { name: '공지 해제', exact: true })).toBeEnabled()
  }
  await page.goto('/posts/fourth')
  await page.getByRole('button', { name: '공지로 지정', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('공지는 최대 3개')
  await page.goto('/')
  await expect(page.locator('.announcements .announcement')).toHaveCount(3)
  await page.locator('.announcements .announcement').first().click()
  await expect(page).toHaveURL(/\/posts\/third$/)
  await page.getByRole('button', { name: '공지 해제', exact: true }).click()
  await expect(page.getByRole('button', { name: '공지로 지정', exact: true })).toBeEnabled()
  for (const id of ['first', 'second']) {
    await page.goto(`/posts/${id}`)
    await page.getByRole('button', { name: '공지 해제', exact: true }).click()
    await expect(page.getByRole('button', { name: '공지로 지정', exact: true })).toBeEnabled()
  }
  await page.goto('/')
  await expect
    .poll(() => server.reads.filter((path) => path === '/api/posts/announcements').length)
    .toBeGreaterThan(5)
  await expect(page.locator('.announcements')).toHaveCount(0)
  expect(server.writes.filter((write) => !write.enabled)).toHaveLength(3)
  await page.goto('/posts/other')
  await expect(page.getByRole('heading', { name: 'other 제목' })).toBeVisible()
  await expect(page.getByRole('button', { name: '공지로 지정', exact: true })).toHaveCount(0)
})

test('member can open published notices but cannot manage announcements', async ({ page }) => {
  const server = await setup(page, 'MEMBER')
  server.setNotices(['first'])
  await page.goto('/')
  await page.locator('.announcement').click()
  await expect(page.getByRole('heading', { name: 'first 제목' })).toBeVisible()
  await expect(page.getByRole('button', { name: '공지 해제', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '공지로 지정', exact: true })).toHaveCount(0)
})
