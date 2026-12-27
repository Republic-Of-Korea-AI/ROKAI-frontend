import MemberActions from './MemberActions'
import LoadingSpinner from './LoadingSpinner'
import { ArrowLeft, MessageCircle, ThumbsUp } from 'lucide-react'
import type { Interests } from '../hooks/useInterests'
import type { Post } from '../types'
import { boards, timeAgo } from '../data'
import { postPath } from '../seo/routes'
import AppLink from './AppLink'
import InterestPanel from './InterestPanel'
export default function InterestBoard({
  interests,
  onHome,
  onPost,
  now,
}: {
  interests: Interests
  onHome: () => void
  onPost: (post: Post) => void
  now: number
}) {
  const { feed } = interests
  return (
    <section className="post-list-section panel interest-board">
      <AppLink className="back-link" href="/" onNavigate={onHome}>
        <ArrowLeft size={14} />
        홈으로
      </AppLink>
      <div className="list-heading">
        <div>
          <span className="eyebrow">ROKAI COMMUNITY</span>
          <h1>개인 관심분야 게시판</h1>
          <p>선택한 관심분야와 제목·본문이 관련 있는 글을 먼저 보여드려요.</p>
        </div>
      </div>
      <InterestPanel interests={interests} expanded onOpen={() => {}} />
      <div className="list-toolbar">
        <span>
          관련 게시글 <b>{feed.total}</b>개
        </span>
        <span>관련도순</span>
      </div>
      {feed.loading && (
        <p className="loading-status">
          <LoadingSpinner label="관련 게시글을 불러오는 중…" />
        </p>
      )}
      {feed.error && (
        <div className="server-status" role="alert">
          <span>{feed.error}</span>
          <button onClick={() => void interests.loadFeed()}>다시 불러오기</button>
        </div>
      )}
      <div className="interest-results">
        {feed.posts.map((post) => (
          <div className="post-row-wrap" key={post.id}>
            <AppLink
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
            <MemberActions id={post.authorId} name={post.author} />
          </div>
        ))}
      </div>
      {interests.ready && !feed.loading && !feed.error && feed.posts.length === 0 && (
        <div className="empty-state">
          <h3>
            {interests.saved.length
              ? '관심분야와 관련된 글이 아직 없습니다.'
              : '관심분야를 선택해 주세요.'}
          </h3>
          <p>
            {interests.saved.length
              ? '관심분야를 추가하거나 다른 키워드로 찾아보세요.'
              : '위에서 관심분야를 선택하고 적용하면 관련 글을 볼 수 있어요.'}
          </p>
        </div>
      )}
      {feed.posts.length < feed.total && (
        <div className="load-more">
          <button
            className="secondary-button"
            disabled={feed.loading}
            onClick={() => void interests.loadFeed(feed.posts.length)}
          >
            관련 게시글 더 불러오기
          </button>
        </div>
      )}
    </section>
  )
}
