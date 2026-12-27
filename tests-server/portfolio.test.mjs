import { test } from 'node:test'
import assert from 'node:assert/strict'
import { render } from '../dist/server/entry-server.js'

test('public portfolio SSR renders snapshot without auth headers; missing/private returns 404', async () => {
  const original = globalThis.fetch,
    calls = []
  const document = {
    version: 1,
    name: '포트폴리오 SSR',
    headline: '선택한 공개 내용',
    sections: [{ key: 'about', enabled: true, content: '한국어 English' }],
    links: [],
    activities: [],
    theme: {
      template: 'minimal',
      accent: '#3565f2',
      background: '#ffffff',
      font: 'sans',
      layout: 'single',
    },
    capturedAt: '2026-12-27T00:00:00Z',
  }
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options })
    return url.endsWith('/developer')
      ? Response.json({
          username: 'developer',
          document,
          revision: 1,
          published: true,
          publishedRevision: 1,
          updatedAt: null,
        })
      : Response.json({ message: 'Not found' }, { status: 404 })
  }
  try {
    const config = { siteUrl: 'https://rokai.example', backendUrl: 'http://backend.example' }
    const publicPage = await render('/portfolio/developer', config)
    assert.equal(publicPage.status, 200)
    assert.match(publicPage.html, /포트폴리오 SSR/)
    assert.match(publicPage.html, /한국어 English/)
    assert.match(publicPage.html, /srcDoc=/i)
    assert.equal(calls[0].url, 'http://backend.example/api/portfolio/view/developer')
    assert.deepEqual(calls[0].options.headers, { Accept: 'application/json' })
    const privatePage = await render('/portfolio/private', config)
    assert.equal(privatePage.status, 404)
    assert.equal(privatePage.noindex, true)
    assert.doesNotMatch(privatePage.state, /한국어 English/)
    const editor = await render('/portfolio/create', config)
    assert.equal(editor.status, 200)
    assert.equal(editor.noindex, true)
    assert.equal(calls.length, 2)
  } finally {
    globalThis.fetch = original
  }
})
