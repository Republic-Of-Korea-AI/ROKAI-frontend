import { test, expect, type Page, type WebSocketRoute } from '@playwright/test'
import type { ChatMessage } from '../src/Components/ChatProvider'
const me = '11111111-1111-1111-1111-111111111111'
const friend = '22222222-2222-2222-2222-222222222222'
const peer = { id: friend, nickname: '대화친구', avatarUrl: null }
async function setup(page: Page) {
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
  const messages: ChatMessage[] = []
  const sent: Record<string, string>[] = []
  let socket: WebSocketRoute | undefined
  let loggedIn = true
  let upload: Buffer | null = null
  let failAck = false
  let reads = 0
  await page.routeWebSocket('**/api/chat/socket?*', (ws) => {
    socket = ws
    ws.send(JSON.stringify({ type: 'ready' }))
    ws.onMessage((data) => {
      const command = JSON.parse(String(data))
      sent.push(command)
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
      ws.send(JSON.stringify({ type: 'ack', message }))
    })
  })
  await page.route('**/api/**', (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname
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
    if (path === `/api/chat/${friend}/messages`) return json({ messages, hasMore: false })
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
      socket!.send(JSON.stringify({ type: 'message', message }))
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
  expect(state.getUpload()?.toString('latin1')).toContain('image/webp')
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
  await page.getByRole('searchbox', { name: '대화할 친구 검색' }).fill('없음')
  await expect(page.getByText('검색한 친구가 없습니다.')).toBeVisible()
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
  await page.getByRole('button', { name: /대화친구.*대화를 시작/ }).click()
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
  await page.getByRole('button', { name: '메시지 다시 전송' }).click()
  await expect(page.getByRole('textbox', { name: '메시지 입력' })).toHaveValue('')
  expect(state.messages).toHaveLength(1)
  expect(state.sent[0].clientId).toBe(state.sent[1].clientId)
})
