import { test, expect, type Page, type WebSocketRoute } from '@playwright/test'
import type { ChatMessage } from '../src/Components/ChatProvider'
const me = '11111111-1111-1111-1111-111111111111'
const friend = '22222222-2222-2222-2222-222222222222'
const peer = { id: friend, nickname: '대화친구', avatarUrl: null }
async function setup(
  page: Page,
  identity = me,
  friendIdentity = friend,
  sharedMessages: ChatMessage[] = [],
) {
  const me = identity,
    friend = friendIdentity
  const peer = { id: friend, nickname: '대화친구', avatarUrl: null }
  await page.addInitScript(() => {
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000))
    class FakeRecognition {
      continuous = false
      lang = ''
      onend: (() => void) | null = null
      onresult: ((event: unknown) => void) | null = null
      start() {
        Object.assign(window, { testRecognition: this })
      }
      stop() {
        this.onend?.()
      }
      abort() {
        this.onend?.()
      }
    }
    Object.assign(window, {
      SpeechRecognition: FakeRecognition,
      webkitSpeechRecognition: FakeRecognition,
    })
  })
  const messages: ChatMessage[] = sharedMessages
  const sent: Record<string, string>[] = []
  let socket: WebSocketRoute | undefined
  let loggedIn = true
  let upload: Buffer | null = null
  let failAck = false
  let rejectSend = false
  let ackDelay = 0
  let historyDelay = 0
  const requests: string[] = []
  let reads = 0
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
            message: '테스트 전송 실패',
          }),
        )
        return
      }
      let message = messages.find((m) => m.clientId === command.clientId)
      if (!message) {
        message = {
          id: String(messages.length + 1),
          clientId: command.clientId,
          senderId: me,
          recipientId: friend,
          body: command.body,
          imageUrl: command.imageId ? `/api/chat/images/${command.imageId}` : null,
          createdAt: new Date().toISOString(),
        }
        messages.push(message)
      }
      if (failAck) {
        failAck = false
        ws.close()
        return
      }
      const previousId =
        messages.filter((m) => BigInt(m.id) < BigInt(message!.id)).at(-1)?.id || '0'
      setTimeout(() => {
        ws.send(
          JSON.stringify({
            type: 'message',
            message,
            peer,
            unreadCount: 0,
            latestId: message!.id,
            through: '0',
            previousId,
          }),
        )
        ws.send(JSON.stringify({ type: 'ack', message }))
      }, ackDelay)
    })
  })
  await page.route('**/api/**', (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname
    if (path.startsWith('/api/chat/')) requests.push(`${request.method()} ${path}${url.search}`)
    const json = (value: unknown) => route.fulfill({ json: value })
    if (path === '/api/auth/me')
      return json({
        user: loggedIn
          ? {
              id: me,
              nickname: '나',
              email: 'me@example.com',
              role: 'MEMBER',
              profileCompleted: true,
              banned: false,
            }
          : null,
      })
    if (path === '/api/auth/logout') {
      loggedIn = false
      return route.fulfill({ status: 204 })
    }
    if (path === '/api/auth/csrf') return json({ headerName: 'X-CSRF-TOKEN', token: 'test-csrf' })
    if (path === '/api/chat/socket-ticket') {
      expect(request.headers()['x-csrf-token']).toBe('test-csrf')
      return json({ ticket: 'ticket' })
    }
    if (path === '/api/chat/conversations')
      return json({
        conversations:
          url.searchParams.get('q') === '없음'
            ? []
            : [{ peer, lastMessage: messages.at(-1) || null, unreadCount: 0 }],
        unreadCount: 0,
      })
    if (path === `/api/chat/${friend}/messages`) {
      if (historyDelay)
        return new Promise<void>((resolve) =>
          setTimeout(() => {
            void json({ messages, hasMore: false }).then(() => resolve())
          }, historyDelay),
        )
      const after = url.searchParams.get('after'),
        before = url.searchParams.get('before')
      const filtered = messages.filter(
        (m) =>
          (!after || BigInt(m.id) > BigInt(after)) && (!before || BigInt(m.id) < BigInt(before)),
      )
      return json({
        messages: after ? filtered.slice(0, 50) : filtered.slice(-50),
        hasMore: filtered.length > 50,
      })
    }
    if (path === `/api/chat/${friend}/read`) {
      reads++
      return route.fulfill({ status: 204 })
    }
    if (path === `/api/chat/${friend}/images`) {
      upload = request.postDataBuffer()
      return json({ id: '33333333-3333-3333-3333-333333333333' })
    }
    if (path.startsWith('/api/chat/images/'))
      return route.fulfill({
        contentType: 'image/png',
        body: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBZkAAAAASUVORK5CYII=',
          'base64',
        ),
      })
    if (path === `/api/profiles/${me}`)
      return json({
        id: me,
        nickname: '나',
        own: true,
        postCount: 0,
        friendCount: 1,
        avatarUrl: null,
        coverUrl: null,
        friendship: 'NONE',
      })
    if (path === `/api/profiles/${me}/friends`) return json({ people: [peer], total: 1 })
    if (path === '/api/auth/interests') return json({ interests: [] })
    if (path === '/api/notifications') return json({ notifications: [], unreadCount: 0 })
    if (path === '/api/notifications/stream')
      return route.fulfill({ contentType: 'text/event-stream', body: ': heartbeat\n\n' })
    if (path === '/api/news/featured') return json({ articles: [], revision: 0, updatedAt: null })
    return json({ posts: [], total: 0 })
  })
  return {
    sent,
    messages,
    requests,
    delayAck: (ms: number) => {
      ackDelay = ms
    },
    delayHistory: (ms: number) => {
      historyDelay = ms
    },
    rejectNext: () => {
      rejectSend = true
    },
    disconnect: () => socket!.close(),
    emit: (event: unknown) => socket!.send(JSON.stringify(event)),
    getUpload: () => upload,
    getReads: () => reads,
    failNext: () => {
      failAck = true
    },
    incoming: () => {
      const message: ChatMessage = {
        id: String(messages.length + 1),
        clientId: 'incoming',
        senderId: friend,
        recipientId: me,
        body: '실시간 답장',
        imageUrl: null,
        createdAt: new Date().toISOString(),
      }
      messages.push(message)
      socket!.send(
        JSON.stringify({ type: 'message', message, previousId: messages.at(-2)?.id || '0' }),
      )
    },
  }
}

test('친구 클릭, 실시간 대화·사진·음성 입력·목록·최소화', async ({ page }) => {
  const state = await setup(page)
  await page.goto('/profile')
  await page.getByRole('tab', { name: '친구', exact: true }).click()
  await page.getByRole('button', { name: '대화친구님과 대화' }).click()
  const dock = page.getByRole('dialog', { name: '대화친구님과의 대화' })
  await expect(dock).toBeVisible()
  await expect(dock.getByText('실시간 연결됨')).toBeVisible()
  const input = dock.getByRole('textbox', { name: '메시지 입력' })
  await input.fill('안녕하세요')
  await input.press('Enter')
  await expect(dock.getByRole('log').getByText('안녕하세요', { exact: true })).toBeVisible()
  state.incoming()
  await expect(dock.getByText('실시간 답장', { exact: true })).toBeVisible()
  await expect.poll(state.getReads).toBeGreaterThan(0)
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 16
    canvas.height = 16
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await dock.locator('input[type=file]').setInputFiles({
    name: 'picture.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  })
  await expect(dock.getByAltText('보낼 사진 미리보기')).toBeVisible()
  await dock.getByRole('button', { name: '메시지 전송', exact: true }).click()
  await expect(dock.getByAltText('대화에 첨부된 사진')).toBeVisible()
  await expect.poll(() => state.getUpload()?.toString('latin1')).toContain('image/webp')
  await expect(dock.locator('[data-status=pending]')).toHaveCount(0)
  await dock.getByRole('button', { name: '음성 입력', exact: true }).click()
  await page.evaluate(() => {
    const recognition = (
      window as unknown as { testRecognition: { onresult: (e: unknown) => void } }
    ).testRecognition
    recognition.onresult({
      resultIndex: 0,
      results: [
        { 0: { transcript: '음성으로 작성한 내용', confidence: 1 }, isFinal: true, length: 1 },
      ],
    })
  })
  await expect(input).toHaveValue('음성으로 작성한 내용')
  expect(state.sent).toHaveLength(2) // Speech fills the draft; it never sends automatically.
  await dock.getByRole('button', { name: '채팅창 최소화' }).click()
  const bubble = page.getByRole('button', { name: '대화친구님 채팅 열기' })
  await expect(bubble).toBeVisible()
  await bubble.click()
  await expect(dock).toBeVisible()
  await expect(input).toHaveValue('음성으로 작성한 내용')
  await page.screenshot({ path: test.info().outputPath('chat-window.png') })
  await dock.getByRole('button', { name: '대화 목록으로' }).click()
  await expect(
    page.getByRole('dialog', { name: '메시지 목록' }).getByText('대화친구', { exact: true }),
  ).toBeVisible()
  await page.getByRole('searchbox', { name: '대화 상대 검색' }).fill('없음')
  await expect(page.getByText('검색한 대화 상대가 없습니다.')).toBeVisible()
  await page.getByRole('button', { name: '채팅창 닫기' }).click()
  await page.getByRole('button', { name: '메시지', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '메시지 목록' })).toBeVisible()
})

test('모바일은 드래그 휴지통, PC는 X로 아이콘 숨기기와 대화 기록 유지', async ({
  page,
  isMobile,
}) => {
  await setup(page)
  await page.goto('/profile')
  await page.getByRole('button', { name: '메시지', exact: true }).click()
  await page.locator('.chat-thread').filter({ hasText: '대화친구' }).click()
  await page.getByRole('button', { name: '채팅창 최소화' }).click()
  const bubble = page.getByRole('button', { name: '대화친구님 채팅 열기' })
  const bounds = (await bubble.boundingBox())!
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
  await page.mouse.down()
  await page.mouse.move(bounds.x - 30, bounds.y + 30, { steps: 3 })
  if (isMobile) {
    await expect(page.getByText('여기에 놓아 숨기기')).toBeVisible()
    const trash = (await page.locator('.chat-trash').boundingBox())!
    await page.mouse.move(trash.x + trash.width / 2, trash.y + trash.height / 2, { steps: 10 })
    await page.mouse.up()
  } else {
    await expect(page.locator('.chat-trash')).toHaveCount(0)
    expect(await bubble.boundingBox()).toEqual(bounds)
    await page.mouse.up()
    await expect(bubble).toBeVisible()
    await page.getByRole('button', { name: '떠 있는 채팅 아이콘 숨기기' }).click()
  }
  await expect(bubble).toHaveCount(0)
  await expect(page.locator('.chat-trash')).toHaveCount(0)
  await page.getByRole('button', { name: '메시지', exact: true }).click()
  await expect(page.getByRole('dialog').getByText('대화친구', { exact: true })).toBeVisible()
})

test('연결 중단 후 같은 메시지 재전송은 중복되지 않음', async ({ page }) => {
  const state = await setup(page)
  await page.goto('/profile')
  await page.getByRole('button', { name: '메시지', exact: true }).click()
  await page.getByRole('button', { name: /대화친구.*대화를 시작/ }).click()
  await expect(page.getByText('실시간 연결됨', { exact: true })).toBeVisible()
  await page.getByRole('textbox', { name: '메시지 입력' }).fill('한 번만 저장')
  state.failNext()
  await page.getByRole('button', { name: '메시지 전송', exact: true }).click()
  await expect(page.getByRole('button', { name: '메시지 다시 전송' })).toBeVisible()
  await expect(page.getByText('실시간 연결됨', { exact: true })).toBeVisible()
  await expect(page.locator('[data-status=failed]')).toHaveCount(0)
  await expect(page.getByRole('log').getByText('한 번만 저장', { exact: true })).toHaveCount(1)
  await expect(page.getByRole('textbox', { name: '메시지 입력' })).toHaveValue('')
  expect(state.messages).toHaveLength(1)
  expect(state.sent).toHaveLength(1) // Reconnection recovers the stored message without resending.
})

async function openChat(page: Page) {
  await page.goto('/profile')
  await page.getByRole('button', { name: '메시지', exact: true }).click()
  await page.locator('.chat-thread').filter({ hasText: '대화친구' }).click()
  await expect(page.getByText('실시간 연결됨', { exact: true })).toBeVisible()
  await expect(page.getByRole('textbox', { name: '메시지 입력' })).toBeEnabled()
}
test('즉시 표시·입력 초기화, 연속 전송, 중복 이벤트와 HTTP 재조회 없음', async ({ page }) => {
  const state = await setup(page)
  await openChat(page)
  state.delayAck(600)
  const baseline = state.requests.filter(
    (r) => r.includes('/messages') || r.includes('/conversations'),
  ).length
  const input = page.getByRole('textbox', { name: '메시지 입력' })
  await input.fill('즉시 표시')
  await input.press('Enter')
  await expect(input).toHaveValue('')
  await expect(page.locator('[data-status=pending]').getByText('즉시 표시')).toBeVisible()
  await expect(page.getByRole('log')).not.toContainText('전송 중')
  await input.fill('연속 입력')
  await input.press('Enter')
  await expect(page.locator('[data-status=sent]')).toHaveCount(2)
  await expect(page.getByRole('log').locator('time')).toHaveCount(1)
  await expect(page.locator('.chat-message').first()).toHaveClass(/continues/)
  for (const message of state.messages) {
    state.emit({
      type: 'message',
      message,
      peer,
      unreadCount: 0,
      latestId: message.id,
      through: '0',
    })
    state.emit({ type: 'ack', message })
  }
  await expect(page.getByRole('log').getByText('즉시 표시', { exact: true })).toHaveCount(1)
  expect(
    state.requests.filter((r) => r.includes('/messages') || r.includes('/conversations')).length,
  ).toBe(baseline)
  const measures = await page.evaluate(() =>
    performance
      .getEntriesByType('measure')
      .filter((e) => e.name.startsWith('chat:'))
      .map((e) => ({ name: e.name, ms: e.duration })),
  )
  console.log('CHAT_BROWSER_TIMING', JSON.stringify(measures))
  expect(measures.find((m) => m.name === 'chat:optimistic-paint')!.ms).toBeLessThan(600)
})
test('실패한 메시지 재전송은 같은 clientId를 사용', async ({ page }) => {
  const state = await setup(page)
  await openChat(page)
  state.rejectNext()
  await page.getByRole('textbox', { name: '메시지 입력' }).fill('재시도 내용')
  await page.getByRole('button', { name: '메시지 전송', exact: true }).click()
  await expect(page.locator('[data-status=failed]')).toHaveCount(1)
  await page.getByRole('button', { name: '메시지 다시 전송' }).click()
  await expect(page.locator('[data-status=sent]')).toHaveCount(1)
  expect(state.sent[0].clientId).toBe(state.sent[1].clientId)
  expect(state.messages).toHaveLength(1)
})
test('재연결은 커서 이후 누락분을 여러 페이지로 복구', async ({ page }) => {
  const state = await setup(page)
  await openChat(page)
  state.incoming()
  await expect(page.getByText('실시간 답장', { exact: true })).toBeVisible()
  state.disconnect()
  await expect(page.getByText('실시간 연결 중…', { exact: true })).toBeVisible()
  for (let i = 0; i < 62; i++)
    state.messages.push({
      id: String(i + 2),
      clientId: `gap-${i}`,
      senderId: friend,
      recipientId: me,
      body: `누락 ${i}`,
      imageUrl: null,
      createdAt: new Date().toISOString(),
    })
  await expect(page.getByRole('log').getByText('누락 61', { exact: true })).toBeVisible()
  await expect(page.locator('[data-status=sent]')).toHaveCount(63)
  expect(state.requests.some((r) => r.endsWith('/messages?after=1'))).toBe(true)
  expect(state.requests.some((r) => r.endsWith('/messages?after=51'))).toBe(true)
})
test('이벤트만으로 목록·안 읽은 수 갱신, 오래된 읽음 이벤트 무시', async ({ page }) => {
  const state = await setup(page)
  await openChat(page)
  await page.getByRole('button', { name: '대화 목록으로' }).click()
  await expect(page.getByRole('searchbox')).toBeVisible()
  state.incoming()
  const message = state.messages[0]
  state.emit({ type: 'message', message, peer, unreadCount: 1, latestId: message.id, through: '0' })
  await expect(page.getByRole('dialog').getByText('실시간 답장', { exact: true })).toBeVisible()
  await expect(page.getByLabel('안 읽은 메시지 1개')).toBeVisible()
  state.emit({
    type: 'read',
    peerId: friend,
    unreadCount: 0,
    latestId: message.id,
    through: message.id,
  })
  state.emit({ type: 'message', message, peer, unreadCount: 1, latestId: message.id, through: '0' })
  await expect(page.getByLabel('안 읽은 메시지 1개')).toHaveCount(0)
})

test('독립 브라우저 두 개의 양방향 이벤트와 중복 메시지 처리', async ({ browser, baseURL }) => {
  const first = await browser.newContext({ baseURL }),
    second = await browser.newContext({ baseURL })
  try {
    const a = await first.newPage(),
      b = await second.newPage(),
      shared: ChatMessage[] = []
    const sa = await setup(a, me, friend, shared),
      sb = await setup(b, friend, me, shared)
    await openChat(a)
    await openChat(b)
    await a.getByRole('textbox', { name: '메시지 입력' }).fill('브라우저 A')
    await b.getByRole('textbox', { name: '메시지 입력' }).fill('브라우저 B')
    await Promise.all([
      a.getByRole('button', { name: '메시지 전송', exact: true }).click(),
      b.getByRole('button', { name: '메시지 전송', exact: true }).click(),
    ])
    await expect.poll(() => shared.length).toBe(2)
    for (const message of shared) {
      sa.emit({ type: 'message', message })
      sb.emit({ type: 'message', message })
      sa.emit({ type: 'message', message })
    }
    for (const page of [a, b]) {
      await expect(page.getByRole('log').getByText('브라우저 A', { exact: true })).toHaveCount(1)
      await expect(page.getByRole('log').getByText('브라우저 B', { exact: true })).toHaveCount(1)
    }
  } finally {
    await first.close()
    await second.close()
  }
})
test('전후 비교용 화면 표시와 HTTP 요청 측정', async ({ page }) => {
  const state = await setup(page)
  await openChat(page)
  await page.waitForTimeout(300)
  state.delayAck(600)
  state.delayHistory(300)
  const baseline = state.requests.length
  await page.getByRole('textbox', { name: '메시지 입력' }).fill('표시 시간 측정')
  await page.evaluate(() => {
    const start = performance.now()
    const observer = new MutationObserver(() => {
      if (document.querySelector('[role=log]')?.textContent?.includes('표시 시간 측정')) {
        performance.measure('benchmark:display', { start, end: performance.now() })
        observer.disconnect()
      }
    })
    observer.observe(document.querySelector('[role=log]')!, {
      childList: true,
      subtree: true,
      characterData: true,
    })
    document
      .querySelector<HTMLTextAreaElement>('[aria-label="메시지 입력"]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  })
  await expect(page.getByRole('log').getByText('표시 시간 측정', { exact: true })).toBeVisible()
  await page.waitForTimeout(1500)
  const measurements = await page.evaluate(() =>
    performance.getEntriesByName('benchmark:display').map((e) => e.duration),
  )
  const requests = state.requests.slice(baseline)
  console.log(
    'CHAT_COMPARISON',
    JSON.stringify({
      displayMs: measurements,
      historyGets: requests.filter((r) => r.startsWith('GET') && r.includes('/messages')).length,
      listGets: requests.filter((r) => r.startsWith('GET') && r.includes('/conversations')).length,
      readPosts: requests.filter((r) => r.startsWith('POST') && r.includes('/read')).length,
    }),
  )
})

test('이벤트 순서 역전 직후 연결이 끊겨도 중간 메시지는 복구', async ({ page }) => {
  const state = await setup(page)
  await openChat(page)
  state.incoming()
  await expect(page.getByText('실시간 답장', { exact: true })).toBeVisible()
  const make = (id: string, body: string): ChatMessage => ({
    id,
    clientId: `order-${id}`,
    senderId: friend,
    recipientId: me,
    body,
    imageUrl: null,
    createdAt: new Date().toISOString(),
  })
  const missing = make('2', '순서가 늦은 메시지'),
    newer = make('3', '먼저 도착한 이벤트')
  state.messages.push(missing, newer)
  state.emit({ type: 'message', message: newer, previousId: '2' })
  await expect(page.getByText('먼저 도착한 이벤트', { exact: true })).toBeVisible()
  state.disconnect()
  await expect(page.getByText('순서가 늦은 메시지', { exact: true })).toBeVisible()
  expect(state.requests.some((r) => r.endsWith('/messages?after=1'))).toBe(true)
  await expect(page.locator('[data-status=sent]')).toHaveCount(3)
  expect(await page.locator('.chat-message p').allTextContents()).toEqual([
    '실시간 답장',
    '순서가 늦은 메시지',
    '먼저 도착한 이벤트',
  ])
})

test('서버 확인 전에도 대화 목록에 메시지만 즉시 표시하고 전송 중 문구는 숨김', async ({
  page,
}) => {
  const state = await setup(page)
  await openChat(page)
  state.delayAck(2000)
  await page.getByRole('textbox', { name: '메시지 입력' }).fill('목록에도 즉시 표시')
  await page.getByRole('textbox', { name: '메시지 입력' }).press('Enter')
  await expect(page.locator('[data-status=pending]')).toHaveCount(1)
  await expect(page.getByRole('log')).not.toContainText('전송 중')
  await page.getByRole('button', { name: '대화 목록으로' }).click()
  const item = page.locator('.chat-thread').filter({ hasText: '목록에도 즉시 표시' })
  await expect(item).toBeVisible()
  await expect(item).not.toContainText('전송 중…')
  await item.click()
  await expect(
    page.locator('[data-status=sent]').filter({ hasText: '목록에도 즉시 표시' }),
  ).toHaveCount(1)
})

test('연속 메시지는 분이 달라도 붙이고 마지막 시간만 표시하며 발신자·날짜 변경은 구분', async ({
  page,
}, testInfo) => {
  const messages: ChatMessage[] = [
    [friend, '2026-12-28T09:00:00', '첫 번째 받은 메시지'],
    [friend, '2026-12-28T09:03:00', '연속 받은 메시지'],
    [me, '2026-12-28T09:04:00', '첫 번째 보낸 메시지'],
    [me, '2026-12-28T09:06:00', '연속 보낸 메시지'],
    [me, '2026-12-29T09:00:00', '다음 날 보낸 메시지'],
    [friend, '2026-12-29T09:01:00', '다시 받은 메시지'],
  ].map(([senderId, createdAt, body], i) => ({
    id: String(i + 1),
    clientId: `group-${i}`,
    senderId,
    recipientId: senderId === me ? friend : me,
    body,
    createdAt,
    imageUrl: null,
  }))
  await setup(page, me, friend, messages)
  await openChat(page)
  const rows = page.getByRole('log').locator('.chat-message')
  await expect(rows).toHaveCount(6)
  await expect(page.getByRole('log').locator('time')).toHaveCount(4)
  for (const index of [0, 2]) {
    await expect(rows.nth(index).locator('time')).toHaveCount(0)
    await expect(rows.nth(index)).toHaveClass(/continues/)
    const first = await rows.nth(index).boundingBox()
    const next = await rows.nth(index + 1).boundingBox()
    expect(next!.y - first!.y - first!.height).toBeCloseTo(4, 0)
  }
  await expect(rows.nth(1).locator('.chat-avatar')).toHaveClass(/chat-avatar-spacer/)
  await expect(rows.nth(5).locator('.chat-avatar')).not.toHaveClass(/chat-avatar-spacer/)
  for (const index of [1, 3, 4, 5]) await expect(rows.nth(index).locator('time')).toHaveCount(1)
  // Side actions must remain inside the scroll area on narrow mobile screens too.
  expect(await page.getByRole('log').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.getByRole('log').evaluate((el) => {
    el.scrollTop = 0
  })
  await page
    .getByRole('dialog', { name: '대화친구님과의 대화' })
    .screenshot({ path: testInfo.outputPath('grouped-chat.png') })
})
