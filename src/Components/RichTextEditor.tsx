import { useEffect, useRef, useState } from 'react'
import type Quill from 'quill'
import type { Context } from 'quill/modules/keyboard'
import 'quill/dist/quill.snow.css'
import './site-page-editor.css'

export type EditorContent = { html: string; text: string }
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
            toolbar: [
              [{ header: [1, 2, 3, false] }],
              ['bold', 'italic', 'underline', 'strike'],
              [{ list: 'ordered' }, { list: 'bullet' }],
              ['blockquote'],
              [{ align: [] }, { indent: '-1' }, { indent: '+1' }],
              ['link', 'clean'],
            ],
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
        editor.current = quill
        quill.enable(!disabledRef.current)
        update()
        callbacks.current.onReady(true)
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
