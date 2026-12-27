import { expect, test, type Page } from '@playwright/test'

const owner = '11111111-1111-1111-1111-111111111111'
const other = '22222222-2222-2222-2222-222222222222'
const postId = '33333333-3333-3333-3333-333333333333'
async function setup(page: Page, guest = false) {
  await page.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
  let signedIn = !guest,
    hidden = false,
    following = false,
    avatarUrl: string | null = null,
    coverUrl: string | null = null,
    friendship = 'NONE'
  let upload: Buffer | null = null
  const user = () =>
    signedIn
      ? {
          id: owner,
          nickname: '작성자',
          email: 'private@example.com',
          role: 'MEMBER',
          banned: false,
          profileCompleted: true,
          avatarUrl,
        }
      : null
  const post = () => ({
    id: postId,
    authorId: owner,
    author: '작성자',
    board: 'ai',
    title: '나의 AI 프로젝트',
    content: '프로젝트를 기록합니다.',
    hidden,
    likes: 0,
    commentCount: 0,
    comments: [],
    createdAt: new Date().toISOString(),
  })
  const profile = (id: string) => ({
    id,
    nickname: id === owner ? '작성자' : '연구자',
    role: 'MEMBER',
    avatarUrl: id === owner ? avatarUrl : null,
    postCount: id === owner && (!hidden || signedIn) ? 1 : 0,
    coverUrl: id === owner ? coverUrl : null,
    friendCount: friendship === 'FRIEND' ? 1 : 0,
    friendship: id === other ? friendship : 'NONE',
    followerCount: id === other && following ? 1 : 0,
    followingCount: id === owner && following ? 1 : 0,
    following: id === other && following,
    own: id === owner && signedIn,
  })
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname,
      method = req.method()
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (path === '/api/auth/me') return json({ user: user() })
    if (path === '/api/auth/csrf') return json({ token: 'csrf', headerName: 'X-CSRF-TOKEN' })
    if (method !== 'GET' && req.headers()['x-csrf-token'] !== 'csrf')
      return json({ message: 'CSRF 오류' }, 403)
    if (path === '/api/auth/logout') {
      signedIn = false
      return route.fulfill({ status: 204 })
    }
    if (path.endsWith('/preview')) return json([])
    if (path === '/api/posts/announcements') return json([])
    if (path === '/api/news/featured') return json({ articles: [], revision: 0, updatedAt: null })
    if (path === '/api/auth/interests') return json({ interests: [] })
    if (path === '/api/notifications') return json({ notifications: [], unreadCount: 0 })
    if (path === '/api/notifications/stream')
      return route.fulfill({ contentType: 'text/event-stream', body: ': heartbeat\n\n' })
    if (path === '/api/profiles/me/avatar') {
      if (method === 'POST') {
        upload = req.postDataBuffer()
        expect(req.headers()['content-type']).toContain('multipart/form-data; boundary=')
        avatarUrl = `/api/profiles/${owner}/avatar?v=1`
      } else avatarUrl = null
      return json(profile(owner))
    }
    if (path === '/api/profiles/me/cover') {
      if (method === 'POST') {
        upload = req.postDataBuffer()
        coverUrl = `/api/profiles/${owner}/cover?v=1`
      } else coverUrl = null
      return json(profile(owner))
    }
    const match =
      /^\/api\/profiles\/([^/]+)(?:\/(posts|connections|follow|avatar|cover|friends|friend))?$/.exec(
        path,
      )
    if (match) {
      const id = match[1],
        action = match[2]
      if (action === 'avatar' || action === 'cover')
        return route.fulfill({
          contentType: 'image/png',
          body: Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBZkAAAAASUVORK5CYII=',
            'base64',
          ),
        })
      if (action === 'friend') {
        const a = req.postDataJSON().action
        friendship = a === 'request' ? 'OUTGOING' : a === 'accept' ? 'FRIEND' : 'NONE'
        return json(profile(id))
      }
      if (action === 'friends') return json({ people: [], total: 0 })
      if (action === 'follow') {
        following = req.postDataJSON().enabled
        return json(profile(id))
      }
      if (action === 'connections') {
        const search = (new URL(req.url()).searchParams.get('q') || '').trim().toLowerCase()
        const candidates = following
          ? [
              {
                id: id === owner ? other : owner,
                nickname: id === owner ? '연구자' : '작성자',
                avatarUrl: null,
              },
            ]
          : []
        const people = candidates.filter((person) => person.nickname.toLowerCase().includes(search))
        return json({ people, total: people.length })
      }
      if (action === 'posts')
        return json({
          posts: id === owner && (!hidden || signedIn) ? [post()] : [],
          total: id === owner && (!hidden || signedIn) ? 1 : 0,
        })
      return json(profile(id))
    }
    if (path === `/api/posts/${postId}/visibility`) {
      hidden = req.postDataJSON().hidden
      return json(post())
    }
    if (path === `/api/posts/${postId}`)
      return !hidden || signedIn
        ? json(post())
        : json({ message: '게시글을 찾을 수 없습니다.' }, 404)
    if (path === '/api/posts/friends') {
      if (!signedIn) return json({ message: '로그인이 필요합니다.' }, 401)
      return json({
        posts:
          friendship === 'FRIEND'
            ? [
                {
                  ...post(),
                  id: 'following-post',
                  authorId: other,
                  author: '연구자',
                  title: '친구의 연구 기록',
                  hidden: false,
                },
              ]
            : [],
        total: friendship === 'FRIEND' ? 1 : 0,
      })
    }
    if (path === '/api/posts')
      return json({
        posts: !hidden || signedIn ? [post()] : [],
        total: !hidden || signedIn ? 1 : 0,
      })
    return json({ message: '없음' }, 404)
  })
  return {
    uploaded: () => upload,
    acceptFriend: () => {
      friendship = 'FRIEND'
    },
  }
}

test('내 게시물 숨기기·재공개, 로그아웃 후 비공개 글 제거', async ({ page }) => {
  await setup(page)
  await page.goto('/profile')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { name: '작성자 님' })).toBeVisible()
  await main.getByRole('button', { name: '나의 AI 프로젝트 숨기기' }).click()
  await expect(main.getByText('나만 보기', { exact: true })).toBeVisible()
  await page.reload()
  await expect(main.getByText('나만 보기', { exact: true })).toBeVisible()
  await main.getByRole('button', { name: '나의 AI 프로젝트 다시 공개' }).click()
  await expect(main.getByText('나만 보기', { exact: true })).toHaveCount(0)
  await main.getByRole('button', { name: '나의 AI 프로젝트 숨기기' }).click()
  await main.getByRole('tab', { name: '정보', exact: true }).click()
  await main.getByRole('button', { name: '로그아웃', exact: true }).click()
  await page.goto(`/members/${owner}`)
  await expect(main.getByRole('heading', { name: '작성자 님' })).toBeVisible()
  await expect(main.getByText('나의 AI 프로젝트')).toHaveCount(0)
  await expect(main.getByText('private@example.com')).toHaveCount(0)
  await expect(main.getByRole('button', { name: '프로필 사진 변경' })).toHaveCount(0)
})

test('친구 요청과 취소, 정확히 세 개의 탭과 게시물 기본 표시', async ({ page }) => {
  await setup(page)
  await page.goto(`/members/${other}`)
  const main = page.getByRole('main')
  await expect(main.getByRole('tab')).toHaveCount(3)
  await expect(main.getByRole('tab', { name: '게시물', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  )
  await main.getByRole('button', { name: '친구 추가', exact: true }).click()
  await expect(main.getByRole('button', { name: '친구 요청 취소' })).toBeVisible()
  await main.getByRole('button', { name: '친구 요청 취소' }).click()
  await expect(main.getByRole('button', { name: '친구 추가', exact: true })).toBeVisible()
  await main.getByRole('tab', { name: '정보', exact: true }).click()
  await expect(main.getByText('private@example.com')).toHaveCount(0)
  await main.getByRole('tab', { name: '친구', exact: true }).click()
  await expect(main.getByRole('status')).toHaveText('아직 친구가 없습니다.')
  await expect(main.getByRole('button', { name: '받은 요청' })).toHaveCount(0)
})

test('사진은 로컬 워커에서 압축 후 미리보기·저장·삭제', async ({ page }, info) => {
  const fixture = await setup(page)
  const external: string[] = []
  page.on('request', (req) => {
    if (/cdn.jsdelivr|unpkg/.test(req.url())) external.push(req.url())
  })
  await page.goto('/profile')
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1500
    canvas.height = 1500
    const ctx = canvas.getContext('2d')!,
      data = ctx.createImageData(1500, 1500)
    for (let i = 0; i < data.data.length; i += 4) {
      data.data[i] = Math.random() * 255
      data.data[i + 1] = Math.random() * 255
      data.data[i + 2] = Math.random() * 255
      data.data[i + 3] = 255
    }
    ctx.putImageData(data, 0, 0)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  const original = Buffer.from(base64, 'base64')
  await page
    .getByLabel('프로필 사진 선택')
    .setInputFiles({ name: 'profile.png', mimeType: 'image/png', buffer: original })
  const save = page.getByRole('button', { name: '사진 저장', exact: true })
  await expect(save).toBeVisible({ timeout: 20000 })
  await expect(save).toBeEnabled()
  await expect(page.locator('.profile-photo img')).toHaveAttribute('src', /^blob:/)
  await save.click()
  await expect(page.locator('.profile-photo img')).toHaveAttribute('src', /avatar\?v=1/)
  await page.screenshot({ path: `/tmp/rokai-profile-${info.project.name}.png`, fullPage: true })
  const upload = fixture.uploaded()!
  expect(upload.length).toBeLessThan(original.length)
  expect(upload.length).toBeLessThan(512 * 1024 + 1024)
  expect(upload.toString('latin1')).toContain('image/webp')
  expect(upload.indexOf(Buffer.from('WEBP'))).toBeGreaterThan(0)
  expect(external).toEqual([])
  await page.reload()
  await expect(page.locator('.profile-photo img')).toHaveAttribute('src', /avatar\?v=1/)
  await page.getByRole('button', { name: '사진 삭제', exact: true }).click()
  await expect(page.locator('.profile-photo img')).toHaveCount(0)
})

test('숨기기 실패 시 공개 상태 유지하고 오류 표시', async ({ page }) => {
  await setup(page)
  await page.route(`**/api/posts/${postId}/visibility`, (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ message: '저장에 실패했습니다.' }),
    }),
  )
  await page.goto('/profile')
  await page.getByRole('button', { name: '나의 AI 프로젝트 숨기기' }).click()
  await expect(page.getByRole('main').getByRole('alert')).toContainText('저장에 실패했습니다.')
  await expect(page.getByText('나만 보기', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '나의 AI 프로젝트 숨기기' })).toBeEnabled()
})

test('친구 20명씩 페이지 이동·검색·사진 기본값 및 프로필 이동', async ({ page }, info) => {
  await setup(page)
  const people = Array.from({ length: 21 }, (_, i) => ({
    id: i === 0 ? other : `friend-${i}`,
    nickname: `친구 ${String(i + 1).padStart(2, '0')}`,
    avatarUrl: i === 0 ? `/api/profiles/${other}/avatar` : i === 1 ? '/broken-avatar.png' : null,
  }))
  await page.route('**/api/profiles/*/friends?*', (route) => {
    const params = new URL(route.request().url()).searchParams
    const query = params.get('q') || '',
      offset = Number(params.get('page')) * 20
    const filtered = people.filter((p) => p.nickname.includes(query))
    return route.fulfill({
      json: { people: filtered.slice(offset, offset + 20), total: filtered.length },
    })
  })
  await page.goto('/profile')
  await expect(page.locator('.profile-feed h3')).toHaveText('나의 AI 프로젝트')
  await page.getByRole('tab', { name: '친구', exact: true }).click()
  await expect(page.locator('.friend-card')).toHaveCount(20)
  await expect(page.locator('.friend-card').first().locator('img')).toBeVisible()
  await expect(page.locator('.friend-card').nth(1).locator('svg')).toBeVisible()
  await expect(page.locator('.friend-card').nth(2).locator('svg')).toBeVisible()
  await page.getByRole('button', { name: '다음 친구 페이지' }).click()
  await expect(page.locator('.friend-card')).toHaveCount(1)
  await expect(page.locator('.friend-card strong')).toHaveText('친구 21')
  await page.getByRole('searchbox', { name: '친구 검색' }).fill('친구 01')
  await expect(page.locator('.friend-card strong')).toHaveText('친구 01')
  await expect(page.getByRole('navigation', { name: '친구 페이지' })).toHaveCount(0)
  await page.getByRole('searchbox').fill('')
  await expect(page.locator('.friend-card')).toHaveCount(20)
  await page.screenshot({ path: `/tmp/rokai-friends-${info.project.name}.png`, fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.locator('.friend-card').first().getByRole('link').click()
  await expect(page).toHaveURL(`/members/${other}`)
  await expect(page.getByRole('tab', { name: '게시물', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  )
})

test('받은 친구 요청 수락 후 친구 수 갱신', async ({ page }) => {
  await setup(page)
  let accepted = false
  await page.route(`**/api/profiles/${other}/friend`, (route) => {
    expect(route.request().postDataJSON()).toEqual({ action: 'accept' })
    accepted = true
    return route.fulfill({ json: { friendship: 'FRIEND' } })
  })
  await page.route(`**/api/profiles/${owner}`, (route) =>
    route.fulfill({
      json: {
        id: owner,
        nickname: '작성자',
        role: 'MEMBER',
        friendCount: accepted ? 1 : 0,
        postCount: 1,
      },
    }),
  )
  await page.route('**/api/profiles/*/friends?*', (route) => {
    const incoming = new URL(route.request().url()).searchParams.get('kind') === 'incoming'
    const people = (incoming ? !accepted : accepted)
      ? [{ id: other, nickname: '연구자', avatarUrl: null }]
      : []
    return route.fulfill({ json: { people, total: people.length } })
  })
  await page.goto('/profile')
  await page.getByRole('tab', { name: '친구', exact: true }).click()
  await page.getByRole('button', { name: '받은 요청', exact: true }).click()
  await page.getByRole('button', { name: '수락', exact: true }).click()
  await expect(page.getByRole('button', { name: '친구 1명', exact: true })).toBeVisible()
  await expect(page.getByRole('main').getByRole('status')).toHaveText('친구 요청이 없습니다.')
  await page.getByRole('button', { name: '모든 친구', exact: true }).click()
  await expect(page.locator('.friend-card strong')).toHaveText('연구자')
})

test('커버 사진 압축·저장·새로고침·삭제', async ({ page }, info) => {
  const fixture = await setup(page)
  await page.goto('/profile')
  const base64 = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 2400
    c.height = 800
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#b4ccf0'
    ctx.fillRect(0, 0, 2400, 800)
    return c.toDataURL('image/png').split(',')[1]
  })
  await page.getByLabel('커버 사진 선택').setInputFiles({
    name: 'cover.png',
    mimeType: 'image/png',
    buffer: Buffer.from(base64, 'base64'),
  })
  await expect(page.locator('.profile-cover > img')).toHaveAttribute('src', /^blob:/)
  await page.getByRole('button', { name: '커버 저장', exact: true }).click()
  await expect(page.locator('.profile-cover > img')).toHaveAttribute('src', /cover\?v=1/)
  expect(fixture.uploaded()!.length).toBeLessThan(2 * 1024 * 1024 + 1024)
  await page.reload()
  await expect(page.locator('.profile-cover > img')).toHaveAttribute('src', /cover\?v=1/)
  await page.screenshot({ path: `/tmp/rokai-cover-${info.project.name}.png`, fullPage: true })
  await page.getByRole('button', { name: '커버 삭제', exact: true }).click()
  await expect(page.locator('.profile-cover > img')).toHaveCount(0)
})

test('친구 게시판은 수락한 친구 글만 표시하고 친구 삭제하면 제외', async ({ page }) => {
  const fixture = await setup(page)
  await page.goto(`/members/${other}`)
  await page.getByRole('button', { name: '친구 추가', exact: true }).click()
  await expect(page.getByRole('button', { name: '친구 요청 취소' })).toBeVisible()
  await page.getByRole('button', { name: '게시판', exact: true }).click()
  await page
    .locator('#board-navigation')
    .getByRole('link', { name: '친구 게시판', exact: true })
    .click()
  await expect(page).toHaveURL('/boards/friends')
  await expect(page.getByText('친구의 공개 게시물이 없습니다.')).toBeVisible()
  fixture.acceptFriend()
  await page.reload()
  await expect(
    page.getByRole('main').getByRole('heading', { name: '친구 게시판', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('main').getByText('친구의 연구 기록')).toBeVisible()
  await expect(page.getByRole('main').getByText('나의 AI 프로젝트')).toHaveCount(0)
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow')
  await page.goto('/following')
  await expect(page).toHaveURL('/boards/friends')
  await expect(page.getByRole('main').getByText('친구의 연구 기록')).toBeVisible()
  await page.goto(`/members/${other}`)
  await page.getByRole('button', { name: '친구 삭제', exact: true }).click()
  await expect(page.getByRole('button', { name: '친구 추가', exact: true })).toBeVisible()
  await page.goto('/boards/friends')
  await expect(page.getByText('친구의 공개 게시물이 없습니다.')).toBeVisible()
  await expect(page.getByRole('main').getByText('친구의 연구 기록')).toHaveCount(0)
})

test('비로그인 친구 게시판은 로그인 안내만 표시', async ({ page }) => {
  await setup(page, true)
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/posts/friends')) requests.push(request.url())
  })
  await page.goto('/boards/friends')
  await expect(page.getByRole('heading', { name: '로그인 후 이용할 수 있습니다.' })).toBeVisible()
  expect(requests).toEqual([])
  await page.getByRole('button', { name: '로그인하기', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'ROKAI 로그인' })).toBeVisible()
})

test('친구 게시글 추가 페이지와 실패 후 재시도', async ({ page }) => {
  await setup(page)
  let fail = true
  await page.route('**/api/posts/friends?*', (route) => {
    if (fail) {
      return route.fulfill({ status: 503, json: { message: '잠시 후 다시 시도해 주세요.' } })
    }
    const offset = Number(new URL(route.request().url()).searchParams.get('offset'))
    const posts = Array.from({ length: offset ? 1 : 50 }, (_, i) => ({
      id: `feed-${offset + i}`,
      authorId: other,
      author: '연구자',
      title: `연구 기록 ${offset + i}`,
      content: '공개 연구 기록',
      board: 'ai',
      likes: 0,
      commentCount: 0,
      comments: [],
      createdAt: new Date().toISOString(),
    }))
    return route.fulfill({ json: { posts, total: 51 } })
  })
  await page.goto('/boards/friends')
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    '잠시 후 다시 시도해 주세요.',
  )
  fail = false
  await page.getByRole('main').getByRole('button', { name: '다시 불러오기' }).click()
  await expect(page.locator('.friends-results .post-list-row')).toHaveCount(50)
  await page.getByRole('button', { name: '게시글 더 불러오기' }).click()
  await expect(page.locator('.friends-results .post-list-row')).toHaveCount(51)
  await expect(page.getByRole('button', { name: '게시글 더 불러오기' })).toHaveCount(0)
  await page
    .getByRole('main')
    .getByRole('link', { name: /연구 기록 50 / })
    .click()
  await expect(page).toHaveURL(/\/posts\/feed-50$/)
})
