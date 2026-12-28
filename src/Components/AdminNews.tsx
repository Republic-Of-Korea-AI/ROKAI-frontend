import LoadingSpinner from './LoadingSpinner'
import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Check, RefreshCw, Search } from 'lucide-react'
import { api, ApiError } from '../lib/api'
import { newsDateTime, seoulDate } from '../lib/news'
import type { NewsAdminState, NewsCandidate, PublishedNews } from '../types'
import './admin-news.css'
import NewsImage from './NewsImage'
import './main-feature.css'

export default function AdminNews({ onHome }: { onHome: () => void }) {
  const [state, setState] = useState<NewsAdminState | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<'search' | 'publish' | 'images' | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [denied, setDenied] = useState(false)
  const accept = useCallback((value: NewsAdminState) => {
    setState(value)
    const ids = new Set(value.search?.candidates.map((article) => article.id))
    setSelected(value.published.articles.map((article) => article.id).filter((id) => ids.has(id)))
  }, [])
  const handleError = useCallback((error: unknown) => {
    setError(error instanceof Error ? error.message : '뉴스를 불러오지 못했습니다.')
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      setState(null)
      setSelected([])
      setDenied(true)
    }
  }, [])
  const refresh = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      accept(await api<NewsAdminState>('/admin/news'))
    } catch (error) {
      handleError(error)
    } finally {
      setLoading(false)
    }
  }, [accept, handleError])
  useEffect(() => {
    void refresh()
  }, [refresh])
  async function search() {
    setBusy('search')
    setError('')
    setMessage('')
    try {
      const result = await api<NewsAdminState>('/admin/news/search', { method: 'POST' })
      accept(result)
      setMessage(`오늘의 AI 뉴스 ${result.search?.candidates.length ?? 0}개를 찾았습니다.`)
    } catch (error) {
      handleError(error)
    } finally {
      setBusy(null)
    }
  }
  async function refreshImages() {
    setBusy('images')
    setError('')
    setMessage('')
    try {
      const result = await api<NewsAdminState>('/admin/news/images/refresh', { method: 'POST' })
      setState(result)
      const ids = new Set(result.search?.candidates.map((article) => article.id))
      setSelected((current) => current.filter((id) => ids.has(id)))
      setMessage('기사 사진 확인을 마쳤습니다.')
    } catch (error) {
      handleError(error)
    } finally {
      setBusy(null)
    }
  }
  async function publish() {
    if (!state || selected.length !== 4) return
    setBusy('publish')
    setError('')
    setMessage('')
    try {
      const published = await api<PublishedNews>('/admin/news/publish', {
        method: 'POST',
        body: { candidateIds: selected, revision: state.published.revision },
      })
      setState((current) => current && { ...current, published })
      setMessage('선택한 4개 뉴스를 메인 화면에 적용했습니다.')
    } catch (error) {
      handleError(error)
    } finally {
      setBusy(null)
    }
  }
  function toggle(id: string) {
    setMessage('')
    setSelected((ids) =>
      ids.includes(id) ? ids.filter((value) => value !== id) : ids.length < 4 ? [...ids, id] : ids,
    )
  }
  const candidates = state?.search?.candidates ?? []
  const today = seoulDate()
  const current = state?.search?.searchDate === today
  return (
    <section className="admin-news panel" aria-label="AI 뉴스 관리">
      {busy && (
        <LoadingSpinner
          label={
            busy === 'search'
              ? '뉴스를 검색하는 중…'
              : busy === 'images'
                ? '기사 사진을 확인하는 중…'
                : '선택한 뉴스를 적용하는 중…'
          }
        />
      )}
      <button className="back-link" onClick={onHome}>
        <ArrowLeft size={14} />
        홈으로
      </button>
      <div className="news-admin-heading">
        <div>
          <span className="eyebrow">ROKAI ADMIN</span>
          <h1>오늘의 AI 뉴스 관리</h1>
          <p>매일 오전 6시(한국 시간)에 후보 최대 15개 중 사진 있는 상위 4개가 자동 게시됩니다.</p>
          <p>사진 있는 기사가 부족하면 나머지 상위 기사로 채웁니다.</p>
          <p>이후에는 원하는 기사 4개를 직접 골라 언제든 변경할 수 있습니다.</p>
        </div>
        {!denied && (
          <button
            className="primary-button"
            disabled={loading || !!busy || !state?.searchConfigured || state.searchInProgress}
            onClick={() => void search()}
          >
            <Search size={16} />
            {busy === 'search' ? '오늘의 뉴스 검색 중…' : '오늘의 AI 뉴스 검색'}
          </button>
        )}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="news-success" role="status">
          <Check size={16} />
          {message}
        </p>
      )}
      {loading && (
        <p role="status" className="news-status">
          뉴스 관리 정보를 불러오는 중…
        </p>
      )}
      {!denied && !loading && (
        <button
          className="news-refresh"
          disabled={loading || !!busy}
          onClick={() => void refresh()}
        >
          <RefreshCw size={14} />
          목록 새로고침
        </button>
      )}
      {state && !denied && (
        <>
          <button
            className="news-refresh"
            disabled={!!busy || state.searchInProgress || !state.search}
            onClick={() => void refreshImages()}
          >
            <RefreshCw size={14} />
            {busy === 'images' ? '사진 확인 중…' : '사진 다시 확인'}
          </button>
          {!state.searchConfigured && (
            <p className="news-status">
              뉴스 검색 서비스를 사용할 수 없습니다. 잠시 후 다시 불러와 주세요.
            </p>
          )}
          {state.searchInProgress && (
            <p className="news-status" role="status">
              다른 관리자가 뉴스를 검색하고 있습니다. 잠시 후 목록을 새로고침해 주세요.
            </p>
          )}
          {busy === 'search' && (
            <p className="news-status" role="status">
              오늘 날짜의 AI 기사와 대표 사진을 확인하고 있습니다.
            </p>
          )}
          <div className="news-search-info">
            <span>검색 기준: {today} · 한국 시간 · 최대 15개</span>
            <span>검색 방식: {state.model} · API 키 불필요</span>
            {state.search && <span>최근 검색: {newsDateTime(state.search.searchedAt)}</span>}
          </div>
          <p className="news-review-note">
            RSS에 표시된 게시 시각을 기준으로 오늘의 AI 기사를 최신순으로 정리합니다. 기사 링크는
            Google 뉴스를 거쳐 원문으로 연결될 수 있습니다. 적용 전 원문을 확인해 주세요.
          </p>
          {state.search && !current && (
            <p className="news-status">
              이전 날짜의 검색 결과입니다. 오늘의 뉴스를 다시 검색해 주세요.
            </p>
          )}
          <div className="news-selection-bar">
            <div>
              <strong>선택 {selected.length} / 4</strong>
              <p>처음 선택한 기사가 크게 표시되고, 나머지는 선택한 순서대로 표시됩니다.</p>
            </div>
            <button
              className="primary-button"
              disabled={selected.length !== 4 || !current || !!busy || loading}
              onClick={() => void publish()}
            >
              {busy === 'publish' ? '적용 중…' : '선택한 4개 메인에 적용'}
            </button>
          </div>
          {selected.length > 0 && (
            <ol className="news-selected" aria-label="메인 표시 순서">
              {selected.map((id) => (
                <li key={id}>{candidates.find((article) => article.id === id)?.title}</li>
              ))}
            </ol>
          )}
          <div className="news-candidates">
            {candidates.map((article) => {
              const index = selected.indexOf(article.id)
              return (
                <article
                  className={`news-candidate${index >= 0 ? ' is-selected' : ''}`}
                  key={article.id}
                >
                  <label className="news-candidate-select">
                    <input
                      type="checkbox"
                      aria-label={`${article.title} 선택`}
                      checked={index >= 0}
                      disabled={
                        !current || !!busy || loading || (index < 0 && selected.length === 4)
                      }
                      onChange={() => toggle(article.id)}
                    />
                    <span>{index >= 0 ? `${index + 1}번째 표시` : `후보 ${article.rank}`}</span>
                  </label>
                  <div className="news-candidate-body">
                    <CandidateImage
                      key={`${article.id}:${article.imageCheckedAt || article.imageUrl || ''}`}
                      article={article}
                      checking={busy === 'images' && article.imageStatus !== 'AVAILABLE'}
                    />
                    <span className="news-publisher">{article.publisher}</span>
                    <h2>
                      <a href={article.url} target="_blank" rel="noopener noreferrer">
                        {article.title} <ArrowUpRight size={15} />
                      </a>
                    </h2>
                    {article.summary && <p>{article.summary}</p>}
                    <a
                      className="news-source-url"
                      href={article.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {article.url}
                    </a>
                    <div className="news-candidate-dates">
                      <span>게시: {newsDateTime(article.publishedAt)}</span>
                      {article.updatedAt && <span>수정: {newsDateTime(article.updatedAt)}</span>}
                    </div>
                    <p className="news-date-evidence">출처 날짜 표기: {article.dateEvidence}</p>
                  </div>
                </article>
              )
            })}
          </div>
          {candidates.length === 0 && (
            <p className="news-status">
              {state.search
                ? '오늘 날짜와 출처를 확인한 기사가 없습니다. 잠시 후 다시 검색해 주세요.'
                : '오늘의 AI 뉴스 검색 버튼을 눌러 기사를 찾아보세요.'}
            </p>
          )}
          <div className="news-current-publication">
            <span>
              메인 반영:{' '}
              {state.published.updatedAt
                ? newsDateTime(state.published.updatedAt)
                : '아직 적용한 뉴스 없음'}
            </span>
            <button className="secondary-button" onClick={onHome}>
              메인 화면 보기
            </button>
          </div>
        </>
      )}
    </section>
  )
}

function CandidateImage({ article, checking }: { article: NewsCandidate; checking: boolean }) {
  const [failed, setFailed] = useState(false)
  const available = article.imageStatus === 'AVAILABLE' && !!article.imageUrl
  const status = checking
    ? '사진 확인 중…'
    : failed
      ? '사진 표시 실패 · 회색 배경'
      : available
        ? '사진 가져오기 가능'
        : article.imageStatus === 'UNAVAILABLE'
          ? '사진 가져오기 불가 · 회색 배경'
          : '사진 미확인 · 회색 배경'
  return (
    <div className="news-image-review">
      <NewsImage url={available ? article.imageUrl : null} onError={() => setFailed(true)} />
      <div>
        <strong className={available && !failed ? 'image-available' : ''}>{status}</strong>
        {!available && !checking && (
          <p>{article.imageReason || '사진 다시 확인으로 수집 여부를 확인해 주세요.'}</p>
        )}
      </div>
    </div>
  )
}
