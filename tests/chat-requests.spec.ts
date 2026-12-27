import { test, expect, type Page, type WebSocketRoute } from '@playwright/test'

const alice = '11111111-1111-1111-1111-111111111111'
const bob = '22222222-2222-2222-2222-222222222222'
const carol = '33333333-3333-3333-3333-333333333333'
const people = Object.fromEntries(
  [
    [alice, '신청회원'],
    [bob, '글작성자'],
    [carol, '댓글작성자'],
  ].map(([id, nickname]) => [id, { id, nickname, avatarUrl: null }]),
)
const pair = (a: string, b: string) => [a, b].sort().join(':')
function state() {
  return {
    friend: new Map<string, { sender: string; accepted: boolean }>([
      [pair(alice, carol), { sender: alice, accepted: true }],
    ]),
    requests: new Map<string, { id: string; sender: string; recipient: string; status: string }>(),
    sockets: new Map<string, WebSocketRoute>(),
    messages: [] as any[],
    writes: [] as string[],
    reads: [] as string[],
    serial: 0,
  }
}
type State = ReturnType<typeof state>
function access(s: State, me: string, peer: string) {
  const f = s.friend.get(pair(me, peer)),
    r = s.requests.get(pair(me, peer))
  const friendship = f?.accepted
    ? 'FRIEND'
    : f
      ? f.sender === me
        ? 'OUTGOING'
        : 'INCOMING'
      : 'NONE'
  return {
    peer: people[peer],
    friendship,
    requestId: r?.id || null,
    status: f?.accepted
      ? 'FRIEND'
      : r?.status === 'ACCEPTED'
        ? 'ACCEPTED'
        : r?.status === 'PENDING'
          ? r.sender === me
            ? 'OUTGOING'
            : 'INCOMING'
          : 'NONE',
  }
}
function notify(s: State, ids: string[], conversationsChanged = false) {
  for (const id of ids)
    s.sockets.get(id)?.send(JSON.stringify({ type: 'requests-changed', conversationsChanged }))
}
async function setup(page: Page, me: string | null, s: State) {
  await page.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
  const post = {
    id: 'post-1',
    board: 'free',
    authorId: bob,
    author: people[bob].nickname,
    title: '회원과 대화하기',
    content: '본문',
    createdAt: new Date().toISOString(),
    likes: 0,
    commentCount: 1,
    comments: [
      {
        id: 'comment-1',
        authorId: carol,
        author: people[carol].nickname,
        content: '댓글 본문',
        createdAt: new Date().toISOString(),
      },
    ],
  }
  await page.routeWebSocket('**/api/chat/socket?*', (ws) => {
    s.sockets.set(me!, ws)
    ws.send(JSON.stringify({ type: 'ready' }))
    ws.onMessage((raw) => {
      const command = JSON.parse(String(raw))
      if (!['FRIEND', 'ACCEPTED'].includes(access(s, me!, command.peerId).status)) {
        ws.send(
          JSON.stringify({
            type: 'error',
            clientId: command.clientId,
            message: '수락이 필요합니다.',
          }),
        )
        return
      }
      const previous = s.messages.at(-1)?.id || '0'
      const message = {
        id: String(s.messages.length + 1),
        clientId: command.clientId,
        senderId: me,
        recipientId: command.peerId,
        body: command.body,
        imageUrl: null,
        createdAt: new Date().toISOString(),
      }
      s.messages.push(message)
      ws.send(
        JSON.stringify({
          type: 'ack',
          message,
          peer: people[command.peerId],
          peerId: command.peerId,
          unreadCount: 0,
          latestId: message.id,
          through: '0',
          previousId: previous,
        }),
      )
      s.sockets.get(command.peerId)?.send(
        JSON.stringify({
          type: 'message',
          message,
          peer: people[me!],
          peerId: me,
          unreadCount: 1,
          latestId: message.id,
          through: '0',
          previousId: previous,
        }),
      )
    })
  })
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname,
      method = req.method()
    const json = (value: unknown, status = 200) => route.fulfill({ json: value, status })
    s.reads.push(`${me}:${method}:${path}`)
    if (path === '/api/auth/me')
      return json({
        user: me ? { ...people[me], role: 'MEMBER', banned: false, profileCompleted: true } : null,
      })
    if (path === '/api/auth/csrf') return json({ token: 'csrf', headerName: 'X-CSRF-TOKEN' })
    if (path === '/api/auth/interests') return json({ interests: [] })
    if (path === '/api/news/featured') return json({ articles: [], revision: 0 })
    if (path === '/api/posts/announcements' || path.endsWith('/preview')) return json([])
    if (path === '/api/posts') return json({ posts: [post], total: 1 })
    if (path === '/api/posts/post-1') return json(post)
    if (path === '/api/notifications') return json({ items: [], unreadCount: 0 })
    if (path === '/api/chat/socket-ticket') return json({ ticket: 'test' })
    if (path === '/api/chat/requests') {
      const pending = [...s.requests.values()].filter((r) => r.status === 'PENDING')
      const incomingCount = pending.filter((r) => r.recipient === me).length
      const incoming = url.searchParams.get('direction') !== 'outgoing'
      return json({
        requests: pending
          .filter((r) => (incoming ? r.recipient === me : r.sender === me))
          .map((r) => ({
            id: r.id,
            peer: people[incoming ? r.sender : r.recipient],
            createdAt: new Date().toISOString(),
          })),
        incomingCount,
        hasMore: false,
      })
    }
    const permission = path.match(/^\/api\/chat\/([^/]+)\/access$/)
    if (permission) return json(access(s, me!, permission[1]))
    const friend = path.match(/^\/api\/profiles\/([^/]+)\/friend$/)
    if (friend && method === 'PUT') {
      s.writes.push('friend')
      const action = req.postDataJSON().action
      if (action === 'cancel') s.friend.delete(pair(me!, friend[1]))
      else s.friend.set(pair(me!, friend[1]), { sender: me!, accepted: action === 'accept' })
      notify(s, [me!, friend[1]], action === 'accept')
      return json({ friendship: access(s, me!, friend[1]).friendship })
    }
    const request = path.match(/^\/api\/chat\/requests\/([^/]+)$/)
    if (request && method === 'PUT') {
      const peer = request[1],
        body = req.postDataJSON(),
        key = pair(me!, peer)
      s.writes.push(body.action)
      let r = s.requests.get(key)
      if (body.action === 'request') {
        if (!r || !['PENDING', 'ACCEPTED'].includes(r.status)) {
          r = { id: `request-${++s.serial}`, sender: me!, recipient: peer, status: 'PENDING' }
          s.requests.set(key, r)
        }
      } else if (!r || r.id !== body.requestId)
        return json({ message: '신청 상태가 변경되었습니다.' }, 409)
      else
        r.status =
          body.action === 'accept'
            ? 'ACCEPTED'
            : body.action === 'decline'
              ? 'DECLINED'
              : 'CANCELLED'
      notify(s, [me!, peer], body.action === 'accept')
      return json(access(s, me!, peer))
    }
    if (path === '/api/chat/conversations') {
      const conversations = Object.keys(people)
        .filter((id) => id !== me && ['FRIEND', 'ACCEPTED'].includes(access(s, me!, id).status))
        .map((id) => ({
          peer: people[id],
          lastMessage:
            s.messages.filter((m) => pair(m.senderId, m.recipientId) === pair(me!, id)).at(-1) ||
            null,
          unreadCount: 0,
        }))
      return json({ conversations, unreadCount: 0, unreadByPeer: {} })
    }
    const history = path.match(/^\/api\/chat\/([^/]+)\/messages$/)
    if (history) {
      if (!['FRIEND', 'ACCEPTED'].includes(access(s, me!, history[1]).status))
        return json({ message: '수락이 필요합니다.' }, 403)
      return json({
        messages: s.messages.filter(
          (m) => pair(m.senderId, m.recipientId) === pair(me!, history[1]),
        ),
        hasMore: false,
      })
    }
    if (path.endsWith('/read')) return route.fulfill({ status: 204 })
    return json({}, 404)
  })
}

async function authorMenu(page: Page) {
  await page
    .locator('.detail-author')
    .getByRole('button', { name: '글작성자님 친구·채팅 메뉴' })
    .click()
  return page.getByRole('dialog', { name: '글작성자님과 연결' })
}

test('non-friend request is accepted in another browser before real-time chat opens', async ({
  page,
  browser,
}) => {
  const s = state()
  const context = await browser.newContext({ viewport: page.viewportSize()! })
  const recipient = await context.newPage()
  try {
    await setup(page, alice, s)
    await setup(recipient, bob, s)
    await page.goto('/posts/post-1')
    await recipient.goto('/posts/post-1')
    const menu = await authorMenu(page)
    await menu.getByRole('button', { name: '채팅 신청', exact: true }).click()
    await expect(menu).toContainText('상대방의 수락을 기다리고')
    await expect(page.getByRole('textbox', { name: '메시지 입력', exact: true })).toHaveCount(0)
    expect(s.reads.some((path) => path.includes(`${bob}/messages`))).toBe(false)
    await recipient.getByRole('button', { name: '메시지', exact: true }).click()
    await recipient.getByRole('tab', { name: /받은 신청/ }).click()
    await expect(recipient.getByRole('tabpanel', { name: '받은 채팅 신청' })).toContainText(
      '신청회원',
    )
    await recipient.getByRole('button', { name: '수락하고 대화' }).click()
    await expect(recipient.getByRole('dialog', { name: '신청회원님과의 대화' })).toBeVisible()
    await menu.getByRole('button', { name: '채팅하기', exact: true }).click()
    await page
      .getByRole('textbox', { name: '메시지 입력', exact: true })
      .fill('친구가 아니어도 수락 후 대화')
    await page.getByRole('textbox', { name: '메시지 입력', exact: true }).press('Enter')
    await expect(recipient.locator('.chat-message')).toContainText('친구가 아니어도 수락 후 대화')
    await expect(page.locator('.chat-message')).toHaveAttribute('data-status', 'sent')
    expect(s.friend.has(pair(alice, bob))).toBe(false)
    expect(s.messages).toHaveLength(1)
  } finally {
    await context.close()
  }
})

test('post author supports friend requests; friend comment author opens chat immediately', async ({
  page,
}) => {
  const s = state()
  await setup(page, alice, s)
  await page.goto('/free')
  await page
    .locator('.post-row-wrap')
    .getByRole('button', { name: '글작성자님 친구·채팅 메뉴' })
    .click()
  const menu = page.getByRole('dialog', { name: '글작성자님과 연결' })
  await menu.getByRole('button', { name: '친구 신청', exact: true }).click()
  await expect(menu.getByRole('button', { name: '친구 신청 취소' })).toBeVisible()
  await menu.getByRole('button', { name: '친구 신청 취소' }).click()
  await expect(menu.getByRole('button', { name: '친구 신청', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('heading', { name: '회원과 대화하기' }).click()
  await page
    .locator('.comment')
    .getByRole('button', { name: '댓글작성자님 친구·채팅 메뉴' })
    .click()
  const commentMenu = page.getByRole('dialog', { name: '댓글작성자님과 연결' })
  await expect(commentMenu.getByRole('button', { name: '이미 친구입니다' })).toBeDisabled()
  const bounds = await commentMenu.boundingBox()
  expect(bounds!.x).toBeGreaterThanOrEqual(0)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width)
  await commentMenu.getByRole('button', { name: '채팅하기', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '댓글작성자님과의 대화' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: '메시지 입력', exact: true })).toBeEnabled()
  expect(s.writes).toEqual(['friend', 'friend'])
})

test('outgoing requests can be cancelled and incoming requests declined', async ({ page }) => {
  const s = state()
  await setup(page, alice, s)
  await page.goto('/posts/post-1')
  const menu = await authorMenu(page)
  await menu.getByRole('button', { name: '채팅 신청', exact: true }).click()
  await expect(menu.getByRole('button', { name: '채팅 신청 취소' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '메시지', exact: true }).click()
  await page.getByRole('tab', { name: '보낸 신청' }).click()
  await page.getByRole('button', { name: '신청 취소', exact: true }).click()
  await expect(page.getByText('보낸 채팅 신청이 없습니다.')).toBeVisible()
  s.requests.set(pair(alice, bob), {
    id: 'incoming',
    sender: bob,
    recipient: alice,
    status: 'PENDING',
  })
  notify(s, [alice])
  await page.getByRole('tab', { name: /받은 신청/ }).click()
  await page.getByRole('button', { name: '거절', exact: true }).click()
  await expect(page.getByText('받은 채팅 신청이 없습니다.')).toBeVisible()
  expect(s.requests.get(pair(alice, bob))!.status).toBe('DECLINED')
  await expect(page.getByRole('textbox', { name: '메시지 입력', exact: true })).toHaveCount(0)
})

test('guests and own authors do not show relationship action menus', async ({ page }) => {
  const s = state()
  await setup(page, null, s)
  await page.goto('/posts/post-1')
  await expect(page.getByRole('heading', { name: '회원과 대화하기' })).toBeVisible()
  await expect(page.locator('.member-actions-trigger')).toHaveCount(0)
  await page.unroute('**/api/**')
  await setup(page, bob, s)
  await page.reload()
  await expect(page.locator('.comment .member-actions-trigger')).toHaveCount(1)
  await expect(page.locator('.detail-author .member-actions-trigger')).toHaveCount(0)
})

test('작성자 메뉴 친구 신청은 지연 응답 전에 표시되고 실패 시 복구·재시도', async ({ page }) => {
  const s = state()
  await setup(page, alice, s)
  let release!: () => void
  let attempts = 0
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route(`**/api/profiles/${bob}/friend`, async (route) => {
    attempts++
    if (attempts > 1) return route.fallback()
    await gate
    return route.fulfill({ status: 500, json: { message: '신청 저장 실패' } })
  })
  await page.goto('/free')
  const trigger = page
    .locator('.post-row-wrap')
    .getByRole('button', { name: '글작성자님 친구·채팅 메뉴' })
  await trigger.click()
  const menu = page.getByRole('dialog', { name: '글작성자님과 연결' })
  await menu.getByRole('button', { name: '친구 신청', exact: true }).click()
  await expect(menu.getByText('친구 신청됨 · 수락 대기')).toBeVisible()
  await expect(menu.getByRole('button', { name: '친구 신청 취소' })).toBeEnabled()
  await expect(page.locator('.loading-spinner-viewport')).toHaveCount(0)
  await expect.poll(() => attempts).toBe(1)
  release()
  await expect(menu.getByRole('button', { name: '친구 신청', exact: true })).toBeEnabled()
  await expect(page.getByRole('alert')).toContainText('신청 저장 실패')
  await page.getByRole('button', { name: '다시 시도', exact: true }).click()
  await expect.poll(() => attempts).toBe(2)
  await expect(page.getByRole('alert')).toHaveCount(0)
  await trigger.click()
  await expect(menu.getByRole('button', { name: '친구 신청 취소' })).toBeVisible()
})
