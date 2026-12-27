import { useState } from 'react'
import { mediaUrl } from '../lib/backend'

/** The caller keys by URL so a changed article gets a fresh loading/error state. */
export default function NewsImage({
  url,
  priority = false,
  onError,
}: {
  url?: string | null
  priority?: boolean
  onError?: () => void
}) {
  const [failed, setFailed] = useState(false)
  const available = !!url && !failed
  return (
    <span className={`news-image${available ? '' : ' is-unavailable'}`} aria-hidden="true">
      {available && (
        <img
          src={mediaUrl(url)}
          alt=""
          fetchPriority={priority ? 'high' : undefined}
          loading={priority ? 'eager' : 'lazy'}
          onError={() => {
            setFailed(true)
            onError?.()
          }}
        />
      )}
    </span>
  )
}
