import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'
const source = await readFile('public/sw.js', 'utf8')
const owner = '11111111-1111-4111-8111-111111111111'
const peer = '22222222-2222-4222-8222-222222222222'
function worker(currentOwner = owner, existing = true) {
  const handlers = {},
    shown = new Map(),
    opened = [],
    messages = []
  let activated = 0
  const client = {
    url: 'https://rokai.kr/free',
    focus: async () => {},
    postMessage: (m) => messages.push(m),
  }
  const indexedDB = {
    open() {
      const request = {}
      request.result = {
        close() {},
        transaction() {
          const tx = { objectStore: () => ({ get: () => ({ result: currentOwner }) }) }
          queueMicrotask(() => tx.oncomplete?.())
          return tx
        },
      }
      queueMicrotask(() => request.onsuccess())
      return request
    },
  }
  vm.runInNewContext(source, {
    URL,
    indexedDB,
    self: {
      location: { origin: 'https://rokai.kr' },
      addEventListener: (name, fn) => (handlers[name] = fn),
      skipWaiting: async () => {
        activated++
      },
      registration: {
        showNotification: async (title, options) => shown.set(options.tag, { title, ...options }),
      },
      clients: {
        matchAll: async () => (existing ? [client] : []),
        openWindow: async (url) => opened.push(url),
      },
    },
  })
  async function event(type, data) {
    let promise
    handlers[type]({ ...data, waitUntil: (p) => (promise = p) })
    await promise
  }
  const payload = {
    owner,
    tag: 'chat:15',
    url: `/?chat=${peer}&pushOwner=${owner}`,
    body: 'untrusted text',
  }
  return { event, shown, opened, messages, payload, activated: () => activated }
}
test('background push displays generic chat and comment alerts and collapses delivery retries', async () => {
  const sw = worker(owner, false)
  await sw.event('push', { data: { json: () => sw.payload } })
  await sw.event('push', { data: { json: () => sw.payload } })
  assert.equal(sw.shown.size, 1)
  assert.equal(sw.shown.get('chat:15').body, '새 채팅 메시지가 도착했습니다.')
  await sw.event('push', {
    data: { json: () => ({ ...sw.payload, tag: `comment:${peer}`, url: `/posts/${peer}` }) },
  })
  assert.equal(sw.shown.size, 2)
  assert.equal(sw.shown.get(`comment:${peer}`).body, '내 글에 새 댓글이 달렸습니다.')
})
test('logged out or different account notifications and external destinations are discarded', async () => {
  for (const identity of [null, peer]) {
    const sw = worker(identity)
    await sw.event('push', { data: { json: () => sw.payload } })
    assert.equal(sw.shown.size, 0)
  }
  const sw = worker()
  for (const url of [
    'https://evil.example/',
    '//evil.example/',
    '/api/auth/logout',
    '/?chat=' + peer + '&pushOwner=' + peer,
  ]) {
    await sw.event('push', { data: { json: () => ({ ...sw.payload, url }) } })
  }
  assert.equal(sw.shown.size, 0)
})
test('notification click opens the authorized route or messages the existing app without reloading drafts', async () => {
  for (const existing of [false, true]) {
    const sw = worker(owner, existing)
    const data = { url: sw.payload.url, owner }
    await sw.event('notificationclick', { notification: { close() {}, data } })
    if (existing) {
      assert.equal(sw.messages[0].url, data.url)
      assert.equal(sw.opened.length, 0)
    } else assert.equal(sw.opened[0], data.url)
  }
  const sw = worker(peer)
  await sw.event('notificationclick', {
    notification: { close() {}, data: { url: sw.payload.url, owner } },
  })
  assert.equal(sw.opened.length + sw.messages.length, 0)
})
test('worker activation requires the explicit push opt-in command', async () => {
  const sw = worker()
  await sw.event('message', { data: { type: 'unrelated' } })
  assert.equal(sw.activated(), 0)
  await sw.event('message', { data: { type: 'ROKAI_ACTIVATE_PUSH' } })
  assert.equal(sw.activated(), 1)
})
