import './board-card.css'
import AppLink from './AppLink'
import { postPath, viewPaths } from '../seo/routes'
import { ChevronRight, MessageCircle } from 'lucide-react'
import { timeAgo } from '../data'
import type { Board, Post } from '../types'
import BoardIcon from './BoardIcon'
export default function BoardCard({
  board,
  now,
  posts,
  onBoard,
  onPost,
}: {
  now: number
  board: Board
  posts: Post[]
  onBoard: () => void
  onPost: (post: Post) => void
}) {
  return (
    <section className={`board-card ${board.color}`}>
      <AppLink href={viewPaths[board.id]} className="board-card-heading" onNavigate={onBoard}>
        <span className="board-heading-left">
          <span className="board-icon">
            <BoardIcon id={board.id} />
          </span>
          <h3>{board.name}</h3>
        </span>
        <ChevronRight size={18} />
      </AppLink>
      <div className="board-card-posts">
        {posts.length === 0 && <p className="board-empty">첫 이야기를 기다리고 있어요.</p>}
        {posts.slice(0, 3).map((post) => (
          <AppLink
            href={postPath(post.id)}
            className="board-preview"
            key={post.id}
            onNavigate={() => onPost(post)}
          >
            <span className="post-preview-title">{post.title}</span>
            <span className="preview-meta">
              <span>{timeAgo(post.createdAt, now)}</span>
              <span className="comment-count">
                <MessageCircle size={12} />
                {post.commentCount}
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
