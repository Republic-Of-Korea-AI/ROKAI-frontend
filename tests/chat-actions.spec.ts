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
  const writes: {
    body: { emoji?: string | null }
    method: string
    settle: (ok: boolean) => void
  }[] = []
  const sent: Record<string, string>[] = []
  const acknowledgements: (() => void)[] = []
  let rejectSend = false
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
    ws.onMessage((data) => {
      const command = JSON.parse(String(data))
      sent.push(command)
      if (rejectSend) {
        rejectSend = false
        ws.send(
          JSON.stringify({
            type: 'error',
            clientId: command.clientId,
            message: '전송 실패 테스트',
          }),
        )
        return
      }
      const original = messages.find((m) => m.id === command.replyToId)
      const message: ChatMessage = {
        id: String(messages.length + 1),
        senderId: me,
        recipientId: friend,
        clientId: command.clientId,
        body: command.body,
        imageUrl: null,
        createdAt: new Date().toISOString(),
        reaction: null,
        replyTo: original
          ? {
              id: original.id,
              senderId: original.senderId,
              body: original.body,
              image: !!original.imageUrl,
              deleted: false,
            }
          : null,
      }
      acknowledgements.push(() => {
        messages.push(message)
        ws.send(
          JSON.stringify({
            type: 'message',
            message,
            peer,
            peerId: friend,
            previousId: String(messages.length - 1),
            latestId: message.id,
            through: '1',
            unreadCount: 0,
          }),
        )
        ws.send(JSON.stringify({ type: 'ack', message }))
      })
    })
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
    const match = path.match(/\/messages\/(\d+)(\/reaction)?$/)
    if (match) {
      expect(req.headers()['x-csrf-token']).toBe('csrf')
      const body = req.method() === 'PUT' ? req.postDataJSON() : {}
      const gate = new Promise<boolean>((settle) =>
        writes.push({ body, method: req.method(), settle }),
      )
      if (delayed && !(await gate)) return json({ message: '처리에 실패했습니다.' }, 500)
      const m = messages.find((m) => m.id === match[1])!
      if (match[2]) {
        m.reaction = body.emoji
        m.hearted = body.emoji === '❤️'
      } else {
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
    sent,
    acknowledgements,
    rejectNext: () => {
      rejectSend = true
    },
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

test('공감 메뉴 하트 즉시 반영·연타 최종 상태·실패 복구·오래된 이벤트 무시', async ({ page }) => {
  const state = await setup(page)
  state.delay()
  const received = row(page, '1')
  const before = state.requests.filter((r) => r.startsWith('GET /api/chat/')).length
  await received.getByRole('button', { name: '공감 선택' }).click()
  await page.getByRole('button', { name: '하트', exact: true }).click()
  await expect(received.getByRole('button', { name: '하트 취소' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect.poll(() => state.writes.length).toBe(1)
  await received.getByRole('button', { name: '하트 취소' }).click()
  await expect(received.getByRole('button', { name: '하트 취소' })).toHaveCount(0)
  state.writes[0].settle(true)
  await expect.poll(() => state.writes.length).toBe(2)
  expect(state.writes[1].body).toEqual({ emoji: null })
  state.writes[1].settle(true)
  await expect.poll(() => state.messages[0].revision).toBe('2')
  await received.getByRole('button', { name: '공감 선택' }).click()
  await page.getByRole('button', { name: '하트', exact: true }).click()
  await expect.poll(() => state.writes.length).toBe(3)
  state.writes[2].settle(false)
  await expect(received.getByRole('alert')).toContainText('처리에 실패했습니다.')
  await expect(received.getByRole('button', { name: '하트 취소' })).toHaveCount(0)
  state.changed({ ...state.messages[0], hearted: true, reaction: '❤️', revision: '3' })
  state.changed({ ...state.messages[0], hearted: false, reaction: null, revision: '1' })
  await expect(received.getByRole('button', { name: '하트 취소' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(state.requests.filter((r) => r.startsWith('GET /api/chat/')).length).toBe(before)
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
  await body.dispatchEvent('pointerdown', { pointerType: 'touch', clientX: 40, clientY: 40 })
  await body.dispatchEvent('pointerup', { pointerType: 'touch', clientX: 40, clientY: 40 })
  await body.dispatchEvent('pointerdown', { pointerType: 'touch', clientX: 40, clientY: 40 })
  await body.dispatchEvent('pointerup', { pointerType: 'touch', clientX: 40, clientY: 40 })
  await expect(row(page, '1').getByRole('button', { name: '하트 취소' })).toBeVisible()
})

test('기본·추가 이모지 선택과 변경·취소, 화면 안 메뉴와 키보드 닫기', async ({ page }) => {
  const state = await setup(page)
  const received = row(page, '1')
  await received.getByText('받은 메시지', { exact: true }).dblclick()
  await expect(received.locator('.chat-reaction-badge')).toHaveCount(0)
  await received.getByRole('button', { name: '공감 선택' }).click()
  const picker = page.getByRole('dialog', { name: '메시지 공감 선택' })
  const box = await picker.boundingBox()
  expect(box!.x).toBeGreaterThanOrEqual(0)
  expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width)
  await picker.getByRole('button', { name: '웃음', exact: true }).click()
  await expect(received.getByRole('button', { name: '웃음 취소' })).toBeVisible()
  await expect.poll(() => state.messages[0].reaction).toBe('😂')
  await received.getByRole('button', { name: '공감 선택' }).click()
  await picker.getByRole('button', { name: '다른 이모지' }).click()
  await expect(picker.getByRole('button', { name: '불꽃' })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('reactions.png') })
  await picker.getByRole('button', { name: '축하', exact: true }).click()
  await expect(received.getByRole('button', { name: '축하 취소' })).toBeVisible()
  await received.getByRole('button', { name: '공감 선택' }).click()
  await picker.getByRole('button', { name: '다른 이모지' }).click()
  await picker.getByRole('button', { name: '축하', exact: true }).click()
  await expect(received.locator('.chat-reaction-badge')).toHaveCount(0)
  await received.getByRole('button', { name: '공감 선택' }).click()
  await page.keyboard.press('Escape')
  await expect(picker).toHaveCount(0)
  await expect(page.getByRole('log')).toBeVisible()
  await expect(received.getByRole('button', { name: '공감 선택' })).toBeFocused()
  await received.getByRole('button', { name: '공감 선택' }).click()
  await page.getByRole('textbox', { name: '메시지 입력' }).click()
  await expect(picker).toHaveCount(0)
})

test('모바일 길게 누르기와 이동 취소를 구분하고 두 번 탭으로 하트', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile', '터치 브라우저 전용')
  const state = await setup(page)
  const body = row(page, '1').getByText('받은 메시지', { exact: true })
  const point = { pointerType: 'touch', clientX: 60, clientY: 60 }
  await body.dispatchEvent('pointerdown', point)
  await expect(page.getByRole('dialog', { name: '메시지 공감 선택' })).toBeVisible()
  await body.dispatchEvent('pointerup', point)
  expect(state.writes).toHaveLength(0)
  await page.getByRole('button', { name: '좋아요', exact: true }).click()
  await expect(row(page, '1').getByRole('button', { name: '좋아요 취소' })).toBeVisible()
  await body.dispatchEvent('pointerdown', point)
  await body.dispatchEvent('pointermove', { ...point, clientY: 90 })
  await page.waitForTimeout(500)
  await body.dispatchEvent('pointerup', { ...point, clientY: 90 })
  await expect(page.getByRole('dialog', { name: '메시지 공감 선택' })).toHaveCount(0)
  await body.dispatchEvent('pointerdown', point)
  await body.dispatchEvent('pointercancel', point)
  await page.waitForTimeout(500)
  await expect(page.getByRole('dialog', { name: '메시지 공감 선택' })).toHaveCount(0)
  for (let n = 0; n < 2; n++) {
    await body.dispatchEvent('pointerdown', point)
    await body.dispatchEvent('pointerup', point)
  }
  await expect(row(page, '1').getByRole('button', { name: '하트 취소' })).toBeVisible()
})

test('답장 즉시 표시·입력 초기화·실패 재시도 시 원문 및 clientId 유지·중복 표시 방지', async ({
  page,
}) => {
  const state = await setup(page)
  await row(page, '1').getByRole('button', { name: '메시지에 답장' }).click()
  const composerQuote = page.getByLabel('답장 작성 중')
  await expect(composerQuote).toContainText('받은 메시지')
  await expect(page.getByRole('textbox', { name: '메시지 입력' })).toBeFocused()
  await composerQuote.getByRole('button', { name: '답장 취소' }).click()
  await expect(composerQuote).toHaveCount(0)
  await row(page, '1').getByRole('button', { name: '메시지에 답장' }).click()
  const before = state.requests.filter((r) => r.startsWith('GET /api/chat/')).length
  state.rejectNext()
  await page.getByRole('textbox', { name: '메시지 입력' }).fill('인용한 답변')
  await page.getByRole('button', { name: '메시지 전송' }).click()
  await expect(page.getByRole('textbox', { name: '메시지 입력' })).toHaveValue('')
  await expect(composerQuote).toHaveCount(0)
  const draft = page
    .locator('.chat-message')
    .filter({ has: page.getByText('인용한 답변', { exact: true }) })
  await expect(draft.getByLabel('답장 원문')).toContainText('받은 메시지')
  await expect(draft).toHaveAttribute('data-status', 'failed')
  await draft.getByRole('button', { name: '메시지 다시 전송' }).click()
  await expect(draft).toHaveAttribute('data-status', 'pending')
  await expect.poll(() => state.sent.length).toBe(2)
  expect(state.sent[1].clientId).toBe(state.sent[0].clientId)
  expect(state.sent[1].replyToId).toBe('1')
  state.acknowledgements[0]()
  await expect(draft).toHaveAttribute('data-status', 'sent')
  await expect(draft).toHaveCount(1)
  await expect(draft.getByLabel('답장 원문')).toContainText('대화친구에게 답장')
  expect(state.requests.filter((r) => r.startsWith('GET /api/chat/')).length).toBe(before)
  state.changed({
    ...state.messages[0],
    body: '',
    deletedAt: new Date().toISOString(),
    revision: '9',
  })
  await expect(draft.getByLabel('답장 원문')).toContainText('삭제된 메시지입니다.')
  await expect(draft.getByLabel('답장 원문')).not.toContainText('받은 메시지')
})

test('내 메시지 답장과 낙관적 원문 삭제 롤백, 재연결 삭제 인용 반영', async ({ page }) => {
  const state = await setup(page)
  await row(page, '2').getByRole('button', { name: '메시지에 답장' }).click()
  await page.getByRole('textbox', { name: '메시지 입력' }).fill('내 글에 답장')
  await page.getByRole('button', { name: '메시지 전송' }).click()
  await expect.poll(() => state.acknowledgements.length).toBe(1)
  state.acknowledgements[0]()
  const quote = row(page, '3').getByLabel('답장 원문')
  await expect(quote).toContainText('나에게 답장')
  state.delay()
  await row(page, '2').getByRole('button', { name: '메시지 삭제' }).click()
  await expect(quote).toContainText('삭제된 메시지입니다.')
  await expect.poll(() => state.writes.length).toBe(1)
  state.writes[0].settle(false)
  await expect(quote).toContainText('보낸 메시지')
  state.close()
  Object.assign(state.messages[1], { deletedAt: new Date().toISOString(), body: '', revision: '4' })
  state.revision(4)
  await expect(quote).toContainText('삭제된 메시지입니다.')
})
