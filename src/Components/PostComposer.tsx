import { useState } from 'react'
import { PenLine } from 'lucide-react'
import type { BoardId, Post } from '../types'
import type { Community } from '../hooks/useCommunity'
import { boards } from '../data'
import Modal from './Modal'
import './post-composer.css'

export default function PostComposer({
  community,
  board,
  post,
  onClose,
  onSaved,
}: {
  community: Community
  board: BoardId
  post: Post | null
  onClose: () => void
  onSaved: (post: Post) => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Modal title={post ? '이야기 수정하기' : '새로운 이야기 쓰기'} onClose={onClose} wide>
      <form
        className="stack-form compose-form"
        onSubmit={async (e) => {
          e.preventDefault()
          setError('')
          setBusy(true)
          const data = new FormData(e.currentTarget)
          const input = {
            board: String(data.get('board')) as BoardId,
            title: String(data.get('title')).trim(),
            content: String(data.get('content')).trim(),
          }
          try {
            const saved = post
              ? await community.editPost(post.id, input)
              : await community.addPost(input)
            onSaved(saved)
          } catch (error) {
            setError((error as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <label htmlFor="board">게시판</label>
        <select id="board" name="board" defaultValue={post?.board || board}>
          {boards.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <label htmlFor="post-title">제목</label>
        <input
          id="post-title"
          name="title"
          required
          maxLength={100}
          pattern=".*\S.*"
          defaultValue={post?.title}
          placeholder="어떤 이야기를 나누고 싶으신가요?"
        />
        <label htmlFor="post-content">내용</label>
        <textarea
          id="post-content"
          name="content"
          required
          maxLength={10000}
          rows={8}
          defaultValue={post?.content}
          placeholder="질문도, 경험도 좋아요. 자유롭게 이야기해 주세요."
          onChange={(e) =>
            e.currentTarget.setCustomValidity(
              e.currentTarget.value.trim() ? '' : '내용을 입력해 주세요.',
            )
          }
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="compose-bottom">
          <span>{community.nickname} 님으로 작성</span>
          <button className="primary-button" type="submit" disabled={busy}>
            <PenLine size={15} />
            {busy ? '저장 중…' : post ? '수정 완료' : '등록하기'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
