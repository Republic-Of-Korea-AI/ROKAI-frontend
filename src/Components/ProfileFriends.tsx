import { useChat } from './ChatProvider'
import LoadingSpinner from './LoadingSpinner'
import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import ReactPaginate from 'react-paginate'
import { api } from '../lib/api'
import { memberPath } from '../seo/routes'
import AppLink from './AppLink'
import MemberAvatar from './MemberAvatar'

type Person = { id: string; nickname: string; avatarUrl: string | null }
type Kind = 'friends' | 'incoming' | 'outgoing'
export default function ProfileFriends({
  id,
  own,
  onProfile,
  onChanged,
  onCountChange,
}: {
  id: string
  own: boolean
  onProfile: (id: string) => void
  onChanged: () => void
  onCountChange?: (delta: number) => void
}) {
  const chat = useChat()
  const [kind, setKind] = useState<Kind>('friends')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [data, setData] = useState<{ people: Person[]; total: number }>({ people: [], total: 0 })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const lock = useRef(false)
  const mounted = useRef(true)
  const context = useRef('')
  context.current = JSON.stringify([id, kind, page, query])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    if (busy || search.trim() === query) return
    const timer = setTimeout(() => {
      setQuery(search.trim())
      setPage(0)
    }, 250)
    return () => clearTimeout(timer)
  }, [search, query, busy])
  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    api<{ people: Person[]; total: number }>(
      `/profiles/${id}/friends?${new URLSearchParams({ kind, page: String(page), q: query })}`,
    )
      .then((result) => {
        if (!active) return
        const last = Math.max(0, Math.ceil(result.total / 20) - 1)
        if (page > last) {
          setPage(last)
          return
        }
        setData(result)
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
  }, [id, kind, page, query, retry])
  async function change(personId: string, action: string) {
    if (lock.current || loading) return
    lock.current = true
    const previous = data
    const startedIn = context.current
    const delta = action === 'remove' ? -1 : action === 'accept' ? 1 : 0
    setBusy(true)
    setError('')
    setData({
      people: data.people.filter((person) => person.id !== personId),
      total: Math.max(0, data.total - 1),
    })
    if (delta) onCountChange?.(delta)
    try {
      await api(`/profiles/${personId}/friend`, { method: 'PUT', body: { action } })
      chat?.refresh()
      chat?.refreshRequests()
      onChanged()
      // Only refill the page when a following row/page exists.
      if (
        mounted.current &&
        (previous.total > previous.people.length || context.current !== startedIn)
      )
        setRetry((n) => n + 1)
    } catch (e) {
      if (delta) onCountChange?.(-delta)
      if (mounted.current) {
        if (context.current === startedIn) setData(previous)
        else setRetry((n) => n + 1)
        setError((e as Error).message)
      }
    } finally {
      lock.current = false
      if (mounted.current) setBusy(false)
    }
  }
  return (
    <section className="profile-friends" aria-label="친구 목록">
      <div className="profile-friends-heading">
        <h2>친구</h2>
        <label className="connections-search">
          <Search size={18} />
          <input
            disabled={busy}
            type="search"
            aria-label="친구 검색"
            placeholder="친구 검색"
            maxLength={100}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      {own && (
        <div className="friend-filters" aria-label="친구 목록 종류">
          {(
            [
              ['friends', '모든 친구'],
              ['incoming', '받은 요청'],
              ['outgoing', '보낸 요청'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              disabled={busy}
              aria-pressed={kind === value}
              onClick={() => {
                setKind(value)
                setPage(0)
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {busy && <LoadingSpinner label="친구 관계를 반영하는 중…" />}
      {error && (
        <div className="form-error" role="alert">
          {error}{' '}
          <button className="text-button" onClick={() => setRetry((n) => n + 1)}>
            다시 불러오기
          </button>
        </div>
      )}
      {loading ? (
        <LoadingSpinner label="친구를 불러오는 중…" />
      ) : (
        <>
          {!data.people.length && (
            <p className="empty-state" role="status">
              {query
                ? '검색 결과가 없습니다.'
                : kind === 'friends'
                  ? '아직 친구가 없습니다.'
                  : '친구 요청이 없습니다.'}
            </p>
          )}
          <div className="friend-card-grid">
            {data.people.map((person) => (
              <article className="friend-card" key={person.id}>
                {own && kind === 'friends' && chat ? (
                  <button
                    className="friend-chat-target"
                    aria-label={`${person.nickname}님과 대화`}
                    onClick={() => chat.open(person)}
                  >
                    <span className="friend-avatar">
                      <MemberAvatar src={person.avatarUrl} />
                    </span>
                    <strong>{person.nickname}</strong>
                  </button>
                ) : (
                  <AppLink href={memberPath(person.id)} onNavigate={() => onProfile(person.id)}>
                    <span className="friend-avatar">
                      <MemberAvatar src={person.avatarUrl} />
                    </span>
                    <strong>{person.nickname}</strong>
                  </AppLink>
                )}
                {own && (
                  <div className="friend-card-actions">
                    {kind === 'friends' && (
                      <AppLink href={memberPath(person.id)} onNavigate={() => onProfile(person.id)}>
                        프로필 보기
                      </AppLink>
                    )}
                    {kind === 'incoming' && (
                      <button
                        className="primary-button"
                        disabled={busy}
                        onClick={() => void change(person.id, 'accept')}
                      >
                        수락
                      </button>
                    )}
                    <button
                      className="text-button"
                      disabled={busy}
                      aria-label={`${person.nickname} ${kind === 'friends' ? '친구 삭제' : kind === 'incoming' ? '요청 거절' : '요청 취소'}`}
                      onClick={() =>
                        void change(
                          person.id,
                          kind === 'friends'
                            ? 'remove'
                            : kind === 'incoming'
                              ? 'decline'
                              : 'cancel',
                        )
                      }
                    >
                      {kind === 'friends' ? '친구 삭제' : kind === 'incoming' ? '거절' : '취소'}
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
          {data.total > 20 && (
            <nav aria-label="친구 페이지">
              <ReactPaginate
                pageCount={Math.ceil(data.total / 20)}
                forcePage={page}
                onPageChange={({ selected }) => {
                  if (!lock.current) setPage(selected)
                }}
                disableInitialCallback
                pageRangeDisplayed={3}
                marginPagesDisplayed={1}
                previousLabel="이전"
                nextLabel="다음"
                previousAriaLabel="이전 친구 페이지"
                nextAriaLabel="다음 친구 페이지"
                ariaLabelBuilder={(n) => `친구 ${n}페이지`}
                containerClassName="friend-pagination"
                activeClassName="active"
                disabledClassName="disabled"
                breakLabel="…"
              />
            </nav>
          )}
        </>
      )}
    </section>
  )
}
