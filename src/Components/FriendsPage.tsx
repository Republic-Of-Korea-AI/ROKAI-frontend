import {
  changeFriend,
  friendVersion,
  reconcileFriend,
  useFriendChanges,
  type FriendAction,
  type Friendship,
} from '../lib/optimisticFriends'
import { useEffect, useState } from 'react'
import { ArrowLeft, Search, UsersRound } from 'lucide-react'
import ReactPaginate from 'react-paginate'
import type { User } from '../types'
import { api } from '../lib/api'
import { memberPath } from '../seo/routes'
import AppLink from './AppLink'
import MemberAvatar from './MemberAvatar'
import ProfileFriends from './ProfileFriends'
import './profile-page.css'
import './friends-page.css'

type Candidate = {
  id: string
  nickname: string
  avatarUrl: string | null
  commonInterests: string[]
  commonCount: number
  friendship: Friendship
}
type Discovery = { people: Candidate[]; total: number; interests: string[] }

export default function FriendsPage({
  user,
  sessionReady,
  savedInterests,
  onHome,
  onLogin,
  onProfile,
  onInterests,
}: {
  user: User | null
  sessionReady: boolean
  savedInterests: string[]
  onHome: () => void
  onLogin: () => void
  onProfile: (id: string) => void
  onInterests: () => void
}) {
  const [mode, setMode] = useState<'discover' | 'mine'>('discover')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [related, setRelated] = useState(false)
  const [page, setPage] = useState(0)
  const [received, setData] = useState<Discovery>({ people: [], total: 0, interests: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const changes = useFriendChanges(user?.id)
  const people = received.people
    .map((person) => ({
      ...person,
      friendship: changes.get(person.id)?.state ?? person.friendship,
    }))
    .filter((person) => person.friendship !== 'FRIEND')
  const data = {
    ...received,
    people,
    total: Math.max(0, received.total - (received.people.length - people.length)),
  }
  useEffect(() => {
    const last = Math.max(0, Math.ceil(data.total / 20) - 1)
    if (!loading && mode === 'discover' && page > last) setPage(last)
  }, [data.total, loading, mode, page])
  const savedKey = JSON.stringify(savedInterests)
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim())
      setPage(0)
    }, 250)
    return () => clearTimeout(timer)
  }, [search])
  useEffect(() => {
    setPage(0)
  }, [savedKey])
  useEffect(() => {
    if (!user || !sessionReady || mode !== 'discover') return
    let active = true
    const readVersion = friendVersion()
    setLoading(true)
    setError('')
    api<Discovery>(
      `/friends/discover?${new URLSearchParams({ q: query, related: String(related), page: String(page) })}`,
    )
      .then((result) => {
        if (!active) return
        const last = Math.max(0, Math.ceil(result.total / 20) - 1)
        if (page > last) {
          setPage(last)
          return
        }
        result.people.forEach((person) =>
          reconcileFriend(user.id, person.id, readVersion, person.friendship),
        )
        setData(result)
      })
      .catch((e) => {
        if (active) {
          setData({ people: [], total: 0, interests: [] })
          setError(e.message)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [user?.id, sessionReady, mode, page, related, query, savedKey, retry])
  function change(id: string, action: FriendAction) {
    const person = data.people.find((item) => item.id === id)
    if (user && person) changeFriend(user.id, person, action, person.friendship)
  }
  return (
    <section className="post-list-section panel friends-page">
      <AppLink className="back-link" href="/" onNavigate={onHome}>
        <ArrowLeft size={14} /> 홈으로
      </AppLink>
      <div className="list-heading">
        <div>
          <span className="eyebrow">ROKAI COMMUNITY</span>
          <h1>친구</h1>
          <p>비슷한 관심분야를 가진 회원과 이야기를 나눠보세요.</p>
        </div>
      </div>
      {!sessionReady ? (
        <p role="status">로그인 정보를 확인하는 중…</p>
      ) : !user ? (
        <div className="empty-state">
          <UsersRound size={32} />
          <h2>로그인하고 친구를 찾아보세요.</h2>
          <p>내 관심분야와 관련 있는 회원을 만나고 친구 요청을 보낼 수 있어요.</p>
          <button className="primary-button" onClick={onLogin}>
            로그인하기
          </button>
        </div>
      ) : (
        <>
          <div className="friend-filters" aria-label="친구 화면 선택">
            <button aria-pressed={mode === 'discover'} onClick={() => setMode('discover')}>
              친구 찾기
            </button>
            <button aria-pressed={mode === 'mine'} onClick={() => setMode('mine')}>
              내 친구·요청
            </button>
          </div>
          {mode === 'mine' ? (
            <ProfileFriends
              id={user.id}
              own
              onProfile={onProfile}
              onChanged={() => setRetry((n) => n + 1)}
            />
          ) : (
            <>
              <div className="friend-discovery-preferences">
                <div>
                  <strong>내 관심분야</strong>
                  <p>
                    {!loading && !error && !data.interests.length
                      ? '관심분야를 등록하면 공통 분야가 많은 회원부터 볼 수 있어요.'
                      : '공통 관심분야가 많은 순으로 표시합니다.'}
                  </p>
                </div>
                <AppLink className="text-button" href="/interests" onNavigate={onInterests}>
                  내 관심분야 설정
                </AppLink>
                {!!data.interests.length && (
                  <div className="discovery-topics">
                    {data.interests.map((topic) => (
                      <span key={topic}>#{topic}</span>
                    ))}
                  </div>
                )}
              </div>
              <label className="connections-search discovery-search">
                <Search size={18} />
                <input
                  type="search"
                  aria-label="닉네임 또는 관심분야 검색"
                  placeholder="닉네임 또는 관심분야 검색"
                  value={search}
                  maxLength={100}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <div className="discovery-toolbar">
                <label>
                  <input
                    type="checkbox"
                    checked={related}
                    onChange={(e) => {
                      setRelated(e.target.checked)
                      setPage(0)
                    }}
                  />{' '}
                  공통 관심분야가 있는 회원만
                </label>
                <span>공통 관심분야순</span>
              </div>
              {error && (
                <div className="form-error" role="alert">
                  {error}{' '}
                  <button
                    className="text-button"
                    disabled={loading}
                    onClick={() => setRetry((n) => n + 1)}
                  >
                    다시 불러오기
                  </button>
                </div>
              )}
              {loading ? (
                <p className="loading-status" role="status">
                  친구를 찾는 중…
                </p>
              ) : (
                <>
                  {!error && !data.people.length && (
                    <div className="empty-state" role="status">
                      <h3>
                        {query
                          ? '검색 결과가 없습니다.'
                          : related
                            ? '공통 관심분야가 있는 회원이 아직 없습니다.'
                            : '새롭게 만날 회원이 아직 없습니다.'}
                      </h3>
                      <p>
                        {query || related
                          ? '검색어를 바꾸거나 공통 관심분야 필터를 해제해 보세요.'
                          : '다른 회원이 가입하면 이곳에서 찾아볼 수 있어요.'}
                      </p>
                    </div>
                  )}
                  {!!data.people.length && (
                    <p className="discovery-count">
                      찾은 회원 <strong>{data.total}</strong>명
                    </p>
                  )}
                  <div className="friend-card-grid discovery-results">
                    {data.people.map((person) => (
                      <article className="friend-card friend-discovery-card" key={person.id}>
                        <AppLink
                          href={memberPath(person.id)}
                          onNavigate={() => onProfile(person.id)}
                        >
                          <span className="friend-avatar">
                            <MemberAvatar src={person.avatarUrl} />
                          </span>
                          <strong>{person.nickname}</strong>
                        </AppLink>
                        <p className="discovery-reason">
                          {person.commonCount
                            ? `공통 관심분야 ${person.commonCount}개`
                            : '공통 관심분야 없음'}
                        </p>
                        {!!person.commonInterests.length && (
                          <div className="discovery-topics">
                            {person.commonInterests.map((topic) => (
                              <span key={topic}>#{topic}</span>
                            ))}
                          </div>
                        )}
                        {person.friendship === 'OUTGOING' && (
                          <small className="friend-request-status" role="status">
                            친구 신청됨 · 수락 대기
                          </small>
                        )}
                        <div className="discovery-actions">
                          <button
                            className={
                              person.friendship === 'OUTGOING'
                                ? 'secondary-button'
                                : 'primary-button'
                            }
                            aria-label={`${person.nickname} ${person.friendship === 'OUTGOING' ? '친구 요청 취소' : person.friendship === 'INCOMING' ? '친구 요청 수락' : '친구 추가'}`}
                            onClick={() =>
                              void change(
                                person.id,
                                person.friendship === 'OUTGOING'
                                  ? 'cancel'
                                  : person.friendship === 'INCOMING'
                                    ? 'accept'
                                    : 'request',
                              )
                            }
                          >
                            {person.friendship === 'OUTGOING'
                              ? '친구 요청 취소'
                              : person.friendship === 'INCOMING'
                                ? '친구 요청 수락'
                                : '친구 추가'}
                          </button>
                          {person.friendship === 'INCOMING' && (
                            <button
                              className="text-button"
                              aria-label={`${person.nickname} 요청 거절`}
                              onClick={() => void change(person.id, 'decline')}
                            >
                              거절
                            </button>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                  {data.total > 20 && (
                    <nav aria-label="회원 검색 페이지">
                      <ReactPaginate
                        pageCount={Math.ceil(data.total / 20)}
                        forcePage={page}
                        onPageChange={({ selected }) => setPage(selected)}
                        disableInitialCallback
                        pageRangeDisplayed={3}
                        marginPagesDisplayed={1}
                        previousLabel="이전"
                        nextLabel="다음"
                        previousAriaLabel="이전 회원 페이지"
                        nextAriaLabel="다음 회원 페이지"
                        ariaLabelBuilder={(n) => `회원 ${n}페이지`}
                        containerClassName="friend-pagination"
                        activeClassName="active"
                        disabledClassName="disabled"
                        breakLabel="…"
                      />
                    </nav>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}
