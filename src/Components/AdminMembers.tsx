import LoadingSpinner from './LoadingSpinner'
import { useEffect, useState } from 'react'
import {
  ArrowLeft,
  LockKeyhole,
  LockKeyholeOpen,
  RefreshCw,
  Search,
  Sheet,
  ShieldCheck,
} from 'lucide-react'
import type { User } from '../types'
import { api, ApiError } from '../lib/api'
import Modal from './Modal'
import './admin-members.css'

interface AdminMember extends User {
  createdAt: string
  revision: number
  roleEditable: boolean
  canBan: boolean
}
interface MemberPage {
  members: AdminMember[]
  total: number
  page: number
  pageSize: number
}
interface EditLock {
  configured: boolean
  unlocked: boolean
  expiresAt: string | null
}
type Cell = 'nickname' | 'realName' | 'birthDate' | 'gender' | 'role'
const genderNames: Record<string, string> = {
  MALE: '남성',
  FEMALE: '여성',
  OTHER: '기타',
  UNSPECIFIED: '응답하지 않음',
}

export default function AdminMembers({
  currentUser,
  onHome,
  onCurrentUserChanged,
}: {
  currentUser: User
  onHome: () => void
  onCurrentUserChanged: () => Promise<void>
}) {
  const [data, setData] = useState<MemberPage>({ members: [], total: 0, page: 0, pageSize: 50 })
  const [drafts, setDrafts] = useState<Record<string, AdminMember>>({})
  const [filters, setFilters] = useState({
    page: 0,
    q: '',
    role: 'all',
    status: 'all',
    sort: 'newest',
  })
  const [search, setSearch] = useState('')
  const [reload, setReload] = useState(0)
  const [ready, setReady] = useState(false)
  const [editLock, setEditLock] = useState<EditLock | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [denied, setDenied] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [now, setNow] = useState(Date.now())
  const remaining = Math.max(
    0,
    Math.ceil(((editLock?.expiresAt ? Date.parse(editLock.expiresAt) : 0) - now) / 1000),
  )
  const unlocked = !!editLock?.unlocked && remaining > 0
  const changed = Object.keys(drafts).length
  const disabled = !unlocked || busy || loading

  function handleError(error: unknown) {
    setError((error as Error).message)
    if (error instanceof ApiError && ['FORBIDDEN', 'PROFILE_REQUIRED'].includes(error.code)) {
      setDenied(true)
      setData({ members: [], total: 0, page: 0, pageSize: 50 })
      setDrafts({})
    }
    if (error instanceof ApiError && error.code === 'ADMIN_EDIT_LOCKED')
      setEditLock((lock) => lock && { ...lock, unlocked: false, expiresAt: null })
  }

  // 새로 들어오거나 새로고침할 때 서버의 편집 권한도 잠급니다.
  useEffect(() => {
    let active = true
    api<EditLock>('/admin/edit-lock/lock', { method: 'POST' })
      .then((lock) => {
        if (active) {
          setEditLock(lock)
          setReady(true)
        }
      })
      .catch((error) => {
        if (active) {
          handleError(error)
          setLoading(false)
        }
      })
    return () => {
      active = false
    }
  }, [])
  useEffect(() => {
    if (!ready) return
    let active = true
    setLoading(true)
    setError('')
    const query = new URLSearchParams({ ...filters, page: String(filters.page) })
    api<MemberPage>(`/admin/members?${query}`)
      .then((result) => {
        if (active) setData(result)
      })
      .catch((error) => {
        if (active) handleError(error)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [ready, filters, reload])
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!changed) return
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', prevent)
    return () => window.removeEventListener('beforeunload', prevent)
  }, [changed])

  function discard() {
    if (changed && !window.confirm('저장하지 않은 변경사항을 버릴까요?')) return false
    setDrafts({})
    setNotice('')
    return true
  }
  function changeFilters(next: Partial<typeof filters>) {
    if (!discard()) return
    setFilters((value) => ({ ...value, page: 0, ...next }))
  }
  function changeCell(member: AdminMember, field: Cell, value: string) {
    setDrafts((current) => {
      const next = {
        ...(current[member.id] || member),
        [field]: value || (field === 'nickname' ? '' : null),
      }
      const result = { ...current }
      if (
        (['nickname', 'realName', 'birthDate', 'gender', 'role'] as Cell[]).every(
          (key) => (next[key] ?? '') === (member[key] ?? ''),
        )
      )
        delete result[member.id]
      else result[member.id] = next
      return result
    })
  }
  function undo(id: string) {
    setDrafts((current) => {
      const next = { ...current }
      delete next[id]
      return next
    })
  }
  async function save(id: string) {
    const draft = drafts[id]
    if (!draft || disabled) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const member = await api<AdminMember>(`/admin/members/${id}`, {
        method: 'PATCH',
        body: {
          nickname: draft.nickname.trim(),
          realName: draft.realName?.trim() || null,
          birthDate: draft.birthDate || null,
          gender: draft.gender || null,
          role: draft.role,
          revision: draft.revision,
        },
      })
      setData((current) => ({
        ...current,
        members: current.members.map((row) => (row.id === id ? member : row)),
      }))
      undo(id)
      setNotice(`${member.nickname} 님의 정보를 저장했습니다.`)
      if (id === currentUser.id) await onCurrentUserChanged()
    } catch (error) {
      handleError(error)
    } finally {
      setBusy(false)
    }
  }
  async function ban(member: AdminMember) {
    if (!window.confirm(`${member.nickname} 님을 제명할까요? 이 계정의 이용이 차단됩니다.`)) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api(`/admin/members/${member.id}/ban`, { method: 'POST' })
      setData((current) => ({
        ...current,
        members: current.members.map((row) =>
          row.id === member.id
            ? { ...row, banned: true, canBan: false, revision: row.revision + 1 }
            : row,
        ),
      }))
      setNotice(`${member.nickname} 님을 제명했습니다.`)
    } catch (error) {
      handleError(error)
    } finally {
      setBusy(false)
    }
  }
  async function lock() {
    if (!discard()) return
    setBusy(true)
    setError('')
    setEditLock((current) => current && { ...current, unlocked: false, expiresAt: null })
    try {
      setEditLock(await api<EditLock>('/admin/edit-lock/lock', { method: 'POST' }))
      setNotice('편집을 잠갔습니다.')
    } catch (error) {
      handleError(error)
    } finally {
      setBusy(false)
    }
  }
  const cell = (member: AdminMember, field: Cell, label: string, type = 'text') => {
    const draft = drafts[member.id] || member
    const value = draft[field] || ''
    return (
      <td className={value !== (member[field] || '') ? 'cell-changed' : ''}>
        <input
          aria-label={`${member.nickname} ${label}`}
          type={type}
          value={value}
          readOnly={disabled}
          maxLength={field === 'nickname' ? 30 : 80}
          min={type === 'date' ? '1900-01-01' : undefined}
          onChange={(event) => changeCell(member, field, event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Enter') void save(member.id)
            if (event.key === 'Escape') undo(member.id)
          }}
        />
      </td>
    )
  }

  if (denied)
    return (
      <section className="admin-access panel">
        <ShieldCheck size={32} />
        <h1>관리자 권한이 필요합니다</h1>
        <p>이 계정으로는 회원 정보를 조회하거나 수정할 수 없습니다.</p>
        <button className="secondary-button" onClick={onHome}>
          홈으로 돌아가기
        </button>
      </section>
    )
  return (
    <section className="admin-members-page" aria-label="회원 관리 페이지">
      {busy && <LoadingSpinner label="회원 정보를 반영하는 중…" />}
      <button
        className="back-link"
        onClick={() => {
          if (discard()) {
            void api('/admin/edit-lock/lock', { method: 'POST' }).catch(() => {})
            onHome()
          }
        }}
      >
        <ArrowLeft size={15} />
        커뮤니티로 돌아가기
      </button>
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">
            <ShieldCheck size={13} />
            ROKAI ADMIN
          </span>
          <h1>
            <Sheet size={27} />
            회원 관리
          </h1>
          <p>회원 정보를 한눈에 확인하고 관리하세요.</p>
        </div>
        <div className={`admin-lock-state ${unlocked ? 'is-unlocked' : ''}`}>
          {unlocked ? <LockKeyholeOpen size={18} /> : <LockKeyhole size={18} />}
          <span>
            {unlocked
              ? `편집 가능 · ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`
              : '잠김 · 읽기 전용'}
          </span>
          {unlocked ? (
            <button onClick={() => void lock()} disabled={busy}>
              다시 잠그기
            </button>
          ) : (
            <button
              disabled={busy || !ready || !editLock?.configured}
              onClick={() => {
                setPassword('')
                setPasswordError('')
                setPasswordOpen(true)
              }}
            >
              잠금 해제
            </button>
          )}
        </div>
      </div>
      {editLock && !editLock.configured && (
        <p className="admin-info">
          편집 비밀번호가 아직 설정되지 않았습니다. 설정 후에는 잠금을 해제하고 수정할 수 있습니다.
        </p>
      )}
      {error && (
        <div className="admin-error" role="alert">
          <span>{error}</span>
          <button
            onClick={() => {
              if (discard()) {
                if (!ready) window.location.reload()
                else setReload((value) => value + 1)
              }
            }}
          >
            새로고침
          </button>
        </div>
      )}
      {notice && (
        <p className="admin-success" role="status">
          {notice}
        </p>
      )}
      <div className="admin-sheet panel">
        <div className="admin-sheet-toolbar">
          <form
            onSubmit={(event) => {
              event.preventDefault()
              changeFilters({ q: search.trim() })
            }}
            role="search"
            aria-label="회원 검색"
          >
            <Search size={16} />
            <input
              aria-label="회원 검색어"
              placeholder="닉네임, 실명, 이메일 검색"
              value={search}
              maxLength={100}
              onChange={(event) => setSearch(event.target.value)}
            />
            <button type="submit" disabled={busy}>
              검색
            </button>
          </form>
          <select
            aria-label="회원 권한 필터"
            value={filters.role}
            disabled={busy}
            onChange={(event) => changeFilters({ role: event.target.value })}
          >
            <option value="all">전체 권한</option>
            <option value="MEMBER">회원</option>
            <option value="ADMIN">관리자</option>
          </select>
          <select
            aria-label="회원 상태 필터"
            value={filters.status}
            disabled={busy}
            onChange={(event) => changeFilters({ status: event.target.value })}
          >
            <option value="all">전체 상태</option>
            <option value="active">활성</option>
            <option value="banned">제명됨</option>
          </select>
          <select
            aria-label="회원 정렬"
            value={filters.sort}
            disabled={busy}
            onChange={(event) => changeFilters({ sort: event.target.value })}
          >
            <option value="newest">최근 가입순</option>
            <option value="oldest">오래된 가입순</option>
            <option value="nickname">닉네임순</option>
            <option value="email">이메일순</option>
          </select>
          <button
            className="admin-refresh"
            aria-label="회원 목록 새로고침"
            disabled={busy || loading}
            onClick={() => {
              if (discard()) setReload((value) => value + 1)
            }}
          >
            <RefreshCw size={16} />
          </button>
        </div>
        <div className="admin-sheet-caption">
          <span>
            회원 <b>{data.total.toLocaleString()}</b>명
          </span>
          <span>
            {changed
              ? `저장하지 않은 변경 ${changed}행`
              : 'Google 이메일과 가입일은 읽기 전용입니다.'}
          </span>
        </div>
        <div
          className="admin-table-scroll"
          tabIndex={0}
          aria-label="회원 정보 표, 가로 스크롤 가능"
          aria-busy={loading}
        >
          <table className="admin-table">
            <caption className="sr-only">
              관리자 전용 회원 정보. 잠금 해제 후 셀을 수정하고 행의 저장 버튼을 누르세요.
            </caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                {[
                  'A · 닉네임',
                  'B · 실명',
                  'C · 생년월일',
                  'D · 성별',
                  'E · Google 이메일',
                  'F · 권한',
                  'G · 상태',
                  'H · 가입일',
                  'I · 관리',
                ].map((label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.members.map((member, index) => {
                const draft = drafts[member.id] || member
                return (
                  <tr key={member.id} className={drafts[member.id] ? 'row-changed' : ''}>
                    <th scope="row">{filters.page * data.pageSize + index + 1}</th>
                    {cell(member, 'nickname', '닉네임')}
                    {cell(member, 'realName', '실명')}
                    {cell(member, 'birthDate', '생년월일', 'date')}
                    <td className={draft.gender !== member.gender ? 'cell-changed' : ''}>
                      <select
                        aria-label={`${member.nickname} 성별`}
                        disabled={disabled}
                        value={draft.gender || ''}
                        onChange={(event) => changeCell(member, 'gender', event.target.value)}
                      >
                        <option value="">미입력</option>
                        {Object.entries(genderNames).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="readonly-cell">{member.email}</td>
                    <td className={draft.role !== member.role ? 'cell-changed' : ''}>
                      <select
                        aria-label={`${member.nickname} 권한`}
                        disabled={disabled || !member.roleEditable}
                        title={
                          !member.roleEditable
                            ? '본인 또는 환경설정으로 지정한 관리자의 권한은 보호됩니다.'
                            : undefined
                        }
                        value={draft.role}
                        onChange={(event) => changeCell(member, 'role', event.target.value)}
                      >
                        <option value="MEMBER">회원</option>
                        <option value="ADMIN">관리자</option>
                      </select>
                    </td>
                    <td>
                      <span className={`member-status ${member.banned ? 'is-banned' : ''}`}>
                        {member.banned
                          ? '제명됨'
                          : member.profileCompleted
                            ? '활성'
                            : '가입 진행 중'}
                      </span>
                    </td>
                    <td className="readonly-cell">
                      {new Date(member.createdAt).toLocaleDateString('ko-KR')}
                    </td>
                    <td>
                      <div className="admin-row-actions">
                        <button
                          disabled={disabled || !drafts[member.id]}
                          onClick={() => void save(member.id)}
                          aria-label={`${member.nickname} 저장`}
                        >
                          저장
                        </button>
                        <button
                          disabled={busy || !drafts[member.id]}
                          onClick={() => undo(member.id)}
                          aria-label={`${member.nickname} 수정 취소`}
                        >
                          취소
                        </button>
                        {member.canBan && (
                          <button
                            className="danger-text"
                            disabled={disabled || !!drafts[member.id]}
                            onClick={() => void ban(member)}
                            aria-label={`${member.nickname} 회원 제명`}
                          >
                            제명
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {loading && (
            <p className="admin-table-message" role="status">
              회원 정보를 불러오는 중…
            </p>
          )}
          {!loading && data.members.length === 0 && (
            <p className="admin-table-message">조건에 맞는 회원이 없습니다.</p>
          )}
        </div>
        <div className="admin-sheet-bottom">
          <span>
            {unlocked
              ? '셀 수정 후 행별 저장 · Enter 저장 · Esc 수정 취소'
              : changed
                ? '편집 시간이 만료되었습니다. 다시 잠금을 해제하면 이어서 수정할 수 있습니다.'
                : '정보를 수정하려면 먼저 잠금을 해제하세요.'}
          </span>
          <div className="admin-pagination">
            <button
              disabled={busy || loading || filters.page === 0}
              onClick={() => changeFilters({ page: filters.page - 1 })}
            >
              이전
            </button>
            <span>
              {filters.page + 1} / {Math.max(1, Math.ceil(data.total / data.pageSize))}
            </span>
            <button
              disabled={busy || loading || (filters.page + 1) * data.pageSize >= data.total}
              onClick={() => changeFilters({ page: filters.page + 1 })}
            >
              다음
            </button>
          </div>
        </div>
      </div>
      {passwordOpen && (
        <Modal
          title="회원 정보 편집 잠금 해제"
          onClose={() => {
            if (!busy) {
              setPasswordOpen(false)
              setPassword('')
            }
          }}
        >
          <form
            className="admin-unlock-form"
            onSubmit={async (event) => {
              event.preventDefault()
              setBusy(true)
              setPasswordError('')
              try {
                const result = await api<EditLock>('/admin/edit-lock/unlock', {
                  method: 'POST',
                  body: { password },
                })
                setEditLock(result)
                setNow(Date.now())
                setPasswordOpen(false)
                setError('')
                setNotice('잠금이 해제되었습니다. 변경 후 행의 저장 버튼을 눌러 주세요.')
              } catch (error) {
                setPasswordError((error as Error).message)
                if (error instanceof ApiError && error.code === 'FORBIDDEN') handleError(error)
              } finally {
                setPassword('')
                setBusy(false)
              }
            }}
          >
            <p>
              관리자 편집 비밀번호를 입력하세요. 해제 권한은 현재 로그인에만 적용되며 시간이 지나면
              자동으로 잠깁니다.
            </p>
            <label htmlFor="admin-edit-password">편집 비밀번호</label>
            <input
              id="admin-edit-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              maxLength={72}
              required
              disabled={busy}
            />
            {passwordError && (
              <p role="alert" className="form-error">
                {passwordError}
              </p>
            )}
            <button type="submit" className="primary-button" disabled={busy}>
              {busy ? '확인 중…' : '편집 잠금 해제'}
            </button>
          </form>
        </Modal>
      )}
    </section>
  )
}
