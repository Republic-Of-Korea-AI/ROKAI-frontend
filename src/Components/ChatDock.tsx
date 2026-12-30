import ChatMessageItem from './ChatMessageItem'
import ChatRequestsPanel from './ChatRequestsPanel'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ImagePlus, Maximize2, Minimize2, Minus, Send, X, Search } from 'lucide-react'
import { api, ApiError } from '../lib/api'
import { useChat } from './ChatProvider'
import type { ChatMessage, ChatPeer, Conversation } from './ChatProvider'
import MemberAvatar from './MemberAvatar'
import ChatSpeech from './ChatSpeech'
import { sameMessageRun } from '../lib/chatMessages'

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
      {chat.peer ? <ConversationView key={chat.peer.id} peer={chat.peer} /> : <ChatInbox />}
    </section>
  )
}
function ChatInbox() {
  const chat = useChat()!
  const [tab, setTab] = useState<'conversations' | 'incoming' | 'outgoing'>('conversations')
  return (
    <>
      <div className="chat-inbox-tabs" role="tablist" aria-label="메시지 분류">
        {(
          [
            ['conversations', '대화'],
            ['incoming', `받은 신청${chat.requestCount ? ` (${chat.requestCount})` : ''}`],
            ['outgoing', '보낸 신청'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'conversations' ? (
        <ConversationList />
      ) : (
        <ChatRequestsPanel key={tab} direction={tab} />
      )}
    </>
  )
}
function ConversationList() {
  const chat = useChat()!
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [items, setItems] = useState<Conversation[]>(() => chat.cachedInbox()?.conversations || [])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    const saved = chat.cachedInbox(query, page)
    setItems(saved?.conversations || [])
    setLoading(!saved)
    const timer = setTimeout(
      () => {
        void chat
          .loadInbox(query, page)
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
      },
      query ? 180 : 0,
    )
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [query, page, chat.revision])
  const displayed = new Map(items.map((item) => [item.peer.id, item]))
  for (const update of Object.values(chat.updates)) {
    const original = displayed.get(update.peer.id)
    if (
      !original &&
      (page !== 0 ||
        !update.peer.nickname ||
        !update.peer.nickname.toLocaleLowerCase().includes(query.toLocaleLowerCase()))
    )
      continue
    const newer =
      update.lastMessage &&
      (!original?.lastMessage || BigInt(update.lastMessage.id) >= BigInt(original.lastMessage.id))
    displayed.set(update.peer.id, {
      peer: update.peer.nickname ? update.peer : original!.peer,
      lastMessage: newer ? update.lastMessage : original?.lastMessage || null,
      unreadCount: update.unreadCount,
    })
  }
  const localPreviews = new Map<string, (typeof chat.messages)[string][number]>()
  for (const [peerId, messages] of Object.entries(chat.messages)) {
    const latest = messages
      .filter((message) => message.senderId === chat.userId && message.status !== 'sent')
      .at(-1)
    const conversation = displayed.get(peerId)
    if (
      latest &&
      conversation &&
      (!conversation.lastMessage ||
        latest.createdAt >= conversation.lastMessage.createdAt ||
        latest.clientId === conversation.lastMessage.clientId)
    )
      localPreviews.set(peerId, latest)
  }
  const displayItems = [...displayed.values()]
    .sort((a, b) => {
      if (localPreviews.has(a.peer.id) || localPreviews.has(b.peer.id)) {
        const aTime = localPreviews.get(a.peer.id)?.createdAt || a.lastMessage?.createdAt || ''
        const bTime = localPreviews.get(b.peer.id)?.createdAt || b.lastMessage?.createdAt || ''
        return bTime.localeCompare(aTime)
      }
      if (!a.lastMessage) return b.lastMessage ? 1 : 0
      if (!b.lastMessage) return -1
      return BigInt(a.lastMessage.id) > BigInt(b.lastMessage.id) ? -1 : 1
    })
    .map((item) => {
      const lastMessage = localPreviews.get(item.peer.id) || item.lastMessage
      return { ...item, lastMessage: lastMessage ? chat.messageView(lastMessage) : null }
    })
  return (
    <>
      <label className="chat-search">
        <Search size={17} />
        <input
          type="search"
          aria-label="대화 상대 검색"
          placeholder="대화 상대 검색"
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
        {loading && !displayItems.length && (
          <p className="chat-empty" role="status">
            대화를 불러오는 중…
          </p>
        )}
        {!loading && !error && !displayItems.length && (
          <p className="chat-empty">
            {query
              ? '검색한 대화 상대가 없습니다.'
              : '친구 또는 채팅 신청을 수락한 상대와 대화를 시작해 보세요.'}
          </p>
        )}
        {!error &&
          displayItems.map((item) => (
            <button className="chat-thread" key={item.peer.id} onClick={() => chat.open(item.peer)}>
              <span className="chat-avatar">
                <MemberAvatar src={item.peer.avatarUrl} />
              </span>
              <span className="chat-thread-copy">
                <strong>{item.peer.nickname}</strong>
                <span>
                  {item.lastMessage?.deletedAt
                    ? '삭제된 메시지입니다.'
                    : item.lastMessage?.body ||
                      (item.lastMessage?.imageUrl ? '사진을 보냈습니다.' : '대화를 시작해 보세요.')}
                  {localPreviews.get(item.peer.id)?.status === 'failed' && (
                    <small> · 전송 실패</small>
                  )}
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
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  const messages = chat.messages[peer.id] || []
  const [more, setMore] = useState(chat.histories[peer.id]?.hasMore || false)
  const [loading, setLoading] = useState(!chat.histories[peer.id])
  const [olderLoading, setOlderLoading] = useState(false)
  const [error, setError] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const [scrollVersion, setScrollVersion] = useState(0)
  const [now, setNow] = useState(Date.now())
  const readThrough = useRef('')
  const first = useRef(!chat.histories[peer.id])
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => {
    const deadline = Math.min(
      ...messages
        .filter((m) => m.senderId === chat.userId && m.status === 'sent' && !m.deletedAt)
        .map((m) => Date.parse(m.createdAt) + 300000 - chat.serverOffset)
        .filter((t) => t > now),
    )
    const timer = Number.isFinite(deadline)
      ? setTimeout(() => setNow(Date.now()), Math.max(1, deadline - Date.now()))
      : undefined
    const update = () => setNow(Date.now())
    document.addEventListener('visibilitychange', update)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [messages, chat.serverOffset, chat.userId, now])
  useEffect(() => {
    let active = true
    const latestSaved = chat.readableThrough[peer.id] ?? chat.syncCursors[peer.id] ?? '0'
    const initial = first.current
    const sync = async () => {
      let cursor = initial ? undefined : latestSaved || '0'
      for (;;) {
        const result = await chat.loadHistory(
          peer.id,
          cursor === undefined ? undefined : { after: cursor },
        )
        if (!active) return
        chat.observeState(peer.id, result)
        chat.merge(peer.id, result.messages, true)
        if (initial) {
          setMore(result.hasMore)
          chat.rememberHistory(peer.id, result.hasMore)
          first.current = false
          break
        }
        if (!result.hasMore || !result.messages.length) break
        cursor = result.messages.at(-1)!.id
      }
      if (active) await chat.syncState(peer.id)
    }
    void sync()
      .then(() => {
        if (!active) return
        setError('')
      })
      .catch((e) => {
        if (active) {
          setError(e.message)
          if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
            chat.forgetPeer(peer.id)
            first.current = true
          }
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
  const latest = messages
    .filter(
      (m) =>
        m.status === 'sent' &&
        m.senderId !== chat.userId &&
        BigInt(m.id) <= BigInt(chat.readableThrough[peer.id] || '0'),
    )
    .at(-1)?.id
  useEffect(() => {
    if (!latest) return
    const read = () => {
      if (
        !chat.visible ||
        !atBottom.current ||
        document.visibilityState !== 'visible' ||
        readThrough.current === latest
      )
        return
      readThrough.current = latest
      void api(`/chat/${peer.id}/read`, { method: 'POST', body: { through: latest } }).catch(() => {
        if (readThrough.current === latest) readThrough.current = ''
      })
    }
    read()
    document.addEventListener('visibilitychange', read)
    return () => document.removeEventListener('visibilitychange', read)
  }, [latest, peer.id, chat.revision, chat.visible, scrollVersion])
  async function older() {
    setOlderLoading(true)
    const height = scroller.current?.scrollHeight || 0
    try {
      const result = await chat.loadHistory(peer.id, {
        before: messages.find((m) => m.status === 'sent')?.id,
      })
      if (!alive.current) return
      atBottom.current = false
      chat.merge(peer.id, result.messages)
      setMore(result.hasMore)
      chat.rememberHistory(peer.id, result.hasMore)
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
          const bottom = s.scrollHeight - s.scrollTop - s.clientHeight < 80
          if (bottom !== atBottom.current) setScrollVersion((v) => v + 1)
          atBottom.current = bottom
        }}
      >
        {loading && !messages.length && <p className="chat-empty">메시지를 불러오는 중…</p>}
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
        {messages.map((message, index) => (
          <ChatMessageItem
            key={`${message.senderId}:${message.clientId}`}
            message={message}
            peer={peer}
            now={now + chat.serverOffset}
            groupedBefore={sameMessageRun(messages[index - 1], message)}
            groupedAfter={sameMessageRun(message, messages[index + 1])}
            onReply={setReplyTo}
            onImageLoad={() => {
              if (atBottom.current)
                scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
            }}
          />
        ))}
      </div>
      <ChatComposer
        peer={peer}
        replyTo={replyTo ? chat.messageView(replyTo) : null}
        onCancelReply={() => setReplyTo(null)}
        disabled={!!error || loading || !chat.visible}
        onSent={() => {
          atBottom.current = true
        }}
      />
    </>
  )
}
function ChatComposer({
  replyTo,
  onCancelReply,
  peer,
  disabled,
  onSent,
}: {
  peer: ChatPeer
  replyTo: ChatMessage | null
  onCancelReply: () => void
  disabled: boolean
  onSent: () => void
}) {
  const chat = useChat()!
  const [body, setBody] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (replyTo) textarea.current?.focus()
  }, [replyTo?.id])
  useEffect(() => {
    if (!file) {
      setPreview('')
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  function submit() {
    if (disabled || !chat.connected || replyTo?.deletedAt || (!body.trim() && !file)) return
    // Keep focus inside the user gesture so mobile keyboards stay open after sending.
    textarea.current?.focus({ preventScroll: true })
    chat.enqueue(peer, body.trim(), file, replyTo)
    onCancelReply()
    setBody('')
    setFile(null)
    onSent()
  }
  return (
    <form
      className="chat-composer"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      {replyTo && (
        <div className="chat-reply-preview" aria-label="답장 작성 중">
          <div>
            <strong>{replyTo.senderId === chat.userId ? '나' : peer.nickname}에게 답장</strong>
            <span>
              {replyTo.deletedAt
                ? '삭제된 메시지입니다. 답장을 취소해 주세요.'
                : replyTo.body
                  ? `${replyTo.imageUrl ? '사진 · ' : ''}${replyTo.body}`
                  : '사진'}
            </span>
          </div>
          <button type="button" aria-label="답장 취소" onClick={onCancelReply}>
            <X size={18} />
          </button>
        </div>
      )}
      {preview && (
        <div className="chat-preview">
          <img src={preview} alt="보낼 사진 미리보기" />
          <button
            type="button"
            aria-label="첨부 사진 제거"
            disabled={disabled}
            onClick={() => setFile(null)}
          >
            <X size={17} />
          </button>
        </div>
      )}
      <textarea
        ref={textarea}
        aria-label="메시지 입력"
        placeholder="메시지 입력…"
        maxLength={2000}
        rows={2}
        value={body}
        disabled={disabled}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.preventDefault()
            void submit()
          }
        }}
      />
      <div className="chat-compose-actions">
        <ChatSpeech value={body} onChange={setBody} disabled={disabled} />
        <button
          type="button"
          aria-label="사진 첨부"
          disabled={disabled}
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
            }
          }}
        />
        <span className="chat-length">{body.length}/2000</span>
        <button
          className="chat-send"
          type="submit"
          disabled={disabled || !chat.connected || !!replyTo?.deletedAt || (!body.trim() && !file)}
          aria-label="메시지 전송"
          onPointerDown={(e) => {
            // A tap must not transfer focus from the composer to the send button.
            if (e.isPrimary && e.button === 0 && document.activeElement === textarea.current)
              e.preventDefault()
          }}
        >
          <Send size={20} />
        </button>
      </div>
    </form>
  )
}
