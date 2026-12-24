import { useState } from 'react'
import { LogOut, ShieldCheck, UserRound } from 'lucide-react'
import type { Community } from '../hooks/useCommunity'
import Modal from './Modal'
import { backendUrl } from '../lib/backend'
import './auth-dialog.css'

export function AuthContent({
  community,
  onClose,
  onManage,
}: {
  community: Community
  onClose: () => void
  onManage: () => void
}) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { user } = community
  return (
    <>
      <div className="auth-content">
        <span className="auth-avatar">
          <UserRound size={30} />
        </span>
        <h3>{user ? `${user.nickname} 님` : 'AI를 이야기하는 우리들의 공간'}</h3>
        {user ? (
          <>
            <p>{user.email}</p>
            <span className="auth-role">{user.role === 'ADMIN' ? '관리자' : '회원'}</span>
            {user.role === 'ADMIN' && (
              <button className="secondary-button" onClick={onManage}>
                <ShieldCheck size={16} />
                회원 관리
              </button>
            )}
            <button
              className="text-button"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                setError('')
                try {
                  await community.logout()
                  onClose()
                } catch (error) {
                  setError((error as Error).message)
                } finally {
                  setBusy(false)
                }
              }}
            >
              <LogOut size={15} />
              {busy ? '로그아웃 중…' : '로그아웃'}
            </button>
          </>
        ) : (
          <>
            <p>
              Google 계정으로 로그인하고
              <br />
              질문과 경험을 함께 나눠 보세요.
            </p>
            <a className="google-login" href={backendUrl('/oauth2/authorization/google')}>
              <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5h6.6c3.9-3.6 6.1-8.8 6.1-14.9Z"
                />
                <path
                  fill="#34A853"
                  d="M24 44c5.5 0 10.1-1.8 13.5-4.9l-6.6-5c-1.8 1.2-4.1 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.3H5.8v5.2A20.4 20.4 0 0 0 24 44Z"
                />
                <path
                  fill="#FBBC05"
                  d="M12.6 27.7a12 12 0 0 1 0-7.4v-5.2H5.8a20 20 0 0 0 0 17.8l6.8-5.2Z"
                />
                <path
                  fill="#EA4335"
                  d="M24 12c3 0 5.6 1 7.7 3l5.8-5.8A19.4 19.4 0 0 0 24 4 20.4 20.4 0 0 0 5.8 15.1l6.8 5.2C14.2 15.6 18.7 12 24 12Z"
                />
              </svg>
              Google로 로그인
            </a>
            <p className="auth-caption">처음 로그인하면 닉네임과 회원 정보를 입력합니다.</p>
          </>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </>
  )
}

export default function AuthDialog(props: {
  community: Community
  onClose: () => void
  onManage: () => void
}) {
  return (
    <Modal title="ROKAI 로그인" onClose={props.onClose}>
      <AuthContent {...props} />
    </Modal>
  )
}
