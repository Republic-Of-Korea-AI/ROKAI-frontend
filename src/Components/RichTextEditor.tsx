import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link as LinkIcon } from 'lucide-react'
import type Quill from 'quill'
import type { Context } from 'quill/modules/keyboard'
import Modal from './Modal'
import 'quill/dist/quill.snow.css'
import './site-page-editor.css'

export type EditorContent = { html: string; text: string }
type LinkDraft = { index: number; length: number; text: string; url: string; existing: boolean }

function webLink(value: string) {
  const input = value.trim()
  if (!input || /[\s\u0000-\u001f\u007f]/.test(input)) return null
  if (/^[a-z][a-z\d+.-]*:/i.test(input) && !/^https?:\/\//i.test(input)) return null
  try {
    const url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`)
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password
    )
      return null
    if (!/^https?:\/\//i.test(input) && (input.startsWith('/') || !url.hostname.includes('.')))
      return null
    return url.href
  } catch {
    return null
  }
}

export default function RichTextEditor({
  initialHtml,
  initialText = '',
  label,
  placeholder,
  disabled = false,
  onChange,
  onReady,
}: {
  initialHtml?: string | null
  initialText?: string
  label: string
  placeholder: string
  disabled?: boolean
  onChange: (value: EditorContent) => void
  onReady: (ready: boolean) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<Quill | null>(null)
  const initial = useRef({ initialHtml, initialText, label, placeholder })
  const callbacks = useRef({ onChange, onReady })
  callbacks.current = { onChange, onReady }
  const disabledRef = useRef(disabled)
  disabledRef.current = disabled
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const [link, setLink] = useState<LinkDraft | null>(null)
  const [linkError, setLinkError] = useState('')
  const selection = useRef<{ index: number; length: number } | null>(null)
  const linkId = useId()
  function openLink() {
    const quill = editor.current
    if (!quill || disabledRef.current) return
    let range = quill.getSelection() ||
      selection.current || { index: quill.getLength() - 1, length: 0 }
    let url = String(quill.getFormat(range.index, range.length).link || '')
    // A caret inside an existing link edits the whole link, including styled text runs.
    if (range.length === 0 && url) {
      let offset = 0
      const spans: { index: number; length: number; url: string }[] = []
      for (const op of quill.getContents().ops) {
        const length = typeof op.insert === 'string' ? op.insert.length : 1
        const href = typeof op.attributes?.link === 'string' ? op.attributes.link : ''
        const last = spans.at(-1)
        if (href && last?.url === href && last.index + last.length === offset) last.length += length
        else if (href) spans.push({ index: offset, length, url: href })
        offset += length
      }
      const span = spans.find(
        (s) => s.url === url && range.index >= s.index && range.index <= s.index + s.length,
      )
      if (span) range = { index: span.index, length: span.length }
    }
    const text = quill.getText(range.index, range.length)
    if (!url && /^https?:\/\//i.test(text.trim())) url = text.trim()
    setLinkError('')
    setLink({ ...range, text, url, existing: !!quill.getFormat(range.index, range.length).link })
  }
  const openLinkRef = useRef(openLink)
  openLinkRef.current = openLink
  function closeLink(index = link?.index, length = link?.length) {
    setLink(null)
    requestAnimationFrame(() => {
      if (editor.current && index !== undefined && !disabledRef.current)
        editor.current.setSelection(index, length || 0, 'silent')
    })
  }
  function saveLink() {
    const quill = editor.current
    if (!link || !quill || disabledRef.current) return
    const href = webLink(link.url)
    if (!href) {
      setLinkError('올바른 웹 주소를 입력해 주세요. (예: https://rokai.kr)')
      return
    }
    const text = link.text.trim() ? link.text : href
    quill.history.cutoff()
    if (text === quill.getText(link.index, link.length))
      quill.formatText(link.index, link.length, 'link', href, 'user')
    else {
      const attributes = { ...quill.getFormat(link.index, link.length), link: href }
      quill.updateContents(
        [{ retain: link.index }, { delete: link.length }, { insert: text, attributes }],
        'user',
      )
    }
    quill.history.cutoff()
    closeLink(link.index + text.length, 0)
  }
  useEffect(() => {
    let active = true
    const container = host.current!
    callbacks.current.onReady(false)
    void import('quill')
      .then(({ default: QuillEditor }) => {
        if (!active) return
        const input = document.createElement('div')
        container.append(input)
        const quill = new QuillEditor(input, {
          theme: 'snow',
          bounds: container,
          placeholder: initial.current.placeholder,
          formats: [
            'header',
            'bold',
            'italic',
            'underline',
            'strike',
            'blockquote',
            'list',
            'indent',
            'align',
            'link',
          ],
          modules: {
            toolbar: {
              container: [
                [{ header: [1, 2, 3, false] }],
                ['bold', 'italic', 'underline', 'strike'],
                [{ list: 'ordered' }, { list: 'bullet' }],
                ['blockquote'],
                [{ align: [] }, { indent: '-1' }, { indent: '+1' }],
                ['link', 'clean'],
              ],
              handlers: { link: () => openLinkRef.current() },
            },
            keyboard: {
              bindings: {
                markdownBlock: {
                  key: ' ',
                  collapsed: true,
                  prefix: /^(#{1,3}|-|\*|\d+\.|>)$/,
                  handler(
                    this: { quill: Quill },
                    range: { index: number; length: number },
                    context: Context,
                  ) {
                    if (
                      context.offset !== context.prefix.length ||
                      context.format.header ||
                      context.format.list ||
                      context.format.blockquote
                    )
                      return true
                    const token = context.prefix,
                      start = range.index - token.length
                    const format = token.startsWith('#')
                      ? 'header'
                      : token === '>'
                        ? 'blockquote'
                        : 'list'
                    const value =
                      format === 'header'
                        ? token.length
                        : format === 'blockquote'
                          ? true
                          : /^\d/.test(token)
                            ? 'ordered'
                            : 'bullet'
                    this.quill.history.cutoff()
                    this.quill.deleteText(start, token.length, 'user')
                    this.quill.formatLine(start, 1, format, value, 'user')
                    this.quill.setSelection(start, 0, 'silent')
                    this.quill.history.cutoff()
                    return false
                  },
                },
              },
            },
          },
        })
        if (initial.current.initialHtml)
          quill.setContents(
            quill.clipboard.convert({ html: initial.current.initialHtml }),
            'silent',
          )
        else quill.setText(initial.current.initialText, 'silent')
        quill.history.clear()
        quill.root.setAttribute('role', 'textbox')
        quill.root.setAttribute('aria-label', initial.current.label)
        quill.root.setAttribute('aria-multiline', 'true')
        container.querySelector('.ql-toolbar')?.setAttribute('aria-label', '글 서식')
        const labels: Record<string, string> = {
          bold: '굵게',
          italic: '기울임',
          underline: '밑줄',
          strike: '취소선',
          blockquote: '인용',
          link: '링크',
          clean: '서식 지우기',
        }
        for (const [format, label] of Object.entries(labels))
          container.querySelector(`button.ql-${format}`)?.setAttribute('aria-label', label)
        for (const [selector, label] of [
          ['button.ql-list[value="ordered"]', '번호 목록'],
          ['button.ql-list[value="bullet"]', '글머리 목록'],
          ['button.ql-indent[value="-1"]', '내어쓰기'],
          ['button.ql-indent[value="+1"]', '들여쓰기'],
        ])
          container.querySelector(selector)?.setAttribute('aria-label', label)
        // Toolbar buttons live inside the post form; they must never submit it.
        container
          .querySelectorAll('button')
          .forEach((button) => button.setAttribute('type', 'button'))
        const update = () =>
          callbacks.current.onChange({
            html: quill.getSemanticHTML(),
            text: quill.getText().replace(/\n$/, ''),
          })
        quill.on('text-change', update)
        quill.on('selection-change', (range) => {
          if (range) selection.current = { index: range.index, length: range.length }
        })
        editor.current = quill
        quill.enable(!disabledRef.current)
        update()
        callbacks.current.onReady(true)
        setReady(true)
      })
      .catch(() => {
        if (active) setError('편집기를 불러오지 못했습니다. 닫은 후 다시 열어 주세요.')
      })
    return () => {
      active = false
      editor.current?.disable()
      editor.current = null
      container.replaceChildren()
    }
  }, [])
  useEffect(() => {
    editor.current?.enable(!disabled)
  }, [disabled])
  return (
    <div className="rich-text-editor">
      <div ref={host} />
      <div className="editor-link-actions">
        <button
          type="button"
          className="secondary-button"
          disabled={!ready || disabled}
          onClick={openLink}
        >
          <LinkIcon size={16} /> 링크 추가
        </button>
      </div>
      {link &&
        createPortal(
          <Modal title={link.existing ? '링크 수정' : '링크 추가'} onClose={() => closeLink()}>
            <form
              className="stack-form editor-link-form"
              onSubmit={(event) => {
                event.preventDefault()
                event.stopPropagation()
                saveLink()
              }}
            >
              <label htmlFor={`${linkId}-url`}>링크 주소</label>
              <input
                id={`${linkId}-url`}
                type="text"
                inputMode="url"
                autoFocus
                autoComplete="url"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="https://example.com"
                maxLength={2048}
                value={link.url}
                disabled={disabled}
                aria-invalid={!!linkError}
                aria-describedby={linkError ? `${linkId}-error` : undefined}
                onChange={(event) => {
                  setLink({ ...link, url: event.target.value })
                  setLinkError('')
                }}
              />
              <label htmlFor={`${linkId}-text`}>표시할 문구 (선택)</label>
              <input
                id={`${linkId}-text`}
                type="text"
                placeholder="비워 두면 주소가 표시됩니다"
                maxLength={10000}
                value={link.text}
                disabled={disabled}
                onChange={(event) => setLink({ ...link, text: event.target.value })}
              />
              {linkError && (
                <p id={`${linkId}-error`} className="form-error" role="alert">
                  {linkError}
                </p>
              )}
              <div className="editor-link-buttons">
                {link.existing && (
                  <button
                    type="button"
                    className="text-button"
                    disabled={disabled}
                    onClick={() => {
                      const quill = editor.current
                      if (!quill || disabledRef.current) return
                      quill.history.cutoff()
                      quill.formatText(link.index, link.length, 'link', false, 'user')
                      quill.history.cutoff()
                      closeLink()
                    }}
                  >
                    링크 해제
                  </button>
                )}
                <button type="button" className="secondary-button" onClick={() => closeLink()}>
                  취소
                </button>
                <button type="submit" className="primary-button" disabled={disabled}>
                  {link.existing ? '적용' : '추가'}
                </button>
              </div>
            </form>
          </Modal>,
          document.body,
        )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <p className="editor-shortcuts">
        줄 시작에서 #, ##, ### 뒤에 공백을 입력하면 제목으로, - 또는 *는 글머리 목록, 1.은 번호
        목록, &gt;는 인용으로 바뀝니다.
      </p>
    </div>
  )
}
