import './board-card.css'
import AppLink from './AppLink'
import { postPath, viewPaths } from '../seo/routes'
import { ChevronRight, MessageCircle, ThumbsUp } from 'lucide-react'
import { timeAgo } from '../data'
import type { ReactNode } from 'react'
import type { Board, Post } from '../types'
import LoadingSpinner from './LoadingSpinner'

export type PostPreview = Pick<
  Post,
  'id' | 'title' | 'createdAt' | 'commentCount' | 'likes' | 'saveState'
>
type PreviewBoard = Omit<Board, 'id' | 'description'> & {
  id: Board['id'] | 'friends-board' | 'interests'
}
import BoardIcon from './BoardIcon'
export default function BoardCard({
  board,
  now,
  posts,
  onBoard,
  onPost,
  icon,
  loading = false,
  emptyText = '첫 이야기를 기다리고 있어요.',
  error,
  onRetry,
  headingAction,
}: {
  now: number
  board: PreviewBoard
  posts: PostPreview[]
  onBoard: () => void
  onPost: (post: PostPreview) => void
  icon?: ReactNode
  loading?: boolean
  emptyText?: string
  error?: string
  onRetry?: () => void
  headingAction?: ReactNode
}) {
  return (
    <section className={`board-card ${board.color}`}>
      <div className="board-card-header">
        <AppLink href={viewPaths[board.id]} className="board-card-heading" onNavigate={onBoard}>
          <span className="board-heading-left">
            <span className="board-icon">
              {icon ||
                (board.id !== 'friends-board' && board.id !== 'interests' && (
                  <BoardIcon id={board.id} />
                ))}
            </span>
            <h3>{board.name}</h3>
          </span>
          <ChevronRight size={18} />
        </AppLink>
        {headingAction}
      </div>
      <div className="board-card-posts">
        {loading && (
          <div className="board-empty">
            <LoadingSpinner label="최근 글을 불러오는 중…" />
          </div>
        )}
        {error && (
          <div className="board-empty" role="status">
            {error} <button onClick={onRetry}>다시 불러오기</button>
          </div>
        )}
        {!loading && !error && posts.length === 0 && <p className="board-empty">{emptyText}</p>}
        {posts.slice(0, 3).map((post) => (
          <AppLink
            href={post.saveState ? undefined : postPath(post.id)}
            aria-disabled={!!post.saveState}
            className="board-preview"
            key={post.id}
            onNavigate={() => onPost(post)}
          >
            <span className="post-preview-title">{post.title}</span>
            <span className="preview-meta">
              <span>{timeAgo(post.createdAt, now)}</span>
              <span className="preview-counts">
                <span className="comment-count" aria-label={`좋아요 ${post.likes ?? '—'}개`}>
                  <ThumbsUp size={12} aria-hidden="true" />
                  {post.likes ?? '—'}
                </span>
                <span className="comment-count" aria-label={`댓글 ${post.commentCount}개`}>
                  <MessageCircle size={12} aria-hidden="true" />
                  {post.commentCount}
                </span>
              </span>
            </span>
          </AppLink>
        ))}
      </div>
      <AppLink href={viewPaths[board.id]} className="board-more" onNavigate={onBoard}>
        {board.name} 더 보기 <ChevronRight size={13} />
      </AppLink>
    </section>
  )
}
