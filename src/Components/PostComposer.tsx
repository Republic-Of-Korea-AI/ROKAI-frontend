import { useEffect, useRef, useState } from 'react'
import { PenLine } from 'lucide-react'
import type { Attachment, BoardId, Post } from '../types'
import type { Community, PostSave } from '../hooks/useCommunity'
import { boards } from '../data'
import { ApiError } from '../lib/api'
import RichTextEditor, { type EditorContent } from './RichTextEditor'
import './post-composer.css'
import AttachmentUpload from './AttachmentUpload'

export default function PostComposer({
  community,
  board,
  post,
  draft,
  onClose,
  onSaved,
}: {
  community: Community
  board: BoardId
  post: Post | null
  draft?: PostSave | null
  onClose: () => void
  onSaved: (post: Post) => void
}) {
  const submitted = useRef(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [files, setFiles] = useState<Attachment[]>(draft?.attachments || post?.attachments || [])
  const [uploading, setUploading] = useState(false)
  const [ready, setReady] = useState(false)
  const [content, setContent] = useState<EditorContent>({
    html: draft?.input.contentHtml || post?.contentHtml || '',
    text: draft?.input.content || post?.content || '',
  })
  useEffect(() => {
    document.getElementById('post-composer')?.scrollIntoView({ block: 'start' })
    document.getElementById('post-title')?.focus({ preventScroll: true })
  }, [])
  return (
    <section id="post-composer" className="inline-post-composer" aria-labelledby="composer-heading">
      <div className="compose-heading">
        <h2 id="composer-heading">{post ? '글 수정' : '새 글 쓰기'}</h2>
        <button
          type="button"
          className="text-button"
          disabled={busy || uploading}
          onClick={onClose}
        >
          취소
        </button>
      </div>
      <form
        className="stack-form compose-form"
        onSubmit={(e) => {
          e.preventDefault()
          setError('')
          if (!ready || busy || uploading || submitted.current) return
          if (!content.text.trim()) {
            setError('내용을 입력해 주세요.')
            return
          }
          if (content.text.trim().length > 10000 || content.html.length > 100000) {
            setError('본문은 최대 10,000자까지 작성할 수 있습니다.')
            return
          }
          submitted.current = true
          setBusy(true)
          const data = new FormData(e.currentTarget)
          const input = {
            board: String(data.get('board')) as BoardId,
            title: String(data.get('title')).trim(),
            content: content.text.trim(),
            contentHtml: content.html,
            attachmentIds: files.map((file) => file.id),
          }
          try {
            const saved = community.savePost(input, files, post?.id, draft?.requestId)
            onSaved(saved)
          } catch (error) {
            submitted.current = false
            if (!(error instanceof ApiError && error.code === 'POST_COOLDOWN'))
              setError((error as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <label htmlFor="board">게시판</label>
        <select id="board" name="board" defaultValue={draft?.input.board || post?.board || board}>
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
          defaultValue={draft?.input.title || post?.title}
          placeholder="글 제목을 입력해 주세요"
        />
        <span>내용</span>
        <RichTextEditor
          initialHtml={draft?.input.contentHtml || post?.contentHtml}
          initialText={draft?.input.content || post?.content || ''}
          label="내용"
          placeholder="질문도, 경험도 좋아요. 자유롭게 이야기해 주세요."
          disabled={busy}
          onChange={setContent}
          onReady={setReady}
        />
        <AttachmentUpload files={files} onChange={setFiles} disabled={busy} onBusy={setUploading} />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="compose-bottom">
          <span>{community.nickname} 님으로 작성</span>
          <button className="primary-button" type="submit" disabled={!ready || busy || uploading}>
            <PenLine size={15} />
            {busy ? '저장 중…' : post ? '수정 완료' : '등록하기'}
          </button>
        </div>
      </form>
    </section>
  )
}
