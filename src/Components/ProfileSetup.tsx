import { useEffect, useRef, useState } from 'react'
import type { Community } from '../hooks/useCommunity'
import type { ProfileInput } from '../types'
import { api, ApiError } from '../lib/api'
import BirthDateFields from './BirthDateFields'
import Modal from './Modal'
import './profile-setup.css'

export default function ProfileSetup({ community }: { community: Community }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [nickname, setNickname] = useState('')
  const [check, setCheck] = useState<{
    status: 'idle' | 'checking' | 'available' | 'taken' | 'error'
    nickname: string
    message: string
  }>({ status: 'idle', nickname: '', message: '' })
  const checkVersion = useRef(0)
  const mounted = useRef(true)
  const pending = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      checkVersion.current++
    }
  }, [])
  const trimmedNickname = nickname.trim()
  const nicknameValid = trimmedNickname.length >= 2 && trimmedNickname.length <= 30
  const nicknameChecked = check.status === 'available' && check.nickname === trimmedNickname

  async function checkNickname() {
    if (!nicknameValid || check.status === 'checking' || pending.current) return
    const version = ++checkVersion.current
    const value = trimmedNickname
    const current = () => mounted.current && version === checkVersion.current
    setCheck({ status: 'checking', nickname: value, message: '닉네임을 확인하고 있습니다.' })
    setError('')
    try {
      const result = await api<{ nickname: string; available: boolean }>(
        `/auth/nickname-availability?nickname=${encodeURIComponent(value)}`,
        { isCurrent: current },
      )
      if (current())
        setCheck({
          nickname: result.nickname,
          status: result.available ? 'available' : 'taken',
          message: result.available ? '사용 가능한 닉네임입니다.' : '이미 사용 중인 닉네임입니다.',
        })
    } catch (error) {
      if (current())
        setCheck({
          status: 'error',
          nickname: value,
          message:
            error instanceof Error
              ? error.message
              : '중복 여부를 확인하지 못했습니다. 다시 시도해 주세요.',
        })
    }
  }

  async function run(action: () => Promise<void>) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (error) {
      if (mounted.current) {
        setError((error as Error).message)
        if (error instanceof ApiError && error.code === 'NICKNAME_TAKEN') {
          setCheck({
            status: 'taken',
            nickname: trimmedNickname,
            message: '이미 사용 중인 닉네임입니다. 다른 닉네임을 확인해 주세요.',
          })
        }
      }
    } finally {
      pending.current = false
      if (mounted.current) setBusy(false)
    }
  }

  return (
    <Modal title="ROKAI 회원 정보 입력" onClose={() => {}} dismissible={false}>
      <form
        className="profile-setup"
        onSubmit={(event) => {
          event.preventDefault()
          if (!nicknameChecked) {
            setError('닉네임 중복확인을 먼저 해 주세요.')
            return
          }
          const data = new FormData(event.currentTarget)
          if (!data.get('birthDate')) {
            setError('생년월일의 연도·월·일을 정확하게 입력해 주세요.')
            return
          }
          void run(() =>
            community.completeProfile({
              nickname: String(data.get('nickname')).trim(),
              realName: String(data.get('realName')).trim(),
              birthDate: String(data.get('birthDate')),
              gender: String(data.get('gender')) as ProfileInput['gender'],
            }),
          )
        }}
      >
        <p className="profile-setup-intro">
          반가워요! 처음 한 번, ROKAI에서 사용할 정보를 입력해 주세요.
        </p>
        <fieldset disabled={busy}>
          <label htmlFor="profile-nickname">닉네임</label>
          <div className="nickname-check-row">
            <input
              id="profile-nickname"
              name="nickname"
              required
              minLength={2}
              maxLength={30}
              autoComplete="nickname"
              placeholder="다른 회원에게 보여질 이름"
              aria-describedby="nickname-help"
              value={nickname}
              onChange={(e) => {
                checkVersion.current++
                setNickname(e.target.value)
                setCheck({ status: 'idle', nickname: '', message: '' })
                setError('')
              }}
            />
            <button
              type="button"
              className="secondary-button"
              disabled={!nicknameValid || check.status === 'checking'}
              onClick={() => void checkNickname()}
            >
              {check.status === 'checking' ? '확인 중…' : '중복확인'}
            </button>
          </div>
          <small id="nickname-help">
            2~30자 · 중복 불가 · 설정 후 14일마다 변경할 수 있습니다.
          </small>
          <p
            className={`nickname-check-result nickname-check-${check.status}`}
            role="status"
            aria-live="polite"
            aria-atomic="true"
          >
            {check.message || '닉네임 입력 후 중복확인을 눌러 주세요.'}
          </p>
          <label htmlFor="profile-real-name">이름(실명)</label>
          <input
            id="profile-real-name"
            name="realName"
            required
            maxLength={80}
            autoComplete="name"
          />
          <BirthDateFields id="profile-birth-date" />
          <label htmlFor="profile-gender">성별</label>
          <select id="profile-gender" name="gender" defaultValue="" required>
            <option value="" disabled>
              선택해 주세요
            </option>
            <option value="MALE">남성</option>
            <option value="FEMALE">여성</option>
            <option value="OTHER">기타</option>
            <option value="UNSPECIFIED">응답하지 않음</option>
          </select>
        </fieldset>
        <p className="profile-setup-privacy">
          실명·생년월일·성별은 다른 회원에게 공개되지 않습니다.
        </p>
        <p className="profile-setup-role">
          가입 권한: {community.user?.role === 'ADMIN' ? '관리자' : '회원'}
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <button className="primary-button" type="submit" disabled={busy || !nicknameChecked}>
          {busy ? '처리 중…' : '저장하고 시작하기'}
        </button>
        <button
          className="text-button"
          type="button"
          disabled={busy}
          onClick={() => void run(community.logout)}
        >
          로그아웃
        </button>
      </form>
    </Modal>
  )
}
