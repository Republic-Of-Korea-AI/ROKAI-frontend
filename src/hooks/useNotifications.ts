import { useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../lib/api'
import { backendUrl } from '../lib/backend'

export type InboxNotification = {
  id: string
  actor: string
  createdAt: string
  readAt: string | null
} & (
  | { type?: 'COMMENT'; postId: string; commentId: string; postTitle: string }
  | { type: 'FRIEND_ACCEPTED'; postId: null; commentId: null; postTitle: null }
)
export function notificationMessage(item: InboxNotification) {
  return item.type === 'FRIEND_ACCEPTED'
    ? `${item.actor}님이 친구 요청을 수락했습니다.`
    : `${item.actor}님이 댓글을 남겼습니다.`
}
interface Snapshot {
  notifications: InboxNotification[]
  unreadCount: number
}
const empty: Snapshot = { notifications: [], unreadCount: 0 }
function valid(value: Snapshot) {
  return (
    Array.isArray(value.notifications) &&
    Number.isSafeInteger(value.unreadCount) &&
    value.unreadCount >= 0 &&
    value.notifications.every(
      (item) =>
        typeof item.id === 'string' &&
        typeof item.actor === 'string' &&
        typeof item.createdAt === 'string' &&
        (item.readAt === null || typeof item.readAt === 'string') &&
        (item.type === 'FRIEND_ACCEPTED'
          ? item.postId === null && item.commentId === null && item.postTitle === null
          : (item.type === undefined || item.type === 'COMMENT') &&
            typeof item.postId === 'string' &&
            typeof item.commentId === 'string' &&
            typeof item.postTitle === 'string'),
    )
  )
}
export function useNotifications(userId?: string) {
  const owner = useRef(userId)
  owner.current = userId
  const [state, setState] = useState({
    ...empty,
    owner: userId,
    error: '',
    connected: false,
    ready: false,
  })
  const [retry, setRetry] = useState(0)
  const [announcement, setAnnouncement] = useState('')
  const [busy, setBusy] = useState(false)
  const reads = useRef(new Set<string>())
  useEffect(() => {
    let active = true
    let source: EventSource | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let attempt = 0
    let initialized = false
    let connectionVersion = 0
    const seen = new Set<string>()
    setState((current) =>
      current.owner === userId
        ? { ...current, error: '', connected: false }
        : { ...empty, owner: userId, error: '', connected: false, ready: false },
    )
    setAnnouncement('')
    setBusy([...reads.current].some((key) => key.startsWith(`${userId}:`)))
    if (!userId) return
    function receive(snapshot: Snapshot) {
      if (!active || !valid(snapshot)) return
      const fresh = snapshot.notifications.filter((item) => !item.readAt && !seen.has(item.id))
      if (initialized && fresh.length)
        setAnnouncement(
          `${notificationMessage(fresh[0])}${fresh.length > 1 ? ` 새 알림 ${fresh.length}개` : ''}`,
        )
      snapshot.notifications.forEach((item) => seen.add(item.id))
      initialized = true
      setState((current) => ({ ...current, ...snapshot, owner: userId, error: '', ready: true }))
    }
    function schedule() {
      if (!active || timer) return
      source?.close()
      setState((current) => ({
        ...current,
        connected: false,
        error: '알림 연결을 다시 시도하고 있습니다.',
      }))
      timer = setTimeout(
        () => {
          timer = undefined
          void connect()
        },
        Math.min(30000, 3000 * 2 ** Math.min(attempt++, 4)),
      )
    }
    async function connect() {
      const version = ++connectionVersion
      source?.close()
      try {
        const snapshot = await api<Snapshot>('/notifications')
        if (!active || version !== connectionVersion) return
        if (!valid(snapshot)) throw new Error('알림 응답을 확인할 수 없습니다.')
        receive(snapshot)
        source = new EventSource(backendUrl('/api/notifications/stream'), { withCredentials: true })
        source.addEventListener('notifications', (event) => {
          if (!active || version !== connectionVersion) return
          try {
            const snapshot: Snapshot = JSON.parse((event as MessageEvent).data)
            if (!valid(snapshot)) throw new Error('Invalid notification')
            receive(snapshot)
            attempt = 0
            setState((current) => ({ ...current, connected: true, error: '' }))
          } catch {
            schedule()
          }
        })
        source.addEventListener('session-expired', () => {
          if (!active || version !== connectionVersion) return
          source?.close()
          // The stream retains its original short-lived JWT. A fresh HTTP request can
          // restore a mobile session without logging out or removing its push subscription.
          void api<{ user: { id: string } | null }>('/auth/me')
            .then(({ user }) => {
              if (!active || version !== connectionVersion) return
              if (user?.id === userId) void connect()
              else window.dispatchEvent(new Event('rokai-session-invalid'))
            })
            .catch((error) => {
              if (!active || version !== connectionVersion) return
              if (!(
                error instanceof ApiError &&
                (error.status === 401 || error.code === 'ACCOUNT_BANNED')
              ))
                schedule()
            })
        })
        source.onerror = () => {
          if (active && version === connectionVersion) schedule()
        }
      } catch (error) {
        if (!active || version !== connectionVersion) return
        if (error instanceof ApiError && (error.status === 401 || error.code === 'ACCOUNT_BANNED'))
          return
        schedule()
      }
    }
    const resume = () => {
      if (document.visibilityState !== 'visible') return
      clearTimeout(timer)
      timer = undefined
      attempt = 0
      void connect()
    }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    void connect()
    return () => {
      active = false
      source?.close()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
    }
  }, [userId, retry])
  async function markRead(id?: string) {
    if (!userId) return false
    const key = `${userId}:${id || '*'}`
    if (reads.current.has(key)) return false
    reads.current.add(key)
    setBusy(true)
    try {
      await api<Snapshot>(
        id ? `/notifications/${encodeURIComponent(id)}/read` : '/notifications/read-all',
        { method: 'PUT' },
      )
      // SSE is authoritative. Fetch after the mutation instead of overwriting a newer stream snapshot with the PUT response.
      if (owner.current === userId) setRetry((value) => value + 1)
      return owner.current === userId
    } catch (error) {
      if (owner.current === userId)
        setState((current) => ({
          ...current,
          error: error instanceof Error ? error.message : '읽음 처리에 실패했습니다.',
        }))
      return false
    } finally {
      reads.current.delete(key)
      if (owner.current === userId)
        setBusy([...reads.current].some((entry) => entry.startsWith(`${userId}:`)))
    }
  }
  return {
    ...(state.owner === userId ? state : { ...empty, error: '', connected: false, ready: false }),
    announcement: state.owner === userId ? announcement : '',
    busy,
    markRead,
    retry: () => setRetry((value) => value + 1),
  }
}
