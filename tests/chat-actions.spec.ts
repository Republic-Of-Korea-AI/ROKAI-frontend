import { expect, test, type Page, type WebSocketRoute } from '@playwright/test'
import type { ChatMessage } from '../src/Components/ChatProvider'
const me = '11111111-1111-1111-1111-111111111111'
const friend = '22222222-2222-2222-2222-222222222222'
const peer = { id: friend, nickname: '대화친구', avatarUrl: null }
async function setup(page: Page, age = 0) {
  const now = Date.now()
  const messages: ChatMessage[] = [
    {
      id: '1',
      clientId: 'a',
      senderId: friend,
      recipientId: me,
      body: '받은 메시지',
      imageUrl: null,
      createdAt: new Date(now - 10000).toISOString(),
      revision: '0',
      hearted: false,
    },
    {
      id: '2',
      clientId: 'b',
      senderId: me,
      recipientId: friend,
      body: '보낸 메시지',
      imageUrl: null,
      createdAt: new Date(now - age).toISOString(),
      revision: '0',
      hearted: false,
    },
  ]
  let socket: WebSocketRoute
  let peerRead = '0',
    revision = 0
  let delayed = false
  const writes: { body: { enabled?: boolean }; method: string; settle: (ok: boolean) => void }[] =
    []
  const requests: string[] = []
  const emit = (event: unknown) => socket.send(JSON.stringify(event))
  const changed = (m: ChatMessage) =>
    emit({
      type: 'message-updated',
      message: m,
      peerId: friend,
      peer,
      unreadCount: 0,
      latestId: '2',
      through: '1',
      peerReadThrough: peerRead,
      changeCursor: String(revision),
    })
  await page.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
  await page.routeWebSocket('**/api/chat/socket?*', (ws) => {
    socket = ws
    ws.send(JSON.stringify({ type: 'ready' }))
  })
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname
    requests.push(`${req.method()} ${path}${url.search}`)
    const json = (data: unknown, status = 200) => route.fulfill({ json: data, status })
    if (path === '/api/auth/me')
      return json({ user: { id: me, nickname: '나', role: 'MEMBER', profileCompleted: true } })
    if (path === '/api/auth/csrf') return json({ token: 'csrf', headerName: 'X-CSRF-TOKEN' })
    if (path === '/api/auth/interests') return json({ interests: [] })
    if (path === '/api/news/featured') return json({ articles: [] })
    if (path.endsWith('/preview') || path === '/api/posts/announcements') return json([])
    if (path.startsWith('/api/posts')) return json({ posts: [], total: 0 })
    if (path === '/api/notifications') return json({ notifications: [], unreadCount: 0 })
    if (path === '/api/notifications/stream')
      return route.fulfill({ contentType: 'text/event-stream', body: ': heartbeat\n\n' })
    if (path === '/api/chat/socket-ticket') return json({ ticket: 'test' })
    if (path === '/api/chat/requests')
      return json({ requests: [], incomingCount: 0, hasMore: false })
    if (path === '/api/chat/conversations')
      return json({
        conversations: [{ peer, lastMessage: messages[1], unreadCount: 0 }],
        unreadCount: 0,
      })
    if (path === `/api/chat/${friend}/messages`)
      return json({
        messages: url.searchParams.has('after') ? [] : messages,
        hasMore: false,
        peerReadThrough: peerRead,
        changeCursor: String(revision),
        serverNow: new Date(now).toISOString(),
      })
    if (path === `/api/chat/${friend}/state`)
      return json({
        messages: messages.filter(
          (m) => BigInt(m.revision || '0') > BigInt(url.searchParams.get('after') || '0'),
        ),
        hasMore: false,
        peerReadThrough: peerRead,
        changeCursor: String(revision),
        serverNow: new Date(now).toISOString(),
      })
    if (path.endsWith('/read')) return route.fulfill({ status: 204 })
    const match = path.match(/\/messages\/(\d+)(\/heart)?$/)
    if (match) {
      expect(req.headers()['x-csrf-token']).toBe('csrf')
      const body = req.method() === 'PUT' ? req.postDataJSON() : {}
      const gate = new Promise<boolean>((settle) =>
        writes.push({ body, method: req.method(), settle }),
      )
      if (delayed && !(await gate)) return json({ message: '처리에 실패했습니다.' }, 500)
      const m = messages.find((m) => m.id === match[1])!
      if (match[2]) m.hearted = body.enabled
      else {
        m.body = ''
        m.imageUrl = null
        m.deletedAt = new Date(now).toISOString()
        m.hearted = false
      }
      m.revision = String(++revision)
      changed(m)
      return json(m)
    }
    return json({}, 404)
  })
  await page.goto('/')
  await page.getByRole('button', { name: '메시지', exact: true }).click()
  await page.locator('.chat-thread').click()
  await expect(page.getByRole('log').getByText('보낸 메시지', { exact: true })).toBeVisible()
  await expect.poll(() => requests.filter((r) => r.includes('/state?')).length).toBe(1)
  return {
    messages,
    requests,
    writes,
    emit,
    changed,
    delay: () => {
      delayed = true
    },
    close: () => socket.close(),
    read: (v: string) => {
      peerRead = v
    },
    revision: (v: number) => {
      revision = v
    },
  }
}
const row = (page: Page, id: string) => page.locator(`[data-message-id="${id}"]`)

test('읽기 전 1 표시, 읽음 이벤트 즉시 반영 및 오래된 읽음 이벤트 무시', async ({ page }) => {
  const state = await setup(page)
  await expect(row(page, '2').getByLabel('상대방이 읽지 않음')).toHaveText('1')
  state.emit({
    type: 'read',
    peerId: friend,
    peerReadThrough: '2',
    unreadCount: 0,
    latestId: '2',
    through: '1',
  })
  await expect(row(page, '2').getByLabel('상대방이 읽지 않음')).toHaveCount(0)
  state.emit({
    type: 'read',
    peerId: friend,
    peerReadThrough: '0',
    unreadCount: 0,
    latestId: '2',
    through: '1',
  })
  await expect(row(page, '2').getByLabel('상대방이 읽지 않음')).toHaveCount(0)
})

test('더블클릭 하트 즉시 반영·연타 최종 상태·실패 복구·오래된 이벤트 무시', async ({ page }) => {
  const state = await setup(page)
  state.delay()
  const received = row(page, '1')
  const before = state.requests.filter((r) => r.startsWith('GET')).length
  await received.getByText('받은 메시지', { exact: true }).dblclick()
  await expect(received.getByRole('button', { name: '하트 취소' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect.poll(() => state.writes.length).toBe(1)
  await received.getByRole('button', { name: '하트 취소' }).click()
  await expect(received.getByRole('button', { name: '하트 추가' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  state.writes[0].settle(true)
  await expect.poll(() => state.writes.length).toBe(2)
  expect(state.writes[1].body).toEqual({ enabled: false })
  state.writes[1].settle(true)
  await expect.poll(() => state.messages[0].revision).toBe('2')
  await received.getByRole('button', { name: '하트 추가' }).click()
  await expect.poll(() => state.writes.length).toBe(3)
  state.writes[2].settle(false)
  await expect(received.getByRole('alert')).toContainText('처리에 실패했습니다.')
  await expect(received.getByRole('button', { name: '하트 추가' })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  state.changed({ ...state.messages[0], hearted: true, revision: '3' })
  state.changed({ ...state.messages[0], hearted: false, revision: '1' })
  await expect(received.getByRole('button', { name: '하트 취소' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(state.requests.filter((r) => r.startsWith('GET')).length).toBe(before)
})

test('내 메시지 삭제 즉시 표시·실패 복구·상대 하트 수신과 재연결 변경 복구', async ({ page }) => {
  const state = await setup(page)
  state.delay()
  const own = row(page, '2')
  state.changed({ ...state.messages[1], hearted: true, revision: '1' })
  await expect(own.getByLabel('상대방의 하트')).toBeVisible()
  await own.getByRole('button', { name: '메시지 삭제' }).click()
  await expect(own.getByText('삭제된 메시지입니다.')).toBeVisible()
  await expect.poll(() => state.writes.length).toBe(1)
  state.writes[0].settle(false)
  await expect(own.getByText('보낸 메시지', { exact: true })).toBeVisible()
  await expect(own.getByRole('alert')).toContainText('처리에 실패했습니다.')
  await own.getByRole('button', { name: '메시지 삭제' }).click()
  await expect.poll(() => state.writes.length).toBe(2)
  state.writes[1].settle(true)
  await expect(own.getByText('삭제된 메시지입니다.')).toBeVisible()
  state.changed({ ...state.messages[1], body: '오래된 본문', deletedAt: null, revision: '0' })
  await expect(own.getByText('오래된 본문')).toHaveCount(0)
  state.close()
  state.messages[0].hearted = true
  state.messages[0].revision = '3'
  state.revision(3)
  state.read('2')
  await expect
    .poll(() => state.requests.filter((r) => r.includes('/state?')).length)
    .toBeGreaterThan(1)
  await expect(row(page, '1').getByRole('button', { name: '하트 취소' })).toBeVisible()
})

test('5분 경계에서 삭제 버튼 사라지고 모바일 두 번 탭도 하트 토글', async ({ page }) => {
  await page.clock.install({ time: new Date() })
  await setup(page, 299000)
  await expect(row(page, '2').getByRole('button', { name: '메시지 삭제' })).toBeVisible()
  await page.clock.fastForward(1500)
  await expect(row(page, '2').getByRole('button', { name: '메시지 삭제' })).toHaveCount(0)
  const body = row(page, '1').getByText('받은 메시지', { exact: true })
  await body.dispatchEvent('pointerup', { pointerType: 'touch' })
  await body.dispatchEvent('pointerup', { pointerType: 'touch' })
  await expect(row(page, '1').getByRole('button', { name: '하트 취소' })).toBeVisible()
})
