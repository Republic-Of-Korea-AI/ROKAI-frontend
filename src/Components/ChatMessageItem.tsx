import { useRef } from 'react'
import { Heart, Trash2 } from 'lucide-react'
import { useChat, type ChatPeer } from './ChatProvider'
import type { LocalMessage } from '../lib/chatMessages'
import { mediaUrl } from '../lib/backend'
import MemberAvatar from './MemberAvatar'

export default function ChatMessageItem({
  message,
  peer,
  now,
  onImageLoad,
}: {
  message: LocalMessage
  peer: ChatPeer
  now: number
  onImageLoad: () => void
}) {
  const chat = useChat()!
  const mine = message.senderId === chat.userId
  const saved = message.status === 'sent'
  const canHeart = saved && !mine && !message.deletedAt
  const touch = useRef(0)
  const touchActivated = useRef(0)
  const toggle = () => {
    if (canHeart) chat.toggleHeart(peer.id, message)
  }
  const image = message.imageUrl && (
    <img src={mediaUrl(message.imageUrl)} alt="대화에 첨부된 사진" onLoad={onImageLoad} />
  )
  return (
    <div
      data-message-id={message.id}
      data-status={message.status}
      className={`chat-message${mine ? ' mine' : ''}`}
    >
      {!mine && (
        <span className="chat-avatar small">
          <MemberAvatar src={peer.avatarUrl} />
        </span>
      )}
      <div className="chat-message-content">
        <div
          className="chat-message-bubble"
          onDoubleClick={(event) => {
            if (
              (event.target as HTMLElement).closest('button,a') ||
              Date.now() - touchActivated.current < 500
            )
              return
            toggle()
          }}
          onPointerUp={(event) => {
            if (event.pointerType !== 'touch' || (event.target as HTMLElement).closest('button,a'))
              return
            const time = Date.now()
            if (touch.current && time - touch.current < 300) {
              touchActivated.current = time
              touch.current = 0
              toggle()
            } else touch.current = time
          }}
        >
          {message.deletedAt ? (
            <p className="chat-deleted">삭제된 메시지입니다.</p>
          ) : (
            <>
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
        <div className="chat-message-meta">
          {mine &&
            saved &&
            !message.deletedAt &&
            BigInt(message.id) > BigInt(chat.peerReadThrough[peer.id] || '0') && (
              <span className="chat-unread-one" aria-label="상대방이 읽지 않음">
                1
              </span>
            )}
          <time dateTime={message.createdAt}>
            {new Date(message.createdAt).toLocaleString('ko-KR', {
              month: 'numeric',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit',
            })}
          </time>
          {mine && saved && !message.deletedAt && now < Date.parse(message.createdAt) + 300000 && (
            <button
              type="button"
              className="chat-delete"
              aria-label="메시지 삭제"
              title="전송 후 5분 미만인 메시지 삭제"
              onClick={() => chat.removeMessage(peer.id, message)}
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
        {canHeart && (
          <button
            type="button"
            className={`chat-heart${message.hearted ? ' active' : ''}`}
            aria-label={message.hearted ? '하트 취소' : '하트 추가'}
            aria-pressed={!!message.hearted}
            title="메시지를 두 번 눌러도 하트를 표시할 수 있습니다."
            onClick={toggle}
          >
            <Heart size={15} fill={message.hearted ? 'currentColor' : 'none'} />
          </button>
        )}
        {mine && message.hearted && !message.deletedAt && (
          <span className="chat-heart active" aria-label="상대방의 하트">
            <Heart size={15} fill="currentColor" />
          </span>
        )}
        {chat.actionErrors[message.id] && (
          <p className="chat-error" role="alert">
            {chat.actionErrors[message.id]} 다시 시도해 주세요.
          </p>
        )}
        {message.status === 'pending' && <small aria-label="전송 상태">전송 중…</small>}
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
