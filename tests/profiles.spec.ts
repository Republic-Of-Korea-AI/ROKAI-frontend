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
    avatarUrl: string | null = null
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
    const match = /^\/api\/profiles\/([^/]+)(?:\/(posts|connections|follow|avatar))?$/.exec(path)
    if (match) {
      const id = match[1],
        action = match[2]
      if (action === 'avatar')
        return route.fulfill({
          contentType: 'image/png',
          body: Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBZkAAAAASUVORK5CYII=',
            'base64',
          ),
        })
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
    if (path === '/api/posts/following') {
      if (!signedIn) return json({ message: '로그인이 필요합니다.' }, 401)
      return json({
        posts: following
          ? [
              {
                ...post(),
                id: 'following-post',
                authorId: other,
                author: '연구자',
                title: '팔로잉 회원의 연구 기록',
                hidden: false,
              },
            ]
          : [],
        total: following ? 1 : 0,
      })
    }
    if (path === '/api/posts')
      return json({
        posts: !hidden || signedIn ? [post()] : [],
        total: !hidden || signedIn ? 1 : 0,
      })
    return json({ message: '없음' }, 404)
  })
  return { uploaded: () => upload }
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
  await main.getByRole('button', { name: '로그아웃', exact: true }).click()
  await page.goto(`/members/${owner}`)
  await expect(main.getByRole('heading', { name: '작성자 님' })).toBeVisible()
  await expect(main.getByText('나의 AI 프로젝트')).toHaveCount(0)
  await expect(main.getByText('private@example.com')).toHaveCount(0)
  await expect(main.getByRole('button', { name: '프로필 사진 변경' })).toHaveCount(0)
})

test('작성자 프로필에서 팔로우·목록 이동·취소', async ({ page }) => {
  await setup(page)
  await page.goto(`/posts/${postId}`)
  await page.locator('.detail-author').getByRole('link', { name: '작성자' }).click()
  await expect(page).toHaveURL(`/members/${owner}`)
  await page.goto(`/members/${other}`)
  const main = page.getByRole('main')
  await main.getByRole('button', { name: '팔로우', exact: true }).click()
  await expect(main.getByRole('button', { name: '팔로워 1', exact: true })).toBeVisible()
  await main.getByRole('button', { name: '팔로워 1', exact: true }).click()
  const followers = page.getByRole('dialog', { name: '팔로워', exact: true })
  await expect(followers).toBeVisible()
  await expect(followers.getByRole('searchbox', { name: '팔로워 검색' })).toBeFocused()
  await followers.getByRole('searchbox').fill('없는닉네임')
  await expect(followers.getByRole('status')).toHaveText('검색 결과가 없습니다.')
  await followers.getByRole('searchbox').fill('작성')
  await followers.getByRole('link', { name: '작성자 프로필 보기 →' }).click()
  await expect(page).toHaveURL(`/members/${owner}`)
  await main.getByRole('button', { name: '팔로잉 1', exact: true }).click()
  const followingDialog = page.getByRole('dialog', { name: '팔로잉', exact: true })
  await expect(followingDialog).toBeVisible()
  await expect(page.locator('.profile-feed h3')).toHaveText('나의 AI 프로젝트')
  await followingDialog.getByRole('searchbox').fill('연구')
  await expect(followingDialog.getByRole('link', { name: '연구자 프로필 보기 →' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(followingDialog).toHaveCount(0)
  await expect(main.getByRole('button', { name: '팔로잉 1', exact: true })).toBeFocused()
  await expect(main.getByRole('heading', { name: '나의 AI 프로젝트' })).toBeVisible()
  await main.getByRole('button', { name: '팔로잉 1', exact: true }).click()
  await expect(followingDialog.getByRole('searchbox')).toHaveValue('')
  await followingDialog.getByRole('link', { name: '연구자 프로필 보기 →' }).click()
  await main.getByRole('button', { name: '팔로잉 취소', exact: true }).click()
  await expect(main.getByRole('button', { name: '팔로워 0', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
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
  expect(upload.indexOf(Buffer.from([0xff, 0xd8, 0xff]))).toBeGreaterThan(0)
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

test('빈 팔로워 모달 닫기와 게시물 기본 표시', async ({ page }) => {
  await setup(page)
  await page.goto('/profile')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.profile-feed h3')).toHaveText('나의 AI 프로젝트')
  await page.getByRole('button', { name: '팔로워 0', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '팔로워', exact: true })
  await expect(dialog.getByRole('status')).toHaveText('아직 팔로워가 없습니다.')
  await dialog.getByRole('button', { name: '닫기', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.profile-feed h3')).toHaveText('나의 AI 프로젝트')
})

test('팔로잉 게시판은 팔로우한 회원 글만 표시하고 취소하면 제외', async ({ page }) => {
  await setup(page)
  await page.goto(`/members/${other}`)
  await page.getByRole('main').getByRole('button', { name: '팔로우', exact: true }).click()
  await expect(page.getByRole('button', { name: '팔로잉 취소', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '게시판', exact: true }).click()
  await page
    .locator('#board-navigation')
    .getByRole('link', { name: '팔로잉 게시판', exact: true })
    .click()
  await expect(page).toHaveURL('/following')
  await expect(
    page.getByRole('main').getByRole('heading', { name: '팔로잉 게시판', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('main').getByText('팔로잉 회원의 연구 기록')).toBeVisible()
  await expect(page.getByRole('main').getByText('나의 AI 프로젝트')).toHaveCount(0)
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow')
  await page.reload()
  await expect(page.getByRole('main').getByText('팔로잉 회원의 연구 기록')).toBeVisible()
  await page.goto(`/members/${other}`)
  await page.getByRole('button', { name: '팔로잉 취소', exact: true }).click()
  await expect(
    page.getByRole('main').getByRole('button', { name: '팔로우', exact: true }),
  ).toBeVisible()
  await page.goto('/following')
  await expect(page.getByText('팔로잉한 회원의 공개 게시물이 없습니다.')).toBeVisible()
  await expect(page.getByRole('main').getByText('팔로잉 회원의 연구 기록')).toHaveCount(0)
})

test('비로그인 팔로잉 게시판은 로그인 안내만 표시', async ({ page }) => {
  await setup(page, true)
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/posts/following')) requests.push(request.url())
  })
  await page.goto('/following')
  await expect(page.getByRole('heading', { name: '로그인 후 이용할 수 있습니다.' })).toBeVisible()
  expect(requests).toEqual([])
  await page.getByRole('button', { name: '로그인하기', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'ROKAI 로그인' })).toBeVisible()
})

test('팔로잉 게시글 추가 페이지와 실패 후 재시도', async ({ page }) => {
  await setup(page)
  let fail = true
  await page.route('**/api/posts/following?*', (route) => {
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
  await page.goto('/following')
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    '잠시 후 다시 시도해 주세요.',
  )
  fail = false
  await page.getByRole('main').getByRole('button', { name: '다시 불러오기' }).click()
  await expect(page.locator('.following-results .post-list-row')).toHaveCount(50)
  await page.getByRole('button', { name: '게시글 더 불러오기' }).click()
  await expect(page.locator('.following-results .post-list-row')).toHaveCount(51)
  await expect(page.getByRole('button', { name: '게시글 더 불러오기' })).toHaveCount(0)
  await page
    .getByRole('main')
    .getByRole('link', { name: /연구 기록 50 / })
    .click()
  await expect(page).toHaveURL(/\/posts\/feed-50$/)
})
