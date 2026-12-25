import { useEffect, useRef, useState } from 'react'
import { Trash2, X } from 'lucide-react'
import MemberAvatar from './MemberAvatar'
import type { ChatPeer } from './ChatProvider'
import messageIcon from '../assets/images/message.png'

const SIZE = 58
const clamp = (x: number, y: number) => ({
  x: Math.max(8, Math.min(x, window.innerWidth - SIZE - 8)),
  y: Math.max(8, Math.min(y, window.innerHeight - SIZE - 8)),
})
export default function ChatBubble({
  peer,
  onOpen,
  onRemove,
}: {
  peer: ChatPeer | null
  onOpen: () => void
  onRemove: () => void
}) {
  const [position, setPosition] = useState(() => clamp(window.innerWidth - 80, 160))
  const [mobile, setMobile] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [overTrash, setOverTrash] = useState(false)
  const trash = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(
    null,
  )
  const suppressClick = useRef(false)
  useEffect(() => {
    const media = window.matchMedia('(hover: none) and (pointer: coarse)')
    const update = () => {
      setMobile(media.matches)
      drag.current = null
      setDragging(false)
      setOverTrash(false)
      suppressClick.current = false
    }
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    const resize = () => setPosition((p) => clamp(p.x, p.y))
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  const inside = (x: number, y: number) => {
    const rect = trash.current?.getBoundingClientRect()
    return (
      !!rect &&
      x >= rect.left - 15 &&
      x <= rect.right + 15 &&
      y >= rect.top - 15 &&
      y <= rect.bottom + 15
    )
  }
  return (
    <>
      <div className="chat-floating" style={{ left: position.x, top: position.y }}>
        <button
          className={`chat-bubble${mobile ? ' draggable' : ''}`}
          aria-label={peer ? `${peer.nickname}님 채팅 열기` : '메시지 목록 열기'}
          title={mobile ? '드래그하여 이동하거나 휴지통에 놓아 숨기기' : '클릭하여 채팅 열기'}
          onClick={() => {
            if (!suppressClick.current) onOpen()
            suppressClick.current = false
          }}
          onKeyDown={(e) => {
            if (e.key === 'Delete' || e.key === 'Backspace') {
              e.preventDefault()
              onRemove()
            }
          }}
          onPointerDown={(e) => {
            if (!mobile || e.button !== 0) return
            drag.current = {
              x: e.clientX,
              y: e.clientY,
              left: position.x,
              top: position.y,
              moved: false,
            }
            suppressClick.current = false
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (!mobile || !d) return
            if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) d.moved = true
            if (!d.moved) return
            setDragging(true)
            suppressClick.current = true
            setPosition(clamp(d.left + e.clientX - d.x, d.top + e.clientY - d.y))
            setOverTrash(inside(e.clientX, e.clientY))
          }}
          onPointerUp={(e) => {
            const d = drag.current
            if (!d) return
            if (d.moved && inside(e.clientX, e.clientY)) onRemove()
            drag.current = null
            setDragging(false)
            setOverTrash(false)
            e.currentTarget.releasePointerCapture(e.pointerId)
          }}
          onPointerCancel={() => {
            drag.current = null
            setDragging(false)
            setOverTrash(false)
          }}
        >
          {peer ? <MemberAvatar src={peer.avatarUrl} /> : <img src={messageIcon} alt="" />}
        </button>
        <button
          className="chat-bubble-dismiss"
          aria-label="떠 있는 채팅 아이콘 숨기기"
          onClick={onRemove}
        >
          <X size={13} />
        </button>
      </div>
      {mobile && dragging && (
        <div className="chat-trash-layer">
          <div ref={trash} className={`chat-trash${overTrash ? ' active' : ''}`} role="status">
            <Trash2 size={28} />
            <span>여기에 놓아 숨기기</span>
          </div>
        </div>
      )}
    </>
  )
}
