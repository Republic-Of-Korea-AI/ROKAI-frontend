import { useEffect, useRef, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { ClipLoader } from 'react-spinners'
import './loading-spinner.css'

// Multiple panels may load together. Show one viewport indicator until all finish.
const active = new Set<symbol>()
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const snapshot = () => active.values().next().value ?? null
const serverSnapshot = () => null
const notify = () => listeners.forEach((listener) => listener())

export default function LoadingSpinner({
  label = '불러오는 중…',
  size = 18,
  inline = false,
}: {
  label?: string
  size?: number
  inline?: boolean
}) {
  const token = useRef(Symbol('loading'))
  const visible = useSyncExternalStore(subscribe, snapshot, serverSnapshot)
  useEffect(() => {
    if (inline) return
    const id = token.current
    active.add(id)
    notify()
    return () => {
      active.delete(id)
      notify()
    }
  }, [inline])
  const indicator = (
    <span className="loading-spinner" role="status" aria-label={label}>
      <ClipLoader
        color="currentColor"
        size={inline ? size : Math.max(36, size)}
        aria-hidden="true"
      />
      <span>{label}</span>
    </span>
  )
  if (inline) return indicator
  if (visible !== token.current) return null
  return createPortal(<div className="loading-spinner-viewport">{indicator}</div>, document.body)
}
