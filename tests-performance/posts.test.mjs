import { before, after, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { chromium } from 'playwright'
let server, browser, page, requests, uploads, maximum, active, mode, delay, snapshots, deletions
const measurements = []
before(async () => {
  server = await createServer({ appType: 'custom', server: { host: '127.0.0.1', port: 0 } })
  server.middlewares.use('/__post-tests', (_req, res) => {
    res.setHeader('Content-Type', 'text/html')
    res.end('<!doctype html><title>Post performance tests</title>')
  })
  await server.listen()
  browser = await chromium.launch({ channel: 'chromium' })
})
after(async () => {
  await page?.close()
  await browser?.close()
  await server?.close()
  await writeFile(
    'docs/post-browser-performance.json',
    JSON.stringify(measurements, null, 2) + '\n',
  )
})
beforeEach(async () => {
  await page?.close()
  page = await browser.newPage()
  requests = []
  uploads = 0
  maximum = 0
  active = 0
  mode = ''
  delay = 20
  snapshots = []
  deletions = []
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname
    requests.push({ path, method: req.method(), token: req.headers()['x-csrf-token'] })
    const n = requests.filter((r) => r.path === path && r.method === req.method()).length
    const send = (body, status = 200) => route.fulfill({ json: body, status })
    if (path === '/api/auth/csrf') {
      await new Promise((resolve) => setTimeout(resolve, delay))
      return send({ headerName: 'X-CSRF-TOKEN', token: `token-${n}` })
    }
    if (path.startsWith('/api/attachments/') && req.method() === 'DELETE') {
      deletions.push(path)
      return route.fulfill({ status: 204 })
    }
    if (path === '/api/attachments') {
      const index = uploads++
      active++
      maximum = Math.max(maximum, active)
      // Force responses out of selection order.
      await new Promise((resolve) => setTimeout(resolve, delay + (index === 0 ? 100 : 0)))
      active--
      if (mode === 'failure' && index === 1) return send({ message: 'upload failed' }, 503)
      const name = /filename="([^"]+)"/.exec(req.postDataBuffer().toString())?.[1] || `${index}.pdf`
      return send({
        id: String(index),
        name,
        contentType: 'application/pdf',
        size: 10,
        pages: mode === 'pages' ? 100 : 1,
        url: '/file',
      })
    }
    await new Promise((resolve) => setTimeout(resolve, delay))
    if (
      (mode === 'csrf' || mode === 'csrfAlways') &&
      (mode === 'csrfAlways' || req.headers()['x-csrf-token'] === 'token-1')
    )
      return send({ code: 'CSRF_INVALID' }, 403)
    if (mode === 'denied') return send({ code: 'ACCESS_DENIED' }, 403)
    if (mode === 'server') return send({ code: 'DATABASE_UNAVAILABLE' }, 503)
    if (path === '/api/auth/logout') return route.fulfill({ status: 204 })
    return send({ ok: true })
  })
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/__post-tests`)
  await page.evaluate(async () => {
    window.api = (await import('/src/lib/api.ts')).api
    window.uploadAttachments = (await import('/src/lib/attachmentUpload.ts')).uploadAttachments
    window.updates = []
  })
})
function count(path, method) {
  return requests.filter((r) => r.path === path && (!method || r.method === method)).length
}
async function upload(number, existing = []) {
  return page.evaluate(
    async ({ number, existing }) => {
      try {
        await window.uploadAttachments(
          Array.from(
            { length: number },
            (_, i) => new File(['%PDF-test'], `${i}.pdf`, { type: 'application/pdf' }),
          ),
          existing,
          (files) => window.updates.push(files),
        )
        return { updates: window.updates }
      } catch (e) {
        return { error: e.message, updates: window.updates }
      }
    },
    { number, existing },
  )
}
test('CSRF is single-flight and reused; logout invalidates tokens', async () => {
  await page.evaluate(async () => {
    await Promise.all([
      window.api('/posts', { method: 'POST' }),
      window.api('/posts', { method: 'POST' }),
    ])
    await window.api('/posts', { method: 'POST' })
  })
  assert.equal(count('/api/auth/csrf'), 1)
  assert.equal(count('/api/posts', 'POST'), 3)
  await page.evaluate(async () => {
    await window.api('/auth/logout', { method: 'POST' })
    await window.api('/posts', { method: 'POST' })
  })
  assert.equal(count('/api/auth/csrf'), 2)
})
test('concurrent stale CSRF rejections share one refresh and retry once', async () => {
  mode = 'csrf'
  await page.evaluate(() =>
    Promise.all([
      window.api('/posts', { method: 'POST' }),
      window.api('/posts', { method: 'POST' }),
    ]),
  )
  assert.equal(count('/api/auth/csrf'), 2)
  assert.equal(count('/api/posts', 'POST'), 4)
})
test('persistent CSRF rejection stops after exactly one retry', async () => {
  mode = 'csrfAlways'
  await page.evaluate(() => window.api('/posts', { method: 'POST' }).catch(() => {}))
  assert.equal(count('/api/auth/csrf'), 2)
  assert.equal(count('/api/posts', 'POST'), 2)
})
for (const failure of ['denied', 'server'])
  test(`${failure} never replays a write`, async () => {
    mode = failure
    await page.evaluate(() => window.api('/posts', { method: 'POST' }).catch(() => {}))
    assert.equal(count('/api/posts', 'POST'), 1)
    assert.equal(count('/api/auth/csrf'), 1)
  })
test('GET duplicates share only in-flight requests; mutations invalidate them', async () => {
  await page.evaluate(async () => {
    await Promise.all([window.api('/posts'), window.api('/posts'), window.api('/posts')])
    await window.api('/posts')
    await window.api('/posts', { method: 'POST' })
    await window.api('/posts')
  })
  assert.equal(count('/api/posts', 'GET'), 3)
})
test('mutation separates an old in-flight GET from a new GET', async () => {
  await page.evaluate(async () => {
    const old = window.api('/posts')
    const write = window.api('/posts', { method: 'POST' })
    const fresh = window.api('/posts')
    await Promise.all([old, write, fresh])
  })
  assert.equal(count('/api/posts', 'GET'), 2)
})
test('two upload pipelines preserve selection order and record each phase', async () => {
  const result = await upload(6)
  assert.equal(maximum, 2)
  assert.equal(uploads, 6)
  assert.equal(count('/api/auth/csrf'), 1)
  assert.deepEqual(
    result.updates.at(-1).map((f) => f.name),
    ['0.pdf', '1.pdf', '2.pdf', '3.pdf', '4.pdf', '5.pdf'],
  )
  const phases = await page.evaluate(() =>
    performance.getEntriesByType('measure').map((e) => e.name),
  )
  assert.equal(phases.filter((p) => p === 'rokai:attachment:compress').length, 6)
  assert.equal(phases.filter((p) => p === 'rokai:attachment:upload').length, 6)
})
test('failure drains in-flight work and keeps successful uploads available', async () => {
  mode = 'failure'
  const result = await upload(6)
  assert.match(result.error, /upload failed/)
  assert.equal(active, 0)
  assert.equal(uploads, 2)
  assert.equal(result.updates.at(-1).length, 1)
})
test('aggregate page overflow deletes rejected draft', async () => {
  mode = 'pages'
  const result = await upload(4)
  assert.match(result.error, /200/)
  assert.equal(result.updates.at(-1).length, 2)
  assert.ok(deletions.length >= 1)
  assert.equal(active, 0)
})
test('byte reservations include simultaneous uploads', async () => {
  const result = await upload(2, [
    { id: 'old', name: 'old.pdf', size: 50 * 1024 ** 2 - 12, pages: 1 },
  ])
  assert.match(result.error, /50MB/)
  assert.equal(uploads, 1)
})
test('controlled 120ms HTTP latency: sequential baseline vs bounded upload with reusable CSRF', async () => {
  delay = 120
  const before = await page.evaluate(async () => {
    const start = performance.now()
    for (let i = 0; i < 6; i++) {
      const token = await (await fetch('/api/auth/csrf')).json()
      const form = new FormData()
      form.append('file', new File(['pdf'], `${i}.pdf`, { type: 'application/pdf' }))
      await fetch('/api/attachments', {
        method: 'POST',
        headers: { [token.headerName]: token.token },
        body: form,
      })
    }
    return performance.now() - start
  })
  const beforeRequests = requests.length
  requests = []
  uploads = 0
  maximum = 0
  const start = performance.now()
  const result = await upload(6)
  const after = performance.now() - start
  assert.equal(result.updates.at(-1).length, 6)
  assert.ok(after < before * 0.8, `before ${before}, after ${after}`)
  measurements.push({
    case: 'six PDF uploads, 120ms mock HTTP; first upload +100ms',
    beforeMs: before,
    afterMs: after,
    beforeRequests,
    afterRequests: requests.length,
    maxConcurrent: maximum,
    phases: await page.evaluate(() =>
      performance
        .getEntriesByType('measure')
        .filter((e) => e.name.startsWith('rokai:attachment'))
        .map((e) => ({ name: e.name, durationMs: e.duration })),
    ),
  })
})

test('controlled initial session and list requests overlap instead of waiting serially', async () => {
  delay = 120
  const before = await page.evaluate(async () => {
    const start = performance.now()
    await window.api('/auth/me')
    await window.api('/posts')
    return performance.now() - start
  })
  const after = await page.evaluate(async () => {
    const start = performance.now()
    await Promise.all([window.api('/auth/me'), window.api('/posts')])
    return performance.now() - start
  })
  assert.ok(after < before * 0.8)
  measurements.push({
    case: 'initial session + list, 120ms mock HTTP',
    beforeMs: before,
    afterMs: after,
    beforeRequests: 2,
    afterRequests: 2,
  })
})
