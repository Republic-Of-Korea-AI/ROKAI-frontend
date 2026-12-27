import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Post, User, NewsAdminState, NewsCandidate, PublishedNews } from '../src/types'

// These tests exercise community features; the introduction has its own browser tests.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
})

const member: User = {
  id: 'member-1',
  nickname: 'AI탐험가',
  email: 'member@example.com',
  role: 'MEMBER',
  banned: false,
  profileCompleted: true,
}
const administrator: User = {
  id: 'admin-1',
  nickname: '관리자',
  email: 'admin@example.com',
  role: 'ADMIN',
  banned: false,
  profileCompleted: true,
}

async function server(page: Page, initialUser: User | null, initialLikes = 1) {
  let user = initialUser
  const interestPreferences = new Map<string, string[]>()
  let posts: Post[] = [
    {
      id: 'post-1',
      board: 'ai',
      authorId: member.id,
      author: member.nickname,
      title: 'LLM 파인튜닝 질문',
      content: '함께 이야기해요.',
      createdAt: new Date().toISOString(),
      likes: initialLikes,
      commentCount: 1,
      comments: [
        {
          id: 'comment-1',
          authorId: member.id,
          author: member.nickname,
          content: '내가 작성한 댓글',
          createdAt: new Date().toISOString(),
        },
      ],
      liked: false,
      saved: false,
      commented: !!user && user.id === member.id,
    },
    {
      id: 'post-2',
      board: 'free',
      authorId: 'other-1',
      author: '다른회원',
      title: '다른 회원의 이야기',
      content: '자유롭게 나누는 일상',
      createdAt: new Date().toISOString(),
      likes: 0,
      commentCount: 0,
      comments: [],
    },
  ]
  let users = [member, administrator].map((user) => ({
    ...user,
    realName: '홍길동',
    birthDate: '2000-01-02',
    gender: 'UNSPECIFIED',
    createdAt: '2026-12-22T00:00:00Z',
    revision: 0,
    roleEditable: user.role !== 'ADMIN',
    canBan: user.role !== 'ADMIN',
  }))
  const timestamp = new Date().toISOString()
  const newsCandidates: NewsCandidate[] = Array.from({ length: 15 }, (_, i) => ({
    id: `news-${i + 1}`,
    title: `AI 뉴스 후보 ${i + 1}`,
    url: `https://news.example.com/articles/${i + 1}`,
    summary: `오늘의 AI 소식 ${i + 1}`,
    publisher: '테스트 언론사',
    publishedAt: timestamp,
    updatedAt: null,
    dateEvidence: timestamp,
    rank: i + 1,
  }))
  let publishedNews: PublishedNews = {
    articles: newsCandidates.slice(0, 4).map((article, i) => ({
      ...article,
      id: `published-${i + 1}`,
      title: `공개 AI 뉴스 ${i + 1}`,
    })),
    updatedAt: timestamp,
    revision: 0,
  }
  let newsSearch: NewsAdminState['search'] = null
  const newsState = (): NewsAdminState => ({
    search: newsSearch,
    published: publishedNews,
    searchConfigured: true,
    model: 'Google News RSS (무료)',
    searchInProgress: false,
  })
  let editorUnlocked = false
  const lockState = () => ({
    configured: true,
    unlocked: editorUnlocked,
    expiresAt: editorUnlocked ? new Date(Date.now() + 600000).toISOString() : null,
  })
  await page.route('**/api/**', async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname
    const method = req.method()
    const body = req.headers()['content-type']?.includes('multipart/form-data')
      ? null
      : req.postDataJSON()
    const respond = (data: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: status === 204 ? '' : JSON.stringify(data),
      })
    if (path === '/api/auth/csrf')
      return respond({ token: 'test-csrf', headerName: 'X-CSRF-TOKEN' })
    if (path === '/api/auth/me') return respond({ user })
    const profileMatch = /^\/api\/profiles\/([^/]+)(\/posts|\/connections)?$/.exec(path)
    if (profileMatch && method === 'GET') {
      const target =
        user?.id === profileMatch[1] ? user : users.find((item) => item.id === profileMatch[1])
      if (!target) return respond({ message: '회원을 찾을 수 없습니다.' }, 404)
      const authored = posts.filter(
        (post) => post.authorId === target.id && (!post.hidden || user?.id === target.id),
      )
      if (profileMatch[2] === '/posts') return respond({ posts: authored, total: authored.length })
      if (profileMatch[2] === '/connections') return respond({ people: [], total: 0 })
      return respond({
        id: target.id,
        nickname: target.nickname,
        role: target.role,
        avatarUrl: null,
        own: user?.id === target.id,
        postCount: authored.length,
        followerCount: 0,
        followingCount: 0,
        following: false,
      })
    }
    if (path.startsWith('/api/pages/'))
      return respond({ key: path.split('/').pop(), html: '', revision: 0, updatedAt: null })
    if (path === '/api/news/featured') return respond(publishedNews)
    if (method !== 'GET') {
      if (req.headers()['x-csrf-token'] !== 'test-csrf')
        return respond({ message: 'CSRF 누락' }, 403)
      if (!user)
        return respond({ code: 'LOGIN_REQUIRED', message: 'Google 로그인이 필요합니다.' }, 401)
    }
    if (path === '/api/auth/logout') {
      user = null
      return respond(null, 204)
    }
    if (path === '/api/auth/profile') {
      user = { ...user!, ...body, profileCompleted: true }
      return respond({ user })
    }
    if (path.startsWith('/api/admin/') && user?.role !== 'ADMIN')
      return respond({ code: 'FORBIDDEN', message: '관리자 권한이 필요합니다.' }, 403)
    if (path === '/api/admin/news') return respond(newsState())
    if (path === '/api/admin/news/search') {
      newsSearch = {
        id: 'search-1',
        searchDate: new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date()),
        searchedAt: timestamp,
        model: 'Google News RSS (무료)',
        candidates: newsCandidates,
      }
      return respond(newsState())
    }
    if (path === '/api/admin/news/publish') {
      if (body.candidateIds.length !== 4 || new Set(body.candidateIds).size !== 4)
        return respond({ message: '서로 다른 기사 4개를 선택해 주세요.' }, 400)
      if (body.revision !== publishedNews.revision)
        return respond({ message: '다른 관리자가 메인 뉴스를 변경했습니다.' }, 409)
      publishedNews = {
        articles: body.candidateIds.map((id: string) =>
          newsCandidates.find((article) => article.id === id),
        ),
        updatedAt: new Date().toISOString(),
        revision: publishedNews.revision + 1,
      }
      return respond(publishedNews)
    }
    if (path === '/api/admin/edit-lock/lock') {
      editorUnlocked = false
      return respond(lockState())
    }
    if (path === '/api/admin/edit-lock/unlock') {
      if (body.password !== 'test-editor-password')
        return respond(
          { code: 'EDIT_PASSWORD_INVALID', message: '비밀번호가 일치하지 않습니다.' },
          403,
        )
      editorUnlocked = true
      return respond(lockState())
    }
    if (path === '/api/admin/members') {
      const q = url.searchParams.get('q') || ''
      const result = users.filter((u) => `${u.nickname} ${u.realName} ${u.email}`.includes(q))
      return respond({ members: result, total: result.length, page: 0, pageSize: 50 })
    }
    if (path.startsWith('/api/admin/members/') && !editorUnlocked)
      return respond({ code: 'ADMIN_EDIT_LOCKED', message: '편집이 잠겨 있습니다.' }, 403)
    if (path.startsWith('/api/admin/members/') && method === 'PATCH') {
      const id = path.split('/')[4]
      users = users.map((u) => (u.id === id ? { ...u, ...body, revision: u.revision + 1 } : u))
      return respond(users.find((u) => u.id === id))
    }
    if (path.endsWith('/ban')) {
      users = users.map((u) => (u.id === path.split('/')[4] ? { ...u, banned: true } : u))
      return respond(null, 204)
    }
    if (path === '/api/auth/interests') {
      if (!user) return respond({ message: '로그인이 필요합니다.' }, 401)
      if (method === 'PUT') interestPreferences.set(user.id, body.interests)
      return respond({ interests: interestPreferences.get(user.id) || [] })
    }
    if (path === '/api/posts/interests') {
      const topics = url.searchParams.getAll('interest')
      const scored = posts
        .map((post) => ({
          post,
          score: topics.reduce(
            (score, topic) =>
              score +
              (post.title.toLowerCase().includes(topic.toLowerCase()) ? 8 : 0) +
              (post.content.toLowerCase().includes(topic.toLowerCase()) ? 3 : 0),
            0,
          ),
        }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score)
      const offset = Number(url.searchParams.get('offset') || 0)
      return respond({
        posts: scored.slice(offset, offset + 50).map((item) => item.post),
        total: scored.length,
      })
    }
    if (path === '/api/posts') {
      if (method === 'GET') {
        const selected =
          url.searchParams.get('popular') === 'true'
            ? posts.filter((post) => post.likes >= 10).sort((a, b) => b.likes - a.likes)
            : posts
        const offset = Number(url.searchParams.get('offset') || 0)
        return respond({ posts: selected.slice(offset, offset + 50), total: selected.length })
      }
      const post: Post = {
        ...body,
        id: 'created-post',
        author: user!.nickname,
        authorId: user!.id,
        createdAt: new Date().toISOString(),
        likes: 0,
        commentCount: 0,
        comments: [],
      }
      posts.unshift(post)
      return respond(post, 201)
    }
    const parts = path.split('/')
    const post = posts.find((p) => p.id === parts[3])
    if (!post) return respond({ code: 'NOT_FOUND', message: '대상을 찾을 수 없습니다.' }, 404)
    if (parts[4] === 'like') {
      if (!!post.liked !== body.enabled) post.likes += body.enabled ? 1 : -1
      post.liked = body.enabled
    } else if (parts[4] === 'bookmark') post.saved = body.enabled
    else if (parts[4] === 'comments') {
      if (method === 'POST')
        post.comments.push({
          id: 'new-comment',
          authorId: user!.id,
          author: user!.nickname,
          content: body.content,
          createdAt: new Date().toISOString(),
        })
      if (method === 'PATCH')
        post.comments = post.comments.map((c) =>
          c.id === parts[5] ? { ...c, content: body.content } : c,
        )
      if (method === 'DELETE') post.comments = post.comments.filter((c) => c.id !== parts[5])
      post.commentCount = post.comments.length
      post.commented = post.comments.some((c) => c.authorId === user?.id)
    } else if (method === 'PATCH') Object.assign(post, body)
    else if (method === 'DELETE') {
      posts = posts.filter((p) => p.id !== post.id)
      return respond(null, 204)
    }
    return respond(post)
  })
}

test('직각 UI, 고정 추천 콘텐츠, Google 로그인 진입', async ({ page }, testInfo) => {
  await server(page, null)
  await page.goto('/')
  await expect(page.locator('.board-card')).toHaveCount(6)
  await expect(page.locator('.board-card').last()).toContainText('개인 관심분야 게시판')
  const featured = page.getByRole('region', { name: '오늘의 AI' })
  await expect(featured.locator('.feature')).toHaveCount(1)
  await expect(featured.getByRole('button', { name: /슬라이드/ })).toHaveCount(0)
  await expect(featured.getByRole('link')).toHaveCount(4)
  await expect(featured.getByRole('link', { name: /공개 AI 뉴스 1/ })).toHaveAttribute(
    'href',
    'https://news.example.com/articles/1',
  )
  await page.locator('.new-post-button:visible, .mobile-compose:visible').click()
  await expect(page.getByRole('dialog', { name: 'ROKAI 로그인' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Google로 로그인' })).toHaveAttribute(
    'href',
    '/oauth2/authorization/google',
  )
  await expect(page.getByLabel('닉네임', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: '닫기', exact: true }).click()
  expect(
    await page.evaluate(() =>
      Array.from(document.querySelectorAll('*')).every((el) => {
        const style = getComputedStyle(el)
        return [
          style.borderTopLeftRadius,
          style.borderTopRightRadius,
          style.borderBottomLeftRadius,
          style.borderBottomRightRadius,
        ].every((r) => r === '0px')
      }),
    ),
  ).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({
    path: 'test-results/auth-home-' + testInfo.project.name + '.png',
    fullPage: true,
    scale: 'css',
  })
})

test('게시판 드롭다운과 세미나·친구 메뉴 이동', async ({ page }) => {
  await server(page, null)
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: '메인 메뉴' })
  const trigger = nav.getByRole('button', { name: '게시판', exact: true })
  await expect(nav.getByRole('button')).toHaveText(['게시판'])
  await expect(nav.getByRole('link')).toHaveText(['홈', '세미나', '친구'])
  await trigger.focus()
  await page.keyboard.press('Enter')
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Tab')
  await expect(nav.getByRole('link', { name: 'AI 게시판', exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect(trigger).toBeFocused()
  await trigger.click()
  await page.getByRole('heading', { name: '오늘의 AI', exact: true }).click()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')

  for (const name of ['AI 게시판', 'AI 뉴스', '홍보게시판', '자유게시판']) {
    await trigger.click()
    await nav.getByRole('link', { name, exact: true }).click()
    await expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await expect(trigger).toHaveClass(/active/)
    await expect(page.getByRole('main').getByRole('heading', { name, exact: true })).toBeVisible()
  }

  for (const [name, route] of [
    ['세미나', 'seminars'],
    ['친구', 'friends'],
  ]) {
    const button = nav.getByRole('link', { name, exact: true })
    await expect(button).not.toHaveAttribute('aria-expanded')
    await button.click()
    await expect(page).toHaveURL(new RegExp(`/${route}$`))
    await expect(button).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('main').getByRole('heading', { name, exact: true })).toBeVisible()
    await page.reload()
    await expect(button).toHaveAttribute('aria-current', 'page')
  }
  await page.goBack()
  await expect(nav.getByRole('link', { name: '세미나', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(page).toHaveURL(/\/seminars$/)
  await page.goForward()
  await expect(page).toHaveURL(/\/friends$/)
  await expect(nav.getByRole('link', { name: '친구', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await nav.getByRole('link', { name: '홈', exact: true }).click()
  await expect(page).toHaveURL('/')
})

for (const [path, title] of [
  ['/ai', 'AI 게시판'],
  ['/boards/news', 'AI 뉴스'],
  ['/promo', '홍보게시판'],
  ['/free', '자유게시판'],
  ['/seminars', '세미나'],
  ['/friends', '친구'],
  ['/interests', '개인 관심분야 게시판'],
  ['/community-info', '커뮤니티 정보'],
  ['/developer-info', '개발자 정보'],
  ['/profile', '내 프로필'],
]) {
  test(`경로 직접 접속과 새로고침: ${path}`, async ({ page }) => {
    await server(page, null)
    await page.goto(path)
    await expect(
      page.getByRole('main').getByRole('heading', { name: title, exact: true }),
    ).toBeVisible()
    await page.reload()
    await expect(
      page.getByRole('main').getByRole('heading', { name: title, exact: true }),
    ).toBeVisible()
  })
}

test('검색 경로의 검색어와 방문 기록 유지', async ({ page }) => {
  await server(page, null)
  await page.goto('/friends')
  const searchInput = page.getByRole('textbox', { name: '게시글 검색' })
  await searchInput.fill('LLM 파인튜닝')
  await page.getByRole('button', { name: '검색하기', exact: true }).click()
  await expect(page).toHaveURL(`/search?${new URLSearchParams({ q: 'LLM 파인튜닝' })}`)
  await expect(
    page.getByRole('main').getByRole('heading', { name: 'LLM 파인튜닝 질문', exact: true }),
  ).toBeVisible()
  await page.reload()
  await expect(searchInput).toHaveValue('LLM 파인튜닝')
  await page
    .getByRole('navigation', { name: '메인 메뉴' })
    .getByRole('link', { name: '홈', exact: true })
    .click()
  await expect(page).toHaveURL('/')
  await page.goBack()
  await expect(searchInput).toHaveValue('LLM 파인튜닝')
  await expect(
    page.getByRole('main').getByRole('heading', { name: '검색 결과', exact: true }),
  ).toBeVisible()
  await page.goForward()
  await expect(page).toHaveURL('/')
  await expect(searchInput).toHaveValue('')
})

test('회원은 본인 글과 댓글을 수정·삭제하고 다른 회원 글은 관리할 수 없음', async ({ page }) => {
  await server(page, member)
  await page.goto('/')
  await page.getByText('LLM 파인튜닝 질문', { exact: true }).first().click()
  const dialog = page.getByRole('article')
  await expect(dialog.getByRole('button', { name: '글 수정', exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: '글 삭제', exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: '댓글 수정', exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: '댓글 삭제', exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '댓글 수정', exact: true }).click()
  await dialog.getByLabel('수정할 댓글').fill('직접 수정한 내 댓글')
  await dialog.getByRole('button', { name: '수정 저장' }).click()
  await expect(dialog.getByText('직접 수정한 내 댓글', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: '글 수정', exact: true }).click()
  await page.getByLabel('제목', { exact: true }).fill('수정한 나의 글')
  await page.getByRole('button', { name: '수정 완료', exact: true }).click()
  await expect(
    page.getByRole('main').getByRole('heading', { name: '수정한 나의 글' }),
  ).toBeVisible()
  await page
    .getByRole('navigation', { name: '메인 메뉴' })
    .getByRole('button', { name: '게시판', exact: true })
    .click()
  await page
    .getByRole('navigation', { name: '메인 메뉴' })
    .getByRole('link', { name: '자유게시판' })
    .click()
  await page.getByRole('main').getByRole('heading', { name: '다른 회원의 이야기' }).click()
  await expect(
    page.getByRole('article').getByRole('button', { name: '글 수정', exact: true }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('article').getByRole('button', { name: '글 삭제', exact: true }),
  ).toHaveCount(0)
  await page.getByRole('link', { name: /목록으로/ }).click()
  await page
    .getByRole('navigation', { name: '메인 메뉴' })
    .getByRole('button', { name: '게시판', exact: true })
    .click()
  await page
    .getByRole('navigation', { name: '메인 메뉴' })
    .getByRole('link', { name: 'AI 게시판', exact: true })
    .click()
  await page.getByRole('main').getByRole('heading', { name: '수정한 나의 글' }).click()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: '글 삭제', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('main').getByRole('heading', { name: '수정한 나의 글' })).toHaveCount(
    0,
  )
})

test('첫 로그인 후 프로필 입력을 마치고 새로고침해도 유지', async ({ page }) => {
  await server(page, { ...member, nickname: '새 회원', profileCompleted: false })
  await page.goto('/')
  const dialog = page.getByRole('dialog', { name: 'ROKAI 회원 정보 입력' })
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText('가입 권한: 회원')).toBeVisible()
  await dialog.getByLabel('닉네임', { exact: true }).fill('새로운닉네임')
  await dialog.getByLabel('이름(실명)').fill('홍길동')
  await dialog.getByLabel('생년월일').fill('2000-01-02')
  await dialog.getByLabel('성별').selectOption('UNSPECIFIED')
  await dialog.getByRole('button', { name: '저장하고 시작하기' }).click()
  await expect(dialog).toHaveCount(0)
  await page.locator('.login-button').click()
  await expect(
    page.getByRole('main').getByRole('heading', { name: '새로운닉네임 님' }),
  ).toBeVisible()
  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.login-button')).toHaveText('내 정보')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.locator('.login-button').click()
  await expect(
    page.getByRole('main').getByRole('heading', { name: '새로운닉네임 님' }),
  ).toBeVisible()
  await expect(page.getByText('홍길동')).toHaveCount(0)
})

test('프로필 저장 실패 시 입력값을 유지하고 재시도', async ({ page }) => {
  await server(page, { ...member, profileCompleted: false })
  let fail = true
  await page.route('**/api/auth/profile', async (route) => {
    if (fail) {
      fail = false
      return route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: '잠시 후 다시 시도해 주세요.' }),
      })
    }
    return route.fallback()
  })
  await page.goto('/')
  await page.getByLabel('닉네임', { exact: true }).fill('재시도회원')
  await page.getByLabel('이름(실명)').fill('홍길동')
  await page.getByLabel('생년월일').fill('2000-01-02')
  await page.getByLabel('성별').selectOption('FEMALE')
  await page.getByRole('button', { name: '저장하고 시작하기' }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('잠시 후 다시 시도')
  await expect(page.getByLabel('닉네임', { exact: true })).toHaveValue('재시도회원')
  await page.getByRole('button', { name: '저장하고 시작하기' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('서버 API로 글·댓글·공감·스크랩 저장 및 로그아웃', async ({ page }) => {
  await server(page, member)
  await page.goto('/')
  await page.locator('.new-post-button:visible, .mobile-compose:visible').click()
  await page.getByLabel('게시판', { exact: true }).selectOption('free')
  await page.getByLabel('제목', { exact: true }).fill('서버에 저장하는 글')
  await page.getByLabel('내용', { exact: true }).fill('새로운 글입니다.')
  await page.getByRole('button', { name: '등록하기', exact: true }).click()
  await expect(page.locator('.post-save-notice')).toHaveCount(0)
  await page.getByRole('main').getByRole('heading', { name: '서버에 저장하는 글' }).click()
  await page.clock.install()
  await page.getByRole('button', { name: '좋아요 0' }).click()
  await expect(page.getByRole('button', { name: '좋아요 1' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('article').getByRole('button', { name: '스크랩', exact: true }).click()
  await page.getByLabel('댓글 내용').fill('새 댓글')
  await page.getByRole('button', { name: '댓글 등록' }).click()
  await expect(page.getByText('새 댓글', { exact: true })).toBeVisible()
  const bookmarkSaved = page.waitForResponse(
    (response) => response.url().endsWith('/bookmark') && response.request().method() === 'PUT',
  )
  await page.clock.fastForward(5000)
  await bookmarkSaved
  await page.getByRole('link', { name: /목록으로/ }).click()
  await page.reload()
  await page.getByRole('main').getByRole('heading', { name: '서버에 저장하는 글' }).click()
  await expect(page.getByRole('button', { name: '스크랩됨' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('link', { name: /목록으로/ }).click()
  await page.locator('.login-button').click()
  await page.getByRole('tab', { name: '정보', exact: true }).click()
  await page.getByRole('button', { name: '로그아웃', exact: true }).click()
  await expect(page.locator('.login-button')).toHaveText('로그인')
})

test('관리자 글·댓글 관리와 회원 제명 화면', async ({ page }) => {
  await server(page, administrator)
  await page.goto('/')
  await page.getByText('LLM 파인튜닝 질문', { exact: true }).first().click()
  await expect(page.getByRole('button', { name: '글 삭제', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '댓글 수정', exact: true }).click()
  await page.getByLabel('수정할 댓글').fill('관리자가 수정한 댓글')
  await page.getByRole('button', { name: '수정 저장' }).click()
  await expect(page.getByText('관리자가 수정한 댓글', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: /목록으로/ }).click()
  await page.locator('.login-button').click()
  await page.getByRole('tab', { name: '정보', exact: true }).click()
  await page.getByRole('button', { name: '회원 관리', exact: true }).click()
  await expect(page).toHaveURL(/\/admin-members$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: '잠금 해제', exact: true }).click()
  await page.getByLabel('편집 비밀번호', { exact: true }).fill('test-editor-password')
  await page.getByRole('button', { name: '편집 잠금 해제', exact: true }).click()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'AI탐험가 회원 제명', exact: true }).click()
  await expect(page.getByRole('table').getByText('제명됨', { exact: true })).toBeVisible()
})

test('회원 관리 시트의 잠금 해제, 셀 편집, 저장과 새로고침 잠금', async ({ page }, testInfo) => {
  await server(page, administrator)
  await page.goto('/admin-members')
  await expect(page.getByRole('heading', { name: '회원 관리', exact: true })).toBeVisible()
  await expect(page.getByLabel('AI탐험가 닉네임', { exact: true })).toHaveAttribute('readonly', '')
  await expect(page.getByLabel('AI탐험가 저장', { exact: true })).toBeDisabled()
  await expect(page.locator('.left-sidebar')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await page.screenshot({
    path: `test-results/admin-members-${testInfo.project.name}.png`,
    fullPage: true,
  })
  await page.getByRole('button', { name: '잠금 해제', exact: true }).click()
  await page.getByLabel('편집 비밀번호', { exact: true }).fill('wrong-password')
  await page.getByRole('button', { name: '편집 잠금 해제', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
    '비밀번호가 일치하지 않습니다',
  )
  await expect(page.getByLabel('편집 비밀번호', { exact: true })).toHaveValue('')
  await page.getByLabel('편집 비밀번호', { exact: true }).fill('test-editor-password')
  await page.getByRole('button', { name: '편집 잠금 해제', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByLabel('AI탐험가 닉네임', { exact: true }).fill('관리자가수정')
  await page.getByLabel('AI탐험가 실명', { exact: true }).fill('김회원')
  await page.getByLabel('AI탐험가 성별', { exact: true }).selectOption('FEMALE')
  await page.getByLabel('AI탐험가 저장', { exact: true }).click()
  await expect(page.getByLabel('관리자가수정 실명', { exact: true })).toHaveValue('김회원')
  await page.reload()
  await expect(page.getByLabel('관리자가수정 닉네임', { exact: true })).toHaveValue('관리자가수정')
  await expect(page.getByLabel('관리자가수정 닉네임', { exact: true })).toHaveAttribute(
    'readonly',
    '',
  )
  await page.getByLabel('회원 검색어').fill('없는회원')
  await page.getByRole('button', { name: '검색', exact: true }).click()
  await expect(page.getByText('조건에 맞는 회원이 없습니다.')).toBeVisible()
})

test('일반 회원과 비로그인은 회원 관리 주소로 직접 들어가도 조회 불가', async ({ page }) => {
  await server(page, member)
  let requests = 0
  page.on('request', (req) => {
    if (req.url().includes('/api/admin/')) requests++
  })
  await page.goto('/admin-members')
  await expect(page.getByRole('heading', { name: '관리자 전용 페이지입니다' })).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  expect(requests).toBe(0)
  await page.locator('.login-button').click()
  await page.getByRole('button', { name: '로그아웃', exact: true }).click()
  await page.goto('/admin-members')
  await expect(page.getByText('관리자 Google 계정으로 로그인해 주세요.')).toBeVisible()
  expect(requests).toBe(0)
})

test('서버에서 편집 잠금이 만료되면 시트도 다시 읽기 전용', async ({ page }) => {
  await server(page, administrator)
  await page.goto('/admin-members')
  await page.getByRole('button', { name: '잠금 해제', exact: true }).click()
  await page.getByLabel('편집 비밀번호', { exact: true }).fill('test-editor-password')
  await page.getByRole('button', { name: '편집 잠금 해제', exact: true }).click()
  await page.getByLabel('AI탐험가 닉네임', { exact: true }).fill('수정대기')
  await page.route('**/api/admin/members/member-1', (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'ADMIN_EDIT_LOCKED', message: '편집이 잠겨 있습니다.' }),
    }),
  )
  await page.getByLabel('AI탐험가 저장', { exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('편집이 잠겨 있습니다')
  await expect(page.getByLabel('AI탐험가 닉네임', { exact: true })).toHaveAttribute('readonly', '')
  await expect(page.getByLabel('AI탐험가 닉네임', { exact: true })).toHaveValue('수정대기')
})

test('서버 오류 표시와 재시도', async ({ page }) => {
  await page.route('**/api/**', (route) =>
    route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ message: '서버 연결을 확인해 주세요.' }),
    }),
  )
  await page.goto('/')
  await expect(page.locator('.server-status')).toContainText('서버 연결을 확인해 주세요.')
  await expect(page.getByRole('region', { name: '오늘의 AI' }).getByRole('alert')).toContainText(
    '서버 연결을 확인해 주세요.',
  )
  await expect(page.getByRole('button', { name: '다시 시도' })).toBeVisible()
})

for (const [label, user] of [
  ['비회원', null],
  ['일반 회원', member],
] as const) {
  test(`${label}은 뉴스 관리 버튼과 관리자 페이지에 접근 불가`, async ({ page }) => {
    await server(page, user)
    let adminRequests = 0
    page.on('request', (request) => {
      if (request.url().includes('/api/admin/news')) adminRequests++
    })
    await page.goto('/')
    await expect(page.getByRole('region', { name: '오늘의 AI' }).getByRole('link')).toHaveCount(4)
    await expect(page.getByRole('button', { name: '뉴스 업데이트 하러 가기' })).toHaveCount(0)
    await page.goto('/news')
    await expect(page.getByRole('heading', { name: '관리자 전용 페이지입니다' })).toBeVisible()
    await expect(
      page.getByRole('button', { name: '오늘의 AI 뉴스 검색', exact: true }),
    ).toHaveCount(0)
    await expect(page.getByRole('checkbox')).toHaveCount(0)
    expect(adminRequests).toBe(0)
    await page.goto('/boards/news')
    await expect(
      page.getByRole('main').getByRole('heading', { name: 'AI 뉴스', exact: true }),
    ).toBeVisible()
  })
}

test('관리자는 오늘자 뉴스 15개에서 4개를 골라 메인에 적용', async ({ page }, testInfo) => {
  await server(page, administrator)
  await page.goto('/')
  await page.getByRole('button', { name: '뉴스 업데이트 하러 가기' }).click()
  await expect(page).toHaveURL('/news')
  await page.getByRole('button', { name: '오늘의 AI 뉴스 검색', exact: true }).click()
  await expect(page.getByRole('checkbox')).toHaveCount(15)
  const publish = page.getByRole('button', { name: '선택한 4개 메인에 적용', exact: true })
  await expect(publish).toBeDisabled()
  for (const index of [5, 3, 1, 2])
    await page.getByRole('checkbox', { name: `AI 뉴스 후보 ${index} 선택`, exact: true }).check()
  await expect(
    page.getByRole('checkbox', { name: 'AI 뉴스 후보 4 선택', exact: true }),
  ).toBeDisabled()
  await expect(page.getByRole('list', { name: '메인 표시 순서' }).getByRole('listitem')).toHaveText(
    ['AI 뉴스 후보 5', 'AI 뉴스 후보 3', 'AI 뉴스 후보 1', 'AI 뉴스 후보 2'],
  )
  await expect(
    page.getByRole('link', { name: 'https://news.example.com/articles/5', exact: true }),
  ).toHaveAttribute('href', 'https://news.example.com/articles/5')
  await publish.click()
  await expect(page.getByRole('status')).toHaveText('선택한 4개 뉴스를 메인 화면에 적용했습니다.')
  await page.screenshot({ path: `test-results/news-admin-${testInfo.project.name}.png` })
  await page.getByRole('button', { name: '메인 화면 보기', exact: true }).click()
  await expect(page).toHaveURL('/')
  const featured = page.getByRole('region', { name: '오늘의 AI' })
  await expect(featured.locator('h3')).toHaveText([
    'AI 뉴스 후보 5',
    'AI 뉴스 후보 3',
    'AI 뉴스 후보 1',
    'AI 뉴스 후보 2',
  ])
  await page.reload()
  await expect(featured.locator('h3')).toHaveText([
    'AI 뉴스 후보 5',
    'AI 뉴스 후보 3',
    'AI 뉴스 후보 1',
    'AI 뉴스 후보 2',
  ])
})

test('뉴스 검색 실패와 적용 충돌은 기존 메인 뉴스를 유지', async ({ page }) => {
  await server(page, administrator)
  await page.goto('/news')
  await page.getByRole('button', { name: '오늘의 AI 뉴스 검색', exact: true }).click()
  await expect(page.getByRole('checkbox')).toHaveCount(15)
  await page.route('**/api/admin/news/search', (route) =>
    route.fulfill({
      status: 502,
      contentType: 'application/json',
      body: JSON.stringify({ message: '뉴스 검색에 실패했습니다.' }),
    }),
  )
  await page.getByRole('button', { name: '오늘의 AI 뉴스 검색', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('뉴스 검색에 실패했습니다.')
  await expect(page.getByRole('checkbox')).toHaveCount(15)
  for (const index of [1, 2, 3, 4])
    await page.getByRole('checkbox', { name: `AI 뉴스 후보 ${index} 선택`, exact: true }).check()
  await page.route('**/api/admin/news/publish', (route) =>
    route.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({
        message: '다른 관리자가 메인 뉴스를 변경했습니다. 새로고침해 주세요.',
      }),
    }),
  )
  await page.getByRole('button', { name: '선택한 4개 메인에 적용', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('다른 관리자가')
  await page.getByRole('button', { name: '메인 화면 보기', exact: true }).click()
  await expect(page.getByRole('region', { name: '오늘의 AI' }).locator('h3')).toHaveText([
    '공개 AI 뉴스 1',
    '공개 AI 뉴스 2',
    '공개 AI 뉴스 3',
    '공개 AI 뉴스 4',
  ])
})

test('서버에서 뉴스 관리자 권한을 거부하면 후보를 숨김', async ({ page }) => {
  await server(page, administrator)
  await page.route('**/api/admin/news', (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/json',
      body: JSON.stringify({ message: '관리자 권한이 필요합니다.' }),
    }),
  )
  await page.goto('/news')
  await expect(page.getByRole('alert')).toHaveText('관리자 권한이 필요합니다.')
  await expect(page.getByRole('button', { name: '오늘의 AI 뉴스 검색', exact: true })).toHaveCount(
    0,
  )
  await expect(page.getByRole('checkbox')).toHaveCount(0)
})

test('긴 AI 뉴스 제목도 카드 내부에 표시되고 공지와 겹치지 않음', async ({ page }, testInfo) => {
  await server(page, administrator)
  const titles = [
    '타임X AI, 543억원 영구CB 발행 결정',
    "[단독] '모두의 AI' 3사 LLM 구성 확인해보니…국산 모델 100% 적용",
    '“의자에 앉을까, 지나칠까”…사람 다음 행동 읽는 AI 나왔다',
    '급성장 ‘제동’ 걸린 AI 서버 시장… 규제·공급망·정책 불확실성 겹쳤다',
  ]
  await page.route('**/api/news/featured', (route) =>
    route.fulfill({
      json: {
        articles: titles.map((title, i) => ({
          id: `long-${i}`,
          title,
          url: `https://example.com/${i}`,
          publisher: ['뉴스핌', '아이뉴스24', 'Chosunbiz', '조선일보'][i],
        })),
        updatedAt: '2026-12-24T01:00:00Z',
        revision: 1,
      },
    }),
  )
  for (const width of testInfo.project.name === 'desktop'
    ? [1600, 1440, 1100, 900, 701]
    : [390, 360, 320]) {
    await page.setViewportSize({ width, height: 1100 })
    await page.goto('/')
    await expect(page.locator('.feature-small')).toHaveCount(3)
    await expect(page.locator('.feature-small').last()).toContainText(titles[3])
    const layout = await page.evaluate(() => {
      const section = document.querySelector('.today-section')!.getBoundingClientRect()
      const list = document.querySelector('.feature-list')!.getBoundingClientRect()
      const main = document.querySelector('.feature')!.getBoundingClientRect()
      const last = document.querySelector('.feature-small:last-child')!.getBoundingClientRect()
      const notice = document.querySelector('.announcement')!.getBoundingClientRect()
      return {
        sectionBottom: section.bottom,
        listBottom: list.bottom,
        mainBottom: main.bottom,
        lastBottom: last.bottom,
        noticeTop: notice.top,
        scrollWidth: document.documentElement.scrollWidth,
        viewport: innerWidth,
      }
    })
    expect(layout.lastBottom).toBeLessThanOrEqual(layout.sectionBottom)
    expect(layout.lastBottom).toBeLessThanOrEqual(layout.listBottom + 1)
    expect(layout.lastBottom).toBeLessThan(layout.noticeTop)
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.viewport)
    if (width > 700) expect(Math.abs(layout.mainBottom - layout.listBottom)).toBeLessThanOrEqual(1)
  }
  await page.screenshot({
    path: `test-results/long-news-${testInfo.project.name}.png`,
    fullPage: true,
  })
})

test('좋아요 10개부터 인기게시판에 표시하고 취소하면 제외', async ({ page }, testInfo) => {
  await server(page, member, 9)
  await page.goto('/')
  await expect(page.locator('.hot-post')).toHaveCount(0)
  await expect(page.locator('.hot-card h2')).toHaveText('인기게시판')
  await page.locator('.board-preview').filter({ hasText: 'LLM 파인튜닝 질문' }).click()
  await page.getByRole('button', { name: '좋아요 9', exact: true }).click()
  const liked = page.getByRole('button', { name: '좋아요 10', exact: true })
  await expect(liked).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.hot-post')).toHaveCount(1)
  await page.getByRole('link', { name: /목록으로/ }).click()
  await page.locator('a[href="/hot"]:visible').first().click()
  await expect(
    page.getByRole('main').getByRole('heading', { name: '인기게시판', exact: true }),
  ).toBeVisible()
  await expect(page.locator('.post-list-row')).toHaveCount(1)
  await expect(page.locator('.post-list-row')).toContainText('LLM 파인튜닝 질문')
  await page.screenshot({
    path: `test-results/popular-${testInfo.project.name}.png`,
    fullPage: true,
    scale: 'css',
  })
  await page.locator('.post-list-row').click()
  await page.getByRole('button', { name: '좋아요 10', exact: true }).click()
  await expect(page.getByRole('button', { name: '좋아요 9', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await expect(page.locator('.hot-post')).toHaveCount(0)
  await page.getByRole('link', { name: /목록으로/ }).click()
  await page.locator('a[href="/hot"]:visible').first().click()
  await expect(page.locator('.post-list-row')).toHaveCount(0)
  await expect(page.getByRole('main')).toContainText('좋아요 10개 이상인 글이 아직 없습니다.')
})

test('최근 목록에 없는 인기글도 서버 인기게시판에서 조회', async ({ page }) => {
  await server(page, null)
  await page.route('**/api/posts?popular=true*', (route) =>
    route.fulfill({
      json: {
        posts: [
          {
            id: 'older-popular',
            board: 'free',
            title: '오래된 인기글',
            content: '최근 50개 밖의 글',
            author: '회원',
            createdAt: '2025-01-01T00:00:00Z',
            likes: 20,
            commentCount: 0,
            comments: [],
          },
        ],
        total: 1,
      },
    }),
  )
  await page.goto('/hot')
  await expect(page.locator('.post-list-row')).toHaveCount(1)
  await expect(page.locator('.post-list-row')).toContainText('오래된 인기글')
  await expect(page.locator('.hot-post')).toContainText('오래된 인기글')
})

test('관심분야 기본 선택·직접 추가·계정 저장과 관련 게시글 조회', async ({ page }, testInfo) => {
  await server(page, member)
  await page.goto('/interests')
  const editor = page.getByRole('region', { name: '관심분야 설정' })
  for (const name of [
    '자연어처리',
    '컴퓨터비전',
    'LLM',
    '강화학습',
    '머신러닝',
    'RAG',
    '추천시스템',
  ])
    await expect(editor.getByRole('button', { name: `#${name}`, exact: true })).toBeVisible()
  await expect(page.locator('.interest-results .post-list-row')).toHaveCount(0)
  await editor.getByRole('button', { name: '#LLM', exact: true }).click()
  await editor.getByLabel('직접 입력할 관심분야').fill('파인튜닝')
  await editor.getByRole('button', { name: '추가', exact: true }).click()
  await editor.getByRole('button', { name: '관심분야 적용', exact: true }).click()
  await expect(editor.getByRole('status')).toContainText('관심분야를 적용했습니다.')
  await expect(page.locator('.interest-results .post-list-row')).toHaveCount(1)
  await expect(page.locator('.interest-results .post-list-row')).toContainText('LLM 파인튜닝 질문')
  await page.reload()
  await expect(editor.getByRole('button', { name: '#LLM', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(editor.getByRole('button', { name: '#파인튜닝', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.locator('.interest-results .post-list-row')).toHaveCount(1)
  await page.screenshot({
    path: `test-results/interests-${testInfo.project.name}.png`,
    fullPage: true,
    scale: 'css',
  })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await editor.getByRole('button', { name: '선택 해제', exact: true }).click()
  await editor.getByRole('button', { name: '관심분야 적용', exact: true }).click()
  await expect(page.locator('.interest-results .post-list-row')).toHaveCount(0)
  await page.reload()
  await expect(editor.getByRole('button', { name: '#LLM', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
})

test('비회원 관심분야는 브라우저에 유지하고 게시판 메뉴 맨 아래로 이동', async ({ page }) => {
  await server(page, null)
  await page.goto('/')
  const nav = page.getByRole('navigation', { name: '메인 메뉴' })
  await nav.getByRole('button', { name: '게시판', exact: true }).click()
  await expect(page.locator('#board-navigation > a').last()).toHaveText('개인 관심분야 게시판')
  await nav.getByRole('link', { name: '개인 관심분야 게시판', exact: true }).click()
  await expect(page).toHaveURL('/interests')
  const editor = page.getByRole('region', { name: '관심분야 설정' })
  await editor.getByRole('button', { name: '#LLM', exact: true }).click()
  await editor.getByRole('button', { name: '관심분야 적용', exact: true }).click()
  await expect(page.locator('.interest-results .post-list-row')).toHaveCount(1)
  await page.reload()
  await expect(editor.getByRole('button', { name: '#LLM', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(editor).toContainText('이 브라우저에 저장됩니다.')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow')
})

test('계정 관심분야 저장 실패 시 입력 유지·재시도 및 로그아웃 격리', async ({ page }) => {
  await server(page, member)
  await page.goto('/interests')
  const editor = page.getByRole('region', { name: '관심분야 설정' })
  await editor.getByRole('button', { name: '#RAG', exact: true }).click()
  await page.route('**/api/auth/interests', (route) =>
    route.request().method() === 'PUT'
      ? route.fulfill({ status: 503, json: { message: '잠시 후 다시 시도해 주세요.' } })
      : route.fallback(),
  )
  await editor.getByRole('button', { name: '관심분야 적용', exact: true }).click()
  await expect(editor.getByRole('alert')).toContainText('잠시 후')
  await expect(editor.getByRole('button', { name: '#RAG', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.unroute('**/api/auth/interests')
  await editor.getByRole('button', { name: '관심분야 적용', exact: true }).click()
  await expect(editor.getByRole('status')).toContainText('적용했습니다')
  await page.locator('.login-button').click()
  await page.getByRole('tab', { name: '정보', exact: true }).click()
  await page.getByRole('button', { name: '로그아웃', exact: true }).click()
  await page.goto('/interests')
  await expect(editor.getByRole('button', { name: '#RAG', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
})

test('정보 페이지는 모달 없이 본문에서 이동하고 방문 기록을 유지', async ({ page }, info) => {
  await server(page, null)
  await page.goto('/community-info')
  const navigation = page.getByRole('navigation', { name: '정보 페이지' })
  await expect(
    page.getByRole('main').getByRole('heading', { name: '커뮤니티 정보', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await navigation.getByRole('link', { name: '개발자 정보' }).click()
  await expect(page).toHaveURL(/\/developer-info$/)
  await expect(
    page.getByRole('main').getByRole('heading', { name: '개발자 정보', exact: true }),
  ).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.goBack()
  await expect(page).toHaveURL(/\/community-info$/)
  await expect(navigation.getByRole('link', { name: '커뮤니티 정보' })).toHaveAttribute(
    'aria-current',
    'page',
  )
  if (info.project.name === 'desktop') {
    const sidebar = page.getByRole('region', { name: '커뮤니티와 개발자 정보' })
    await sidebar.getByRole('link', { name: '개발자 정보' }).click()
    await expect(page).toHaveURL(/\/developer-info$/)
  }
})

test('내 프로필 페이지에서 계정 조회·뒤로 가기·로그아웃', async ({ page }, info) => {
  await server(page, member)
  await page.goto('/')
  if (info.project.name === 'desktop')
    await page.getByRole('button', { name: '내 프로필', exact: true }).click()
  else await page.locator('.login-button').click()
  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('tab', { name: '정보', exact: true }).click()
  await expect(page.getByRole('main').getByText(member.email, { exact: true })).toBeVisible()
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow')
  await page.reload()
  await page.getByRole('tab', { name: '정보', exact: true }).click()
  await expect(page.getByRole('main').getByText(member.email, { exact: true })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL('/')
  await page.locator('.login-button').click()
  await page.getByRole('tab', { name: '정보', exact: true }).click()
  await page.getByRole('button', { name: '로그아웃', exact: true }).click()
  await page.goto('/profile')
  await expect(page.getByRole('main').getByText(member.email, { exact: true })).toHaveCount(0)
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Google로 로그인', exact: true }),
  ).toBeVisible()
})
