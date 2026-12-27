import LoadingSpinner from './LoadingSpinner'
import { useState } from 'react'
import RichTextEditor, { type EditorContent } from './RichTextEditor'
import AttachmentUpload from './AttachmentUpload'
import type { Attachment, Seminar } from '../types'
import { api } from '../lib/api'
import './post-composer.css'
const localDate = (value?: string) =>
  value ? new Date(Date.parse(value) + 9 * 3600000).toISOString().slice(0, 16) : ''
export default function SeminarEditor({
  seminar,
  onSave,
  onCancel,
}: {
  seminar: Seminar | null
  onSave: (seminar: Seminar) => void
  onCancel: () => void
}) {
  const [content, setContent] = useState<EditorContent>({
    html: seminar?.contentHtml || '',
    text: '',
  })
  const [files, setFiles] = useState<Attachment[]>(seminar?.attachments || [])
  const [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [uploading, setUploading] = useState(false),
    [error, setError] = useState('')
  return (
    <section
      className="inline-post-composer seminar-editor"
      aria-label={seminar ? '세미나 수정' : '세미나 등록'}
    >
      <div className="compose-heading">
        {busy && <LoadingSpinner label="세미나를 저장하는 중…" />}
        <h2>{seminar ? '세미나 수정' : '세미나 등록'}</h2>
        <button
          type="button"
          className="text-button"
          onClick={onCancel}
          disabled={busy || uploading}
        >
          취소
        </button>
      </div>
      <form
        className="stack-form compose-form"
        onSubmit={async (event) => {
          event.preventDefault()
          if (!ready || busy || uploading) return
          setError('')
          const data = new FormData(event.currentTarget)
          const value = (key: string) => String(data.get(key) || '').trim()
          const startsAt = new Date(value('startsAt') + '+09:00').toISOString(),
            endsAt = new Date(value('endsAt') + '+09:00').toISOString()
          if (endsAt < startsAt) {
            setError('종료 일시는 시작 일시 이후로 입력해 주세요.')
            return
          }
          if (!content.text.trim() || content.text.trim().length > 10000) {
            setError('세미나 소개를 10,000자 이내로 작성해 주세요.')
            return
          }
          const tags = [
            ...new Set(
              value('tags')
                .split(',')
                .map((tag) => tag.trim().replace(/^#/, ''))
                .filter(Boolean),
            ),
          ]
          if (tags.length > 8 || tags.some((tag) => tag.length > 30)) {
            setError('태그는 각 30자 이내로 최대 8개까지 입력해 주세요.')
            return
          }
          setBusy(true)
          try {
            const saved = await api<Seminar>(
              seminar ? `/admin/seminars/${seminar.id}` : '/admin/seminars',
              {
                method: seminar ? 'PUT' : 'POST',
                body: {
                  title: value('title'),
                  category: value('category'),
                  format: value('format'),
                  startsAt,
                  endsAt,
                  organizer: value('organizer'),
                  location: value('location'),
                  fee: value('fee'),
                  registrationUrl: value('registrationUrl'),
                  status: value('status'),
                  tags,
                  contentHtml: content.html,
                  attachmentIds: files.map((file) => file.id),
                },
              },
            )
            onSave(saved)
          } catch (e) {
            setError((e as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      >
        <label htmlFor="seminar-title-input">세미나 제목</label>
        <input
          disabled={busy}
          id="seminar-title-input"
          name="title"
          maxLength={100}
          required
          defaultValue={seminar?.title}
        />
        <div className="seminar-form-grid">
          <label>
            분류
            <select disabled={busy} name="category" defaultValue={seminar?.category || 'ROKAI'}>
              <option value="ROKAI">ROKAI 세미나</option>
              <option value="EXTERNAL">외부 행사</option>
            </select>
          </label>
          <label>
            진행 방식
            <select disabled={busy} name="format" defaultValue={seminar?.format || 'ONLINE'}>
              <option value="ONLINE">온라인</option>
              <option value="OFFLINE">오프라인</option>
              <option value="HYBRID">온·오프라인</option>
            </select>
          </label>
          <label>
            시작 일시 (한국 시간)
            <input
              disabled={busy}
              name="startsAt"
              type="datetime-local"
              required
              defaultValue={localDate(seminar?.startsAt)}
            />
          </label>
          <label>
            종료 일시 (한국 시간)
            <input
              disabled={busy}
              name="endsAt"
              type="datetime-local"
              required
              defaultValue={localDate(seminar?.endsAt)}
            />
          </label>
          <label>
            주최
            <input
              disabled={busy}
              name="organizer"
              required
              maxLength={100}
              defaultValue={seminar?.organizer}
            />
          </label>
          <label>
            장소 또는 온라인 진행 안내
            <input
              disabled={busy}
              name="location"
              required
              maxLength={300}
              defaultValue={seminar?.location}
            />
          </label>
          <label>
            참가비
            <input
              disabled={busy}
              name="fee"
              required
              maxLength={100}
              defaultValue={seminar?.fee}
            />
          </label>
          <label>
            모집 상태
            <select disabled={busy} name="status" defaultValue={seminar?.status || 'OPEN'}>
              <option value="OPEN">모집 중</option>
              <option value="CLOSED">모집 마감</option>
            </select>
          </label>
        </div>
        <label htmlFor="seminar-link">외부 신청 링크 (선택)</label>
        <input
          disabled={busy}
          id="seminar-link"
          name="registrationUrl"
          type="url"
          maxLength={2000}
          defaultValue={seminar?.registrationUrl}
        />
        <label htmlFor="seminar-tags">태그 (쉼표로 구분, 최대 8개)</label>
        <input id="seminar-tags" name="tags" defaultValue={seminar?.tags.join(', ')} />
        <span>세미나 소개</span>
        <RichTextEditor
          initialHtml={seminar?.contentHtml}
          label="세미나 소개"
          placeholder="세미나 내용을 작성해 주세요."
          disabled={busy}
          onChange={setContent}
          onReady={setReady}
        />
        <AttachmentUpload files={files} onChange={setFiles} onBusy={setUploading} disabled={busy} />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="compose-bottom">
          <span>관리자로 등록</span>
          <button className="primary-button" type="submit" disabled={!ready || busy || uploading}>
            {busy ? '저장 중…' : seminar ? '수정 완료' : '등록하기'}
          </button>
        </div>
      </form>
    </section>
  )
}
