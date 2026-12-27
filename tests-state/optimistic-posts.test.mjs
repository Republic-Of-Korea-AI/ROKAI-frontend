import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import ts from 'typescript'
const source = await readFile(new URL('../src/lib/optimisticPosts.ts', import.meta.url), 'utf8')
const js = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText
const { OptimisticPosts } = await import(
  `data:text/javascript;base64,${Buffer.from(js).toString('base64')}`
)
const flush = async () => {
  for (let i = 0; i < 15; i++) await Promise.resolve()
}
function setup(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let visible
  let server = {
    id: 'post',
    title: '글',
    board: 'ai',
    author: '회원',
    content: '본문',
    createdAt: '',
    likes: 9,
    liked: false,
    saved: false,
    comments: [],
    commentCount: 0,
  }
  let calls = []
  const state = new OptimisticPosts((post) => (visible = post))
  state.remember(server)
  const toggle = (kind = 'liked', custom) =>
    state.reaction(
      state.current('post'),
      kind,
      custom ||
        (async (enabled) => {
          calls.push({ kind, enabled })
          server = {
            ...server,
            [kind]: enabled,
            likes: kind === 'liked' ? (enabled ? 10 : 9) : server.likes,
          }
          return server
        }),
    )
  return {
    state,
    toggle,
    calls,
    visible: () => visible,
    server: () => server,
    setServer: (value) => (server = value),
    tick: async (ms) => {
      t.mock.timers.tick(ms)
      await flush()
    },
  }
}
test('every click paints immediately; only final intent is saved 5 seconds after last click', async (t) => {
  const x = setup(t)
  const first = x.toggle()
  assert.equal(x.visible().liked, true)
  await x.tick(4000)
  const second = x.toggle()
  assert.equal(x.visible().liked, false)
  await x.tick(4000)
  const third = x.toggle()
  assert.equal(first, second)
  assert.equal(second, third)
  assert.equal(x.visible().likes, 10)
  await x.tick(4999)
  assert.equal(x.calls.length, 0)
  await x.tick(1)
  await third
  assert.deepEqual(x.calls, [{ kind: 'liked', enabled: true }])
  assert.equal(x.state.hasPending, false)
})
test('returning to confirmed state skips the network for likes and bookmarks', async (t) => {
  const x = setup(t)
  const promises = [x.toggle(), x.toggle(), x.toggle('saved'), x.toggle('saved')]
  await x.tick(5000)
  await Promise.all(promises)
  assert.equal(x.calls.length, 0)
  assert.equal(x.visible().liked, false)
  assert.equal(x.visible().saved, false)
})
test('comments are sent immediately without waiting for the reaction debounce and remain visible', async (t) => {
  const x = setup(t)
  const reaction = x.toggle()
  let commentSent = false
  await x.state.run(
    x.state.current('post'),
    (p) => ({ ...p, commentCount: 1, comments: [{ id: 'local' }] }),
    async () => {
      commentSent = true
      x.setServer({ ...x.server(), commentCount: 1, comments: [{ id: 'stored' }] })
      return x.server()
    },
  )
  assert.equal(commentSent, true)
  assert.equal(x.calls.length, 0)
  assert.equal(x.visible().liked, true)
  assert.equal(x.visible().comments[0].id, 'stored')
  await x.tick(5000)
  await reaction
  assert.equal(x.visible().comments[0].id, 'stored')
})
test('new clicks during an in-flight request survive the older response and serialize final writes', async (t) => {
  const x = setup(t)
  let finish
  const first = x.toggle(
    'liked',
    (enabled) =>
      new Promise((resolve) => {
        finish = () => {
          x.setServer({ ...x.server(), liked: enabled, likes: 10 })
          resolve(x.server())
        }
      }),
  )
  await x.tick(5000)
  const second = x.toggle()
  assert.equal(x.visible().liked, false)
  await x.tick(5000)
  assert.equal(x.calls.length, 0)
  finish()
  await first
  await flush()
  await second
  assert.equal(x.visible().liked, false)
  assert.equal(x.visible().likes, 9)
  assert.deepEqual(x.calls, [{ kind: 'liked', enabled: false }])
})
test('failed reaction rolls back only that intent, preserving another reaction and newer input', async (t) => {
  const x = setup(t)
  let fail
  const first = x.toggle(
    'liked',
    () => new Promise((_, reject) => (fail = () => reject(new Error('offline')))),
  )
  const rejection = assert.rejects(first, /offline/)
  const bookmark = x.toggle('saved')
  await x.tick(5000)
  const latest = x.toggle('liked')
  fail()
  await rejection
  await flush()
  assert.equal(x.visible().liked, false)
  assert.equal(x.visible().saved, true)
  await x.tick(5000)
  await latest
  await bookmark
  assert.equal(x.visible().liked, false)
  assert.equal(x.visible().saved, true)
})
test('stale reads cannot overwrite pending intent or a newly confirmed write', async (t) => {
  const x = setup(t)
  const old = { ...x.server() }
  const version = x.state.version
  const saved = x.toggle()
  assert.equal(x.state.remember(old, version).liked, true)
  await x.tick(5000)
  await saved
  assert.equal(x.state.remember(old, version).liked, true)
})
test('logout cancels unsent reactions and ignores old in-flight responses', async (t) => {
  const x = setup(t)
  let finish
  const first = x.toggle(
    'liked',
    () =>
      new Promise((resolve) => (finish = () => resolve({ ...x.server(), liked: true, likes: 10 }))),
  )
  await x.tick(5000)
  const later = x.toggle('saved')
  const cancelled = assert.rejects(later, /로그인/)
  x.state.clear()
  await cancelled
  finish()
  await first
  await x.tick(10000)
  assert.equal(x.state.current('post'), undefined)
  assert.equal(x.calls.length, 0)
  assert.equal(x.visible().liked, false)
})
