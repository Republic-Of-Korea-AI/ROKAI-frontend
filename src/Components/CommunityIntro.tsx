import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import popup from '../assets/images/popup.jpeg'
import './community-intro.css'

const storageKey = 'rokai-intro-hidden-until'
const sixHours = 6 * 60 * 60 * 1000

export default function CommunityIntro({ eligible }: { eligible: boolean }) {
  const [open, setOpen] = useState(false)
  const [visited, setVisited] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [error, setError] = useState('')
  const contentRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ id: number; offsetX: number; offsetY: number } | null>(null)
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null)
  const [dragging, setDragging] = useState(false)

  function keepInView(x: number, y: number) {
    const rect = contentRef.current?.getBoundingClientRect()
    if (!rect) return { x, y }
    return {
      x: Math.max(12, Math.min(x, window.innerWidth - rect.width - 12)),
      y: Math.max(12, Math.min(y, window.innerHeight - rect.height - 12)),
    }
  }
  useEffect(() => {
    if (!open || !eligible) return
    const fit = () =>
      setPosition((current) => {
        if (!current) return current
        const next = keepInView(current.x, current.y)
        return next.x === current.x && next.y === current.y ? current : next
      })
    window.addEventListener('resize', fit)
    const observer = new ResizeObserver(fit)
    if (contentRef.current) observer.observe(contentRef.current)
    return () => {
      window.removeEventListener('resize', fit)
      observer.disconnect()
    }
  }, [open, eligible])

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || dragRef.current || (event.target as HTMLElement).closest('button'))
      return
    const rect = contentRef.current?.getBoundingClientRect()
    if (!rect) return
    event.preventDefault()
    dragRef.current = {
      id: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragging(true)
  }
  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.id !== event.pointerId) return
    setPosition(keepInView(event.clientX - drag.offsetX, event.clientY - drag.offsetY))
  }
  function endDrag(event: PointerEvent<HTMLDivElement>) {
    if (dragRef.current?.id !== event.pointerId) return
    dragRef.current = null
    setDragging(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId)
  }
  useEffect(() => {
    if (!eligible || visited) return
    let suppressed = false
    try {
      const until = Number(localStorage.getItem(storageKey))
      suppressed = Number.isFinite(until) && until > Date.now()
      if (!suppressed) localStorage.removeItem(storageKey)
    } catch {
      // Storage restrictions must not prevent reading or closing the introduction.
    }
    setVisited(true)
    setOpen(!suppressed)
  }, [eligible, visited])

  function changeHidden(checked: boolean) {
    setHidden(checked)
    setError('')
    try {
      if (checked) localStorage.setItem(storageKey, String(Date.now() + sixHours))
      else localStorage.removeItem(storageKey)
    } catch {
      setError('브라우저 저장이 차단되어 다음 방문에는 다시 표시될 수 있습니다.')
    }
  }

  return (
    <Dialog.Root open={open && eligible} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="community-intro-overlay" />
        <Dialog.Content
          ref={contentRef}
          className="community-intro"
          style={position ? { left: position.x, top: position.y, bottom: 'auto' } : undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            document.querySelector<HTMLAnchorElement>('header a[href="/"]')?.focus()
          }}
        >
          <div
            className="community-intro-heading"
            data-dragging={dragging}
            title="상단을 잡고 드래그하여 이동"
            onPointerDown={startDrag}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onLostPointerCapture={endDrag}
          >
            <Dialog.Title>ROKAI 커뮤니티 소개</Dialog.Title>
            <Dialog.Close className="icon-button" aria-label="소개 팝업 닫기">
              <X size={21} aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">
            아는 것을 공유하고, 함께 배우며, 나의 활동을 포트폴리오로 쌓는 AI 커뮤니티입니다.
          </Dialog.Description>
          <div className="community-intro-image">
            <img
              src={popup}
              width={1344}
              height={1154}
              alt="ROKAI, 활동이 성장으로. 맞춤 콘텐츠 추천, 지식 학습, 게시글·답변 작성, 포트폴리오 축적, 전문성·인지도 향상으로 이어지는 커뮤니티의 성장 과정."
            />
          </div>
          <div className="community-intro-footer">
            <label>
              <input
                type="checkbox"
                checked={hidden}
                onChange={(event) => changeHidden(event.target.checked)}
              />
              6시간 동안 보지 않기
            </label>
            <Dialog.Close className="primary-button">닫기</Dialog.Close>
          </div>
          {error && (
            <p className="community-intro-error" role="status">
              {error}
            </p>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
