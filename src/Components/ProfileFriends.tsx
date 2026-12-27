import {
  changeFriend,
  friendVersion,
  useFriendChanges,
  type FriendAction,
  type Friendship,
} from '../lib/optimisticFriends'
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
}: {
  id: string
  own: boolean
  onProfile: (id: string) => void
  onChanged?: () => void
}) {
  const chat = useChat()
  const [kind, setKind] = useState<Kind>('friends')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [received, setData] = useState<{ people: Person[]; total: number; version: number }>({
    people: [],
    total: 0,
    version: -1,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const mounted = useRef(true)
  const allChanges = useFriendChanges(chat?.userId)
  const changes = new Map(
    [...allChanges].filter(
      ([, change]) => change.pending || change.error || change.version > received.version,
    ),
  )
  const expected: Friendship =
    kind === 'friends' ? 'FRIEND' : kind === 'incoming' ? 'INCOMING' : 'OUTGOING'
  const people = received.people.filter(
    (person) => !own || !changes.has(person.id) || changes.get(person.id)!.state === expected,
  )
  if (own && page === 0) {
    for (const change of changes.values()) {
      if (
        change.state === expected &&
        !people.some((person) => person.id === change.person.id) &&
        (!query || change.person.nickname.toLowerCase().includes(query.toLowerCase()))
      )
        people.push(change.person)
    }
  }
  const data = {
    people: people.slice(0, 20),
    total: Math.max(0, received.total + people.length - received.people.length),
  }
  useEffect(() => {
    const last = Math.max(0, Math.ceil(data.total / 20) - 1)
    if (!loading && page > last) setPage(last)
  }, [data.total, loading, page])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    if (search.trim() === query) return
    const timer = setTimeout(() => {
      setQuery(search.trim())
      setPage(0)
    }, 250)
    return () => clearTimeout(timer)
  }, [search, query])
  useEffect(() => {
    let active = true
    const readVersion = friendVersion()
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
        setData({ ...result, version: readVersion })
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
  async function change(personId: string, action: FriendAction) {
    const person = data.people.find((item) => item.id === personId)
    if (!person || !chat?.userId || changes.get(personId)?.pending) return
    const success = await changeFriend(chat.userId, person, action, expected)
    if (success) {
      onChanged?.()
      if (mounted.current && received.total > received.people.length) setRetry((n) => n + 1)
    }
  }
  return (
    <section className="profile-friends" aria-label="친구 목록">
      <div className="profile-friends-heading">
        <h2>친구</h2>
        <label className="connections-search">
          <Search size={18} />
          <input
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
                        disabled={changes.get(person.id)?.pending}
                        onClick={() => void change(person.id, 'accept')}
                      >
                        수락
                      </button>
                    )}
                    <button
                      className="text-button"
                      disabled={changes.get(person.id)?.pending}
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
                  setPage(selected)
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
