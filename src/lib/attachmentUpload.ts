import { api } from './api'
import { prepareImage } from './imageUpload'
import { timed } from './performance'
import type { Attachment } from '../types'

/** At most two compression/upload pipelines, including uploads still in flight on failure. */
export async function uploadAttachments(
  selected: File[],
  existing: Attachment[],
  onChange: (files: Attachment[]) => void,
): Promise<void> {
  if (existing.length + selected.length > 10)
    throw new Error('사진과 PDF를 합쳐 최대 10개까지 첨부할 수 있습니다.')
  const saved: (Attachment | undefined)[] = new Array(selected.length)
  let cursor = 0
  let reservedBytes = existing.reduce((sum, file) => sum + file.size, 0)
  let pages = existing.reduce((sum, file) => sum + file.pages, 0)
  let failure: unknown
  const worker = async () => {
    while (!failure && cursor < selected.length) {
      const index = cursor++
      const original = selected[index]
      let reservation = 0
      try {
        const pdf =
          original.type === 'application/pdf' || original.name.toLowerCase().endsWith('.pdf')
        if (!pdf && !['image/jpeg', 'image/png', 'image/webp'].includes(original.type))
          throw new Error('JPG·PNG·WebP 사진 또는 PDF를 선택해 주세요.')
        if (original.size > (pdf ? 20 : 10) * 1024 ** 2)
          throw new Error(pdf ? 'PDF는 파일당 최대 20MB입니다.' : '사진은 파일당 최대 10MB입니다.')
        const file = await timed('attachment:compress', () =>
          pdf ? Promise.resolve(original) : prepareImage(original, 'attachment'),
        )
        // Reserve before awaiting HTTP so concurrent jobs cannot pass the same remaining quota.
        if (reservedBytes + file.size > 50 * 1024 ** 2)
          throw new Error('첨부파일 합계는 최대 50MB입니다.')
        reservation = file.size
        reservedBytes += reservation
        const form = new FormData()
        form.append('file', file, file.name)
        const uploaded = await timed('attachment:upload', () =>
          api<Attachment>('/attachments', { method: 'POST', body: form }),
        )
        if (
          pages + uploaded.pages > 200 ||
          reservedBytes - reservation + uploaded.size > 50 * 1024 ** 2
        ) {
          await api(`/attachments/${uploaded.id}`, { method: 'DELETE' }).catch(() => {})
          throw new Error('첨부파일 합계는 최대 50MB, 사진과 PDF 페이지는 최대 200장입니다.')
        }
        reservedBytes += uploaded.size - reservation
        reservation = 0
        pages += uploaded.pages
        saved[index] = uploaded
        onChange([...existing, ...saved.filter((file): file is Attachment => !!file)])
      } catch (error) {
        reservedBytes -= reservation
        failure ??= error
      }
    }
  }
  await timed('attachments:batch', () =>
    Promise.all(Array.from({ length: Math.min(2, selected.length) }, worker)),
  )
  if (failure) throw failure
}
