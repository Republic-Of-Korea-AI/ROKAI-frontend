import { useEffect, useState } from 'react'
import type { User } from '../types'
import { api } from '../lib/api'
import Modal from './Modal'
import './admin-members.css'

export default function AdminMembers({ onClose }: { onClose: () => void }) {
  const [members, setMembers] = useState<User[]>([])
  const [page, setPage] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    setBusy(true)
    api<User[]>(`/admin/members?page=${page}`)
      .then((users) => {
        if (active) {
          setMembers(users)
          setError('')
        }
      })
      .catch((error) => {
        if (active) setError(error.message)
      })
      .finally(() => {
        if (active) setBusy(false)
      })
    return () => {
      active = false
    }
  }, [page])
  return (
    <Modal title="회원 관리" onClose={onClose} wide>
      <div className="admin-members">
        <p>제명된 회원은 다시 로그인하거나 글·댓글을 작성할 수 없습니다.</p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {busy && <p role="status">처리 중…</p>}
        <ul>
          {members.map((member) => (
            <li key={member.id}>
              <div>
                <strong>{member.nickname}</strong>
                <span>{member.email}</span>
                <small>
                  {member.banned ? '제명됨' : member.role === 'ADMIN' ? '관리자' : '회원'}
                </small>
              </div>
              {member.role !== 'ADMIN' && !member.banned && (
                <button
                  className="danger-button"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      !window.confirm(
                        `${member.nickname} 님을 제명할까요? 이 계정의 이용이 차단됩니다.`,
                      )
                    )
                      return
                    setBusy(true)
                    setError('')
                    try {
                      await api(`/admin/members/${member.id}/ban`, { method: 'POST' })
                      setMembers((users) =>
                        users.map((u) => (u.id === member.id ? { ...u, banned: true } : u)),
                      )
                    } catch (error) {
                      setError((error as Error).message)
                    } finally {
                      setBusy(false)
                    }
                  }}
                >
                  회원 제명
                </button>
              )}
            </li>
          ))}
        </ul>
        {!busy && members.length === 0 && <p>표시할 회원이 없습니다.</p>}
        <div className="admin-pagination">
          <button disabled={busy || page === 0} onClick={() => setPage((p) => p - 1)}>
            이전
          </button>
          <span>{page + 1} 페이지</span>
          <button disabled={busy || members.length < 50} onClick={() => setPage((p) => p + 1)}>
            다음
          </button>
        </div>
      </div>
    </Modal>
  )
}
