import { useEffect, useRef, useState } from 'react'
import { ChevronRight, Megaphone } from 'lucide-react'
import { api } from '../lib/api'
import { postPath } from '../seo/routes'
import AppLink from './AppLink'
import LoadingSpinner from './LoadingSpinner'

type Announcement = { id: string; title: string; board: string }
function useAnnouncements() {
  const [posts, setPosts] = useState<Announcement[]>([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let live = true
    setReady(false)
    setError('')
    api<Announcement[]>('/posts/announcements').then(
      (posts) => {
        if (live) {
          setPosts(posts)
          setReady(true)
        }
      },
      (error: Error) => {
        if (live) setError(error.message)
      },
    )
    return () => {
      live = false
    }
  }, [retry])
  return { posts, setPosts, ready, error, setError, reload: () => setRetry((value) => value + 1) }
}
export default function Announcements({ onPost }: { onPost: (post: { id: string }) => void }) {
  const { posts, ready, error, reload } = useAnnouncements()
  if (error)
    return (
      <div className="announcement" role="status">
        공지를 불러오지 못했습니다. <button onClick={reload}>다시 불러오기</button>
      </div>
    )
  if (!ready || !posts.length) return null
  return (
    <div className="announcements" aria-label="공지사항">
      {posts.slice(0, 3).map((post) => (
        <AppLink
          key={post.id}
          href={postPath(post.id)}
          className="announcement"
          onNavigate={() => onPost(post)}
        >
          <span className="notice-label">공지</span>
          <span>{post.title}</span>
          <ChevronRight size={15} />
        </AppLink>
      ))}
    </div>
  )
}
export function AnnouncementControl({ postId, hidden }: { postId: string; hidden?: boolean }) {
  const { posts, setPosts, ready, error, setError, reload } = useAnnouncements()
  const [saving, setSaving] = useState(false)
  const lock = useRef(false)
  const selected = posts.some((post) => post.id === postId)
  async function toggle() {
    if (lock.current || !ready) return
    lock.current = true
    setSaving(true)
    setError('')
    try {
      setPosts(
        await api<Announcement[]>(`/posts/${postId}/announcement`, {
          method: 'PUT',
          body: { enabled: !selected },
        }),
      )
    } catch (error) {
      setError((error as Error).message)
    } finally {
      lock.current = false
      setSaving(false)
    }
  }
  return (
    <div className="announcement-control">
      <button disabled={!ready || saving || (!selected && hidden)} onClick={() => void toggle()}>
        <Megaphone size={14} />
        {selected ? '공지 해제' : '공지로 지정'}
      </button>
      {saving ? (
        <LoadingSpinner label="공지 설정 저장 중…" />
      ) : (
        ready && (
          <small>
            메인 공지 {posts.length}/3{hidden ? ' · 공개된 글만 지정할 수 있습니다.' : ''}
          </small>
        )
      )}
      {error && (
        <span role="alert">
          {error} {!ready && <button onClick={reload}>다시 불러오기</button>}
        </span>
      )}
    </div>
  )
}
