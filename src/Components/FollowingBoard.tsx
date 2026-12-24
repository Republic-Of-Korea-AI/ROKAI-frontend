import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, MessageCircle, ThumbsUp } from 'lucide-react'
import type { Post, User } from '../types'
import { api } from '../lib/api'
import { boards, timeAgo } from '../data'
import { postPath } from '../seo/routes'
import AppLink from './AppLink'

type Feed = { posts: Post[]; total: number }

export default function FollowingBoard({
  user,
  sessionReady,
  onHome,
  onPost,
  onLogin,
  now,
}: {
  user: User | null
  sessionReady: boolean
  onHome: () => void
  onPost: (post: Post) => void
  onLogin: () => void
  now: number
}) {
  const [feed, setFeed] = useState<Feed>({ posts: [], total: 0 })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const generation = useRef(0)
  const userId = user?.id
  const load = useCallback(
    async (offset = 0) => {
      if (!userId) return
      const request = ++generation.current
      setLoading(true)
      setError('')
      try {
        const result = await api<Feed>(`/posts/following?offset=${offset}`)
        if (request !== generation.current) return
        setFeed((old) => ({
          total: result.total,
          posts:
            offset === 0
              ? result.posts
              : [
                  ...old.posts,
                  ...result.posts.filter((post) => !old.posts.some((item) => item.id === post.id)),
                ],
        }))
      } catch (e) {
        if (request === generation.current) setError((e as Error).message)
      } finally {
        if (request === generation.current) setLoading(false)
      }
    },
    [userId],
  )
  useEffect(() => {
    if (sessionReady) void load()
    return () => {
      generation.current++
    }
  }, [load, sessionReady])

  return (
    <section className="post-list-section panel following-board">
      <AppLink className="back-link" href="/" onNavigate={onHome}>
        <ArrowLeft size={14} /> 홈으로
      </AppLink>
      <div className="list-heading">
        <div>
          <span className="eyebrow">ROKAI COMMUNITY</span>
          <h1>팔로잉 게시판</h1>
          <p>내가 팔로우한 회원의 공개 게시물을 최신순으로 모아보세요.</p>
        </div>
      </div>
      {!sessionReady ? (
        <p role="status">로그인 정보를 확인하는 중…</p>
      ) : !user ? (
        <div className="empty-state">
          <h3>로그인 후 이용할 수 있습니다.</h3>
          <p>관심 있는 회원을 팔로우하고 새로운 이야기를 만나보세요.</p>
          <button className="primary-button" onClick={onLogin}>
            로그인하기
          </button>
        </div>
      ) : (
        <>
          <div className="list-toolbar">
            <span>
              전체 <b>{feed.total}</b>개의 글 · 최신순
            </span>
            <button className="text-button" disabled={loading} onClick={() => void load()}>
              새로고침
            </button>
          </div>
          {error && (
            <div className="server-status" role="alert">
              <span>{error}</span>
              <button disabled={loading} onClick={() => void load()}>
                다시 불러오기
              </button>
            </div>
          )}
          <div className="following-results">
            {feed.posts.map((post) => (
              <AppLink
                key={post.id}
                className="post-list-row"
                href={postPath(post.id)}
                onNavigate={() => onPost(post)}
              >
                <span className="list-post-tag">
                  {boards.find((board) => board.id === post.board)?.name}
                </span>
                <h3>{post.title}</h3>
                <p>{post.content.split('\n')[0]}</p>
                <span className="list-post-meta">
                  <span>
                    {post.author} · {timeAgo(post.createdAt, now)}
                  </span>
                  <span>
                    <ThumbsUp size={13} />
                    {post.likes}
                    <MessageCircle size={13} />
                    {post.commentCount}
                  </span>
                </span>
              </AppLink>
            ))}
          </div>
          {loading && (
            <p className="loading-status" role="status">
              팔로잉 게시물을 불러오는 중…
            </p>
          )}
          {!loading && !error && !feed.posts.length && (
            <div className="empty-state">
              <h3>팔로잉한 회원의 공개 게시물이 없습니다.</h3>
              <p>게시글 작성자의 프로필에서 팔로우하면 이곳에서 글을 모아볼 수 있어요.</p>
            </div>
          )}
          {feed.posts.length < feed.total && (
            <div className="load-more">
              <button
                className="secondary-button"
                disabled={loading}
                onClick={() => void load(feed.posts.length)}
              >
                게시글 더 불러오기
              </button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
