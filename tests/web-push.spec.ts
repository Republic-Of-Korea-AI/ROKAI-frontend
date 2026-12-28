import { test, expect } from '@playwright/test'
test.skip(process.env.PLAYWRIGHT_PRODUCTION !== '1', 'Requires production service worker')
const owner = '11111111-1111-4111-8111-111111111111'
const peer = '22222222-2222-4222-8222-222222222222'

test('device opt-in, background worker notification, chat navigation and session cleanup', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['notifications'])
  await page.addInitScript(() => {
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000))
    let permission: NotificationPermission = 'default'
    let subscribed = false
    let requests = 0
    Object.defineProperty(Notification, 'permission', { get: () => permission, configurable: true })
    Notification.requestPermission = async () => {
      requests++
      permission = 'granted'
      return permission
    }
    const fake = {
      endpoint: 'https://fcm.googleapis.com/wp/test-device',
      options: { applicationServerKey: null },
      toJSON: () => ({
        endpoint: 'https://fcm.googleapis.com/wp/test-device',
        keys: { p256dh: 'test-public', auth: 'test-auth' },
      }),
      unsubscribe: async () => {
        subscribed = false
        return true
      },
    }
    PushManager.prototype.getSubscription = async () =>
      subscribed ? (fake as unknown as PushSubscription) : null
    PushManager.prototype.subscribe = async () => {
      subscribed = true
      return fake as unknown as PushSubscription
    }
    Object.assign(window, { permissionRequests: () => requests, subscribed: () => subscribed })
  })
  let registrations = 0
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    let json: unknown = []
    if (path === '/api/auth/me')
      json = {
        user: {
          id: owner,
          nickname: '회원',
          email: 'test@example.com',
          role: 'MEMBER',
          profileCompleted: true,
        },
      }
    if (path === '/api/auth/csrf') json = { headerName: 'X-CSRF-TOKEN', token: 'test-csrf' }
    if (path === '/api/push/config')
      json = {
        enabled: true,
        publicKey: Buffer.concat([Buffer.from([4]), Buffer.alloc(64)]).toString('base64url'),
      }
    if (path === '/api/push/subscriptions') {
      if (route.request().method() === 'POST') {
        expect(route.request().headers()['x-csrf-token']).toBe('test-csrf')
        expect(route.request().postDataJSON().ownerId).toBe(owner)
        registrations++
      }
      json = { ownerId: owner, enabled: true }
    }
    if (path === '/api/posts') json = { posts: [], total: 0 }
    if (path === '/api/news/featured') json = { articles: [], revision: 0, updatedAt: null }
    if (path === '/api/notifications') json = { notifications: [], unreadCount: 0 }
    if (path === '/api/auth/interests') json = { interests: [] }
    if (path === '/api/chat/unread') json = { unreadCount: 0 }
    if (path === `/api/profiles/${peer}`)
      json = { id: peer, nickname: '대화 상대', avatarUrl: null }
    if (path.includes('/api/chat/messages')) json = { messages: [], hasMore: false }
    await route.fulfill({ json })
  })
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await expect(page.getByRole('region', { name: '알림 설정 안내' })).toBeVisible()
  await expect(page.getByText('알림은 언제든 상단 종 버튼에서 끌 수 있어요.')).toBeVisible()
  await page.getByRole('button', { name: '댓글 알림, 읽지 않음 0개' }).click()
  await expect(page.getByRole('button', { name: '이 기기 알림 켜기' })).toBeEnabled()
  expect(await page.evaluate(() => (window as any).permissionRequests())).toBe(0)
  await page.getByRole('button', { name: '알림 허용하기', exact: true }).click()
  await expect(page.getByRole('region', { name: '알림 설정 안내' })).toHaveCount(0)
  await page.getByRole('button', { name: '댓글 알림, 읽지 않음 0개' }).click()
  await expect(page.getByRole('button', { name: '이 기기 알림 끄기' })).toBeVisible()
  expect(registrations).toBe(1)
  expect(await page.evaluate(() => (window as any).permissionRequests())).toBe(1)
  // Check persisted account ownership independently of the settings button.
  const worker = context.serviceWorkers()[0]
  expect(await worker.evaluate(() => (self as any).notificationOwner())).toBe(owner)

  const cdp = await context.newCDPSession(page)
  let registrationId = ''
  cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
    registrationId =
      registrations.find((r: { scopeURL: string }) =>
        r.scopeURL.startsWith('http://127.0.0.1:5180/'),
      )?.registrationId || registrationId
  })
  await cdp.send('ServiceWorker.enable')
  await expect.poll(() => registrationId).not.toBe('')
  const other = await context.newPage()
  await other.goto('about:blank')
  await other.bringToFront()
  const url = `/?chat=${peer}&pushOwner=${owner}`
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin: new URL(page.url()).origin,
    registrationId,
    data: JSON.stringify({ owner, tag: 'chat:15', url }),
  })
  await expect
    .poll(
      async () =>
        page.evaluate(async () =>
          (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => n.body),
        ),
      { timeout: 15000 },
    )
    .toContain('새 채팅 메시지가 도착했습니다.')
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin: new URL(page.url()).origin,
    registrationId,
    data: JSON.stringify({ owner, tag: `comment:${peer}`, url: `/posts/${peer}` }),
  })
  await expect
    .poll(
      async () =>
        page.evaluate(async () =>
          (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => n.body),
        ),
      { timeout: 15000 },
    )
    .toContain('내 글에 새 댓글이 달렸습니다.')
  // Exercise the click hand-off without requiring a physical OS notification tray.
  await worker.evaluate(
    async ({ owner, url }) => {
      const windows = await (self as any).clients.matchAll({ type: 'window' })
      windows[0].postMessage({ type: 'ROKAI_PUSH_OPEN', owner, url })
    },
    { owner, url },
  )
  await page.bringToFront()
  await expect(page.getByText('대화 상대', { exact: true }).first()).toBeVisible()
  await page.evaluate(() => window.dispatchEvent(new Event('rokai-session-invalid')))
  await expect.poll(() => page.evaluate(() => (window as any).subscribed())).toBe(false)
  await expect
    .poll(async () =>
      page.evaluate(
        async () => (await (await navigator.serviceWorker.ready).getNotifications()).length,
      ),
    )
    .toBe(0)
})

test('permission refusal stays disabled and never registers a server subscription', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000))
    Object.defineProperty(Notification, 'permission', { get: () => 'default', configurable: true })
    Notification.requestPermission = async () => 'denied'
  })
  let registrations = 0
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path === '/api/push/subscriptions') registrations++
    const json =
      path === '/api/auth/me'
        ? { user: { id: owner, nickname: '회원', role: 'MEMBER', profileCompleted: true } }
        : path === '/api/push/config'
          ? { enabled: true, publicKey: 'unused' }
          : path === '/api/notifications'
            ? { notifications: [], unreadCount: 0 }
            : path === '/api/posts'
              ? { posts: [], total: 0 }
              : path === '/api/news/featured'
                ? { articles: [], revision: 0, updatedAt: null }
                : path === '/api/auth/interests'
                  ? { interests: [] }
                  : []
    await route.fulfill({ json })
  })
  await page.goto('/')
  await page.getByRole('button', { name: '댓글 알림, 읽지 않음 0개' }).click()
  await page.getByRole('button', { name: '이 기기 알림 켜기' }).click()
  await expect(page.getByText('알림이 허용되지 않았습니다.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: '이 기기 알림 끄기' })).toHaveCount(0)
  expect(registrations).toBe(0)
})

test('granted permission defaults on, and explicit opt-out persists across reloads', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000))
    Object.defineProperty(Notification, 'permission', { get: () => 'granted', configurable: true })
    Notification.requestPermission = async () => {
      throw new Error('Unexpected permission prompt')
    }
    const fake = {
      endpoint: 'https://fcm.googleapis.com/wp/test-auto',
      options: { applicationServerKey: null },
      toJSON: () => ({
        endpoint: 'https://fcm.googleapis.com/wp/test-auto',
        keys: { p256dh: 'test-public', auth: 'test-auth' },
      }),
      unsubscribe: async () => {
        localStorage.removeItem('test-subscribed')
        return true
      },
    }
    PushManager.prototype.getSubscription = async () =>
      localStorage.getItem('test-subscribed') ? (fake as unknown as PushSubscription) : null
    PushManager.prototype.subscribe = async () => {
      localStorage.setItem('test-subscribed', 'true')
      return fake as unknown as PushSubscription
    }
  })
  let registrations = 0
  let removals = 0
  let configs = 0
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    let json: unknown = []
    if (path === '/api/auth/me')
      json = { user: { id: owner, nickname: '회원', role: 'MEMBER', profileCompleted: true } }
    if (path === '/api/auth/csrf') json = { headerName: 'X-CSRF-TOKEN', token: 'test-csrf' }
    if (path === '/api/push/config') {
      configs++
      json = {
        enabled: true,
        publicKey: Buffer.concat([Buffer.from([4]), Buffer.alloc(64)]).toString('base64url'),
      }
    }
    if (path === '/api/push/subscriptions') {
      if (route.request().method() === 'POST') registrations++
      if (route.request().method() === 'DELETE') removals++
      expect(route.request().headers()['x-csrf-token']).toBe('test-csrf')
      json = { ownerId: owner, enabled: true }
    }
    if (path === '/api/posts') json = { posts: [], total: 0 }
    if (path === '/api/news/featured') json = { articles: [], revision: 0, updatedAt: null }
    if (path === '/api/notifications') json = { notifications: [], unreadCount: 0 }
    if (path === '/api/auth/interests') json = { interests: [] }
    await route.fulfill({ json })
  })
  await page.goto('/')
  await page.getByRole('button', { name: '댓글 알림, 읽지 않음 0개' }).click()
  await expect(page.getByRole('button', { name: '이 기기 알림 끄기' })).toBeVisible()
  expect(registrations).toBe(1)
  await expect(page.getByText('채팅·댓글 알림이 켜져 있어요')).toBeVisible()
  await page
    .getByRole('region', { name: '알림 설정 안내' })
    .getByRole('button', { name: '확인', exact: true })
    .click()
  await page.reload()
  await page.getByRole('button', { name: '댓글 알림, 읽지 않음 0개' }).click()
  await expect(page.getByRole('button', { name: '이 기기 알림 끄기' })).toBeVisible()
  await expect(page.getByRole('region', { name: '알림 설정 안내' })).toHaveCount(0)
  expect(registrations).toBe(2)
  await page.getByRole('button', { name: '이 기기 알림 끄기' }).click()
  await expect(page.getByRole('button', { name: '이 기기 알림 켜기' })).toBeEnabled()
  expect(removals).toBe(1)
  expect(await page.evaluate(() => localStorage.getItem('test-subscribed'))).toBeNull()
  await page.reload()
  await page.getByRole('button', { name: '댓글 알림, 읽지 않음 0개' }).click()
  await expect(page.getByRole('button', { name: '이 기기 알림 켜기' })).toBeEnabled()
  await expect(page.getByRole('region', { name: '알림 설정 안내' })).toHaveCount(0)
  const before = configs
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(() => configs).toBeGreaterThan(before)
  await expect(page.getByRole('button', { name: '이 기기 알림 켜기' })).toBeEnabled()
  expect(registrations).toBe(2)
})
