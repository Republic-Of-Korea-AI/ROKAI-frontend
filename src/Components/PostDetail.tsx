import MemberActions from './MemberActions'
import Modal from './Modal'
import { AnnouncementControl } from './Announcements'
import LoadingSpinner from './LoadingSpinner'
import AttachmentGallery from './AttachmentGallery'
import './site-page-editor.css'
import { useRef, useState } from 'react'
import { Bookmark, ThumbsUp, UserRound, PenLine, Trash2 } from 'lucide-react'
import type { Post } from '../types'
import type { Community } from '../hooks/useCommunity'
import { boards, timeAgo } from '../data'
import AppLink from './AppLink'
import { viewPaths, memberPath } from '../seo/routes'
import './post-detail.css'

export default function PostDetail({
  post,
  now,
  community,
  onClose,
  onEdit,
  onLogin,
  onProfile,
}: {
  now: number
  post: Post
  community: Community
  onClose: () => void
  onEdit: (post: Post) => void
  onProfile: (id: string) => void
  onLogin: () => void
}) {
  const [working, setWorking] = useState<string[]>([])
  const locks = useRef(new Set<string>())
  const busy = working.length > 0
  const [commentDraft, setCommentDraft] = useState('')
  const commentInput = useRef('')
  const [failedComments, setFailedComments] = useState<
    { id: string; authorId: string; content: string; error: string }[]
  >([])
  const [error, setError] = useState('')
  const [likeConfirmation, setLikeConfirmation] = useState<string | null>(null)
  const confirmingLike = useRef(false)
  function closeLikeConfirmation() {
    confirmingLike.current = false
    setLikeConfirmation(null)
  }
  const [editingComment, setEditingComment] = useState<string | null>(null)
  const { user } = community
  const admin = user?.role === 'ADMIN'
  const own = !!user && post.authorId === user.id
  const canEdit = !!user && (admin || post.authorId === user.id)
  async function run(action: () => Promise<unknown>, key = 'manage') {
    if (locks.current.has(key)) return
    locks.current.add(key)
    setWorking([...locks.current])
    setError('')
    try {
      await action()
    } catch (error) {
      setError((error as Error).message)
    } finally {
      locks.current.delete(key)
      setWorking([...locks.current])
    }
  }
  return (
    <section className="post-page panel">
      <AppLink
        className="back-link post-page-back"
        href={viewPaths[post.board]}
        onNavigate={onClose}
      >
        ← {boards.find((b) => b.id === post.board)?.name} 목록으로
      </AppLink>
      {busy && <LoadingSpinner label="변경 사항을 저장하는 중…" />}
      {likeConfirmation && likeConfirmation === user?.id && !own && (
        <Modal title="좋아요를 누르시겠습니까?" onClose={closeLikeConfirmation}>
          <div className="like-confirm-actions">
            <button type="button" className="secondary-button" onClick={closeLikeConfirmation}>
              취소
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={!!post.saveState}
              onClick={() => {
                if (!confirmingLike.current) return
                closeLikeConfirmation()
                if (post.liked || post.saveState) return
                void community.toggleLike(post.id).catch((e) => setError(e.message))
              }}
            >
              확인
            </button>
          </div>
        </Modal>
      )}
      <article className="post-detail">
        <span className="detail-tag">이야기</span>
        <h1>{post.title}</h1>
        <div className="detail-author">
          <span className="small-avatar">
            <UserRound size={17} />
          </span>
          <span>
            {post.authorId ? (
              <AppLink
                href={memberPath(post.authorId)}
                onNavigate={() => onProfile(post.authorId!)}
              >
                {post.author}
              </AppLink>
            ) : (
              post.author
            )}
          </span>
          <MemberActions
            id={post.authorId}
            name={post.author}
            onProfile={() => post.authorId && onProfile(post.authorId)}
          />
          <span>{timeAgo(post.createdAt, now)}</span>
        </div>
        {post.contentHtml ? (
          <div
            className="site-page-content post-rich-content"
            dangerouslySetInnerHTML={{ __html: post.contentHtml }}
          />
        ) : (
          <p className="detail-content">{post.content}</p>
        )}
        <AttachmentGallery files={post.attachments} />
        {admin && post.authorId === user?.id && (
          <AnnouncementControl
            key={`${user.id}:${post.id}`}
            postId={post.id}
            hidden={post.hidden}
          />
        )}
        {canEdit && (
          <div className="post-management">
            <button onClick={() => onEdit(post)} disabled={busy || !!post.saveState}>
              <PenLine size={14} />글 수정
            </button>
            {canEdit && (
              <button
                className="danger-text"
                disabled={busy || !!post.saveState}
                onClick={() => {
                  if (
                    window.confirm('이 글과 댓글을 삭제할까요? 삭제한 내용은 복구할 수 없습니다.')
                  )
                    void run(async () => {
                      await community.deletePost(post.id)
                      onClose()
                    })
                }}
              >
                <Trash2 size={14} />글 삭제
              </button>
            )}
          </div>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="detail-actions">
          <button
            className={post.liked ? 'is-active' : ''}
            aria-pressed={!!post.liked}
            disabled={own || !!post.saveState}
            title={own ? '내 글에는 좋아요와 스크랩을 할 수 없습니다.' : undefined}
            onClick={() => {
              if (!user) return onLogin()
              if (own || post.saveState) return
              if (post.liked) {
                void community.toggleLike(post.id).catch((e) => setError(e.message))
                return
              }
              confirmingLike.current = true
              setLikeConfirmation(user.id)
            }}
          >
            <ThumbsUp size={16} />
            좋아요 {post.likes}
          </button>
          <button
            className={post.saved ? 'is-active' : ''}
            aria-pressed={!!post.saved}
            disabled={own || !!post.saveState}
            title={own ? '내 글에는 좋아요와 스크랩을 할 수 없습니다.' : undefined}
            onClick={() =>
              user
                ? void community.toggleSave(post.id).catch((e) => setError(e.message))
                : onLogin()
            }
          >
            <Bookmark size={16} />
            {post.saved ? '스크랩됨' : '스크랩'}
          </button>
        </div>
        {own && (
          <p className="own-post-reaction-help">내 글에는 좋아요와 스크랩을 할 수 없습니다.</p>
        )}
        <section className="comments-section">
          <h3>
            댓글 <span>{post.commentCount}</span>
          </h3>
          {post.comments.length === 0 && <p className="no-comments">첫 번째 의견을 남겨 보세요.</p>}
          {post.comments.map((comment) => (
            <div className="comment" key={comment.id} data-status={comment.status || 'sent'}>
              <div>
                <AppLink
                  href={memberPath(comment.authorId)}
                  onNavigate={() => onProfile(comment.authorId)}
                >
                  <b>{comment.author}</b>
                </AppLink>
                <MemberActions
                  id={comment.authorId}
                  name={comment.author}
                  onProfile={() => onProfile(comment.authorId)}
                />
                <span>{timeAgo(comment.createdAt, now)}</span>
              </div>
              {editingComment === comment.id ? (
                <form
                  className="comment-edit-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const content = String(new FormData(e.currentTarget).get('content')).trim()
                    if (!content) return
                    void run(async () => {
                      await community.editComment(post.id, comment.id, content)
                      setEditingComment(null)
                    })
                  }}
                >
                  <textarea
                    name="content"
                    aria-label="수정할 댓글"
                    defaultValue={comment.content}
                    required
                    maxLength={2000}
                  />
                  <div>
                    <button type="button" onClick={() => setEditingComment(null)}>
                      취소
                    </button>
                    <button type="submit" disabled={busy || !!post.saveState}>
                      수정 저장
                    </button>
                  </div>
                </form>
              ) : (
                <p>{comment.content}</p>
              )}
              {comment.status === 'pending' && !comment.id.startsWith('local:') && (
                <small>저장 중…</small>
              )}
              {user && comment.status !== 'pending' && (
                <div className="comment-management">
                  {(admin || user.id === comment.authorId) && (
                    <button
                      disabled={busy || !!post.saveState}
                      onClick={() => setEditingComment(comment.id)}
                    >
                      댓글 수정
                    </button>
                  )}
                  {(admin || user.id === comment.authorId) && (
                    <button
                      disabled={busy || !!post.saveState}
                      className="danger-text"
                      onClick={() => {
                        if (window.confirm('이 댓글을 삭제할까요?'))
                          void run(() => community.deleteComment(post.id, comment.id))
                      }}
                    >
                      댓글 삭제
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
          {user ? (
            <form
              className="comment-form"
              onSubmit={(e) => {
                e.preventDefault()
                const content = commentInput.current.trim()
                if (!content || post.saveState) return
                const id = crypto.randomUUID()
                const authorId = user.id
                // Clear synchronously as well as in React, so repeated submits cannot
                // enqueue the same draft while the previous render is still visible.
                commentInput.current = ''
                setCommentDraft('')
                // addComment publishes the optimistic state before its queued HTTP write.
                // Keep the composer available while earlier comments are being saved.
                void community.addComment(post.id, content).catch((error: unknown) => {
                  setFailedComments((current) => [
                    ...current,
                    {
                      id,
                      authorId,
                      content,
                      error: error instanceof Error ? error.message : '댓글을 등록하지 못했습니다.',
                    },
                  ])
                })
              }}
            >
              <textarea
                aria-label="댓글 내용"
                name="comment"
                value={commentDraft}
                onChange={(e) => {
                  commentInput.current = e.target.value
                  setCommentDraft(e.target.value)
                }}
                placeholder="서로 존중하는 따뜻한 댓글을 남겨 주세요."
                required
                maxLength={2000}
                rows={2}
              />
              {failedComments
                .filter((failed) => failed.authorId === user.id)
                .map((failed) => (
                  <div className="failed-comment" role="alert" key={failed.id}>
                    <p>{failed.error}</p>
                    <p className="failed-comment-content">{failed.content}</p>
                    <button
                      type="button"
                      onClick={() => {
                        const draft = commentInput.current
                        const restored = draft ? `${draft}\n${failed.content}` : failed.content
                        commentInput.current = restored
                        setCommentDraft(restored)
                        setFailedComments((current) =>
                          current.filter((item) => item.id !== failed.id),
                        )
                      }}
                    >
                      작성한 댓글 복구
                    </button>
                  </div>
                ))}
              <div>
                <span>{user.nickname} 님으로 작성</span>
                <button
                  className="primary-button"
                  type="submit"
                  disabled={!commentDraft.trim() || !!post.saveState}
                >
                  댓글 등록
                </button>
              </div>
            </form>
          ) : (
            <button className="login-to-comment secondary-button" onClick={onLogin}>
              로그인하고 댓글 남기기
            </button>
          )}
        </section>
      </article>
    </section>
  )
}
