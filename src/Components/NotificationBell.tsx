import LoadingSpinner from './LoadingSpinner'
import { useEffect, useRef, useState } from 'react'
import { Bell, X } from 'lucide-react'
import { useNotifications } from '../hooks/useNotifications'
import './notifications.css'
import PushNotificationSettings from './PushNotificationSettings'

export default function NotificationBell({
  userId,
  pushReady = true,
  onOpenPost,
}: {
  userId: string
  pushReady?: boolean
  onOpenPost: (id: string) => void
}) {
  const feed = useNotifications(userId)
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div className="notification-bell" ref={root}>
      <button
        ref={trigger}
        className="notification-trigger"
        aria-label={`댓글 알림, 읽지 않음 ${feed.unreadCount}개`}
        aria-expanded={open}
        aria-controls="comment-notifications"
        onClick={() => setOpen(!open)}
      >
        <Bell size={20} aria-hidden="true" />
        {feed.unreadCount > 0 && (
          <span className="notification-badge">
            {feed.unreadCount > 99 ? '99+' : feed.unreadCount}
          </span>
        )}
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {feed.announcement}
      </span>
      <section
        id="comment-notifications"
        className="notification-panel"
        aria-label="내 글 댓글 알림"
        hidden={!open}
      >
        <div className="notification-heading">
          <h2>댓글 알림</h2>
          <button
            aria-label="알림 닫기"
            onClick={() => {
              setOpen(false)
              trigger.current?.focus()
            }}
          >
            <X size={18} />
          </button>
        </div>
        <div className="notification-tools">
          <span>{feed.connected ? '실시간 연결됨' : '연결 확인 중'}</span>
          <button
            disabled={feed.busy || feed.unreadCount === 0}
            onClick={() => void feed.markRead()}
          >
            {feed.busy ? '읽음 처리 중…' : '모두 읽음'}
          </button>
        </div>
        {pushReady && <PushNotificationSettings key={userId} userId={userId} />}
        {feed.error && (
          <p className="notification-error" role="alert">
            {feed.error} <button onClick={feed.retry}>다시 연결</button>
          </p>
        )}
        <ul className="notification-list">
          {feed.notifications.map((item) => (
            <li key={item.id}>
              <button
                className={`notification-item${item.readAt ? '' : ' unread'}`}
                onClick={() => {
                  if (!item.readAt) void feed.markRead(item.id)
                  setOpen(false)
                  onOpenPost(item.postId)
                }}
              >
                <strong>{item.actor}님이 댓글을 남겼습니다.</strong>
                <span>{item.postTitle}</span>
                <small>
                  {item.readAt ? '읽음' : '읽지 않음'} ·{' '}
                  {new Date(item.createdAt).toLocaleString('ko-KR')}
                </small>
              </button>
            </li>
          ))}
        </ul>
        {open && !feed.ready && !feed.error && <LoadingSpinner label="알림을 불러오는 중…" />}
        {feed.ready && feed.notifications.length === 0 && (
          <p className="notification-empty">아직 받은 댓글 알림이 없습니다.</p>
        )}
        <p className="notification-caption">최근 알림 50개까지 표시합니다.</p>
      </section>
    </div>
  )
}
