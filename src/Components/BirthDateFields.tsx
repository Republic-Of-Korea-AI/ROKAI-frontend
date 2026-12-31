import { useState } from 'react'

export default function BirthDateFields({
  id,
  defaultValue = '',
  disabled = false,
}: {
  id: string
  defaultValue?: string
  disabled?: boolean
}) {
  const parts = defaultValue.split('-')
  const [year, setYear] = useState(parts[0] || '')
  const [month, setMonth] = useState(parts[1] ? String(Number(parts[1])) : '')
  const [day, setDay] = useState(parts[2] ? String(Number(parts[2])) : '')
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  const maxYear = yesterday.getFullYear()
  const validYear = /^\d{4}$/.test(year) && Number(year) >= 1900 && Number(year) <= maxYear
  const monthLimit = Number(year) === maxYear ? yesterday.getMonth() + 1 : 12

  function daysInMonth(y: string, m: string) {
    if (!/^\d{4}$/.test(y) || Number(y) < 1900 || Number(y) > maxYear || !m) return 0
    const days = new Date(Number(y), Number(m), 0).getDate()
    return Number(y) === maxYear && Number(m) === yesterday.getMonth() + 1
      ? Math.min(days, yesterday.getDate())
      : days
  }
  function change(y: string, m: string, d: string) {
    const maxMonth = Number(y) === maxYear ? yesterday.getMonth() + 1 : 12
    const nextMonth = Number(m) <= maxMonth ? m : ''
    setYear(y)
    setMonth(nextMonth)
    // Do not silently change a selected birthday (e.g. February 29 → February 28).
    setDay(Number(d) <= daysInMonth(y, nextMonth) ? d : '')
  }
  const dayLimit = daysInMonth(year, month)
  const value =
    validYear && month && day && Number(day) <= dayLimit
      ? `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
      : ''

  return (
    <fieldset className="birth-date-fields" aria-describedby={`${id}-help`} disabled={disabled}>
      <legend>생년월일</legend>
      <div className="birth-date-row">
        <div>
          <label htmlFor={`${id}-year`}>연도</label>
          <input
            id={`${id}-year`}
            type="number"
            inputMode="numeric"
            autoComplete="bday-year"
            min={1900}
            max={maxYear}
            step={1}
            required
            placeholder="예: 2000"
            value={year}
            onChange={(e) => change(e.target.value, month, day)}
          />
        </div>
        <div>
          <label htmlFor={`${id}-month`}>월</label>
          <select
            id={`${id}-month`}
            autoComplete="bday-month"
            required
            value={month}
            onChange={(e) => change(year, e.target.value, day)}
          >
            <option value="" disabled>
              월 선택
            </option>
            {Array.from({ length: monthLimit }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}월
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`${id}-day`}>일</label>
          <select
            id={`${id}-day`}
            autoComplete="bday-day"
            required
            disabled={!validYear || !month}
            value={day}
            onChange={(e) => setDay(e.target.value)}
          >
            <option value="" disabled>
              일 선택
            </option>
            {Array.from({ length: dayLimit }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}일
              </option>
            ))}
          </select>
        </div>
      </div>
      <input type="hidden" name="birthDate" value={value} />
      <small id={`${id}-help`}>출생 연도는 숫자 4자리로 입력해 주세요.</small>
    </fieldset>
  )
}
