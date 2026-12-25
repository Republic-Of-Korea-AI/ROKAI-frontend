import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import type { ReactNode } from 'react'
import type { User } from '../types'
import { api } from '../lib/api'
import { backendUrl } from '../lib/backend'
import ChatBubble from './ChatBubble'
import messageIcon from '../assets/images/message.png'
import './chat.css'

export type ChatPeer = { id: string; nickname: string; avatarUrl: string | null }
export type ChatMessage = {
  id: string
  clientId: string
  senderId: string
  recipientId: string
  body: string
  imageUrl: string | null
  createdAt: string
}
export type Conversation = { peer: ChatPeer; lastMessage: ChatMessage | null; unreadCount: number }
type Event = { type: string; message?: ChatMessage | string; clientId?: string }
type Context = {
  userId: string
  peer: ChatPeer | null
  visible: boolean
  connected: boolean
  revision: number
  unread: number
  minimize: () => void
  open: (peer?: ChatPeer) => void
  close: () => void
  refresh: () => void
  send: (peerId: string, body: string, imageId?: string, clientId?: string) => Promise<ChatMessage>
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
  const [floating, setFloating] = useState(false)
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
  useEffect(() => {
    if (!userId) return
    let active = true
    const timer = setTimeout(() => {
      void api<{ unreadCount: number }>('/chat/conversations')
        .then((data) => {
          if (active) setUnread(data.unreadCount)
        })
        .catch(() => {})
    }, 150)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [userId, revision])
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
            refresh()
          }
          if (event.type === 'read') refresh()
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
      refresh()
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
  }, [userId, refresh])
  const send: Context['send'] = (peerId, body, imageId, clientId = crypto.randomUUID()) =>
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
        socket.current.send(JSON.stringify({ type: 'send', peerId, body, imageId, clientId }))
      } catch {
        clearTimeout(timer)
        pending.current.delete(clientId)
        reject(new Error('전송하지 못했습니다. 다시 시도해 주세요.'))
      }
    })
  const value: Context = {
    userId,
    peer,
    visible,
    connected,
    revision,
    unread,
    refresh,
    send,
    open: (target) => {
      setPeer(target || null)
      setVisible(true)
      setFloating(false)
      refresh()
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
      {chat.unread > 0 && (
        <span className="chat-badge">{chat.unread > 99 ? '99+' : chat.unread}</span>
      )}
    </button>
  )
}
