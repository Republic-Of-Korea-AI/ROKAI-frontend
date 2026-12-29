import { useState } from 'react'
import type { Community } from '../hooks/useCommunity'
import type { ProfileInput } from '../types'
import Modal from './Modal'
import './profile-setup.css'

export default function ProfileSetup({ community }: { community: Community }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  const maxDate = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (error) {
      setError((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title="ROKAI 회원 정보 입력" onClose={() => {}} dismissible={false}>
      <form
        className="profile-setup"
        onSubmit={(event) => {
          event.preventDefault()
          const data = new FormData(event.currentTarget)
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
          <input
            id="profile-nickname"
            name="nickname"
            required
            minLength={2}
            maxLength={30}
            autoComplete="nickname"
            placeholder="다른 회원에게 보여질 이름"
            aria-describedby="nickname-help"
          />
          <small id="nickname-help">
            2~30자 · 중복 불가 · 설정 후 14일마다 변경할 수 있습니다.
            <br />
            저장 시 닉네임 중복 여부를 확인합니다. 이미 사용 중이면 다른 닉네임을 입력해 주세요.
          </small>
          <label htmlFor="profile-real-name">이름(실명)</label>
          <input
            id="profile-real-name"
            name="realName"
            required
            maxLength={80}
            autoComplete="name"
          />
          <label htmlFor="profile-birth-date">생년월일</label>
          <input
            id="profile-birth-date"
            name="birthDate"
            type="date"
            required
            min="1900-01-01"
            max={maxDate}
            autoComplete="bday"
          />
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
        <button className="primary-button" type="submit" disabled={busy}>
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
