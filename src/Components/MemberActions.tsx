import {
  changeFriend,
  friendVersion,
  reconcileFriend,
  useFriendChanges,
} from '../lib/optimisticFriends'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Ellipsis, MessageCircle, UserPlus } from 'lucide-react'
import { api } from '../lib/api'
import type { ChatAccess } from '../lib/chatRequests'
import { memberPath } from '../seo/routes'
import { useChat } from './ChatProvider'
import LoadingSpinner from './LoadingSpinner'
import './member-actions.css'

export default function MemberActions({
  id,
  name,
  onProfile,
}: {
  id?: string
  name: string
  onProfile?: () => void
}) {
  const chat = useChat()
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<CSSProperties>({})
  const [receivedAccess, setAccess] = useState<ChatAccess | null>(null)
  const changes = useFriendChanges(chat?.userId)
  const relationship = id ? changes.get(id) : undefined
  const currentAccess = receivedAccess?.peer.id === id ? receivedAccess : null
  const access =
    currentAccess && relationship
      ? { ...currentAccess, friendship: relationship.state }
      : currentAccess
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)
  const root = useRef<HTMLSpanElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const lock = useRef(false)
  useEffect(() => {
    if (!open || !id || !chat?.userId) return
    let live = true
    const readVersion = friendVersion()
    setError('')
    api<ChatAccess>(`/chat/${id}/access`).then(
      (result) => {
        if (live) {
          reconcileFriend(chat.userId, id, readVersion, result.friendship)
          setAccess(result)
        }
      },
      (error: Error) => {
        if (live) setError(error.message)
      },
    )
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => {
      live = false
      document.removeEventListener('pointerdown', outside)
    }
  }, [open, id, chat?.userId, chat?.requestRevision, retry])
  if (!id || !chat?.userId || id === chat.userId) return null
  async function act(kind: 'friend' | 'chat') {
    if (!access || lock.current || !chat) return
    if (kind === 'chat' && ['FRIEND', 'ACCEPTED'].includes(access.status)) {
      chat.open(access.peer)
      setOpen(false)
      return
    }
    if (kind === 'friend' && id) {
      const action =
        access.friendship === 'OUTGOING'
          ? 'cancel'
          : access.friendship === 'INCOMING'
            ? 'accept'
            : 'request'
      changeFriend(
        chat.userId,
        { id, nickname: name, avatarUrl: access.peer.avatarUrl },
        action,
        access.friendship,
      )
      return
    }
    lock.current = true
    setBusy(true)
    setError('')
    try {
      const action =
        access.status === 'INCOMING'
          ? 'accept'
          : access.status === 'OUTGOING'
            ? 'cancel'
            : 'request'
      const result = await api<ChatAccess>(`/chat/requests/${id}`, {
        method: 'PUT',
        body: { action, requestId: access.requestId },
      })
      setAccess(result)
      chat.refreshRequests()
      if (result.status === 'FRIEND' || result.status === 'ACCEPTED') {
        chat.refresh()
        chat.open(result.peer)
        setOpen(false)
      }
    } catch (error) {
      setError((error as Error).message)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  return (
    <span
      className="member-actions"
      ref={root}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          setOpen(false)
          trigger.current?.focus()
        }
      }}
    >
      <button
        type="button"
        className="member-actions-trigger"
        ref={trigger}
        aria-label={`${name}님 친구·채팅 메뉴`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => {
          const rect = trigger.current!.getBoundingClientRect()
          setPosition({
            left: Math.max(12, Math.min(rect.left, window.innerWidth - 232)),
            ...(rect.bottom + 300 > window.innerHeight
              ? { bottom: window.innerHeight - rect.top + 4 }
              : { top: rect.bottom + 4 }),
          })
          setOpen((value) => !value)
        }}
      >
        <Ellipsis size={17} />
      </button>
      {open && (
        <span
          className="member-actions-menu"
          style={position}
          role="dialog"
          aria-label={`${name}님과 연결`}
        >
          <a
            href={memberPath(id)}
            onClick={
              onProfile
                ? (event) => {
                    event.preventDefault()
                    setOpen(false)
                    onProfile()
                  }
                : undefined
            }
          >
            프로필 보기
          </a>
          {!access && !error && <LoadingSpinner label="관계 확인 중…" />}
          {access && (
            <>
              <button
                type="button"
                disabled={busy || access.friendship === 'FRIEND'}
                onClick={() => void act('friend')}
              >
                <UserPlus size={15} />
                {access.friendship === 'FRIEND'
                  ? '이미 친구입니다'
                  : access.friendship === 'INCOMING'
                    ? '친구 신청 수락'
                    : access.friendship === 'OUTGOING'
                      ? '친구 신청 취소'
                      : '친구 신청'}
              </button>
              <button type="button" disabled={busy} onClick={() => void act('chat')}>
                <MessageCircle size={15} />
                {['FRIEND', 'ACCEPTED'].includes(access.status)
                  ? '채팅하기'
                  : access.status === 'INCOMING'
                    ? '채팅 신청 수락'
                    : access.status === 'OUTGOING'
                      ? '채팅 신청 취소'
                      : '채팅 신청'}
              </button>
              {access.friendship === 'OUTGOING' && (
                <small role="status">친구 신청됨 · 수락 대기</small>
              )}
              {access.status === 'OUTGOING' && <small>상대방의 수락을 기다리고 있습니다.</small>}
              {access.status === 'NONE' && <small>상대방이 수락하면 대화할 수 있습니다.</small>}
            </>
          )}
          {busy && <LoadingSpinner label="처리 중…" />}
          {error && (
            <span role="alert">
              {error}
              <button type="button" disabled={busy} onClick={() => setRetry((value) => value + 1)}>
                다시 확인
              </button>
            </span>
          )}
        </span>
      )}
    </span>
  )
}
