import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ImagePlus, Maximize2, Minimize2, Minus, Send, X, Search } from 'lucide-react'
import { api } from '../lib/api'
import { mediaUrl } from '../lib/backend'
import { prepareImage } from '../lib/imageUpload'
import { useChat } from './ChatProvider'
import type { ChatMessage, ChatPeer, Conversation } from './ChatProvider'
import MemberAvatar from './MemberAvatar'
import ChatSpeech from './ChatSpeech'

export default function ChatDock() {
  const chat = useChat()!
  const [expanded, setExpanded] = useState(false)
  const container = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!chat.visible) return
    const previous = document.activeElement as HTMLElement | null
    container.current?.focus()
    return () => {
      if (previous?.isConnected) previous.focus()
    }
  }, [chat.visible])
  return (
    <section
      ref={container}
      style={{ display: chat.visible ? undefined : 'none' }}
      tabIndex={-1}
      role="dialog"
      aria-modal="false"
      aria-label={chat.peer ? `${chat.peer.nickname}님과의 대화` : '메시지 목록'}
      className={`chat-dock${expanded ? ' expanded' : ''}`}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          chat.close()
        }
      }}
    >
      <header className="chat-heading">
        {chat.peer && (
          <button aria-label="대화 목록으로" onClick={() => chat.open()}>
            <ArrowLeft size={21} />
          </button>
        )}
        {chat.peer && (
          <span className="chat-avatar">
            <MemberAvatar src={chat.peer.avatarUrl} />
          </span>
        )}
        <h2>{chat.peer?.nickname || '메시지'}</h2>
        {!chat.peer && chat.unread > 0 && <span className="chat-count">{chat.unread}</span>}
        <button
          aria-label={expanded ? '채팅창 축소' : '채팅창 확대'}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? <Minimize2 size={19} /> : <Maximize2 size={19} />}
        </button>
        <button aria-label="채팅창 최소화" onClick={chat.minimize}>
          <Minus size={20} />
        </button>
        <button aria-label="채팅창 닫기" onClick={chat.close}>
          <X size={23} />
        </button>
      </header>
      <p className={`chat-connection${chat.connected ? ' online' : ''}`} role="status">
        {chat.connected ? '실시간 연결됨' : '실시간 연결 중…'}
      </p>
      {chat.peer ? <ConversationView key={chat.peer.id} peer={chat.peer} /> : <ConversationList />}
    </section>
  )
}
function ConversationList() {
  const chat = useChat()!
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [items, setItems] = useState<Conversation[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    setLoading(true)
    const timer = setTimeout(() => {
      void api<{ conversations: Conversation[] }>(
        `/chat/conversations?${new URLSearchParams({ q: query, page: String(page) })}`,
      )
        .then((data) => {
          if (alive) {
            setItems(data.conversations)
            setError('')
          }
        })
        .catch((e) => {
          if (alive) setError(e.message)
        })
        .finally(() => {
          if (alive) setLoading(false)
        })
    }, 180)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [query, page, chat.revision])
  return (
    <>
      <label className="chat-search">
        <Search size={17} />
        <input
          type="search"
          aria-label="대화할 친구 검색"
          placeholder="친구 검색"
          maxLength={100}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setPage(0)
          }}
        />
      </label>
      <div className="chat-thread-list">
        {error && (
          <p className="chat-error" role="alert">
            {error}
            <button onClick={chat.refresh}>다시 불러오기</button>
          </p>
        )}
        {loading && (
          <p className="chat-empty" role="status">
            대화를 불러오는 중…
          </p>
        )}
        {!loading && !error && !items.length && (
          <p className="chat-empty">
            {query ? '검색한 친구가 없습니다.' : '친구를 추가하고 대화를 시작해 보세요.'}
          </p>
        )}
        {!error &&
          items.map((item) => (
            <button className="chat-thread" key={item.peer.id} onClick={() => chat.open(item.peer)}>
              <span className="chat-avatar">
                <MemberAvatar src={item.peer.avatarUrl} />
              </span>
              <span className="chat-thread-copy">
                <strong>{item.peer.nickname}</strong>
                <span>
                  {item.lastMessage?.body ||
                    (item.lastMessage?.imageUrl ? '사진을 보냈습니다.' : '대화를 시작해 보세요.')}
                </span>
                {item.lastMessage && (
                  <time dateTime={item.lastMessage.createdAt}>
                    {formatTime(item.lastMessage.createdAt)}
                  </time>
                )}
              </span>
              {item.unreadCount > 0 && (
                <span className="chat-count" aria-label={`안 읽은 메시지 ${item.unreadCount}개`}>
                  {item.unreadCount}
                </span>
              )}
            </button>
          ))}
      </div>
      <footer className="chat-list-footer">
        {(page > 0 || items.length === 30) && (
          <div>
            <button disabled={page === 0 || loading} onClick={() => setPage(page - 1)}>
              이전
            </button>
            <span>{page + 1}</span>
            <button disabled={items.length < 30 || loading} onClick={() => setPage(page + 1)}>
              다음
            </button>
          </div>
        )}
      </footer>
    </>
  )
}
function formatTime(value: string) {
  return new Date(value).toLocaleString('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}
function ConversationView({ peer }: { peer: ChatPeer }) {
  const chat = useChat()!
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [olderLoading, setOlderLoading] = useState(false)
  const [error, setError] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const readThrough = useRef('')
  const first = useRef(true)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    let active = true
    void api<{ messages: ChatMessage[]; hasMore: boolean }>(`/chat/${peer.id}/messages`)
      .then((result) => {
        if (!active) return
        setMessages((previous) => {
          const merged = new Map(previous.map((m) => [m.id, m]))
          result.messages.forEach((m) => merged.set(m.id, m))
          return [...merged.values()].sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1))
        })
        if (first.current) {
          setMore(result.hasMore)
          first.current = false
        }
        setError('')
      })
      .catch((e) => {
        if (active) {
          setError(e.message)
          setMessages([])
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [peer.id, chat.revision])
  useEffect(() => {
    if (atBottom.current) scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
  }, [messages])
  const latest = messages.at(-1)?.id
  useEffect(() => {
    if (!latest) return
    const read = () => {
      if (!chat.visible || document.visibilityState !== 'visible' || readThrough.current === latest)
        return
      readThrough.current = latest
      void api(`/chat/${peer.id}/read`, { method: 'POST', body: { through: latest } }).catch(() => {
        if (readThrough.current === latest) readThrough.current = ''
      })
    }
    read()
    document.addEventListener('visibilitychange', read)
    return () => document.removeEventListener('visibilitychange', read)
  }, [latest, peer.id, chat.revision, chat.visible])
  async function older() {
    setOlderLoading(true)
    const height = scroller.current?.scrollHeight || 0
    try {
      const result = await api<{ messages: ChatMessage[]; hasMore: boolean }>(
        `/chat/${peer.id}/messages?before=${messages[0]?.id}`,
      )
      if (!alive.current) return
      atBottom.current = false
      setMessages((previous) => [
        ...result.messages.filter((m) => !previous.some((p) => p.id === m.id)),
        ...previous,
      ])
      setMore(result.hasMore)
      requestAnimationFrame(() => {
        if (scroller.current) scroller.current.scrollTop += scroller.current.scrollHeight - height
      })
    } catch (e) {
      if (alive.current) setError((e as Error).message)
    } finally {
      if (alive.current) setOlderLoading(false)
    }
  }
  return (
    <>
      <div
        className="chat-messages"
        ref={scroller}
        role="log"
        aria-label="대화 내용"
        aria-live="polite"
        onScroll={() => {
          const s = scroller.current!
          atBottom.current = s.scrollHeight - s.scrollTop - s.clientHeight < 80
        }}
      >
        {loading && <p className="chat-empty">메시지를 불러오는 중…</p>}
        {error && (
          <p className="chat-error" role="alert">
            {error}
            <button onClick={chat.refresh}>다시 불러오기</button>
          </p>
        )}
        {more && !error && (
          <button className="chat-load-older" disabled={olderLoading} onClick={() => void older()}>
            {olderLoading ? '불러오는 중…' : '이전 메시지'}
          </button>
        )}
        {!loading && !error && !messages.length && (
          <p className="chat-empty">{peer.nickname}님에게 첫 메시지를 보내 보세요.</p>
        )}
        {messages.map((message) => (
          <div
            key={message.id}
            className={`chat-message${message.senderId === chat.userId ? ' mine' : ''}`}
          >
            {message.senderId !== chat.userId && (
              <span className="chat-avatar small">
                <MemberAvatar src={peer.avatarUrl} />
              </span>
            )}
            <div className="chat-message-content">
              {message.imageUrl && (
                <a
                  href={mediaUrl(message.imageUrl)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="첨부 사진 원본 보기"
                >
                  <img
                    src={mediaUrl(message.imageUrl)}
                    alt="대화에 첨부된 사진"
                    onLoad={() => {
                      if (atBottom.current)
                        scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
                    }}
                  />
                </a>
              )}
              {message.body && <p>{message.body}</p>}
              <time dateTime={message.createdAt}>{formatTime(message.createdAt)}</time>
            </div>
          </div>
        ))}
      </div>
      <ChatComposer
        peer={peer}
        disabled={!!error || loading || !chat.visible}
        onSent={() => {
          atBottom.current = true
          chat.refresh()
        }}
      />
    </>
  )
}
function ChatComposer({
  peer,
  disabled,
  onSent,
}: {
  peer: ChatPeer
  disabled: boolean
  onSent: () => void
}) {
  const chat = useChat()!
  const [body, setBody] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const alive = useRef(true)
  const uploaded = useRef<{ id: string } | null>(null)
  // Preserve the exact id and payload on an uncertain delivery; retry is idempotent.
  const attempt = useRef<{ clientId: string; body: string; imageId?: string } | null>(null)
  const [uncertain, setUncertain] = useState(false)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    if (!file) {
      setPreview('')
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  async function submit() {
    if (busy || disabled || !chat.connected || (!body.trim() && !file && !attempt.current)) return
    setBusy(true)
    setError('')
    try {
      if (!attempt.current) {
        if (file && !uploaded.current) {
          const compressed = await prepareImage(file, 'attachment')
          if (!alive.current) return
          const data = new FormData()
          data.append('file', compressed)
          uploaded.current = await api<{ id: string }>(`/chat/${peer.id}/images`, {
            method: 'POST',
            body: data,
          })
          if (!alive.current) {
            void api(`/chat/images/${uploaded.current.id}`, { method: 'DELETE' }).catch(() => {})
            return
          }
        }
        attempt.current = {
          clientId: crypto.randomUUID(),
          body: body.trim(),
          imageId: uploaded.current?.id,
        }
      }
      const request = attempt.current
      await chat.send(peer.id, request.body, request.imageId, request.clientId)
      uploaded.current = null
      attempt.current = null
      if (alive.current) {
        setBody('')
        setFile(null)
        setUncertain(false)
        onSent()
      }
    } catch (e) {
      if (alive.current) {
        setError((e as Error).message)
        setUncertain(!!attempt.current)
      }
    } finally {
      if (alive.current) setBusy(false)
    }
  }
  async function cancelAttempt() {
    // Do not delete an attachment with uncertain delivery: the server retains sent images.
    if (uploaded.current)
      void api(`/chat/images/${uploaded.current.id}`, { method: 'DELETE' }).catch(() => {})
    uploaded.current = null
    attempt.current = null
    setUncertain(false)
    setFile(null)
    setBody('')
    setError('')
    chat.refresh()
  }
  return (
    <form
      className="chat-composer"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      {preview && (
        <div className="chat-preview">
          <img src={preview} alt="보낼 사진 미리보기" />
          <button
            type="button"
            aria-label="첨부 사진 제거"
            disabled={busy || uncertain}
            onClick={() => setFile(null)}
          >
            <X size={17} />
          </button>
        </div>
      )}
      {error && (
        <p className="chat-error" role="alert">
          {error}
          {uncertain && (
            <button type="button" onClick={() => void cancelAttempt()}>
              대화 확인 후 입력 초기화
            </button>
          )}
        </p>
      )}
      <textarea
        aria-label="메시지 입력"
        placeholder="메시지 입력…"
        maxLength={2000}
        rows={2}
        value={body}
        disabled={busy || uncertain || disabled}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.preventDefault()
            void submit()
          }
        }}
      />
      <div className="chat-compose-actions">
        <ChatSpeech value={body} onChange={setBody} disabled={busy || uncertain || disabled} />
        <button
          type="button"
          aria-label="사진 첨부"
          disabled={busy || uncertain || disabled}
          onClick={() => input.current?.click()}
        >
          <ImagePlus size={20} />
        </button>
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          hidden
          onChange={(e) => {
            const selected = e.target.files?.[0]
            e.target.value = ''
            if (selected) {
              setFile(selected)
              setError('')
            }
          }}
        />
        <span className="chat-length">{body.length}/2000</span>
        <button
          className="chat-send"
          type="submit"
          disabled={busy || disabled || !chat.connected || (!body.trim() && !file && !uncertain)}
          aria-label={uncertain ? '메시지 다시 전송' : '메시지 전송'}
        >
          {busy ? '전송 중…' : uncertain ? '다시 전송' : <Send size={20} />}
        </button>
      </div>
    </form>
  )
}
