import { useRef, useState } from 'react'
import { Paperclip, X } from 'lucide-react'
import compressionWorker from 'browser-image-compression/dist/browser-image-compression.js?url'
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
    const next = [...files]
    try {
      for (const original of selected) {
        const pdf =
          original.type === 'application/pdf' || original.name.toLowerCase().endsWith('.pdf')
        if (!pdf && !['image/jpeg', 'image/png', 'image/webp'].includes(original.type))
          throw new Error('JPG·PNG·WebP 사진 또는 PDF를 선택해 주세요.')
        if (original.size > (pdf ? 20 : 10) * 1024 * 1024)
          throw new Error(pdf ? 'PDF는 파일당 최대 20MB입니다.' : '사진은 파일당 최대 10MB입니다.')
        const imageCompression = pdf ? null : (await import('browser-image-compression')).default
        const file = pdf
          ? original
          : await imageCompression!(original, {
              maxSizeMB: 2,
              maxWidthOrHeight: 2048,
              useWebWorker: true,
              libURL: new URL(compressionWorker, location.href).href,
              fileType: 'image/jpeg',
            })
        if (next.reduce((sum, f) => sum + f.size, 0) + file.size > 50 * 1024 * 1024)
          throw new Error('첨부파일 합계는 최대 50MB입니다.')
        const form = new FormData()
        form.append(
          'file',
          file,
          pdf ? original.name : original.name.replace(/\.[^.]+$/, '') + '.jpg',
        )
        const saved = await api<Attachment>('/attachments', { method: 'POST', body: form })
        if (next.reduce((sum, f) => sum + f.pages, 0) + saved.pages > 200) {
          void api(`/attachments/${saved.id}`, { method: 'DELETE' }).catch(() => {})
          throw new Error('사진과 PDF 페이지를 합쳐 최대 200장입니다.')
        }
        next.push(saved)
        onChange([...next])
      }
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
      <p className="attachment-hint">최대 10개 · 사진 10MB, PDF 20MB · 합계 50MB</p>
      {files.length > 0 && (
        <ul className="attachment-file-list">
          {files.map((file, index) => (
            <li key={file.id}>
              <span>
                {index + 1}. {file.name}
                <small>
                  {file.contentType === 'application/pdf' ? `PDF · ${file.pages}페이지` : '사진'} ·{' '}
                  {Math.max(1, Math.ceil(file.size / 1024))}KB
                </small>
              </span>
              <button
                type="button"
                className="text-button"
                disabled={disabled || busy}
                aria-label={`${file.name} 제거`}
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
      {busy && <p role="status">파일을 업로드하고 있습니다.</p>}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}
