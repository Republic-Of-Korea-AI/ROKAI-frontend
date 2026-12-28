import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
const manifest = JSON.parse(await readFile('public/manifest.webmanifest', 'utf8'))
const source = await readFile('public/sw.js', 'utf8')
function worker(fetcher = async () => new Response('ok')) {
  const handlers = {},
    stored = new Map(),
    deleted = []
  const cache = {
    put: async (key, response) => stored.set(key, response),
    keys: async () => [...stored.keys()],
  }
  const caches = {
    open: async () => cache,
    keys: async () => ['rokai-offline-v0', 'rokai-offline-v1', 'unrelated-cache'],
    delete: async (key) => deleted.push(key),
    match: async (key) => stored.get(key),
  }
  vm.runInNewContext(source, {
    self: {
      location: { origin: 'https://rokai.kr' },
      clients: { claim: async () => {} },
      addEventListener: (name, fn) => (handlers[name] = fn),
    },
    fetch: fetcher,
    caches,
    URL,
    Response,
  })
  return { handlers, stored, deleted }
}
test('installable manifest uses valid routes and real opaque icon sizes', async () => {
  assert.equal(manifest.id, '/')
  assert.equal(manifest.scope, '/')
  assert.equal(manifest.display, 'standalone')
  const routes = await readFile('src/seo/routes.ts', 'utf8')
  for (const shortcut of manifest.shortcuts) assert.ok(routes.includes(`'${shortcut.url}'`))
  for (const icon of manifest.icons) {
    const bytes = await readFile('public' + icon.src)
    assert.equal(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`, icon.sizes)
  }
  const icon = await readFile('android/store/icon-512.png')
  assert.ok(icon.length < 1024 * 1024)
  assert.equal(icon.readUInt32BE(16), 512)
})
test('only generic offline document is cached, activation deletes only own old cache', async () => {
  const sw = worker(async (url, options) => {
    assert.equal(url, '/_offline.html')
    assert.equal(options.credentials, 'omit')
    return new Response('generic offline page', { headers: { 'Content-Type': 'text/html' } })
  })
  let pending
  sw.handlers.install({ waitUntil: (p) => (pending = p) })
  await pending
  assert.deepEqual([...sw.stored.keys()], ['/_offline.html'])
  sw.handlers.activate({ waitUntil: (p) => (pending = p) })
  await pending
  assert.deepEqual(sw.deleted, ['rokai-offline-v0'])
  assert.ok(!sw.handlers.install.toString().includes('skipWaiting'))
})
test('API, writes, OAuth, external requests and attachments bypass the worker', () => {
  const sw = worker()
  for (const [url, method, mode] of [
    ['/api/posts', 'GET', 'navigate'],
    ['/api/chat/socket', 'GET', 'navigate'],
    ['/oauth2/authorization/google', 'GET', 'navigate'],
    ['/login/oauth2/code/google', 'GET', 'navigate'],
    ['/.well-known/assetlinks.json', 'GET', 'navigate'],
    ['/free', 'POST', 'navigate'],
    ['https://api.rokai.kr/api/auth/me', 'GET', 'navigate'],
    ['/images/private.png', 'GET', 'cors'],
  ])
    sw.handlers.fetch({
      request: { url: new URL(url, 'https://rokai.kr').href, method, mode },
      respondWith: () => assert.fail('must bypass'),
    })
})
test('online error responses are preserved; only network failure gets generic offline page', async () => {
  let pending
  const request = { url: 'https://rokai.kr/activity-report', method: 'GET', mode: 'navigate' }
  const online = worker(async () => new Response('forbidden', { status: 403 }))
  online.handlers.fetch({ request, respondWith: (p) => (pending = p) })
  assert.equal((await pending).status, 403)
  const offline = worker(async () => {
    throw new TypeError('network disconnected')
  })
  offline.stored.set('/_offline.html', new Response('generic offline'))
  offline.handlers.fetch({ request, respondWith: (p) => (pending = p) })
  assert.equal(await (await pending).text(), 'generic offline')
})
test('TWA retains browser authentication and denies insecure WebView fallback/release debug signing', async () => {
  const config = JSON.parse(await readFile('android/twa-manifest.json'))
  assert.equal(config.host, 'rokai.kr')
  assert.equal(config.fallbackType, 'customtabs')
  assert.deepEqual(config.additionalTrustedOrigins, [])
  const gradle = await readFile('android/app/build.gradle', 'utf8')
  assert.ok(gradle.includes('targetSdkVersion 36'))
  assert.ok(gradle.includes('!hasReleaseKeys'))
  const android = await readFile('android/app/src/main/AndroidManifest.xml', 'utf8')
  assert.ok(android.includes('android:usesCleartextTraffic="false"'))
  const links = JSON.parse(await readFile('public/.well-known/assetlinks.json'))
  for (const entry of links)
    for (const fingerprint of entry.target.sha256_cert_fingerprints)
      assert.match(fingerprint, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/)
})
