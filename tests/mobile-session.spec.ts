import { test, expect } from '@playwright/test'

test('모바일만 로그인 유지 등록, SSE 인증 갱신 성공은 로그인·기기 구독을 유지하고 실제 만료는 해제', async ({
  page,
  isMobile,
}) => {
  let enrolled = 0
  let expired = false
  await page.addInitScript(() => {
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000))
    class Source extends EventTarget {
      static all: Source[] = []
      onerror: (() => void) | null = null
      constructor() {
        super()
        Source.all.push(this)
      }
      close() {}
    }
    Object.assign(window, { EventSource: Source, sources: Source.all, invalidations: 0 })
    window.addEventListener('rokai-session-invalid', () => {
      ;(window as any).invalidations++
    })
  })
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/auth/me')
      return route.fulfill({
        json: {
          user: expired
            ? null
            : {
                id: 'mobile-owner',
                nickname: '로그인 유지 회원',
                email: 'member@example.com',
                role: 'MEMBER',
                profileCompleted: true,
              },
        },
      })
    if (path === '/api/auth/csrf')
      return route.fulfill({ json: { headerName: 'X-CSRF-TOKEN', token: 'csrf-test' } })
    if (path === '/api/auth/mobile-session') {
      expect(route.request().method()).toBe('POST')
      expect(route.request().headers()['x-csrf-token']).toBe('csrf-test')
      enrolled++
      return route.fulfill({ json: { enabled: true } })
    }
    if (path === '/api/notifications')
      return route.fulfill({ json: { notifications: [], unreadCount: 0 } })
    if (path === '/api/news/featured')
      return route.fulfill({ json: { articles: [], revision: 0, updatedAt: null } })
    if (path === '/api/auth/interests') return route.fulfill({ json: { interests: [] } })
    if (path === '/api/posts/announcements' || path.endsWith('/preview'))
      return route.fulfill({ json: [] })
    return route.fulfill({ json: { posts: [], total: 0 } })
  })
  await page.goto('/')
  await expect(page.getByRole('button', { name: '내 정보', exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => (window as any).sources.length)).toBeGreaterThan(0)
  if (isMobile) await expect.poll(() => enrolled).toBe(1)
  else expect(enrolled).toBe(0)
  const before = await page.evaluate(() => (window as any).sources.length)
  await page.evaluate(() =>
    (window as any).sources.at(-1).dispatchEvent(new Event('session-expired')),
  )
  await expect
    .poll(() => page.evaluate(() => (window as any).sources.length))
    .toBeGreaterThan(before)
  expect(await page.evaluate(() => (window as any).invalidations)).toBe(0)
  await expect(page.getByRole('button', { name: '내 정보', exact: true })).toBeVisible()
  expired = true
  await page.evaluate(() =>
    (window as any).sources.at(-1).dispatchEvent(new Event('session-expired')),
  )
  await expect.poll(() => page.evaluate(() => (window as any).invalidations)).toBe(1)
  await expect(page.getByRole('button', { name: '로그인', exact: true })).toBeVisible()
})
