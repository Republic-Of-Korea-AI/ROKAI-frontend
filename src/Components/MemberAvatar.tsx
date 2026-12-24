import { useState } from 'react'
import { UserRound } from 'lucide-react'
import { mediaUrl } from '../lib/backend'

export default function MemberAvatar({ src }: { src?: string | null }) {
  const [failed, setFailed] = useState<string | null>(null)
  return src && src !== failed ? (
    <img
      className="member-avatar-image"
      src={mediaUrl(src)}
      alt="프로필 사진"
      onError={() => setFailed(src)}
    />
  ) : (
    <UserRound size={36} strokeWidth={1.6} aria-hidden="true" />
  )
}
