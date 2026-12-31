import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import useEmblaCarousel from 'embla-carousel-react'
import { ChevronLeft, ChevronRight, Download } from 'lucide-react'
import type { PDFDocumentProxy, PDFDocumentLoadingTask } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import type { Attachment } from '../types'
import { mediaUrl } from '../lib/backend'
import './attachments.css'

function PdfPage({
  file,
  page,
  load,
}: {
  file: Attachment
  page: number
  load: (file: Attachment) => Promise<PDFDocumentProxy>
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [state, setState] = useState('PDF를 불러오는 중…')
  useEffect(() => {
    let active = true
    let rendering:
      ReturnType<Awaited<ReturnType<PDFDocumentProxy['getPage']>>['render']> | undefined
    setState('PDF를 불러오는 중…')
    void load(file)
      .then((doc) => doc.getPage(page))
      .then((pdfPage) => {
        if (!active || !canvas.current) return
        const viewport = pdfPage.getViewport({ scale: 1 })
        const scale = Math.min(2, 1400 / Math.max(viewport.width, viewport.height))
        const sized = pdfPage.getViewport({ scale })
        const target = canvas.current
        target.width = Math.ceil(sized.width)
        target.height = Math.ceil(sized.height)
        rendering = pdfPage.render({
          canvas: target,
          canvasContext: target.getContext('2d')!,
          viewport: sized,
        })
        return rendering.promise
      })
      .then(() => {
        if (active) setState('')
      })
      .catch(() => {
        if (active) setState('미리보기를 불러오지 못했습니다. 파일을 다운로드해 확인해 주세요.')
      })
    return () => {
      active = false
      rendering?.cancel()
    }
  }, [file, page, load])
  return (
    <div className="attachment-pdf">
      {state && <p role="status">{state}</p>}
      <canvas ref={canvas} aria-label={`${file.name} ${page}페이지`} role="img" hidden={!!state} />
    </div>
  )
}

export default function AttachmentGallery({ files = [] }: { files?: Attachment[] }) {
  const [viewport, embla] = useEmblaCarousel({ loop: false })
  const [selected, setSelected] = useState(0)
  const cache = useRef(new Map<string, Promise<PDFDocumentProxy>>())
  const tasks = useRef(new Set<PDFDocumentLoadingTask>())
  const generation = useRef(0)
  const key = files.map((file) => file.id).join(',')
  const slides = useMemo(
    () =>
      files.flatMap((file) =>
        Array.from(
          {
            length:
              file.contentType === 'application/pdf' ? Math.max(1, Math.min(100, file.pages)) : 1,
          },
          (_, index) => ({ file, page: index + 1 }),
        ),
      ),
    [files],
  )
  const load = useCallback((file: Attachment) => {
    let promise = cache.current.get(file.id)
    if (!promise) {
      const current = generation.current
      promise = import('pdfjs-dist/legacy/build/pdf.mjs').then((pdf) => {
        if (generation.current !== current) throw new Error('Viewer closed')
        pdf.GlobalWorkerOptions.workerSrc = workerUrl
        const task = pdf.getDocument({
          url: mediaUrl(file.url),
          withCredentials: true,
          disableAutoFetch: true,
          disableRange: true,
          cMapUrl: '/pdfjs/cmaps/',
          cMapPacked: true,
          standardFontDataUrl: '/pdfjs/standard_fonts/',
          wasmUrl: '/pdfjs/wasm/',
        })
        tasks.current.add(task)
        return task.promise
      })
      cache.current.set(file.id, promise)
    }
    return promise
  }, [])
  useEffect(() => {
    return () => {
      generation.current++
      for (const task of tasks.current) void task.destroy()
      tasks.current.clear()
      cache.current.clear()
    }
  }, [key])
  useEffect(() => {
    if (!embla) return
    const update = () => setSelected(embla.selectedScrollSnap())
    embla.on('select', update).on('reInit', update)
    update()
    return () => {
      embla.off('select', update).off('reInit', update)
    }
  }, [embla])
  if (!files.length) return null
  const current = slides[selected] || slides[0]
  return (
    <section
      className="attachment-gallery"
      aria-label="첨부파일 보기"
      aria-roledescription="캐러셀"
    >
      <div className="attachment-gallery-heading">
        <h3>첨부파일</h3>
        <span>{files.length}개</span>
      </div>
      <div className="attachment-viewport" ref={viewport}>
        <div className="attachment-track">
          {slides.map(({ file, page }, index) => (
            <div
              className="attachment-slide"
              key={`${file.id}:${page}`}
              role="group"
              aria-label={`${index + 1} / ${slides.length}`}
              aria-hidden={selected !== index}
            >
              {file.contentType === 'application/pdf' ? (
                selected === index && <PdfPage file={file} page={page} load={load} />
              ) : (
                <img
                  src={mediaUrl(file.url)}
                  alt={`첨부 사진 ${index + 1}`}
                  loading="lazy"
                  draggable={false}
                />
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="attachment-caption">
        {current.file.contentType === 'application/pdf' && (
          <span>
            {current.file.name} · {current.page}/{current.file.pages}페이지
          </span>
        )}
        <a
          href={mediaUrl(current.file.url)}
          download={current.file.name}
          aria-label={`${current.file.name} 다운로드`}
        >
          <Download size={18} />
          <span>다운로드</span>
        </a>
      </div>
      <div className="attachment-controls">
        <button
          type="button"
          className="secondary-button"
          aria-label="이전 첨부 페이지"
          disabled={selected === 0}
          onClick={() => embla?.scrollPrev()}
        >
          <ChevronLeft size={20} />
        </button>
        <span aria-live="polite">
          {selected + 1} / {slides.length}
        </span>
        <button
          type="button"
          className="secondary-button"
          aria-label="다음 첨부 페이지"
          disabled={selected >= slides.length - 1}
          onClick={() => embla?.scrollNext()}
        >
          <ChevronRight size={20} />
        </button>
      </div>
    </section>
  )
}
