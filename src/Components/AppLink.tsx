import type { AnchorHTMLAttributes } from 'react'
export default function AppLink({
  onNavigate,
  onClick,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { onNavigate: () => void }) {
  return (
    <a
      {...props}
      onClick={(event) => {
        onClick?.(event)
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          event.shiftKey ||
          (props.target && props.target !== '_self')
        )
          return
        event.preventDefault()
        onNavigate()
      }}
    />
  )
}
