/* Only a generic offline page is cached. Push state stores an opted-in account ID, never tokens/messages. */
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

function notificationOwner() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rokai-push', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('settings')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const tx = db.transaction('settings', 'readonly')
      const value = tx.objectStore('settings').get('owner')
      tx.oncomplete = () => {
        db.close()
        resolve(value.result || null)
      }
      tx.onerror = () => {
        db.close()
        reject(tx.error)
      }
    }
  })
}
function notificationUrl(value, owner) {
  if (typeof value !== 'string') return null
  const url = new URL(value, self.location.origin)
  if (url.origin !== self.location.origin) return null
  if (url.pathname === '/friends') return '/friends'
  if (/^\/posts\/[0-9a-f-]{36}$/i.test(url.pathname)) return url.pathname
  if (
    url.pathname === '/' &&
    /^[0-9a-f-]{36}$/i.test(url.searchParams.get('chat') || '') &&
    url.searchParams.get('pushOwner') === owner
  )
    return url.pathname + url.search
  return null
}
function notificationText(value, limit) {
  if (typeof value !== 'string') return ''
  const text = value.replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, ' ').trim()
  const points = Array.from(text)
  return points.length > limit ? points.slice(0, limit - 1).join('') + '…' : text
}
self.addEventListener('message', (event) => {
  if (event.data?.type === 'ROKAI_ACTIVATE_PUSH') event.waitUntil(self.skipWaiting())
})
self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      if (!event.data) return
      const payload = event.data.json()
      const owner = await notificationOwner()
      if (!owner || payload.owner !== owner) return
      const url = notificationUrl(payload.url, owner)
      if (
        !url ||
        typeof payload.tag !== 'string' ||
        !/^(chat:[0-9]+|(?:comment|friend):[0-9a-f-]{36})$/i.test(payload.tag)
      )
        return
      const chat = payload.tag.startsWith('chat:')
      const friend = payload.tag.startsWith('friend:')
      // Old queued payloads remain usable during a staggered frontend/backend deployment.
      const title = payload.version === 2 ? notificationText(payload.title, 60) : ''
      const body = payload.version === 2 ? notificationText(payload.body, 140) : ''
      await self.registration.showNotification(
        title || (chat ? '새 채팅' : friend ? '친구 요청 수락' : '새 댓글'),
        {
          body:
            body ||
            (chat
              ? '새 채팅 메시지가 도착했습니다.'
              : friend
                ? '친구 요청이 수락되었습니다.'
                : '내 글에 새 댓글이 달렸습니다.'),
          icon: '/icons/rokai-192.png',
          tag: payload.tag, // A retry replaces the same notification instead of duplicating it.
          data: { url, owner },
        },
      )
    })(),
  )
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    (async () => {
      const owner = await notificationOwner()
      if (!owner || owner !== event.notification.data?.owner) return
      const url = notificationUrl(event.notification.data?.url, owner)
      if (!url) return
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      const existing = windows.find((client) => new URL(client.url).origin === self.location.origin)
      if (existing) {
        await existing.focus()
        existing.postMessage({ type: 'ROKAI_PUSH_OPEN', url, owner })
      } else await self.clients.openWindow(url)
    })(),
  )
})
