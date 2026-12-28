/* Only a generic offline page is stored. Never cache pages, APIs, OAuth, chat or user files. */
const CACHE = 'rokai-offline-v1'
const OFFLINE = '/_offline.html'
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const response = await fetch(OFFLINE, { cache: 'reload', credentials: 'omit' })
      if (!response.ok || !response.headers.get('content-type')?.includes('text/html'))
        throw new Error('Offline page unavailable')
      const cache = await caches.open(CACHE)
      await cache.put(OFFLINE, response)
    })(),
  )
  // Do not force a new worker onto an open editor/chat. It activates after old tabs close.
})
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('rokai-offline-') && key !== CACHE) await caches.delete(key)
      }
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (
    request.method !== 'GET' ||
    request.mode !== 'navigate' ||
    url.origin !== self.location.origin ||
    /^\/(api(?:\/|$)|oauth2(?:\/|$)|login(?:\/|$)|\.well-known(?:\/|$))/.test(url.pathname)
  )
    return
  event.respondWith(
    fetch(request).catch(async () => {
      const cached = await caches.match(OFFLINE, { cacheName: CACHE })
      return (
        cached ||
        new Response('인터넷 연결을 확인한 뒤 다시 시도해 주세요.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        })
      )
    }),
  )
})
