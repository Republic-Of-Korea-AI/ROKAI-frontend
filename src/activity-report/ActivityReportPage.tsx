import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BarChart3, Download, RefreshCw, Trash2 } from 'lucide-react'
import { ClipLoader } from 'react-spinners'
import type { User } from '../types'
import { api, ApiError } from '../lib/api'
import type { History, Report, Snapshot } from './model'
import { dateLabel, periodLabel } from './model'
import { renderReport } from './render'
import './report.css'

export default function ActivityReportPage({
  user,
  sessionReady,
  onLogin,
}: {
  user: User | null
  sessionReady: boolean
  onLogin: () => void
}) {
  const days = 90
  const [history, setHistory] = useState<History | null>(null)
  const [source, setSource] = useState<Snapshot | null>(null)
  const [report, setReport] = useState<Report | null>(null)
  const [loading, setLoading] = useState(true)
  const [sourceLoading, setSourceLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [sourceError, setSourceError] = useState('')
  const [selection, setSelection] = useState<string | null>(null)
  const request = useRef<{ id: string; days: number } | null>(null)
  const lock = useRef(false)
  const alive = useRef(true)
  const selectionVersion = useRef(0)
  const resultElement = useRef<HTMLDivElement>(null)
  function revealResult() {
    if (window.matchMedia('(max-width: 740px)').matches) {
      requestAnimationFrame(() => {
        if (alive.current)
          resultElement.current?.scrollIntoView({
            block: 'start',
            behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
              ? 'auto'
              : 'smooth',
          })
      })
    }
  }
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const refreshHistory = useCallback(async () => {
    const next = await api<History>('/activity-reports')
    if (alive.current) setHistory(next)
    return next
  }, [])
  useEffect(() => {
    if (!sessionReady || !user) return
    let active = true
    setLoading(true)
    setError('')
    refreshHistory()
      .then((next) => {
        if (active) setSelection((current) => current || next.reports[0]?.id || null)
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
  }, [user?.id, sessionReady, refreshHistory, retry])
  useEffect(() => {
    if (!sessionReady || !user) return
    let active = true
    setSourceLoading(true)
    setSourceError('')
    setSource(null)
    void api<Snapshot>(`/activity-reports/source?days=${days}`)
      .then((next) => {
        if (active) setSource(next)
      })
      .catch((e: Error) => {
        if (active) setSourceError(e.message)
      })
      .finally(() => {
        if (active) setSourceLoading(false)
      })
    return () => {
      active = false
    }
  }, [user?.id, sessionReady, days, retry])
  useEffect(() => {
    if (!selection || !user) {
      setReport(null)
      return
    }
    let active = true,
      timer: ReturnType<typeof setTimeout> | undefined
    const version = ++selectionVersion.current
    setReport((current) => (current?.id === selection ? current : null))
    const load = async () => {
      try {
        const next = await api<Report>(`/activity-reports/${selection}`)
        if (!active || version !== selectionVersion.current) return
        setReport(next)
        if (next.status === 'RUNNING') timer = setTimeout(() => void load(), 2000)
        else void refreshHistory().catch(() => {})
      } catch (e) {
        if (active) setError((e as Error).message)
      }
    }
    void load()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [selection, user?.id, retry, refreshHistory])
  useEffect(() => {
    if (!history?.reports.some((item) => item.status === 'RUNNING' && item.id !== selection)) return
    const timer = setTimeout(() => {
      void refreshHistory().catch(() => {})
    }, 2500)
    return () => clearTimeout(timer)
  }, [history, selection, refreshHistory])
  useEffect(() => {
    const eligibility = history?.eligibility
    if (!eligibility || eligibility.canGenerate || !eligibility.availableAt) return
    const remaining = Date.parse(eligibility.availableAt) - Date.now()
    if (!Number.isFinite(remaining)) return
    // Time is only a refresh hint. The server decides whether the allowance has reset.
    const timer = setTimeout(
      () => {
        void refreshHistory().catch(() => {})
      },
      Math.max(30000, Math.min(remaining + 1000, 2147483647)),
    )
    return () => clearTimeout(timer)
  }, [history?.eligibility, refreshHistory])
  const html = useMemo(
    () => (report?.status === 'READY' && report.analysis ? renderReport(report) : ''),
    [report],
  )
  const pending =
    history?.reports.some((item) => item.status === 'RUNNING') || report?.status === 'RUNNING'
  const generationDisabled =
    busy ||
    loading ||
    sourceLoading ||
    !source?.sources.length ||
    !history?.configured ||
    (!request.current && (!!pending || history?.eligibility?.canGenerate !== true))
  async function generate() {
    if (
      lock.current ||
      !user ||
      !source?.sources.length ||
      !history?.configured ||
      (!request.current && (!!pending || !history.eligibility?.canGenerate))
    )
      return
    lock.current = true
    setBusy(true)
    setError('')
    request.current ||= { id: crypto.randomUUID(), days }
    try {
      const created = await api<Report>('/activity-reports', {
        method: 'POST',
        body: { requestId: request.current.id, days: request.current.days, consent: true },
      })
      if (!alive.current) return
      request.current = null
      setReport(created)
      setSelection(created.id)
      revealResult()
      await refreshHistory()
    } catch (e) {
      if (alive.current) {
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) request.current = null
        setError((e as Error).message)
        void refreshHistory().catch(() => {})
      }
    } finally {
      lock.current = false
      if (alive.current) setBusy(false)
    }
  }
  async function download() {
    if (!report || exporting) return
    setExporting(true)
    setError('')
    try {
      const verified = await api<Report>(`/activity-reports/${report.id}`)
      if (!alive.current) return
      const file = new Blob([renderReport(verified)], { type: 'text/html;charset=utf-8' })
      const url = URL.createObjectURL(file),
        a = document.createElement('a')
      a.href = url
      a.download = `rokai-activity-report-${verified.createdAt.slice(0, 10)}.html`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      if (alive.current) setError((e as Error).message)
    } finally {
      if (alive.current) setExporting(false)
    }
  }
  async function remove() {
    if (!report || lock.current || report.status === 'RUNNING') return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await api(`/activity-reports/${report.id}`, { method: 'DELETE' })
      if (!alive.current) return
      setReport(null)
      setSelection(null)
      const next = await refreshHistory()
      if (alive.current) setSelection(next.reports[0]?.id || null)
    } catch (e) {
      if (alive.current) setError((e as Error).message)
    } finally {
      lock.current = false
      if (alive.current) setBusy(false)
    }
  }
  if (!sessionReady)
    return (
      <section className="panel report-gate" role="status">
        <ClipLoader size={26} color="#3565f2" /> 로그인 확인 중…
      </section>
    )
  if (!user)
    return (
      <section className="panel report-gate">
        <BarChart3 size={36} />
        <h1>분석보고서 뽑기</h1>
        <p>내 글과 댓글로 관심 분야, 학습 방식, 소통 경향을 돌아보세요.</p>
        <button className="primary-button" onClick={onLogin}>
          로그인하고 시작하기
        </button>
      </section>
    )
  return (
    <section className="activity-report" aria-label="내 활동 분석보고서">
      <header className="report-heading">
        <div>
          <span className="eyebrow">ROKAI ACTIVITY REPORT</span>
          <h1>분석보고서 뽑기</h1>
          <p>내 커뮤니티 활동을 데이터와 AI 분석으로 돌아보세요.</p>
        </div>
      </header>
      {error && (
        <div className="form-error" role="alert">
          {error}{' '}
          <button
            className="text-button"
            onClick={() => {
              setError('')
              setRetry((n) => n + 1)
            }}
          >
            다시 불러오기
          </button>
        </div>
      )}
      <div className="report-layout">
        <aside className="report-settings panel">
          <ul className="report-requirements" aria-label="분석보고서 생성 조건">
            <li>가입 후 7일(168시간) 이상</li>
            <li>누적 공개 게시글 3개 이상 · 댓글 5개 이상</li>
            <li>한국 시간 기준 하루 1회 생성 성공</li>
          </ul>
          <p className="report-note">
            생성에 실패하면 다시 시도할 수 있습니다. 성공한 보고서를 삭제해도 당일 횟수는 복구되지
            않습니다.
          </p>
          {history?.eligibility?.availableAt && !history.eligibility.canGenerate && (
            <p className="report-note" role="status">
              생성 가능: {dateLabel(history.eligibility.availableAt)} (한국 시간)
            </p>
          )}
          {sourceError && (
            <p className="form-error" role="alert">
              {sourceError}{' '}
              <button className="text-button" onClick={() => setRetry((n) => n + 1)}>
                다시 불러오기
              </button>
            </p>
          )}
          {!sourceLoading && source && !source.sources.length && (
            <p className="report-note" role="status">
              최근 90일 내 분석할 공개 글이나 댓글이 없습니다.
            </p>
          )}
          {history && !history.configured && (
            <p className="form-error" role="status">
              AI 분석 설정을 준비 중입니다.
            </p>
          )}
          <button
            className="primary-button"
            disabled={generationDisabled}
            aria-busy={busy || loading || sourceLoading}
            onClick={() => void generate()}
          >
            {busy ? (
              <>
                <ClipLoader size={16} color="white" /> 요청 중…
              </>
            ) : request.current ? (
              '생성 요청 다시 확인'
            ) : (
              '분석보고서 생성하기'
            )}
          </button>
          {request.current && !busy && (
            <p className="report-note">
              서버 접수 여부를 확인하려면 같은 요청으로 다시 시도하세요.
            </p>
          )}
          {!!history?.reports.length && (
            <details className="report-saved">
              <summary>이전 보고서 {history.reports.length}개</summary>
              {loading ? (
                <p role="status">보고서 목록 확인 중…</p>
              ) : (
                <ul className="report-history">
                  {history.reports.map((item) => (
                    <li key={item.id}>
                      <button
                        aria-pressed={selection === item.id}
                        onClick={() => {
                          setError('')
                          setSelection(item.id)
                          revealResult()
                        }}
                      >
                        <strong>{periodLabel(item.days)}</strong>
                        <span>{dateLabel(item.createdAt)}</span>
                        <small>
                          {item.status === 'RUNNING'
                            ? '분석 중'
                            : item.status === 'READY'
                              ? '완료'
                              : '생성 실패'}
                        </small>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button className="text-button" onClick={() => setRetry((n) => n + 1)}>
                <RefreshCw size={14} /> 목록 새로고침
              </button>
            </details>
          )}
        </aside>
        {(report || selection || busy) && (
          <div className="report-result panel" ref={resultElement}>
            <div className="report-result-heading">
              <h2>분석 결과</h2>
              {report?.status === 'READY' && (
                <button
                  className="primary-button"
                  disabled={exporting}
                  onClick={() => void download()}
                >
                  <Download size={16} />
                  {exporting ? '파일 준비 중…' : 'HTML 다운로드'}
                </button>
              )}
              {report && report.status !== 'RUNNING' && (
                <button className="text-button" disabled={busy} onClick={() => void remove()}>
                  <Trash2 size={16} /> 보고서 삭제
                </button>
              )}
            </div>
            {busy && !report && (
              <div className="report-wait" role="status">
                <ClipLoader size={34} color="#3565f2" />
                <p>분석 요청을 접수하고 있습니다.</p>
              </div>
            )}
            {report?.status === 'RUNNING' ? (
              <div className="report-wait" role="status">
                <ClipLoader size={34} color="#3565f2" />
                <h3>내 활동을 분석하고 있어요</h3>
                <p>
                  완성되면 자동으로 표시됩니다. 나중에 ‘내 보고서’에서 다시 확인할 수도 있습니다.
                </p>
              </div>
            ) : report?.status === 'FAILED' ? (
              <div className="report-wait">
                <h3>보고서를 완성하지 못했습니다</h3>
                <p role="alert">{report.error || '보고서를 생성하지 못했습니다.'}</p>
                <p>
                  {history?.eligibility?.canGenerate && !pending
                    ? '실패한 요청은 생성 횟수에 포함되지 않습니다. 다시 시도해 주세요.'
                    : '가입·활동 조건과 현재 생성 상태를 확인한 뒤 다시 시도해 주세요.'}
                </p>
                <button
                  className="primary-button"
                  disabled={generationDisabled}
                  onClick={() => void generate()}
                >
                  <RefreshCw size={16} />
                  {busy ? '요청 중…' : request.current ? '생성 요청 다시 확인' : '다시 생성하기'}
                </button>
              </div>
            ) : html ? (
              <iframe
                className="report-preview"
                title="내 활동 분석보고서 미리보기"
                sandbox=""
                referrerPolicy="no-referrer"
                srcDoc={html}
              />
            ) : (
              !busy && (
                <div className="report-wait">
                  <BarChart3 size={42} />
                  <h3>{selection ? '보고서를 불러오는 중…' : '내 활동에서 발견하는 나의 경향'}</h3>
                  <p>
                    요약, 관심 분야, 학습·소통 방식, 강점과 다음 활동 제안을 HTML 보고서로
                    확인하세요.
                  </p>
                </div>
              )
            )}
          </div>
        )}
      </div>
    </section>
  )
}
