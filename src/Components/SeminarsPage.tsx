import LoadingSpinner from './LoadingSpinner'
import { useEffect, useState } from 'react'
import { ArrowLeft, CalendarDays, Plus } from 'lucide-react'
import type { Seminar, User } from '../types'
import { api } from '../lib/api'
import { mediaUrl } from '../lib/backend'
import SeminarEditor from './SeminarEditor'
import AttachmentGallery from './AttachmentGallery'
import './seminars-page.css'
import './site-page-editor.css'

const categories = [
  ['all', '전체'],
  ['rokai', 'ROKAI 세미나'],
  ['external', '외부 행사'],
  ['joined', '참여한 세미나'],
] as const
type Category = (typeof categories)[number][0]
const formatName = { ONLINE: '온라인', OFFLINE: '오프라인', HYBRID: '온·오프라인' }
const dateLabel = (value: string) =>
  new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value))
export default function SeminarsPage({
  user,
  onLogin,
}: {
  user: User | null
  onLogin: () => void
}) {
  const [category, setCategory] = useState<Category>('all'),
    [data, setData] = useState<Seminar[]>([]),
    [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [retry, setRetry] = useState(0)
  const [selected, setSelected] = useState<Seminar | null>(null),
    [editing, setEditing] = useState<Seminar | null | undefined>(undefined),
    [busy, setBusy] = useState(false)
  const admin = user?.role === 'ADMIN' && user.profileCompleted && !user.banned
  useEffect(() => {
    let active = true
    setError('')
    setSelected(null)
    setEditing(undefined)
    setData([])
    setTotal(0)
    if (category === 'joined' && !user) {
      setLoading(false)
      return
    }
    setLoading(true)
    void api<{ seminars: Seminar[]; total: number }>(`/seminars?category=${category}`)
      .then((result) => {
        if (active) {
          setData(result.seminars)
          setTotal(result.total)
        }
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [category, user?.id, retry])
  async function more() {
    setBusy(true)
    try {
      const result = await api<{ seminars: Seminar[]; total: number }>(
        `/seminars?category=${category}&offset=${data.length}`,
      )
      setData((old) => [...old, ...result.seminars])
      setTotal(result.total)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  function card(item: Seminar) {
    const image = item.attachments.find((file) => file.contentType.startsWith('image/'))
    const ended = Date.parse(item.endsAt) < Date.now()
    return (
      <button
        className="seminar-card"
        key={item.id}
        onClick={() => {
          setError('')
          setSelected(item)
        }}
      >
        {image ? (
          <img src={mediaUrl(image.url)} alt="" loading="lazy" />
        ) : (
          <span className="seminar-card-placeholder">
            <CalendarDays size={34} />
          </span>
        )}
        <span className="seminar-card-content">
          <span className="seminar-badges">
            <span className={!ended && item.status === 'OPEN' ? 'seminar-open' : ''}>
              {ended ? '종료' : item.status === 'OPEN' ? '모집 중' : '모집 마감'}
            </span>
            <span>{formatName[item.format]}</span>
          </span>
          <h3>{item.title}</h3>
          <span className="seminar-card-date">
            <CalendarDays size={14} />
            {dateLabel(item.startsAt)}
          </span>
          <span className="seminar-card-meta">
            주최: {item.organizer} · {item.fee}
          </span>
          <span className="seminar-tags">
            {item.tags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </span>
        </span>
      </button>
    )
  }
  return (
    <section className="seminars-page panel" aria-labelledby="seminars-title">
      {busy && <LoadingSpinner label="세미나 정보를 반영하는 중…" />}
      <header className="seminars-heading">
        <div>
          <h1 id="seminars-title">세미나</h1>
          <p>새로운 기술을 만나고, 지식과 경험을 함께 나누세요.</p>
        </div>
        {admin && (
          <button
            className="primary-button seminar-register-button"
            onClick={() => {
              setSelected(null)
              setEditing(null)
              setError('')
            }}
          >
            <Plus size={18} /> 세미나 등록
          </button>
        )}
      </header>
      <div className="seminars-tabs" role="tablist" aria-label="세미나 분류">
        {categories.map(([key, label], index) => (
          <button
            key={key}
            id={`seminars-tab-${key}`}
            type="button"
            role="tab"
            aria-selected={category === key}
            aria-controls="seminars-panel"
            tabIndex={category === key ? 0 : -1}
            onClick={() => {
              setCategory(key)
              setSelected(null)
              setEditing(undefined)
            }}
            onKeyDown={(event) => {
              const next =
                event.key === 'ArrowRight'
                  ? (index + 1) % 4
                  : event.key === 'ArrowLeft'
                    ? (index + 3) % 4
                    : event.key === 'Home'
                      ? 0
                      : event.key === 'End'
                        ? 3
                        : null
              if (next === null) return
              event.preventDefault()
              setCategory(categories[next][0])
              document.getElementById(`seminars-tab-${categories[next][0]}`)?.focus()
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {error && (
        <div className="form-error" role="alert">
          {error}
          <button className="text-button" onClick={() => setRetry((n) => n + 1)}>
            다시 불러오기
          </button>
        </div>
      )}
      {admin && editing !== undefined ? (
        <SeminarEditor
          key={editing?.id || 'new'}
          seminar={editing}
          onCancel={() => setEditing(undefined)}
          onSave={() => {
            setEditing(undefined)
            setRetry((n) => n + 1)
          }}
        />
      ) : selected ? (
        <article className="seminar-detail">
          <button className="text-button" onClick={() => setSelected(null)}>
            <ArrowLeft size={15} /> 세미나 목록
          </button>
          <h2>{selected.title}</h2>
          <dl className="seminar-details">
            <dt>일정</dt>
            <dd>
              {dateLabel(selected.startsAt)} ~ {dateLabel(selected.endsAt)}
            </dd>
            <dt>진행 방식</dt>
            <dd>{formatName[selected.format]}</dd>
            <dt>장소</dt>
            <dd>{selected.location}</dd>
            <dt>주최</dt>
            <dd>{selected.organizer}</dd>
            <dt>참가비</dt>
            <dd>{selected.fee}</dd>
          </dl>
          <div className="seminar-detail-actions">
            {selected.registrationUrl && (
              <a
                className="primary-button"
                href={selected.registrationUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                외부 신청 페이지
              </a>
            )}
            <button
              className="secondary-button"
              disabled={
                busy ||
                (!selected.joined &&
                  (selected.status === 'CLOSED' || Date.parse(selected.endsAt) < Date.now()))
              }
              onClick={async () => {
                if (!user) {
                  onLogin()
                  return
                }
                setBusy(true)
                setError('')
                try {
                  const result = await api<Seminar>(`/seminars/${selected.id}/participation`, {
                    method: 'PUT',
                    body: { enabled: !selected.joined },
                  })
                  setSelected(result)
                  setData((old) => old.map((item) => (item.id === result.id ? result : item)))
                } catch (e) {
                  setError((e as Error).message)
                } finally {
                  setBusy(false)
                }
              }}
            >
              {selected.joined ? '참여 목록에서 제거' : '참여 목록에 추가'}
            </button>
            {admin && (
              <>
                <button className="text-button" onClick={() => setEditing(selected)}>
                  세미나 수정
                </button>
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={async () => {
                    if (!window.confirm('세미나와 첨부파일을 삭제할까요?')) return
                    setBusy(true)
                    try {
                      await api(`/admin/seminars/${selected.id}`, { method: 'DELETE' })
                      setRetry((n) => n + 1)
                    } catch (e) {
                      setError((e as Error).message)
                    } finally {
                      setBusy(false)
                    }
                  }}
                >
                  세미나 삭제
                </button>
              </>
            )}
          </div>
          <p className="attachment-hint">
            외부 신청이 필요한 행사는 신청 페이지에서도 접수해 주세요.
          </p>
          <div
            className="site-page-content"
            dangerouslySetInnerHTML={{ __html: selected.contentHtml }}
          />
          <AttachmentGallery files={selected.attachments} />
        </article>
      ) : (
        <div id="seminars-panel" role="tabpanel" aria-labelledby={`seminars-tab-${category}`}>
          {category === 'joined' && !user ? (
            <div className="seminars-empty">
              <p>로그인 후 참여한 세미나를 확인할 수 있습니다.</p>
              <button className="primary-button" onClick={onLogin}>
                로그인
              </button>
            </div>
          ) : loading ? (
            <p className="seminars-empty" role="status">
              세미나를 불러오는 중…
            </p>
          ) : (
            !error && (
              <>
                <section className="seminars-section" aria-labelledby="upcoming-seminars">
                  <div className="seminars-section-heading">
                    <h2 id="upcoming-seminars">다가오는 세미나</h2>
                    <CalendarDays size={20} />
                  </div>
                  {data.filter((item) => Date.parse(item.endsAt) >= Date.now()).map(card)}
                  {!data.some((item) => Date.parse(item.endsAt) >= Date.now()) && (
                    <div className="seminars-empty">
                      <CalendarDays size={32} />
                      <p>
                        {category === 'joined'
                          ? '참여 예정인 세미나가 없습니다.'
                          : category === 'external'
                            ? '등록된 외부 행사가 없습니다.'
                            : category === 'rokai'
                              ? '등록된 ROKAI 세미나가 없습니다.'
                              : '등록된 세미나가 없습니다.'}
                      </p>
                    </div>
                  )}
                </section>
                <section className="seminars-section seminars-past" aria-labelledby="past-seminars">
                  <div className="seminars-section-heading">
                    <h2 id="past-seminars">지난 세미나</h2>
                  </div>
                  <p className="seminars-description">
                    발표 자료와 세미나 후기를 확인할 수 있어요.
                  </p>
                  {data.filter((item) => Date.parse(item.endsAt) < Date.now()).map(card)}
                  {!data.some((item) => Date.parse(item.endsAt) < Date.now()) && (
                    <div className="seminars-empty">
                      <p>지난 세미나가 없습니다.</p>
                    </div>
                  )}
                </section>
                {data.length < total && (
                  <button className="secondary-button" disabled={busy} onClick={() => void more()}>
                    세미나 더 보기
                  </button>
                )}
              </>
            )
          )}
        </div>
      )}
    </section>
  )
}
