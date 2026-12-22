import './board-card.css'
import { ChevronRight, MessageCircle } from 'lucide-react'
import { timeAgo } from '../data'
import type { Board, Post } from '../types'
import BoardIcon from './BoardIcon'
export default function BoardCard({
  board,
  posts,
  onBoard,
  onPost,
}: {
  board: Board
  posts: Post[]
  onBoard: () => void
  onPost: (post: Post) => void
}) {
  return (
    <section className={`board-card ${board.color}`}>
      <button className="board-card-heading" onClick={onBoard}>
        <span className="board-heading-left">
          <span className="board-icon">
            <BoardIcon id={board.id} />
          </span>
          <h3>{board.name}</h3>
        </span>
        <ChevronRight size={18} />
      </button>
      <div className="board-card-posts">
        {posts.length === 0 && <p className="board-empty">첫 이야기를 기다리고 있어요.</p>}
        {posts.slice(0, 3).map((post) => (
          <button className="board-preview" key={post.id} onClick={() => onPost(post)}>
            <span className="post-preview-title">{post.title}</span>
            <span className="preview-meta">
              <span>{timeAgo(post.createdAt)}</span>
              <span className="comment-count">
                <MessageCircle size={12} />
                {post.commentCount}
              </span>
            </span>
          </button>
        ))}
      </div>
      <button className="board-more" onClick={onBoard}>
        {board.name} 더 보기 <ChevronRight size={13} />
      </button>
    </section>
  )
}
