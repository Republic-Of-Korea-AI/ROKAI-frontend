import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus } from 'lucide-react'
import { reactions } from '../lib/chatReactions'

export default function ChatReactionPicker({
  anchor,
  selected,
  onSelect,
  onClose,
}: {
  anchor: HTMLElement
  selected: string | null
  onSelect: (emoji: string) => void
  onClose: () => void
}) {
  const panel = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)
  const [position, setPosition] = useState({ left: 8, top: 8 })
  const close = useRef(onClose)
  close.current = onClose
  useLayoutEffect(() => {
    const place = () => {
      const box = anchor.getBoundingClientRect()
      const menu = panel.current!.getBoundingClientRect()
      const viewport = window.visualViewport
      const leftEdge = viewport?.offsetLeft || 0
      const topEdge = viewport?.offsetTop || 0
      const width = viewport?.width || window.innerWidth
      const height = viewport?.height || window.innerHeight
      const left = Math.max(leftEdge + 8, Math.min(box.left, leftEdge + width - menu.width - 8))
      const above = box.top - menu.height - 8
      const top = Math.max(
        topEdge + 8,
        Math.min(above >= topEdge + 8 ? above : box.bottom + 8, topEdge + height - menu.height - 8),
      )
      setPosition({ left, top })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    window.visualViewport?.addEventListener('resize', place)
    window.visualViewport?.addEventListener('scroll', place)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      window.visualViewport?.removeEventListener('resize', place)
      window.visualViewport?.removeEventListener('scroll', place)
    }
  }, [anchor, expanded])
  useLayoutEffect(() => {
    panel.current
      ?.querySelector<HTMLButtonElement>('button[aria-pressed="true"], button')
      ?.focus({ preventScroll: true })
    const outside = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node) && !anchor.contains(event.target as Node))
        close.current()
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [anchor])
  return createPortal(
    <div
      ref={panel}
      role="dialog"
      aria-label="메시지 공감 선택"
      className="chat-reaction-picker"
      style={position}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          close.current()
          anchor.focus({ preventScroll: true })
        }
        if (['ArrowRight', 'ArrowLeft', 'Tab'].includes(event.key)) {
          const buttons = [...panel.current!.querySelectorAll<HTMLButtonElement>('button')]
          const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
          const step = event.key === 'ArrowLeft' || event.shiftKey ? -1 : 1
          event.preventDefault()
          buttons[(index + step + buttons.length) % buttons.length]?.focus()
        }
      }}
    >
      <div className="chat-reaction-options">
        {reactions.slice(0, 6).map(([emoji, label]) => (
          <button
            type="button"
            key={emoji}
            aria-label={label}
            title={label}
            aria-pressed={selected === emoji}
            onClick={() => {
              onSelect(emoji)
              anchor.focus({ preventScroll: true })
            }}
          >
            {emoji}
          </button>
        ))}
        <button
          type="button"
          aria-label="다른 이모지"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <Plus size={22} />
        </button>
      </div>
      {expanded && (
        <div className="chat-reaction-more">
          {reactions.slice(6).map(([emoji, label]) => (
            <button
              type="button"
              key={emoji}
              aria-label={label}
              title={label}
              aria-pressed={selected === emoji}
              onClick={() => {
                onSelect(emoji)
                anchor.focus({ preventScroll: true })
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  )
}
