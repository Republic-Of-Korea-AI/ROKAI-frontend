import { before, after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'
import { chromium } from 'playwright'
let server, browser, page, reads, writes, user
before(async () => {
  server = await createServer({ appType: 'custom', server: { host: '127.0.0.1', port: 0 } })
  server.middlewares.use('/__optimistic', (_req, res) => {
    res.setHeader('Content-Type', 'text/html')
    res.end('<title>optimistic tests</title>')
  })
  await server.listen()
  browser = await chromium.launch({ channel: 'chromium' })
})
after(async () => {
  await page?.close()
  await browser?.close()
  await server?.close()
})
beforeEach(async () => {
  await page?.close()
  page = await browser.newPage()
  reads = 0
  writes = 0
  user = { id: 'a', role: 'MEMBER' }
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname
    if (path === '/api/auth/csrf')
      return route.fulfill({ json: { headerName: 'X-CSRF-TOKEN', token: 'token' } })
    if (path === '/api/auth/me') return route.fulfill({ json: { user } })
    if (path === '/api/auth/logout') return route.fulfill({ status: 204 })
    if (req.method() === 'GET') reads++
    else writes++
    await new Promise((resolve) => setTimeout(resolve, 30))
    return route.fulfill({ json: { posts: [], total: 0, owner: user?.id || 'guest' } })
  })
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/__optimistic`)
  await page.evaluate(async () => {
    window.api = (await import('/src/lib/api.ts')).api
    window.cache = await import('/src/lib/boardCache.ts')
    window.Store = (await import('/src/lib/optimisticPosts.ts')).OptimisticPosts
    window.seed = {
      id: 'one',
      board: 'ai',
      title: 'title',
      content: 'body',
      author: 'a',
      authorId: 'a',
      createdAt: new Date().toISOString(),
      likes: 9,
      liked: false,
      saved: false,
      comments: [],
      commentCount: 0,
    }
    await window.api('/auth/me')
  })
})
test('revisits reuse a cached feed; force reload, TTL and writes invalidate', async () => {
  await page.evaluate(async () => {
    await window.api('/posts/friends?offset=0', { cache: 'board' })
    await window.api('/posts/friends?offset=0', { cache: 'board' })
  })
  assert.equal(reads, 1)
  await page.evaluate(() => window.api('/posts/friends?offset=0', { cache: 'reload' }))
  assert.equal(reads, 2)
  await page.evaluate(async () => {
    const now = Date.now
    Date.now = () => now() + 31000
    try {
      await window.api('/posts/friends?offset=0', { cache: 'board' })
    } finally {
      Date.now = now
    }
  })
  assert.equal(reads, 3)
  await page.evaluate(async () => {
    await window.api('/posts/one/like', { method: 'PUT', body: { enabled: true } })
    await window.api('/posts/friends?offset=0', { cache: 'board' })
  })
  assert.equal(reads, 4)
})
test('account switch and logout cannot reuse another account cache', async () => {
  await page.evaluate(() => window.api('/posts', { cache: 'board' }))
  user = { id: 'b', role: 'MEMBER' }
  const owner = await page.evaluate(async () => {
    await window.api('/auth/me')
    return (await window.api('/posts', { cache: 'board' })).owner
  })
  assert.equal(owner, 'b')
  assert.equal(reads, 2)
  await page.evaluate(() => window.api('/auth/logout', { method: 'POST' }))
  user = null
  await page.evaluate(async () => {
    await window.api('/auth/me')
    await window.api('/posts', { cache: 'board' })
  })
  assert.equal(reads, 3)
})
test('a response started before invalidation cannot repopulate the cache', async () => {
  await page.evaluate(async () => {
    const old = window.api('/posts', { cache: 'board' })
    window.cache.clearBoardCache()
    await old
    await window.api('/posts', { cache: 'board' })
  })
  assert.equal(reads, 2)
})
test('cache is bounded to 100 responses', async () => {
  const result = await page.evaluate(() => {
    const gen = window.cache.boardCacheGeneration()
    for (let i = 0; i < 101; i++) window.cache.writeBoardCache(`/posts/${i}`, { id: i }, gen)
    return [window.cache.readBoardCache('/posts/0'), window.cache.readBoardCache('/posts/100')]
  })
  assert.equal(result[0], undefined)
  assert.equal(result[1].id, 100)
})
test('concurrent optimistic actions rebase on acknowledgements without flicker', async () => {
  const result = await page.evaluate(async () => {
    const views = []
    let finishLike,
      finishSave,
      saveStarted = false
    const store = new window.Store((p) => views.push({ ...p }))
    store.remember(window.seed)
    const like = store.run(
      window.seed,
      (p) => ({ ...p, liked: true, likes: 10 }),
      () => new Promise((resolve) => (finishLike = resolve)),
    )
    const save = store.run(
      store.current('one'),
      (p) => ({ ...p, saved: true }),
      () => {
        saveStarted = true
        return new Promise((resolve) => (finishSave = resolve))
      },
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
    const early = { ...store.current('one') },
      serialized = !saveStarted
    finishLike({ ...window.seed, liked: true, likes: 10 })
    await like
    await new Promise((resolve) => setTimeout(resolve, 0))
    const middle = { ...store.current('one') }
    finishSave({ ...window.seed, liked: true, likes: 10, saved: true })
    await save
    return { early, middle, serialized, final: store.current('one') }
  })
  assert.equal(result.serialized, true)
  for (const value of [result.early, result.middle, result.final]) {
    assert.equal(value.liked, true)
    assert.equal(value.saved, true)
    assert.equal(value.likes, 10)
  }
})
test('failure rolls back only its own action and leaves queued success intact', async () => {
  const result = await page.evaluate(async () => {
    const store = new window.Store(() => {})
    store.remember(window.seed)
    const like = store.run(
      window.seed,
      (p) => ({ ...p, liked: true, likes: 10 }),
      async () => {
        throw new Error('failed')
      },
    )
    const save = store.run(
      store.current('one'),
      (p) => ({ ...p, saved: true }),
      async () => ({ ...window.seed, saved: true }),
    )
    await Promise.allSettled([like, save])
    return store.current('one')
  })
  assert.equal(result.liked, false)
  assert.equal(result.likes, 9)
  assert.equal(result.saved, true)
})
test('temporary comments are replaced without duplicate rows; stale GET cannot undo ACK', async () => {
  const result = await page.evaluate(async () => {
    const store = new window.Store(() => {})
    store.remember(window.seed)
    const version = store.version
    await store.run(
      window.seed,
      (p) => ({ ...p, comments: [{ id: 'local:1', content: 'hello' }], commentCount: 1 }),
      async () => ({
        ...window.seed,
        comments: [{ id: 'server:1', content: 'hello' }],
        commentCount: 1,
      }),
    )
    return store.remember(window.seed, version)
  })
  assert.equal(result.comments.length, 1)
  assert.equal(result.comments[0].id, 'server:1')
})
test('list summaries do not erase an already loaded comment history', async () => {
  const result = await page.evaluate(() => {
    const store = new window.Store(() => {})
    store.remember({ ...window.seed, comments: [{ id: '1', content: 'keep' }], commentCount: 1 })
    return store.remember({ ...window.seed, commentCount: 1 }, store.version, false)
  })
  assert.equal(result.comments[0].content, 'keep')
})
test('session clear cancels queued writes and ignores late acknowledgements', async () => {
  const result = await page.evaluate(async () => {
    let resolve,
      queued = false
    const values = []
    const store = new window.Store((p) => values.push(p))
    store.remember(window.seed)
    const first = store.run(
      window.seed,
      (p) => ({ ...p, liked: true }),
      () => new Promise((done) => (resolve = done)),
    )
    const second = store.run(
      window.seed,
      (p) => ({ ...p, saved: true }),
      async () => {
        queued = true
        return window.seed
      },
    )
    await new Promise((done) => setTimeout(done, 0))
    store.clear()
    const count = values.length
    resolve({ ...window.seed, liked: true })
    await Promise.allSettled([first, second])
    return { queued, extra: values.length - count, current: store.current('one') }
  })
  assert.equal(result.queued, false)
  assert.equal(result.extra, 0)
  assert.equal(result.current, undefined)
})

test('late auth response cannot restore a cache identity after logout', async () => {
  let release, started
  const waiting = new Promise((resolve) => (started = resolve))
  const gate = new Promise((resolve) => (release = resolve))
  await page.route('**/api/auth/me', async (route) => {
    started()
    await gate
    await route.fulfill({ json: { user: { id: 'a', role: 'MEMBER' } } })
  })
  await page.evaluate(() => {
    window.oldSession = window.api('/auth/me')
  })
  await waiting
  await page.evaluate(() => window.api('/auth/logout', { method: 'POST' }))
  release()
  const cached = await page.evaluate(async () => {
    await window.oldSession
    window.cache.writeBoardCache('/posts', { private: true }, window.cache.boardCacheGeneration())
    return window.cache.readBoardCache('/posts')
  })
  assert.equal(cached, undefined)
})
