import { useEffect, useRef, useState } from 'react'
import type { ProfileInput, SelfProfile } from '../types'
import { api } from '../lib/api'
import Modal from './Modal'
import LoadingSpinner from './LoadingSpinner'
import './profile-setup.css'

export default function ProfileEditor({
  userId,
  onSave,
  onSaved,
  onClose,
}: {
  userId: string
  onSave: (input: ProfileInput) => Promise<SelfProfile | null>
  onSaved: (profile: SelfProfile) => void
  onClose: () => void
}) {
  const [profile, setProfile] = useState<SelfProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [now, setNow] = useState(Date.now())
  const lock = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    api<SelfProfile>('/auth/profile')
      .then((value) => {
        if (active && value.user.id === userId) setProfile(value)
      })
      .catch((e: Error) => {
        if (active) setError(e.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [userId, retry])
  const availableAt = profile?.nicknameChangeAvailableAt
  useEffect(() => {
    if (!availableAt) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [availableAt])
  const nicknameLocked =
    !!profile && !profile.canChangeNickname && (!availableAt || now < Date.parse(availableAt))
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  const maxDate = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`
  async function save(form: HTMLFormElement) {
    if (lock.current || !profile || loading) return
    const data = new FormData(form)
    lock.current = true
    setBusy(true)
    setError('')
    try {
      const result = await onSave({
        nickname: nicknameLocked ? profile.user.nickname : String(data.get('nickname')).trim(),
        realName: String(data.get('realName')).trim(),
        birthDate: String(data.get('birthDate')),
        gender: String(data.get('gender')) as ProfileInput['gender'],
      })
      if (mounted.current && result?.user.id === userId) onSaved(result)
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : '정보를 저장하지 못했습니다.')
    } finally {
      lock.current = false
      if (mounted.current) setBusy(false)
    }
  }
  return (
    <Modal title="개인정보 수정" onClose={onClose} dismissible={!busy}>
      {loading ? (
        <div className="profile-setup">
          <LoadingSpinner label="내 정보를 확인하는 중…" />
        </div>
      ) : profile ? (
        <form
          className="profile-setup"
          onSubmit={(e) => {
            e.preventDefault()
            void save(e.currentTarget)
          }}
        >
          <fieldset disabled={busy}>
            <label htmlFor="edit-nickname">닉네임</label>
            <input
              id="edit-nickname"
              name="nickname"
              defaultValue={profile.user.nickname}
              required
              minLength={2}
              maxLength={30}
              autoComplete="nickname"
              readOnly={nicknameLocked}
              aria-describedby="edit-nickname-help"
            />
            <small id="edit-nickname-help">
              2~30자 · 다른 회원과 중복 불가 · 14일에 한 번 변경 가능
              <br />
              저장 시 닉네임 중복 여부를 확인합니다. 이미 사용 중이면 다른 닉네임을 입력해 주세요.
              {nicknameLocked && availableAt && (
                <>
                  <br />
                  다음 변경 가능:{' '}
                  {new Date(availableAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} (한국
                  시간)
                </>
              )}
            </small>
            <label htmlFor="edit-real-name">이름(실명)</label>
            <input
              id="edit-real-name"
              name="realName"
              defaultValue={profile.user.realName || ''}
              required
              maxLength={80}
              autoComplete="name"
            />
            <label htmlFor="edit-birth-date">생년월일</label>
            <input
              id="edit-birth-date"
              name="birthDate"
              type="date"
              defaultValue={profile.user.birthDate || ''}
              required
              min="1900-01-01"
              max={maxDate}
              autoComplete="bday"
            />
            <label htmlFor="edit-gender">성별</label>
            <select
              id="edit-gender"
              name="gender"
              defaultValue={profile.user.gender || 'UNSPECIFIED'}
              required
            >
              <option value="MALE">남성</option>
              <option value="FEMALE">여성</option>
              <option value="OTHER">기타</option>
              <option value="UNSPECIFIED">응답하지 않음</option>
            </select>
            <label htmlFor="edit-email">이메일</label>
            <input
              id="edit-email"
              type="email"
              value={profile.user.email}
              readOnly
              aria-describedby="edit-email-help"
            />
            <small id="edit-email-help">Google 로그인 계정의 이메일입니다.</small>
          </fieldset>
          <p className="profile-setup-privacy">
            실명·생년월일·성별·이메일은 다른 회원에게 공개되지 않습니다.
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button className="primary-button" type="submit" disabled={busy}>
            {busy ? '저장 중…' : '저장하기'}
          </button>
          <button className="text-button" type="button" disabled={busy} onClick={onClose}>
            취소
          </button>
        </form>
      ) : (
        <div className="profile-setup">
          <p className="form-error" role="alert">
            {error || '내 정보를 불러오지 못했습니다.'}
          </p>
          <button type="button" className="secondary-button" onClick={() => setRetry((n) => n + 1)}>
            다시 불러오기
          </button>
        </div>
      )}
    </Modal>
  )
}
