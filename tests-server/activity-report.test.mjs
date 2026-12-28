import { test } from 'node:test'
import assert from 'node:assert/strict'
import { render } from '../dist/server/entry-server.js'
test('report SSR is private and never fetches activity; retired portfolio routes are 404', async () => {
  const original = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url) => {
    calls.push(url)
    return Response.json({})
  }
  try {
    const config = { siteUrl: 'https://rokai.example', backendUrl: 'http://backend.example' }
    const page = await render('/activity-report', config)
    assert.equal(page.status, 200)
    assert.equal(page.noindex, true)
    assert.doesNotMatch(page.state, /snapshot|analysis/)
    for (const path of ['/portfolio/create', '/portfolio/developer']) {
      const retired = await render(path, config)
      assert.equal(retired.status, 404)
      assert.equal(retired.noindex, true)
    }
    assert.deepEqual(calls, [])
  } finally {
    globalThis.fetch = original
  }
})
