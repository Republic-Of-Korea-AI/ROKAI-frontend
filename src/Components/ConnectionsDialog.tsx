import { useEffect, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { api } from '../lib/api'
import { memberPath } from '../seo/routes'
import AppLink from './AppLink'
import MemberAvatar from './MemberAvatar'
import Modal from './Modal'

type Person = { id: string; nickname: string; avatarUrl: string | null }
type People = { people: Person[]; total: number }

export default function ConnectionsDialog({
  memberId,
  kind,
  onClose,
  onProfile,
}: {
  memberId: string
  kind: 'followers' | 'following'
  onClose: () => void
  onProfile: (id: string) => void
}) {
  const title = kind === 'followers' ? '팔로워' : '팔로잉'
  const [query, setQuery] = useState('')
  const [people, setPeople] = useState<Person[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const generation = useRef(0)
  const searchInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    searchInput.current?.focus()
  }, [])
  const search = query.trim()
  const path = `/profiles/${memberId}/connections?kind=${kind}&q=${encodeURIComponent(search)}`

  useEffect(() => {
    const request = ++generation.current
    setLoading(true)
    setPeople([])
    setTotal(0)
    setError('')
    const timer = window.setTimeout(
      () => {
        void api<People>(path)
          .then((data) => {
            if (request === generation.current) {
              setPeople(data.people)
              setTotal(data.total)
            }
          })
          .catch((e) => {
            if (request === generation.current) setError(e.message)
          })
          .finally(() => {
            if (request === generation.current) setLoading(false)
          })
      },
      search ? 250 : 0,
    )
    return () => {
      window.clearTimeout(timer)
      generation.current++
    }
  }, [path, search, retry])

  async function loadMore() {
    const request = generation.current
    setLoading(true)
    setError('')
    try {
      const data = await api<People>(`${path}&offset=${people.length}`)
      if (request === generation.current) {
        setPeople((old) => [
          ...old,
          ...data.people.filter((person) => !old.some((item) => item.id === person.id)),
        ])
        setTotal(data.total)
      }
    } catch (e) {
      if (request === generation.current) setError((e as Error).message)
    } finally {
      if (request === generation.current) setLoading(false)
    }
  }

  return (
    <Modal title={title} onClose={onClose}>
      <div className="connections-dialog">
        <label className="connections-search">
          <Search size={18} aria-hidden="true" />
          <input
            ref={searchInput}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                event.stopPropagation()
                onClose()
              }
            }}
            type="search"
            aria-label={`${title} 검색`}
            placeholder="닉네임으로 검색"
            maxLength={100}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className="connections-results" aria-busy={loading}>
          {error && (
            <div className="form-error" role="alert">
              {error}
              <button className="text-button" onClick={() => setRetry((value) => value + 1)}>
                다시 불러오기
              </button>
            </div>
          )}
          <div className="profile-people">
            {people.map((person) => (
              <AppLink
                key={person.id}
                href={memberPath(person.id)}
                onNavigate={() => onProfile(person.id)}
              >
                <span className="connection-avatar">
                  <MemberAvatar src={person.avatarUrl} />
                </span>
                <strong>{person.nickname}</strong>
                <span>프로필 보기 →</span>
              </AppLink>
            ))}
          </div>
          {loading && <p role="status">불러오는 중…</p>}
          {!loading && !error && !people.length && (
            <p role="status">
              {search
                ? '검색 결과가 없습니다.'
                : `아직 ${kind === 'followers' ? '팔로워가' : '팔로잉이'} 없습니다.`}
            </p>
          )}
          {!error && people.length < total && (
            <button className="secondary-button" disabled={loading} onClick={() => void loadMore()}>
              더 보기
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
