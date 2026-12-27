import { useEffect, useState } from 'react'
import { Sparkles, UserRound } from 'lucide-react'
import { api } from '../lib/api'
import type { User } from '../types'
import BoardCard, { type PostPreview } from './BoardCard'

type Props = {
  kind: 'friends' | 'interests'
  user: User | null
  sessionReady: boolean
  topics: string[]
  interestsReady: boolean
  now: number
  onBoard: () => void
  onPost: (post: PostPreview) => void
}
export default function HomeFeedCard(props: Props) {
  const { kind, user, sessionReady, topics, interestsReady, now, onBoard, onPost } = props
  const friend = kind === 'friends'
  const eligible = !!user && user.profileCompleted && !user.banned
  const ready = sessionReady && (friend || interestsReady)
  const enabled = ready && (friend ? eligible : topics.length > 0)
  const key = JSON.stringify([user?.id, kind, topics, enabled])
  const [retry, setRetry] = useState(0)
  const [state, setState] = useState({
    key: '',
    posts: [] as PostPreview[],
    loading: false,
    error: '',
  })
  useEffect(() => {
    let live = true
    if (!enabled) return
    setState({ key, posts: [], loading: true, error: '' })
    const params = new URLSearchParams()
    if (!friend)
      for (const topic of JSON.parse(key)[2] as string[]) params.append('interest', topic)
    const path = `/posts/${kind}/preview${params.size ? '?' + params.toString() : ''}`
    api<PostPreview[]>(path, { cache: 'board' }).then(
      (posts) => {
        if (live) setState({ key, posts, loading: false, error: '' })
      },
      (error: Error) => {
        if (live) setState({ key, posts: [], loading: false, error: error.message })
      },
    )
    return () => {
      live = false
    }
  }, [key, enabled, friend, kind, retry])
  const current = state.key === key && enabled
  const emptyText = friend
    ? eligible
      ? '친구가 작성한 공개 글이 아직 없습니다.'
      : '로그인 후 친구들의 최근 글을 만나보세요.'
    : topics.length
      ? '관심분야에 맞는 글이 아직 없습니다.'
      : '관심분야를 선택하고 나에게 맞는 이야기를 만나보세요.'
  return (
    <BoardCard
      board={{
        id: friend ? 'friends-board' : 'interests',
        name: friend ? '친구 게시판' : '개인 관심분야 게시판',
        color: 'blue',
      }}
      icon={friend ? <UserRound size={20} /> : <Sparkles size={20} />}
      posts={current ? state.posts : []}
      now={now}
      onBoard={onBoard}
      onPost={onPost}
      loading={!ready || (enabled && (!current || state.loading))}
      error={current ? state.error : ''}
      emptyText={emptyText}
      onRetry={() => setRetry((value) => value + 1)}
    />
  )
}
