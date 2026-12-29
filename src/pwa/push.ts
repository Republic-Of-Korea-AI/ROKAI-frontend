import { api } from '../lib/api'

export const pushSupported = () =>
  typeof window !== 'undefined' &&
  window.isSecureContext &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window

// This origin-local record contains only the account ID that opted in, never a token/message.
let sessionEpoch = 0
let cleanup: Promise<void> = Promise.resolve()
export function pushOwner(
  value?: string | null,
  isCurrent: () => boolean = () => true,
): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rokai-push', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('settings')
    request.onerror = () => reject(new Error('기기 알림 설정을 저장할 수 없습니다.'))
    request.onsuccess = () => {
      const db = request.result
      if (!isCurrent()) {
        db.close()
        resolve(null)
        return
      }
      const tx = db.transaction('settings', value === undefined ? 'readonly' : 'readwrite')
      const store = tx.objectStore('settings')
      const result = value === undefined ? store.get('owner') : store.put(value, 'owner')
      tx.oncomplete = () => {
        db.close()
        resolve(value === undefined ? result.result || null : value)
      }
      tx.onerror = () => {
        db.close()
        reject(new Error('기기 알림 설정을 저장할 수 없습니다.'))
      }
    }
  })
}

export function clearPushDevice(): Promise<void> {
  sessionEpoch++
  if (!pushSupported()) return Promise.resolve()
  cleanup = cleanup
    .catch(() => {})
    .then(async () => {
      await pushOwner(null)
      const registration = await navigator.serviceWorker.getRegistration('/')
      if (!registration) return
      const notifications = await registration.getNotifications()
      notifications.forEach((notification) => notification.close())
      await (await registration.pushManager.getSubscription())?.unsubscribe()
    })
  return cleanup
}

export type PushConfig = { enabled: boolean; publicKey: string }
export async function pushRegistration() {
  await cleanup.catch(() => {})
  const registration = await navigator.serviceWorker.getRegistration('/')
  if (!registration) throw new Error('앱 업데이트가 필요합니다. 앱을 닫았다가 다시 열어 주세요.')
  return registration
}

export async function enablePush(userId: string, config: PushConfig, isCurrent: () => boolean) {
  if (!config.enabled) throw new Error('기기 알림 서버 설정을 준비 중입니다.')
  const registration = await pushRegistration()
  // Explicit opt-in may activate the newly installed push-capable worker; no page reload.
  await registration.update()
  const installing = registration.installing
  if (installing && installing.state !== 'installed' && installing.state !== 'activated') {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('앱 업데이트 중입니다. 잠시 후 다시 시도해 주세요.')),
        10000,
      )
      installing.addEventListener('statechange', () => {
        if (installing.state === 'installed' || installing.state === 'activated') {
          clearTimeout(timer)
          resolve()
        }
        if (installing.state === 'redundant') {
          clearTimeout(timer)
          reject(new Error('앱 업데이트에 실패했습니다. 다시 시도해 주세요.'))
        }
      })
    })
  }
  const waiting = registration.waiting
  if (waiting) {
    waiting.postMessage({ type: 'ROKAI_ACTIVATE_PUSH' })
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('앱을 닫았다가 다시 열어 주세요.')), 8000)
      waiting.addEventListener('statechange', () => {
        if (waiting.state === 'activated') {
          clearTimeout(timer)
          resolve()
        }
      })
      if (waiting.state === 'activated') {
        clearTimeout(timer)
        resolve()
      }
    })
  }
  const raw = atob(config.publicKey.replace(/-/g, '+').replace(/_/g, '/'))
  const key = Uint8Array.from(raw, (c) => c.charCodeAt(0))
  let subscription = await registration.pushManager.getSubscription()
  const previous = subscription?.options.applicationServerKey
  if (previous && new Uint8Array(previous).join(',') !== key.join(',')) {
    await subscription!.unsubscribe()
    subscription = null
  }
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: key,
  })
  await syncPush(userId, subscription, isCurrent)
}

export async function syncPush(
  userId: string,
  subscription: PushSubscription,
  isCurrent: () => boolean,
) {
  const epoch = sessionEpoch
  const result = await api<{ ownerId: string }>('/push/subscriptions', {
    method: 'POST',
    body: { ...subscription.toJSON(), ownerId: userId },
    isCurrent,
  })
  if (!isCurrent() || epoch !== sessionEpoch || result.ownerId !== userId) return
  await pushOwner(userId, () => isCurrent() && epoch === sessionEpoch)
}

export async function disablePush(userId: string, isCurrent: () => boolean) {
  const registration = await pushRegistration()
  const subscription = await registration.pushManager.getSubscription()
  // Server removal must succeed before claiming the device is disabled.
  if (subscription)
    await api('/push/subscriptions', {
      method: 'DELETE',
      body: { endpoint: subscription.endpoint, ownerId: userId },
      isCurrent,
    })
  if (isCurrent()) await clearPushDevice()
}

export function pushDestination(value: unknown, owner: string): string | null {
  if (typeof value !== 'string') return null
  const url = new URL(value, window.location.origin)
  if (url.origin !== window.location.origin) return null
  if (url.pathname === '/friends') return '/friends'
  const uuid = '[0-9a-fA-F-]{36}'
  if (new RegExp(`^/posts/${uuid}$`).test(url.pathname)) return url.pathname
  if (
    url.pathname === '/' &&
    new RegExp(`^${uuid}$`).test(url.searchParams.get('chat') || '') &&
    url.searchParams.get('pushOwner') === owner
  )
    return url.pathname + url.search
  return null
}
