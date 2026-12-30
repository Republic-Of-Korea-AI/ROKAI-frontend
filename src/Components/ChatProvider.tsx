import { reactionOf } from '../lib/chatReactions'
import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import type { User } from '../types'
import { prepareImage } from '../lib/imageUpload'
import { latestMessage, mergeMessages, type LocalMessage } from '../lib/chatMessages'
import { api } from '../lib/api'
import { backendUrl } from '../lib/backend'
import ChatBubble from './ChatBubble'
import messageIcon from '../assets/images/message.png'
import './chat.css'
import type { ChatRequestPage } from '../lib/chatRequests'

export type ChatPeer = { id: string; nickname: string; avatarUrl: string | null }
export type ChatReply = {
  id: string
  senderId: string
  body: string
  image: boolean
  deleted: boolean
}
export type ChatMessage = {
  id: string
  clientId: string
  senderId: string
  recipientId: string
  body: string
  imageUrl: string | null
  createdAt: string
  deletedAt?: string | null
  reaction?: string | null
  replyTo?: ChatReply | null
  hearted?: boolean
  revision?: string
}
export type Conversation = { peer: ChatPeer; lastMessage: ChatMessage | null; unreadCount: number }
export type ChatInboxSnapshot = {
  conversations: Conversation[]
  unreadCount: number
  unreadByPeer?: Record<string, number>
}
type Event = {
  conversationsChanged?: boolean
  type: string
  message?: ChatMessage | string
  clientId?: string
  peer?: ChatPeer
  peerId?: string
  peerReadThrough?: string
  changeCursor?: string
  through?: string
  unreadCount?: number
  latestId?: string
  previousId?: string
}
export type ChatState = {
  messages: ChatMessage[]
  hasMore: boolean
  peerReadThrough?: string
  changeCursor?: string
  serverNow?: string
}
type Mutation = { deleted?: boolean; reaction?: string | null }
type Context = {
  userId: string
  peer: ChatPeer | null
  visible: boolean
  connected: boolean
  revision: number
  unread: number
  requestCount: number
  requestRevision: number
  refreshRequests: () => void
  peerReadThrough: Record<string, string>
  serverOffset: number
  observeState: (peerId: string, state: ChatState) => void
  syncState: (peerId: string) => Promise<void>
  removeMessage: (peerId: string, message: ChatMessage) => void
  selectReaction: (peerId: string, message: ChatMessage, emoji: string) => void
  messageView: (message: ChatMessage) => ChatMessage
  actionErrors: Record<string, string>
  readableThrough: Record<string, string>
  syncCursors: Record<string, string>
  messages: Record<string, LocalMessage[]>
  updates: Record<string, Conversation>
  loadInbox: (query?: string, page?: number, force?: boolean) => Promise<ChatInboxSnapshot>
  loadHistory: (peerId: string, cursor?: { before?: string; after?: string }) => Promise<ChatState>
  cachedInbox: (query?: string, page?: number) => ChatInboxSnapshot | undefined
  histories: Record<string, { hasMore: boolean }>
  rememberHistory: (peerId: string, hasMore: boolean) => void
  forgetPeer: (peerId: string) => void
  merge: (peerId: string, messages: ChatMessage[], synchronized?: boolean) => void
  enqueue: (peer: ChatPeer, body: string, file: File | null, replyTo?: ChatMessage | null) => void
  retry: (clientId: string) => void
  minimize: () => void
  open: (peer?: ChatPeer) => void
  close: () => void
  refresh: () => void
  send: (
    peerId: string,
    body: string,
    imageId?: string,
    clientId?: string,
    replyToId?: string,
  ) => Promise<ChatMessage>
}
const ChatContext = createContext<Context | null>(null)
const ChatDock = lazy(() => import('./ChatDock'))
export const useChat = () => useContext(ChatContext)

export default function ChatProvider({
  user,
  children,
}: {
  user: User | null
  children: ReactNode
}) {
  // Changing accounts unmounts every draft, subscription and private message immediately.
  return (
    <ChatSession key={user?.id || 'guest'} userId={user?.profileCompleted ? user.id : ''}>
      {children}
    </ChatSession>
  )
}
function ChatSession({ userId, children }: { userId: string; children: ReactNode }) {
  const [peer, setPeer] = useState<ChatPeer | null>(null)
  const [visible, setVisible] = useState(false)
  const [connected, setConnected] = useState(false)
  const [revision, setRevision] = useState(0)
  const [unread, setUnread] = useState(0)
  const [requestCount, setRequestCount] = useState(0)
  const [requestRevision, setRequestRevision] = useState(0)
  const refreshRequests = useCallback(() => setRequestRevision((value) => value + 1), [])
  const [floating, setFloating] = useState(false)
  useEffect(() => {
    if (!userId) return
    let active = true
    const openPush = async (value: string) => {
      const url = new URL(value, window.location.origin)
      const id = url.searchParams.get('chat')
      if (
        url.origin !== window.location.origin ||
        url.searchParams.get('pushOwner') !== userId ||
        !/^[0-9a-f-]{36}$/i.test(id || '')
      )
        return
      try {
        const target = await api<ChatPeer>(`/profiles/${id}`)
        if (active) {
          setPeer({ id: target.id, nickname: target.nickname, avatarUrl: target.avatarUrl })
          setVisible(true)
          setFloating(false)
        }
      } catch {
        /* Normal profile/chat authorization errors remain handled by the existing UI. */
      }
      if (active && window.location.search.includes('pushOwner=')) {
        const current = new URL(window.location.href)
        current.searchParams.delete('chat')
        current.searchParams.delete('pushOwner')
        window.history.replaceState(null, '', current.pathname + current.search + current.hash)
      }
    }
    const onPush = (event: globalThis.Event) => {
      void openPush((event as CustomEvent<string>).detail)
    }
    void openPush(window.location.href)
    window.addEventListener('rokai-push-chat', onPush)
    return () => {
      active = false
      window.removeEventListener('rokai-push-chat', onPush)
    }
  }, [userId])
  const socket = useRef<WebSocket | null>(null)
  const pending = useRef(
    new Map<
      string,
      {
        resolve: (m: ChatMessage) => void
        reject: (e: Error) => void
        timer: ReturnType<typeof setTimeout>
      }
    >(),
  )
  const refresh = useCallback(() => setRevision((n) => n + 1), [])
  const [messages, setMessages] = useState<Record<string, LocalMessage[]>>({})
  const [updates, setUpdates] = useState<Record<string, Conversation>>({})
  // Session-scoped only: private chat data is never persisted to localStorage/service-worker caches.
  const inboxSnapshots = useRef(new Map<string, { data: ChatInboxSnapshot; at: number }>())
  // A read receipt must not cancel/coalesce-away an in-flight history request.
  // Keep this separate from api()'s general cache, which is cleared by writes.
  const historyPending = useRef(new Map<string, Promise<ChatState>>())
  const fetchChatState = useCallback((path: string) => {
    const pending = historyPending.current.get(path)
    if (pending) return pending
    const request = api<ChatState>(path)
    historyPending.current.set(path, request)
    const finish = () => {
      if (historyPending.current.get(path) === request) historyPending.current.delete(path)
    }
    void request.then(finish, finish)
    return request
  }, [])
  const loadHistory = useCallback(
    (id: string, cursor?: { before?: string; after?: string }) => {
      const query =
        cursor?.before !== undefined
          ? `?before=${cursor.before}`
          : cursor?.after !== undefined
            ? `?after=${cursor.after}`
            : ''
      return fetchChatState(`/chat/${id}/messages${query}`)
    },
    [fetchChatState],
  )
  const inboxVersions = useRef(new WeakMap<ChatInboxSnapshot, Record<string, number>>())
  const inboxPending = useRef(new Map<string, Promise<ChatInboxSnapshot>>())
  const histories = useRef<Record<string, { hasMore: boolean }>>({})
  const loadInbox = useCallback((query = '', page = 0, force = false) => {
    const key = new URLSearchParams({ q: query, page: String(page) }).toString()
    const pending = inboxPending.current.get(key)
    if (pending) return pending
    const saved = inboxSnapshots.current.get(key)
    // Coalesce the initial WebSocket ready event and the inbox opening in the same instant.
    if (!force && saved && Date.now() - saved.at < 750) return Promise.resolve(saved.data)
    const versions = { ...countVersions.current }
    const request = api<ChatInboxSnapshot>(`/chat/conversations?${key}`).then((data) => {
      inboxVersions.current.set(data, versions)
      if (mounted.current) {
        if (inboxSnapshots.current.size >= 20)
          inboxSnapshots.current.delete(inboxSnapshots.current.keys().next().value!)
        inboxSnapshots.current.set(key, { data, at: Date.now() })
      }
      return data
    })
    inboxPending.current.set(key, request)
    const finish = () => {
      if (inboxPending.current.get(key) === request) inboxPending.current.delete(key)
    }
    void request.then(finish, finish)
    return request
  }, [])
  const cachedInbox = (query = '', page = 0) =>
    inboxSnapshots.current.get(new URLSearchParams({ q: query, page: String(page) }).toString())
      ?.data
  const forgetPeer = (id: string) => {
    delete histories.current[id]
    delete changeCursors.current[id]
    delete sequences.current[id]
    delete syncCursors.current[id]
    inboxSnapshots.current.clear()
    for (const [key, message] of confirmed.current)
      if (message.senderId === id || message.recipientId === id) confirmed.current.delete(key)
    setMessages((old) => {
      const next = { ...old }
      delete next[id]
      return next
    })
    setUpdates((old) => {
      const next = { ...old }
      delete next[id]
      return next
    })
  }
  const confirmed = useRef(new Map<string, ChatMessage>())
  const changeCursors = useRef<Record<string, string>>({})
  const [peerReadThrough, setPeerReadThrough] = useState<Record<string, string>>({})
  const [serverOffset, setServerOffset] = useState(0)
  const [mutations, setMutations] = useState<Record<string, Mutation>>({})
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({})
  const deleting = useRef(new Set<string>())
  const reactions = useRef(new Map<string, { desired: string | null }>())
  const observeRead = useCallback((peerId: string, through?: string) => {
    if (through === undefined) return
    setPeerReadThrough((old) =>
      BigInt(old[peerId] || '0') >= BigInt(through) ? old : { ...old, [peerId]: through },
    )
  }, [])
  const observeState = (peerId: string, state: ChatState) => {
    observeRead(peerId, state.peerReadThrough)
    if (state.changeCursor !== undefined && changeCursors.current[peerId] === undefined)
      changeCursors.current[peerId] = state.changeCursor
    if (state.serverNow) setServerOffset(Date.parse(state.serverNow) - Date.now())
  }
  const patch = useCallback((peerId: string, incoming: ChatMessage) => {
    const message = latestMessage(confirmed.current.get(incoming.id), incoming)
    confirmed.current.set(message.id, message)
    setMessages((old) => ({
      ...old,
      [peerId]: (old[peerId] || []).map((m) =>
        m.id === message.id ? { ...message, status: 'sent' } : m,
      ),
    }))
    setUpdates((old) =>
      old[peerId]?.lastMessage?.id === message.id
        ? { ...old, [peerId]: { ...old[peerId], lastMessage: message } }
        : old,
    )
  }, [])
  const syncState = async (peerId: string) => {
    if (changeCursors.current[peerId] === undefined) return
    let cursor = changeCursors.current[peerId] || '0'
    for (;;) {
      const result = await fetchChatState(`/chat/${peerId}/state?after=${cursor}`)
      if (!mounted.current) return
      for (const message of result.messages) patch(peerId, message)
      observeRead(peerId, result.peerReadThrough)
      if (result.serverNow) setServerOffset(Date.parse(result.serverNow) - Date.now())
      const next = result.changeCursor || cursor
      changeCursors.current[peerId] = next
      if (!result.hasMore || BigInt(next) <= BigInt(cursor)) return
      cursor = next
    }
  }
  const clearMutation = (id: string) =>
    setMutations((old) => {
      const next = { ...old }
      delete next[id]
      return next
    })
  const clearError = (id: string) =>
    setActionErrors((old) => {
      const next = { ...old }
      delete next[id]
      return next
    })
  const removeMessage = (peerId: string, message: ChatMessage) => {
    if (deleting.current.has(message.id)) return
    deleting.current.add(message.id)
    clearError(message.id)
    setMutations((old) => ({ ...old, [message.id]: { deleted: true } }))
    void api<ChatMessage>(`/chat/${peerId}/messages/${message.id}`, { method: 'DELETE' })
      .then(
        (saved) => {
          if (mounted.current) patch(peerId, saved)
        },
        (error: Error) => {
          if (mounted.current) setActionErrors((old) => ({ ...old, [message.id]: error.message }))
        },
      )
      .finally(() => {
        deleting.current.delete(message.id)
        if (mounted.current) clearMutation(message.id)
      })
  }
  const selectReaction = (peerId: string, message: ChatMessage, emoji: string) => {
    const existing = reactions.current.get(message.id)
    const selected = existing ? existing.desired : reactionOf(message)
    const desired = selected === emoji ? null : emoji
    clearError(message.id)
    setMutations((old) => ({ ...old, [message.id]: { reaction: desired } }))
    if (existing) {
      existing.desired = desired
      return
    }
    const work = { desired }
    reactions.current.set(message.id, work)
    void (async () => {
      try {
        for (;;) {
          const chosen = work.desired
          try {
            const saved = await api<ChatMessage>(
              `/chat/${peerId}/messages/${message.id}/reaction`,
              {
                method: 'PUT',
                body: { emoji: chosen },
              },
            )
            if (!mounted.current) return
            patch(peerId, saved)
          } catch (error) {
            if (!mounted.current) return
            if (work.desired !== chosen) continue
            setActionErrors((old) => ({ ...old, [message.id]: (error as Error).message }))
            return
          }
          if (work.desired === chosen || confirmed.current.get(message.id)?.deletedAt) return
        }
      } finally {
        reactions.current.delete(message.id)
        if (mounted.current) clearMutation(message.id)
      }
    })()
  }
  const messageView = (input: ChatMessage): ChatMessage => {
    let message = latestMessage(confirmed.current.get(input.id), input)
    const local = mutations[message.id]
    if (message.replyTo) {
      const original = confirmed.current.get(message.replyTo.id)
      const deleted =
        message.replyTo.deleted || original?.deletedAt || mutations[message.replyTo.id]?.deleted
      const replyTo = deleted
        ? { ...message.replyTo, body: '', image: false, deleted: true }
        : message.replyTo
      message = { ...message, replyTo }
    }
    if (message.deletedAt) return message
    if (local?.deleted)
      return {
        ...message,
        body: '',
        imageUrl: null,
        replyTo: null,
        deletedAt: new Date().toISOString(),
        hearted: false,
        reaction: null,
      }
    return local?.reaction !== undefined
      ? { ...message, reaction: local.reaction, hearted: local.reaction === '❤️' }
      : message
  }
  const syncCursors = useRef<Record<string, string>>({})
  const sequences = useRef<Record<string, { cursor: string; next: Map<string, string> }>>({})
  const advance = (
    id: string,
    previousId?: string,
    messageId?: string,
    synchronizedId?: string,
  ) => {
    const sequence = (sequences.current[id] ||= { cursor: '0', next: new Map() })
    if (previousId !== undefined && messageId && BigInt(messageId) > BigInt(sequence.cursor))
      sequence.next.set(previousId, messageId)
    if (synchronizedId && BigInt(synchronizedId) > BigInt(sequence.cursor))
      sequence.cursor = synchronizedId
    while (sequence.next.has(sequence.cursor)) {
      const next = sequence.next.get(sequence.cursor)!
      sequence.next.delete(sequence.cursor)
      sequence.cursor = next
    }
    for (const [previous, next] of sequence.next)
      if (BigInt(next) <= BigInt(sequence.cursor)) sequence.next.delete(previous)
  }
  const seen = useRef(new Set<string>())
  const counts = useRef<Record<string, number>>({})
  const deliveryVersions = useRef<
    Record<string, { latest: bigint; through: bigint; change: bigint }>
  >({})
  const countVersions = useRef<Record<string, number>>({})
  const drafts = useRef(
    new Map<
      string,
      {
        peer: ChatPeer
        body: string
        file: File | null
        imageId?: string
        replyTo?: ChatReply
        preview: string
        createdAt: string
        running: boolean
        started: number
      }
    >(),
  )
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      for (const d of drafts.current.values()) if (d.preview) URL.revokeObjectURL(d.preview)
    }
  }, [])
  const merge = useCallback(
    (peerId: string, incoming: ChatMessage[], synchronized = false) => {
      if (synchronized && incoming.length)
        advance(peerId, undefined, undefined, incoming.at(-1)!.id)
      incoming = incoming.map((m) => {
        const saved = latestMessage(confirmed.current.get(m.id), m)
        confirmed.current.set(m.id, saved)
        return saved
      })
      for (const m of incoming) {
        seen.current.add(m.id)
        const draft = drafts.current.get(m.clientId)
        if (draft && m.senderId === userId) {
          if (draft.preview) URL.revokeObjectURL(draft.preview)
          drafts.current.delete(m.clientId)
          performance.measure('chat:confirmation', { start: draft.started, end: performance.now() })
        }
      }
      setMessages((old) => ({
        ...old,
        [peerId]: mergeMessages(
          old[peerId] || [],
          incoming.map((m) => ({ ...m, status: 'sent' })),
        ),
      }))
    },
    [userId],
  )
  // Snapshot only on initial connection/reconnection or an explicit retry, never per message.
  useEffect(() => {
    if (!userId) return
    let active = true
    void loadInbox('', 0, true)
      .then((data) => {
        if (!active) return
        const versions = inboxVersions.current.get(data) || {}
        const snapshot =
          data.unreadByPeer ||
          Object.fromEntries(data.conversations.map((c) => [c.peer.id, c.unreadCount]))
        for (const id of new Set([...Object.keys(counts.current), ...Object.keys(snapshot)])) {
          if ((versions[id] || 0) === (countVersions.current[id] || 0))
            counts.current[id] = snapshot[id] || 0
        }
        setUnread(Object.values(counts.current).reduce((a, b) => a + b, 0))
        setUpdates((old) => {
          const next = Object.fromEntries(
            Object.entries(old).filter(
              ([id]) => (versions[id] || 0) !== (countVersions.current[id] || 0),
            ),
          )
          for (const row of data.conversations) if (!next[row.peer.id]) next[row.peer.id] = row
          return next
        })
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [userId, revision, loadInbox])
  useEffect(() => {
    if (!userId) return
    let alive = true,
      retry = 0,
      connecting = false
    let reconnect: ReturnType<typeof setTimeout>, watchdog: ReturnType<typeof setTimeout>
    const rejectPending = () => {
      for (const p of pending.current.values()) {
        clearTimeout(p.timer)
        p.reject(new Error('전송 확인을 받지 못했습니다. 다시 시도해 주세요.'))
      }
      pending.current.clear()
    }
    const schedule = () => {
      if (alive) reconnect = setTimeout(connect, Math.min(30000, 1000 * 2 ** Math.min(retry++, 5)))
    }
    const connect = async () => {
      if (connecting || socket.current || !alive) return
      connecting = true
      try {
        const { ticket } = await api<{ ticket: string }>('/chat/socket-ticket', { method: 'POST' })
        if (!alive) return
        const url = new URL(
          backendUrl(`/api/chat/socket?ticket=${encodeURIComponent(ticket)}`),
          window.location.href,
        )
        url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
        const ws = new WebSocket(url)
        socket.current = ws
        const watch = () => {
          clearTimeout(watchdog)
          watchdog = setTimeout(() => ws.close(), 50000)
        }
        watch()
        ws.onmessage = ({ data }) => {
          if (!alive) return
          watch()
          let event: Event
          try {
            event = JSON.parse(data) as Event
          } catch {
            return
          }
          const updateCount = (id: string) => {
            if (event.unreadCount === undefined) return false
            const next = {
              latest: BigInt(event.latestId || '0'),
              through: BigInt(event.through || '0'),
              change: BigInt(event.changeCursor || '0'),
            }
            const old = deliveryVersions.current[id]
            if (
              old &&
              (next.latest < old.latest || next.through < old.through || next.change < old.change)
            )
              return false
            deliveryVersions.current[id] = next
            counts.current[id] = event.unreadCount
            countVersions.current[id] = (countVersions.current[id] || 0) + 1
            setUnread(Object.values(counts.current).reduce((a, b) => a + b, 0))
            return true
          }
          if (event.peerId) observeRead(event.peerId, event.peerReadThrough)
          if (event.type === 'message-updated' && typeof event.message === 'object') {
            const message = event.message
            const peerId = message.senderId === userId ? message.recipientId : message.senderId
            patch(peerId, message)
            if (updateCount(peerId))
              setUpdates((old) =>
                old[peerId]
                  ? {
                      ...old,
                      [peerId]: { ...old[peerId], unreadCount: counts.current[peerId] || 0 },
                    }
                  : old,
              )
          }
          if (event.type === 'requests-changed') {
            inboxSnapshots.current.clear()
            refreshRequests()
            if (event.conversationsChanged) refresh()
          }
          if (event.type === 'ready') {
            retry = 0
            setConnected(true)
            refresh()
          }
          if (
            (event.type === 'ack' || event.type === 'message') &&
            typeof event.message === 'object'
          ) {
            const p = pending.current.get(event.message.clientId)
            if (p) {
              clearTimeout(p.timer)
              pending.current.delete(event.message.clientId)
              p.resolve(event.message)
            }
            const message = event.message
            const peerId = message.senderId === userId ? message.recipientId : message.senderId
            const duplicate = seen.current.has(message.id)
            advance(peerId, event.previousId, message.id)
            merge(peerId, [message])
            if (event.unreadCount !== undefined) updateCount(peerId)
            else if (!duplicate && message.recipientId === userId) {
              counts.current[peerId] = (counts.current[peerId] || 0) + 1
              countVersions.current[peerId] = (countVersions.current[peerId] || 0) + 1
              setUnread(Object.values(counts.current).reduce((a, b) => a + b, 0))
            }
            setUpdates((old) => {
              const prior = old[peerId]
              const peerInfo = event.peer ||
                prior?.peer || { id: peerId, nickname: '', avatarUrl: null }
              const newest =
                !prior?.lastMessage || BigInt(message.id) >= BigInt(prior.lastMessage.id)
              return {
                ...old,
                [peerId]: {
                  peer: peerInfo,
                  lastMessage: newest ? message : prior.lastMessage,
                  unreadCount: counts.current[peerId] || 0,
                },
              }
            })
          }
          if (event.type === 'read' && event.peerId && updateCount(event.peerId)) {
            const peerId = event.peerId
            setUpdates((old) => ({
              ...old,
              [peerId]: {
                ...(old[peerId] || {
                  peer: { id: peerId, nickname: '', avatarUrl: null },
                  lastMessage: null,
                }),
                unreadCount: counts.current[peerId] || 0,
              },
            }))
          }
          if (event.type === 'error') {
            const p = pending.current.get(event.clientId || '')
            if (p) {
              clearTimeout(p.timer)
              pending.current.delete(event.clientId!)
              p.reject(
                new Error(
                  typeof event.message === 'string' ? event.message : '전송하지 못했습니다.',
                ),
              )
            }
          }
        }
        ws.onclose = () => {
          clearTimeout(watchdog)
          if (socket.current === ws) socket.current = null
          if (alive) {
            syncCursors.current = Object.fromEntries(
              Object.entries(sequences.current).map(([id, sequence]) => [id, sequence.cursor]),
            )
            setConnected(false)
            rejectPending()
            schedule()
          }
        }
        ws.onerror = () => ws.close()
      } catch {
        schedule()
      } finally {
        connecting = false
      }
    }
    const resume = () => {
      if (!socket.current) {
        clearTimeout(reconnect)
        void connect()
      }
    }
    const focus = () => {
      if (document.visibilityState === 'visible') resume()
    }
    void connect()
    window.addEventListener('online', resume)
    document.addEventListener('visibilitychange', focus)
    return () => {
      alive = false
      clearTimeout(reconnect)
      clearTimeout(watchdog)
      socket.current?.close()
      socket.current = null
      rejectPending()
      window.removeEventListener('online', resume)
      document.removeEventListener('visibilitychange', focus)
    }
  }, [userId, refresh, merge, refreshRequests, observeRead, patch])
  useEffect(() => {
    if (!userId) return
    let live = true
    void api<ChatRequestPage>('/chat/requests?direction=incoming&page=0')
      .then((data) => {
        if (live) setRequestCount(data.incomingCount)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [userId, requestRevision, revision])
  const send: Context['send'] = (
    peerId,
    body,
    imageId,
    clientId = crypto.randomUUID(),
    replyToId,
  ) =>
    new Promise((resolve, reject) => {
      if (socket.current?.readyState !== WebSocket.OPEN || !connected) {
        reject(new Error('채팅 서버에 연결 중입니다. 잠시 후 다시 시도해 주세요.'))
        return
      }
      const timer = setTimeout(() => {
        pending.current.delete(clientId)
        reject(new Error('전송 확인을 받지 못했습니다. 다시 시도해 주세요.'))
      }, 15000)
      pending.current.set(clientId, { resolve, reject, timer })
      try {
        socket.current.send(
          JSON.stringify({ type: 'send', peerId, body, imageId, clientId, replyToId }),
        )
      } catch {
        clearTimeout(timer)
        pending.current.delete(clientId)
        reject(new Error('전송하지 못했습니다. 다시 시도해 주세요.'))
      }
    })
  async function deliver(clientId: string) {
    const d = drafts.current.get(clientId)
    if (!d || d.running) return
    d.running = true
    const update = (status: LocalMessage['status'], error?: string) => {
      if (!mounted.current) return
      const m: LocalMessage = {
        id: `local:${clientId}`,
        clientId,
        senderId: userId,
        recipientId: d.peer.id,
        body: d.body,
        imageUrl: d.preview || null,
        createdAt: d.createdAt,
        replyTo: d.replyTo,
        status,
        error,
      }
      setMessages((old) => ({ ...old, [d.peer.id]: mergeMessages(old[d.peer.id] || [], [m]) }))
    }
    update('pending')
    try {
      if (d.file && !d.imageId) {
        const compressed = await prepareImage(d.file, 'attachment')
        if (!mounted.current) return
        const data = new FormData()
        data.append('file', compressed)
        const uploaded = await api<{ id: string }>(`/chat/${d.peer.id}/images`, {
          method: 'POST',
          body: data,
        })
        d.imageId = uploaded.id
      }
      if (!mounted.current) return
      const message = await send(d.peer.id, d.body, d.imageId, clientId, d.replyTo?.id)
      if (mounted.current) merge(d.peer.id, [message])
    } catch (error) {
      update('failed', (error as Error).message)
    } finally {
      d.running = false
    }
  }
  const enqueue: Context['enqueue'] = (target, body, file, replyTo) => {
    const clientId = crypto.randomUUID()
    const started = performance.now()
    drafts.current.set(clientId, {
      peer: target,
      replyTo: replyTo
        ? {
            id: replyTo.id,
            senderId: replyTo.senderId,
            body: [...replyTo.body].slice(0, 200).join(''),
            image: !!replyTo.imageUrl,
            deleted: !!replyTo.deletedAt,
          }
        : undefined,
      body,
      file,
      preview: file ? URL.createObjectURL(file) : '',
      createdAt: new Date().toISOString(),
      running: false,
      started,
    })
    setUpdates((old) => ({
      ...old,
      [target.id]: old[target.id] || { peer: target, lastMessage: null, unreadCount: 0 },
    }))
    void deliver(clientId)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (mounted.current)
          performance.measure('chat:optimistic-paint', { start: started, end: performance.now() })
      }),
    )
  }
  const displayedMessages = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(messages).map(([id, list]) => [
          id,
          list.map((m) => ({ ...m, ...messageView(m) })),
        ]),
      ),
    [messages, mutations],
  )
  const value: Context = {
    userId,
    peer,
    visible,
    connected,
    revision,
    unread,
    requestCount,
    requestRevision,
    refreshRequests,
    peerReadThrough,
    serverOffset,
    observeState,
    syncState,
    removeMessage,
    selectReaction,
    messageView,
    actionErrors,
    readableThrough: Object.fromEntries(
      Object.entries(sequences.current).map(([id, sequence]) => [id, sequence.cursor]),
    ),
    syncCursors: syncCursors.current,
    messages: displayedMessages,
    updates,
    loadInbox,
    loadHistory,
    cachedInbox,
    histories: histories.current,
    rememberHistory: (id, hasMore) => {
      histories.current[id] = { hasMore }
    },
    forgetPeer,
    merge,
    enqueue,
    retry: (id) => {
      void deliver(id)
    },
    refresh,
    send,
    open: (target) => {
      setPeer(target || null)
      setVisible(true)
      setFloating(false)
    },
    close: () => setVisible(false),
    minimize: () => {
      setVisible(false)
      setFloating(true)
    },
  }
  return (
    <ChatContext.Provider value={value}>
      {children}
      {userId && floating && !visible && (
        <ChatBubble
          peer={peer}
          onOpen={() => value.open(peer || undefined)}
          onRemove={() => setFloating(false)}
        />
      )}
      {userId && (visible || floating) && (
        <Suspense
          fallback={
            <div className="chat-loading" role="status">
              채팅을 여는 중…
            </div>
          }
        >
          <ChatDock />
        </Suspense>
      )}
    </ChatContext.Provider>
  )
}
export function ChatLauncher() {
  const chat = useChat()
  if (!chat?.userId) return null
  return (
    <button
      className="chat-launcher"
      aria-label="메시지"
      aria-expanded={chat.visible}
      onClick={() => chat.open()}
    >
      <img src={messageIcon} alt="" width={24} height={24} />
      {chat.unread + chat.requestCount > 0 && (
        <span className="chat-badge">
          {chat.unread + chat.requestCount > 99 ? '99+' : chat.unread + chat.requestCount}
        </span>
      )}
    </button>
  )
}
