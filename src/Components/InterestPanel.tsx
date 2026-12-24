import { useId, useState } from 'react'
import { defaultInterests, type Interests } from '../hooks/useInterests'
import AppLink from './AppLink'
import './interests.css'

export default function InterestPanel({
  interests,
  onOpen,
  expanded = false,
}: {
  interests: Interests
  onOpen: () => void
  expanded?: boolean
}) {
  const inputId = useId()
  const [input, setInput] = useState('')
  const [inputError, setInputError] = useState('')
  const choices = [
    ...defaultInterests,
    ...interests.draft.filter((item) => !defaultInterests.includes(item)),
  ]
  return (
    <section
      className={`interest-panel ${expanded ? 'interest-editor' : 'keyword-card panel'}`}
      aria-label="관심분야 설정"
    >
      <h2>{expanded ? '내 관심분야' : '요즘 관심 있는 키워드'}</h2>
      {!expanded && (
        <p>
          <AppLink href="/interests" onNavigate={onOpen}>
            개인 관심분야 게시판
          </AppLink>
        </p>
      )}
      <fieldset disabled={!interests.ready || interests.busy}>
        <legend className="sr-only">관심분야 선택</legend>
        <div className="interest-chips">
          {choices.map((topic) => (
            <button
              key={topic}
              type="button"
              aria-pressed={interests.draft.includes(topic)}
              onClick={() => {
                interests.toggle(topic)
                setInputError('')
              }}
            >
              #{topic}
            </button>
          ))}
        </div>
        <form
          className="interest-add"
          aria-label="관심분야 추가"
          onSubmit={(event) => {
            event.preventDefault()
            const error = interests.add(input)
            setInputError(error)
            if (!error) setInput('')
          }}
        >
          <label className="sr-only" htmlFor={inputId}>
            직접 입력할 관심분야
          </label>
          <input
            id={inputId}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            maxLength={30}
            placeholder="관심분야 직접 입력"
          />
          <button type="submit">추가</button>
        </form>
        <div className="interest-selection">
          <span>{interests.draft.length}/20개 선택</span>
          <button
            type="button"
            onClick={() => {
              interests.clear()
              setInputError('')
            }}
          >
            선택 해제
          </button>
        </div>
        <button
          className="primary-button interest-apply"
          type="button"
          onClick={async () => {
            if (await interests.apply()) onOpen()
          }}
        >
          {interests.busy ? '적용 중…' : '관심분야 적용'}
        </button>
      </fieldset>
      {!interests.ready && !interests.error && <p role="status">관심분야를 불러오는 중…</p>}
      {(inputError || interests.error) && (
        <p className="form-error" role="alert">
          {inputError || interests.error}
        </p>
      )}
      {!interests.ready && interests.error && (
        <button className="text-button" onClick={interests.retry}>
          관심분야 다시 불러오기
        </button>
      )}
      {interests.notice && (
        <p className="interest-notice" role="status">
          {interests.notice}
        </p>
      )}
      <p className="interest-storage">
        {interests.isMember
          ? '선택한 관심분야는 내 계정에 저장됩니다.'
          : '비회원의 관심분야는 이 브라우저에 저장됩니다.'}
      </p>
    </section>
  )
}
