import { expect, test } from '@playwright/test'
import type { CommentNotification } from '../src/hooks/useNotifications'

const item: CommentNotification = {
  id: 'alert-1',
  postId: 'post-1',
  commentId: 'comment-1',
  actor: '댓글작성자',
  postTitle: '내 AI 질문',
  createdAt: '2026-12-24T00:00:00Z',
  readAt: null,
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000))
    class TestEventSource extends EventTarget {
      static connections: TestEventSource[] = []
      closed = false
      onerror: (() => void) | null = null
      constructor(public url: string) {
        super()
        TestEventSource.connections.push(this)
      }
      close() {
        this.closed = true
      }
    }
    Object.assign(window, {
      EventSource: TestEventSource,
      notificationSources: TestEventSource.connections,
    })
  })
})

test('SSE 댓글 알림 배지·읽음·글 이동·재연결·로그아웃', async ({ page }, info) => {
  let loggedIn = true
  let notifications: CommentNotification[] = []
  let failRead = false
  let releaseRead: (() => void) | undefined
  let readGate: Promise<void> | undefined
  const snapshot = () => ({
    notifications,
    unreadCount: notifications.filter((item) => !item.readAt).length,
  })
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const respond = (data: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) })
    if (path === '/api/auth/me')
      return respond({
        user: loggedIn
          ? {
              id: 'owner',
              nickname: '글작성자',
              role: 'MEMBER',
              email: 'owner@example.com',
              profileCompleted: true,
            }
          : null,
      })
    if (path === '/api/auth/csrf')
      return respond({ headerName: 'X-CSRF-TOKEN', token: 'csrf-test' })
    if (path === '/api/auth/logout') {
      loggedIn = false
      return route.fulfill({ status: 204 })
    }
    if (path === '/api/auth/interests') return respond({ interests: [] })
    if (path === '/api/profiles/owner')
      return respond({
        id: 'owner',
        nickname: '글작성자',
        role: 'MEMBER',
        own: true,
        postCount: 1,
        friendCount: 0,
        followerCount: 0,
        followingCount: 0,
        friendship: 'NONE',
      })
    if (path === '/api/notifications') return respond(snapshot())
    if (path.startsWith('/api/notifications/') && route.request().method() === 'PUT') {
      expect(route.request().headers()['x-csrf-token']).toBe('csrf-test')
      if (readGate) await readGate
      if (failRead) {
        failRead = false
        return respond({ message: '읽음 처리 재시도' }, 503)
      }
      notifications = notifications.map((item) => ({ ...item, readAt: new Date().toISOString() }))
      return respond(snapshot())
    }
    if (path === '/api/posts/post-1')
      return respond({
        id: 'post-1',
        board: 'ai',
        title: '내 AI 질문',
        content: '질문 본문',
        author: '글작성자',
        authorId: 'owner',
        createdAt: new Date().toISOString(),
        likes: 0,
        commentCount: 1,
        comments: [],
      })
    if (path.endsWith('/preview')) return respond([])
    if (path === '/api/posts/announcements') return respond([])
    if (path === '/api/news/featured')
      return respond({ articles: [], revision: 0, updatedAt: null })
    return respond({ posts: [], total: 0 })
  })
  await page.goto('/')
  const bell = page.getByRole('button', { name: '댓글 알림, 읽지 않음 0개', exact: true })
  await expect(bell).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => (window as any).notificationSources.length))
    .toBeGreaterThan(0)
  notifications = [item]
  await page.evaluate((snapshot) => {
    const sources = (window as any).notificationSources
    sources
      .at(-1)
      .dispatchEvent(new MessageEvent('notifications', { data: JSON.stringify(snapshot) }))
  }, snapshot())
  await page.getByRole('button', { name: '댓글 알림, 읽지 않음 1개', exact: true }).click()
  const panel = page.getByRole('region', { name: '내 글 댓글 알림' })
  await expect(panel.getByText('댓글작성자님이 댓글을 남겼습니다.')).toBeVisible()
  await expect(panel.getByText('실시간 연결됨')).toBeVisible()
  await expect(panel).toBeInViewport()
  await page.screenshot({ path: `test-results/notifications-${info.project.name}.png` })
  failRead = true
  readGate = new Promise<void>((resolve) => {
    releaseRead = resolve
  })
  await panel.getByRole('button', { name: /댓글작성자님/ }).click()
  // Reading the article is independent of delayed/failed read-receipt persistence.
  await expect(page).toHaveURL(/\/posts\/post-1$/)
  await expect(page.getByRole('article').getByRole('heading', { name: '내 AI 질문' })).toBeVisible()
  releaseRead!()
  readGate = undefined
  await page.getByRole('button', { name: '댓글 알림, 읽지 않음 1개', exact: true }).click()
  await expect(panel.getByRole('alert')).toContainText('읽음 처리 재시도')
  await panel.getByRole('button', { name: /댓글작성자님/ }).click()
  await expect(bell).toBeVisible()
  await page.reload()
  await bell.click()
  await expect(panel.getByText('댓글작성자님이 댓글을 남겼습니다.')).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => (window as any).notificationSources.length))
    .toBeGreaterThan(0)
  await page.evaluate(() => (window as any).notificationSources.at(-1).onerror())
  await expect(panel.getByRole('alert')).toContainText('다시 시도')
  await panel.getByRole('button', { name: '다시 연결' }).click()
  await expect
    .poll(() => page.evaluate(() => (window as any).notificationSources.length))
    .toBeGreaterThan(1)
  await panel.getByRole('button', { name: '알림 닫기' }).click()
  await page.getByRole('button', { name: '내 정보', exact: true }).click()
  await page.getByRole('tab', { name: '정보', exact: true }).click()
  await page.getByRole('button', { name: '로그아웃', exact: true }).click()
  await expect(page.locator('.notification-bell')).toHaveCount(0)
  expect(
    await page.evaluate(() =>
      (window as any).notificationSources.every((source: any) => source.closed),
    ),
  ).toBe(true)
})

test('비로그인 방문은 SSE 연결을 만들지 않음', async ({ page }) => {
  await page.route('**/api/**', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify(
        new URL(route.request().url()).pathname === '/api/auth/me'
          ? { user: null }
          : { posts: [], total: 0, articles: [] },
      ),
    }),
  )
  await page.goto('/')
  await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible()
  expect(await page.evaluate(() => (window as any).notificationSources.length)).toBe(0)
})
