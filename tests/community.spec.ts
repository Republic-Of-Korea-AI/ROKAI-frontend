import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Post, User } from '../src/types'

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

async function server(page: Page, initialUser: User | null) {
  let user = initialUser
  let posts: Post[] = [
    {
      id: 'post-1',
      board: 'ai',
      authorId: member.id,
      author: member.nickname,
      title: 'LLM 파인튜닝 질문',
      content: '함께 이야기해요.',
      createdAt: new Date().toISOString(),
      likes: 1,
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
    const body = req.postDataJSON()
    const respond = (data: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: status === 204 ? '' : JSON.stringify(data),
      })
    if (path === '/api/auth/csrf')
      return respond({ token: 'test-csrf', headerName: 'X-CSRF-TOKEN' })
    if (path === '/api/auth/me') return respond({ user })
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
    if (path === '/api/posts') {
      if (method === 'GET') return respond({ posts, total: posts.length })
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
      post.likes += body.enabled ? 1 : -1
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

test('직각 UI, 캐러셀, Google 로그인 진입', async ({ page }, testInfo) => {
  await server(page, null)
  await page.goto('/')
  await expect(page.locator('.board-card')).toHaveCount(4)
  await page.getByRole('button', { name: '다음 슬라이드' }).click()
  await expect(page.getByRole('button', { name: '2번 슬라이드 보기' })).toHaveAttribute(
    'aria-current',
    'true',
  )
  await page.getByRole('button', { name: '1번 슬라이드 보기' }).click()
  await page.locator('.write-small').click()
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

test('회원은 본인 글과 댓글을 수정·삭제하고 다른 회원 글은 관리할 수 없음', async ({ page }) => {
  await server(page, member)
  await page.goto('/')
  await page.getByText('LLM 파인튜닝 질문', { exact: true }).first().click()
  const dialog = page.getByRole('dialog')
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
    .getByRole('button', { name: '자유게시판' })
    .click()
  await page.getByRole('main').getByRole('heading', { name: '다른 회원의 이야기' }).click()
  await expect(
    page.getByRole('dialog').getByRole('button', { name: '글 수정', exact: true }),
  ).toHaveCount(0)
  await expect(
    page.getByRole('dialog').getByRole('button', { name: '글 삭제', exact: true }),
  ).toHaveCount(0)
  await page.getByRole('button', { name: '닫기', exact: true }).click()
  await page
    .getByRole('navigation', { name: '메인 메뉴' })
    .getByRole('button', { name: 'AI 게시판', exact: true })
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
    page.getByRole('dialog').getByRole('heading', { name: '새로운닉네임 님' }),
  ).toBeVisible()
  await page.getByRole('button', { name: '닫기', exact: true }).click()
  await page.reload()
  await expect(page.locator('.login-button')).toHaveText('내 정보')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.locator('.login-button').click()
  await expect(
    page.getByRole('dialog').getByRole('heading', { name: '새로운닉네임 님' }),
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
  await page.locator('.write-small').click()
  await page.getByLabel('게시판', { exact: true }).selectOption('free')
  await page.getByLabel('제목', { exact: true }).fill('서버에 저장하는 글')
  await page.getByLabel('내용', { exact: true }).fill('새로운 글입니다.')
  await page.getByRole('button', { name: '등록하기', exact: true }).click()
  await page.getByRole('main').getByRole('heading', { name: '서버에 저장하는 글' }).click()
  await page.getByRole('button', { name: '공감 0' }).click()
  await expect(page.getByRole('button', { name: '공감 1' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('dialog').getByRole('button', { name: '스크랩', exact: true }).click()
  await page.getByLabel('댓글 내용').fill('새 댓글')
  await page.getByRole('button', { name: '댓글 등록' }).click()
  await expect(page.getByText('새 댓글', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '닫기', exact: true }).click()
  await page.reload()
  await page.getByRole('main').getByRole('heading', { name: '서버에 저장하는 글' }).click()
  await expect(page.getByRole('button', { name: '스크랩됨' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: '닫기', exact: true }).click()
  await page.locator('.login-button').click()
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
  await page.getByRole('button', { name: '닫기', exact: true }).click()
  await page.locator('.login-button').click()
  await page.getByRole('button', { name: '회원 관리', exact: true }).click()
  await expect(page).toHaveURL(/#view=admin-members/)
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
  await page.goto('/#view=admin-members')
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
  await page.goto('/#view=admin-members')
  await expect(page.getByRole('heading', { name: '관리자 전용 페이지입니다' })).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  expect(requests).toBe(0)
  await page.locator('.login-button').click()
  await page.getByRole('button', { name: '로그아웃', exact: true }).click()
  await expect(page.getByText('관리자 Google 계정으로 로그인해 주세요.')).toBeVisible()
  expect(requests).toBe(0)
})

test('서버에서 편집 잠금이 만료되면 시트도 다시 읽기 전용', async ({ page }) => {
  await server(page, administrator)
  await page.goto('/#view=admin-members')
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
  await expect(page.getByRole('alert')).toContainText('서버 연결을 확인해 주세요.')
  await expect(page.getByRole('button', { name: '다시 시도' })).toBeVisible()
})
