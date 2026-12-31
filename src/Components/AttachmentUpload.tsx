import LoadingSpinner from './LoadingSpinner'
import { useRef, useState } from 'react'
import { Paperclip, X } from 'lucide-react'
import { uploadAttachments } from '../lib/attachmentUpload'
import { api } from '../lib/api'
import type { Attachment } from '../types'
import './attachments.css'

export default function AttachmentUpload({
  files,
  onChange,
  disabled = false,
  onBusy,
}: {
  files: Attachment[]
  onChange: (files: Attachment[]) => void
  disabled?: boolean
  onBusy: (busy: boolean) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  async function upload(selected: File[]) {
    if (busy || disabled || !selected.length) return
    if (files.length + selected.length > 10) {
      setError('사진과 PDF를 합쳐 최대 10개까지 첨부할 수 있습니다.')
      return
    }
    setBusy(true)
    onBusy(true)
    setError('')
    try {
      await uploadAttachments(selected, files, onChange)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
      onBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  return (
    <section className="attachment-upload" aria-label="사진·PDF 첨부">
      <div className="attachment-upload-heading">
        <h3>
          <Paperclip size={17} /> 사진·PDF 첨부
        </h3>
        <label className="secondary-button attachment-file-label">
          {busy ? '업로드 중…' : '파일 선택'}
          <input
            ref={input}
            type="file"
            aria-label="사진 또는 PDF 선택"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            multiple
            disabled={disabled || busy}
            onChange={(e) => void upload(Array.from(e.target.files || []))}
          />
        </label>
      </div>
      {busy && <LoadingSpinner label="파일을 업로드하는 중…" />}
      <p className="attachment-hint">최대 10개 · 사진 10MB, PDF 20MB · 합계 50MB</p>
      {files.length > 0 && (
        <ul className="attachment-file-list">
          {files.map((file, index) => (
            <li key={file.id}>
              <span>
                {index + 1}. {file.contentType === 'application/pdf' ? file.name : '사진'}
                <small>
                  {file.contentType === 'application/pdf' ? `PDF · ${file.pages}페이지` : '사진'} ·{' '}
                  {Math.max(1, Math.ceil(file.size / 1024))}KB
                </small>
              </span>
              <button
                type="button"
                className="text-button"
                disabled={disabled || busy}
                aria-label={`${file.contentType === 'application/pdf' ? file.name : `사진 ${index + 1}`} 제거`}
                onClick={() => {
                  onChange(files.filter((f) => f.id !== file.id))
                  // The server only discards unbound drafts; saved files are removed atomically on save.
                  void api(`/attachments/${file.id}`, { method: 'DELETE' }).catch(() => {})
                }}
              >
                <X size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
