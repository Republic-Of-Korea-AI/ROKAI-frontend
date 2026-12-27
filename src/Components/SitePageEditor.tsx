import LoadingSpinner from './LoadingSpinner'
import AttachmentUpload from './AttachmentUpload'
import type { Attachment } from '../types'
import { useRef, useState, useEffect } from 'react'
import RichTextEditor, { type EditorContent } from './RichTextEditor'

export default function SitePageEditor({
  initialHtml,
  initialAttachments = [],
  onSave,
  onCancel,
}: {
  initialHtml: string
  initialAttachments?: Attachment[]
  onSave: (html: string, attachmentIds: string[]) => Promise<void>
  onCancel: () => void
}) {
  const [content, setContent] = useState<EditorContent>({ html: initialHtml, text: '' })
  const [files, setFiles] = useState(initialAttachments)
  const [uploading, setUploading] = useState(false)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  async function save() {
    if (!ready || busy || uploading) return
    if (!content.text.trim()) {
      setError('내용을 입력해 주세요.')
      return
    }
    if (content.html.length > 100000) {
      setError('내용이 너무 깁니다. 최대 100,000자까지 저장할 수 있습니다.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await onSave(
        content.html,
        files.map((file) => file.id),
      )
    } catch (e) {
      if (mounted.current) setError((e as Error).message)
    } finally {
      if (mounted.current) setBusy(false)
    }
  }
  return (
    <div className="site-page-editor">
      {busy && <LoadingSpinner label="내용을 저장하는 중…" />}
      <RichTextEditor
        initialHtml={initialHtml}
        label="안내 내용"
        placeholder="안내 내용을 작성해 주세요."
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
      <div className="site-page-editor-actions">
        <button
          type="button"
          className="secondary-button"
          disabled={busy || uploading}
          onClick={onCancel}
        >
          취소
        </button>
        <button
          type="button"
          className="primary-button"
          disabled={!ready || busy || uploading}
          onClick={() => void save()}
        >
          {busy ? '저장 중…' : '저장하기'}
        </button>
      </div>
    </div>
  )
}
