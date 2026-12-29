import { useEffect, useRef, useState } from 'react'
import { Smile, Reply, Trash2 } from 'lucide-react'
import { useChat, type ChatPeer, type ChatMessage } from './ChatProvider'
import type { LocalMessage } from '../lib/chatMessages'
import { mediaUrl } from '../lib/backend'
import ChatReactionPicker from './ChatReactionPicker'
import { reactionOf, reactionName } from '../lib/chatReactions'
import MemberAvatar from './MemberAvatar'

export default function ChatMessageItem({
  message,
  peer,
  now,
  groupedBefore,
  groupedAfter,
  onImageLoad,
  onReply,
}: {
  message: LocalMessage
  peer: ChatPeer
  now: number
  groupedBefore: boolean
  groupedAfter: boolean
  onImageLoad: () => void
  onReply: (message: ChatMessage) => void
}) {
  const chat = useChat()!
  const mine = message.senderId === chat.userId
  const saved = message.status === 'sent'
  const canReact = saved && !mine && !message.deletedAt
  const selected = reactionOf(message)
  const hasReaction = saved && !message.deletedAt && !!selected
  const [picker, setPicker] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const gesture = useRef<{
    x: number
    y: number
    moved: boolean
    held: boolean
    timer?: ReturnType<typeof setTimeout>
  } | null>(null)
  const lastTap = useRef({ time: 0, x: 0, y: 0 })
  const clearGesture = () => {
    clearTimeout(gesture.current?.timer)
    gesture.current = null
  }
  useEffect(() => clearGesture, [])
  useEffect(() => {
    if (!chat.visible || !canReact) {
      setPicker(false)
      clearGesture()
      lastTap.current.time = 0
    }
  }, [chat.visible, canReact])
  const choose = (emoji: string) => {
    chat.selectReaction(peer.id, message, emoji)
    setPicker(false)
  }
  const image = message.imageUrl && (
    <img src={mediaUrl(message.imageUrl)} alt="대화에 첨부된 사진" onLoad={onImageLoad} />
  )
  return (
    <div
      data-message-id={message.id}
      data-status={message.status}
      className={`chat-message${mine ? ' mine' : ''}${groupedAfter ? ' continues' : ''}`}
    >
      {!mine && (
        <span
          className={`chat-avatar small${groupedBefore ? ' chat-avatar-spacer' : ''}`}
          aria-hidden={groupedBefore || undefined}
        >
          {!groupedBefore && <MemberAvatar src={peer.avatarUrl} />}
        </span>
      )}
      <div className="chat-message-content">
        <div
          className={`chat-message-bubble${hasReaction ? ' has-reaction' : ''}`}
          onContextMenu={(event) => {
            if (canReact && gesture.current) event.preventDefault()
          }}
          onPointerDown={(event) => {
            if (
              event.pointerType !== 'touch' ||
              !canReact ||
              (event.target as HTMLElement).closest('button,a')
            )
              return
            clearGesture()
            const current = {
              x: event.clientX,
              y: event.clientY,
              moved: false,
              held: false,
              timer: undefined as ReturnType<typeof setTimeout> | undefined,
            }
            gesture.current = current
            current.timer = setTimeout(() => {
              current.held = true
              lastTap.current.time = 0
              setPicker(true)
            }, 450)
          }}
          onPointerMove={(event) => {
            const current = gesture.current
            if (current && Math.hypot(event.clientX - current.x, event.clientY - current.y) > 10) {
              current.moved = true
              clearTimeout(current.timer)
              lastTap.current.time = 0
            }
          }}
          onPointerCancel={() => {
            clearGesture()
            lastTap.current.time = 0
          }}
          onPointerUp={(event) => {
            const current = gesture.current
            clearGesture()
            if (!current || current.moved || current.held || !canReact) return
            const time = Date.now()
            const previous = lastTap.current
            if (
              previous.time &&
              time - previous.time < 300 &&
              Math.hypot(event.clientX - previous.x, event.clientY - previous.y) < 24
            ) {
              lastTap.current.time = 0
              choose('❤️')
            } else lastTap.current = { time, x: event.clientX, y: event.clientY }
          }}
        >
          {mine &&
            message.status !== 'failed' &&
            !message.deletedAt &&
            (!saved || BigInt(message.id) > BigInt(chat.peerReadThrough[peer.id] || '0')) && (
              <span className="chat-unread-one" aria-label="상대방이 읽지 않음">
                1
              </span>
            )}
          {message.deletedAt ? (
            <p className="chat-deleted">삭제된 메시지입니다.</p>
          ) : (
            <>
              {message.replyTo && (
                <blockquote className="chat-reply-quote" aria-label="답장 원문">
                  <strong>
                    {message.replyTo.senderId === chat.userId ? '나' : peer.nickname}에게 답장
                  </strong>
                  <span>
                    {message.replyTo.deleted
                      ? '삭제된 메시지입니다.'
                      : message.replyTo.body
                        ? `${message.replyTo.image ? '사진 · ' : ''}${message.replyTo.body}`
                        : '사진'}
                  </span>
                </blockquote>
              )}
              {image &&
                (mine ? (
                  <a
                    href={mediaUrl(message.imageUrl!)}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="첨부 사진 원본 보기"
                  >
                    {image}
                  </a>
                ) : (
                  image
                ))}
              {message.body && <p>{message.body}</p>}
            </>
          )}
          {saved && !message.deletedAt && selected && (
            <div className="chat-message-reactions">
              {mine ? (
                <span
                  className="chat-reaction-badge"
                  aria-label={`상대방의 ${reactionName(selected)}`}
                >
                  {selected}
                </span>
              ) : (
                <button
                  type="button"
                  className="chat-reaction-badge"
                  aria-label={`${reactionName(selected)} 취소`}
                  aria-pressed="true"
                  onClick={() => choose(selected)}
                >
                  {selected}
                </button>
              )}
            </div>
          )}
        </div>
        {!mine && message.imageUrl && !message.deletedAt && (
          <a
            className="chat-image-original"
            href={mediaUrl(message.imageUrl)}
            target="_blank"
            rel="noreferrer"
          >
            첨부 사진 원본 보기
          </a>
        )}
        {!groupedAfter && (
          <div className="chat-message-meta">
            <time dateTime={message.createdAt}>
              {new Date(message.createdAt).toLocaleString('ko-KR', {
                month: 'numeric',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}
            </time>
          </div>
        )}
        {saved && !message.deletedAt && (
          <div className="chat-message-actions">
            {canReact && (
              <button
                ref={trigger}
                type="button"
                className="chat-action"
                aria-label="공감 선택"
                title="공감 선택"
                aria-haspopup="dialog"
                aria-expanded={picker}
                onClick={() => setPicker(!picker)}
              >
                <Smile size={18} />
              </button>
            )}
            <button
              type="button"
              className="chat-action"
              aria-label="메시지에 답장"
              title="답장"
              onClick={() => onReply(message)}
            >
              <Reply size={18} />
            </button>
            {mine && now < Date.parse(message.createdAt) + 300000 && (
              <button
                type="button"
                className="chat-action chat-delete"
                aria-label="메시지 삭제"
                title="전송 후 5분 미만인 메시지 삭제"
                onClick={() => chat.removeMessage(peer.id, message)}
              >
                <Trash2 size={15} />
              </button>
            )}
          </div>
        )}
        {picker && chat.visible && canReact && trigger.current && (
          <ChatReactionPicker
            anchor={trigger.current}
            selected={selected}
            onSelect={choose}
            onClose={() => setPicker(false)}
          />
        )}
        {chat.actionErrors[message.id] && (
          <p className="chat-error" role="alert">
            {chat.actionErrors[message.id]} 다시 시도해 주세요.
          </p>
        )}
        {message.status === 'failed' && (
          <div className="chat-error" role="alert">
            {message.error || '전송 실패'}
            <button
              type="button"
              aria-label="메시지 다시 전송"
              disabled={!chat.connected}
              onClick={() => chat.retry(message.clientId)}
            >
              다시 전송
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
