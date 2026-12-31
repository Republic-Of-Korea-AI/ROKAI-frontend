import { useState } from 'react'
import BirthDateFields from './BirthDateFields'

export default function OptionalPersonalFields({
  id,
  realName,
  birthDate,
}: {
  id: string
  realName?: string | null
  birthDate?: string | null
}) {
  const [namePrivate, setNamePrivate] = useState(realName !== undefined && !realName)
  const [birthdayPrivate, setBirthdayPrivate] = useState(birthDate !== undefined && !birthDate)

  return (
    <>
      <label htmlFor={`${id}-real-name`}>이름(실명)</label>
      <label className="personal-privacy-choice">
        <input
          type="checkbox"
          name="realNamePrivate"
          checked={namePrivate}
          onChange={(e) => setNamePrivate(e.target.checked)}
        />
        실명 비공개(입력하지 않음)
      </label>
      <input
        id={`${id}-real-name`}
        name="realName"
        defaultValue={realName || ''}
        disabled={namePrivate}
        required={!namePrivate}
        maxLength={80}
        autoComplete="name"
      />
      <BirthDateFields
        id={`${id}-birth-date`}
        defaultValue={birthDate || ''}
        disabled={birthdayPrivate}
      />
      <label className="personal-privacy-choice">
        <input
          type="checkbox"
          name="birthDatePrivate"
          checked={birthdayPrivate}
          onChange={(e) => setBirthdayPrivate(e.target.checked)}
        />
        생년월일 비공개(입력하지 않음)
      </label>
    </>
  )
}
