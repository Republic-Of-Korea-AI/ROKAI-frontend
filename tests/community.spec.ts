import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import type { Post, User } from '../src/types'

const member: User = {
  id: 'member-1',
  nickname: 'AI탐험가',
  email: 'member@example.com',
  role: 'MEMBER',
  banned: false,
}
const administrator: User = {
  id: 'admin-1',
  nickname: '관리자',
  email: 'admin@example.com',
  role: 'ADMIN',
  banned: false,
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
  let users = [member, administrator]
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
    if (path === '/api/admin/members') return respond(users)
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

test('회원은 본인 글 수정·본인 댓글 삭제만 표시', async ({ page }) => {
  await server(page, member)
  await page.goto('/')
  await page.getByText('LLM 파인튜닝 질문', { exact: true }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: '글 수정', exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: '글 삭제', exact: true })).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: '댓글 수정', exact: true })).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: '댓글 삭제', exact: true })).toBeVisible()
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
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: '회원 제명', exact: true }).click()
  await expect(page.getByText('제명됨', { exact: true })).toBeVisible()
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
