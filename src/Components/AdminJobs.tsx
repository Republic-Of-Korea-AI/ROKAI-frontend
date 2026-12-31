import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowUpRight, RefreshCw, Plus } from 'lucide-react'
import { api, ApiError } from '../lib/api'
import './admin-news.css'
import './admin-competitions.css'

const statusLabels = {
  REG_SCHEDULED: '접수 예정',
  REG_OPEN: '채용 중',
  REG_CLOSED: '채용 마감',
  UNKNOWN: '일정 미확인',
} as const
type JobStatus = keyof typeof statusLabels
type SourceReport = {
  status?: string
  enabled?: boolean
  configured?: boolean
  requests?: { httpStatus?: number; outcome: string }[]
  finishedAt?: string
  fetched?: number
  parsed?: number
  grouped?: number
  merged?: number
  hiddenNonIt?: number
  created?: number
  updated?: number
  itemErrors?: number
  reasons?: Record<string, number>
  errors?: string[]
}
const reasonLabels: Record<string, string> = {
  notConfigured: '인증키 또는 수집처 설정 없음 · 건너뜀',
  pageLimit: '조회 페이지 한도',
  notCompetition: '채용 공고·대상 분야 아님',
  notRelevant: '대상 분야 아님',
  notRecruitment: '교육·행사 등 채용 공고 아님',
  nonItRole: '의료·청소·영업 등 비IT 직무',
  itRoleNotVerified: 'IT 직무 확인 불가',
  closed: '채용 마감',
  closedOrIrrelevant: '마감·분야 제외',
  unverifiedRegistration: '접수 기간 미확인',
  outsideWindow: '수집 기간 밖',
  duplicateInFeed: '동일 출처 중복',
  duplicateAcrossSources: '다른 출처와 중복',
  duplicateListing: '목록 중복',
  duplicateNotice: '동일 채용 공고',
  protectedGroupPost: '댓글·좋아요·관리자 수정이 있는 기존 글 보존',
  detailLimit: '세부 모집 정보 확인 한도 · 다음 실행에서 재시도',
  detailUnavailable: '세부 모집 정보 확인 보류',
  unchanged: '변경 없음',
  manualOrSuppressed: '수동 수정·게시 제외',
  manualOrConcurrentChange: '수동·동시 변경 보존',
  aiQuota: 'AI 호출 한도',
  invalidItem: '항목 형식 오류',
  invalidDetail: '상세 정보 검증 실패',
  detailBudget: '상세 요청 한도',
  disabledDuringRun: '실행 중 비활성화',
  cancelled: '취소',
}
function runReports(value?: string | Record<string, SourceReport>): Record<string, SourceReport> {
  if (typeof value !== 'string') return value ?? {}
  try {
    return JSON.parse(value) as Record<string, SourceReport>
  } catch {
    return {}
  }
}
function SourceDiagnostics({ report }: { report?: SourceReport }) {
  if (!report?.finishedAt) return <small>수집 실행 기록 없음</small>
  return (
    <div className="competition-source-diagnostics">
      <p>
        {report.status} · 활성화: {report.enabled === false ? '꺼짐' : '켜짐'} · 출처 설정:{' '}
        {report.configured === false ? '미완료' : '완료'}
      </p>
      {report.requests?.map((request, index) => (
        <small key={index}>
          요청 {index + 1}: {request.httpStatus ? `HTTP ${request.httpStatus}` : '연결 실패'} ·{' '}
          {request.outcome}
        </small>
      ))}
      <small>최근 시도: {date(report.finishedAt)}</small>
      <p>
        수집 {report.fetched ?? 0} · 후보 {report.parsed ?? 0} · 묶음{' '}
        {report.grouped ?? report.parsed ?? 0} · 신규 {report.created ?? 0} · 수정{' '}
        {report.updated ?? 0} · 기존 글 통합 {report.merged ?? 0} · 비IT 기존 글 숨김{' '}
        {report.hiddenNonIt ?? 0} · 처리 실패{' '}
        {report.itemErrors ?? 0}
      </p>
      {Object.entries(report.reasons ?? {})
        .filter(([, count]) => count > 0)
        .map(([reason, count]) => (
          <small key={reason}>
            {reasonLabels[reason] ?? reason}: {count}건
          </small>
        ))}
      {report.errors?.map((error) => (
        <p className="form-error" key={error}>
          {error}
        </p>
      ))}
    </div>
  )
}

type Item = {
  id: string
  provider: string
  officialUrl: string
  name: string
  title: string
  content: string
  recruitment: JobStatus
  deadline: string | null
  statusOverride: 'AUTO' | Exclude<JobStatus, 'UNKNOWN'>
  postId: string | null
  suppressed: boolean
  autoExcluded: boolean
  revision: number
  updatedAt: string
  lastError: string | null
}
type State = {
  enabled: boolean
  systemEnabled: boolean
  revision: number
  running: boolean
  lastStarted: string | null
  lastFinished: string | null
  botReady: boolean
  groqReady: boolean
  schedule: string
  timezone: string
  sources: {
    id: string
    name: string
    enabled: boolean
    available: boolean
    policyUrl: string
    limitation: string
    lastSuccess: string | null
    lastError: string | null
    report?: SourceReport
  }[]
  runs: {
    id: string
    trigger_kind: string
    started_at: string
    finished_at: string | null
    status: string
    processed: number
    error: string | null
    source_reports?: string | Record<string, SourceReport>
  }[]
}
type Page = { items: Item[]; total: number }
const date = (value: string | null) =>
  value ? new Date(value).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '기록 없음'
const recruitment = (item: Item) => {
  const status = item.statusOverride === 'AUTO' ? item.recruitment : item.statusOverride
  return statusLabels[status] || ''
}

export default function AdminJobs({
  onBack,
  onPost,
}: {
  onBack: () => void
  onPost: (id: string) => void
}) {
  const [state, setState] = useState<State | null>(null)
  const [page, setPage] = useState<Page>({ items: [], total: 0 })
  const [offset, setOffset] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState<Item | null>(null)
  const [creating, setCreating] = useState(false)
  const [denied, setDenied] = useState(false)
  const alive = useRef(true)
  const pending = useRef(false)
  const request = useRef(0)
  const handleError = useCallback((err: unknown) => {
    if (!alive.current) return
    setError(err instanceof Error ? err.message : '채용 공고 정보를 불러오지 못했습니다.')
    if (err instanceof ApiError && [401, 403].includes(err.status)) {
      setDenied(true)
      setState(null)
      setPage({ items: [], total: 0 })
      setEditing(null)
    }
  }, [])
  const refresh = useCallback(async () => {
    const version = ++request.current
    const current = () => alive.current && request.current === version
    try {
      const [s, p] = await Promise.all([
        api<State>('/admin/jobs', { isCurrent: current }),
        api<Page>(`/admin/jobs/items?offset=${offset}`, { isCurrent: current }),
      ])
      if (current()) {
        setState(s)
        setPage(p)
      }
    } catch (err) {
      if (current()) handleError(err)
    }
  }, [offset, handleError])
  useEffect(() => {
    alive.current = true
    void refresh()
    return () => {
      alive.current = false
      request.current++
    }
  }, [refresh])
  useEffect(() => {
    if (!state?.running || denied) return
    const timer = window.setInterval(() => {
      void refresh()
    }, 5000)
    return () => window.clearInterval(timer)
  }, [state?.running, denied, refresh])
  async function mutate(
    path: string,
    method: 'POST' | 'PATCH',
    body?: unknown,
    success = '저장했습니다.',
  ) {
    if (pending.current) return false
    pending.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await api(path, { method, body, isCurrent: () => alive.current })
      if (alive.current) {
        setNotice(success)
        await refresh()
      }
      return true
    } catch (err) {
      handleError(err)
      return false
    } finally {
      pending.current = false
      if (alive.current) setBusy(false)
    }
  }
  return (
    <section className="admin-news admin-competitions panel" aria-label="채용 공고 관리">
      <button className="back-link" onClick={onBack}>
        <ArrowLeft size={14} />
        채용 공고 게시판으로
      </button>
      <div className="news-admin-heading">
        <div>
          <span className="eyebrow">ROKAI ADMIN</span>
          <h1>채용 공고 업데이트 관리</h1>
          <p>
            매일 오전 6시(한국 시간), 허용된 수집처의 채용 공고를 확인합니다. 수동 수정한 글은 자동
            수정에서 보호됩니다.
          </p>
        </div>
        {!denied && (
          <button
            className="primary-button"
            disabled={busy || !state || state.running || !state.botReady}
            onClick={() =>
              void mutate(
                '/admin/jobs/run',
                'POST',
                undefined,
                '업데이트를 시작했습니다. 화면을 닫아도 서버에서 계속 진행합니다.',
              )
            }
          >
            <RefreshCw size={16} />
            {state?.running ? '업데이트 실행 중…' : '지금 채용 공고 업데이트 실행'}
          </button>
        )}
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="news-success" role="status">
          {notice}
        </p>
      )}
      {!state && !error && <p role="status">채용 공고 관리 정보를 불러오는 중…</p>}
      {state && !denied && (
        <>
          {(!state.botReady || !state.groqReady) && (
            <p className="news-status">
              {!state.botReady &&
                '작성 계정의 이메일·닉네임(채용 비서)·가입 완료 상태를 백엔드 설정과 확인해 주세요. '}
              {!state.groqReady && 'AI 키 없이 확인된 핵심 정보와 공식 링크로 게시합니다.'}
            </p>
          )}
          <div className="competition-toolbar">
            <label>
              <input
                type="checkbox"
                checked={state.enabled}
                disabled={busy}
                onChange={(e) =>
                  void mutate('/admin/jobs/settings', 'PATCH', {
                    enabled: e.target.checked,
                    revision: state.revision,
                  })
                }
              />{' '}
              자동 업데이트
            </label>
            <button
              className="secondary-button"
              disabled={busy}
              onClick={() => {
                setError('')
                void refresh()
              }}
            >
              <RefreshCw size={14} />
              목록 새로고침
            </button>
            <button
              className="secondary-button"
              disabled={busy}
              onClick={() => {
                setCreating(true)
                setEditing(null)
              }}
            >
              <Plus size={14} />
              직접 작성
            </button>
          </div>
          {!state.systemEnabled && (
            <p className="news-status">
              백엔드 환경변수에서 예약 실행이 꺼져 있습니다. 수동 실행은 가능합니다.
            </p>
          )}
          <div className="news-search-info">
            <span>최근 시작: {date(state.lastStarted)}</span>
            <span>최근 완료: {date(state.lastFinished)}</span>
            <span>
              시간대: {state.timezone} · 예약: {state.schedule}
            </span>
          </div>
          <details className="competition-settings">
            <summary>정보 수집처 설정</summary>
            {state.sources.map((source) => (
              <div className="competition-source" key={source.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={source.enabled}
                    disabled={busy || (!source.available && !source.enabled)}
                    onChange={(e) =>
                      void mutate(`/admin/jobs/sources/${source.id}`, 'PATCH', {
                        enabled: e.target.checked,
                      })
                    }
                  />
                  {source.name}
                </label>
                <p>{source.limitation}</p>
                <strong>
                  {!source.available
                    ? '선택 수집처 · 키 또는 출처 설정 필요'
                    : source.enabled
                      ? '수집 활성화'
                      : '수집 비활성화'}
                </strong>
                {source.policyUrl && (
                  <a href={source.policyUrl} target="_blank" rel="noopener noreferrer">
                    정책·API 안내 ↗
                  </a>
                )}
                <small>최근 성공: {date(source.lastSuccess)}</small>
                <SourceDiagnostics report={source.report} />
                {source.lastError && !source.report?.errors?.length && (
                  <p className="form-error">{source.lastError}</p>
                )}
              </div>
            ))}
          </details>
          {creating && (
            <DraftEditor
              busy={busy}
              onCancel={() => setCreating(false)}
              onSave={async (draft) => {
                if (
                  await mutate(
                    '/admin/jobs/items',
                    'POST',
                    draft,
                    '초안을 저장했습니다. 목록에서 미리보기 후 게시해 주세요.',
                  )
                )
                  setCreating(false)
              }}
            />
          )}
          {editing && (
            <ItemEditor
              key={`${editing.id}:${editing.revision}`}
              item={editing}
              busy={busy}
              onCancel={() => setEditing(null)}
              onSave={async (value, publish) => {
                if (
                  await mutate(
                    `/admin/jobs/items/${editing.id}`,
                    'PATCH',
                    { ...value, publish },
                    publish ? '게시글에 반영했습니다.' : '설정을 저장했습니다.',
                  )
                )
                  setEditing(null)
              }}
            />
          )}
          <h2>
            수집된 채용 공고 <span>{page.total}개</span>
          </h2>
          <p className="news-review-note">
            원문 확인 후 게시 제외·모집 상태를 조정할 수 있습니다. API 키가 없는 선택 수집처는
            건너뛰며 다른 출처는 계속 실행됩니다. 삭제·게시 제외한 항목은 자동으로 다시 게시되지
            않습니다. 이미지는 사용 허가 확인 후 기존 게시글 편집에서 첨부해 주세요.
          </p>
          <div className="competition-list">
            {page.items.map((item) => (
              <article key={item.id}>
                <div className="competition-badges">
                  <span>{recruitment(item)}</span>
                  <span>{item.suppressed ? '게시 제외' : item.postId ? '게시됨' : '미게시'}</span>
                  {item.autoExcluded && <span>자동 수정 보호</span>}
                </div>
                <h3>{item.title}</h3>
                <p className="news-review-note">
                  {item.provider} · 업데이트 {date(item.updatedAt)}
                </p>
                {item.lastError && <p className="form-error">{item.lastError}</p>}
                <div className="competition-toolbar">
                  <button
                    className="secondary-button"
                    onClick={() => {
                      setEditing(item)
                      setCreating(false)
                    }}
                  >
                    미리보기·수정·게시 설정
                  </button>
                  <a href={item.officialUrl} target="_blank" rel="noopener noreferrer">
                    공식 공고 <ArrowUpRight size={14} />
                  </a>
                  {item.postId && (
                    <button className="text-button" onClick={() => onPost(item.postId!)}>
                      게시글 보기
                    </button>
                  )}
                </div>
              </article>
            ))}
            {page.items.length === 0 && (
              <p className="news-status">
                수집된 채용 공고이 없습니다. 수집처를 확인한 뒤 업데이트를 실행해 주세요.
              </p>
            )}
          </div>
          <div className="competition-toolbar">
            <button
              className="secondary-button"
              disabled={offset === 0 || busy}
              onClick={() => setOffset((n) => Math.max(0, n - 50))}
            >
              이전
            </button>
            <span>
              {page.total ? `${offset + 1}–${Math.min(offset + 50, page.total)}` : '0'} /{' '}
              {page.total}
            </span>
            <button
              className="secondary-button"
              disabled={offset + 50 >= page.total || busy}
              onClick={() => setOffset((n) => n + 50)}
            >
              다음
            </button>
          </div>
          <details className="competition-settings">
            <summary>실행 기록 및 실패 내역</summary>
            {state.runs.map((run) => (
              <div key={run.id} className="competition-source">
                <strong>
                  {run.status} · {run.processed}건 반영
                </strong>
                <p>
                  {run.trigger_kind === 'AUTO' ? '자동 실행' : '관리자 실행'} ·{' '}
                  {date(run.started_at)}
                </p>
                {run.error && <p className="form-error">{run.error}</p>}
                {Object.entries(runReports(run.source_reports)).map(([id, report]) => (
                  <details key={id}>
                    <summary>{id}</summary>
                    <SourceDiagnostics report={report} />
                  </details>
                ))}
              </div>
            ))}
            {!state.runs.length && <p>실행 기록이 없습니다.</p>}
          </details>
        </>
      )}
    </section>
  )
}

type Edit = Pick<
  Item,
  'revision' | 'title' | 'content' | 'autoExcluded' | 'suppressed' | 'statusOverride'
>
function ItemEditor({
  item,
  busy,
  onCancel,
  onSave,
}: {
  item: Item
  busy: boolean
  onCancel: () => void
  onSave: (value: Edit, publish: boolean) => Promise<void>
}) {
  const [value, setValue] = useState<Edit>({
    revision: item.revision,
    title: item.title,
    content: item.content,
    autoExcluded: item.autoExcluded,
    suppressed: item.suppressed,
    statusOverride: item.statusOverride,
  })
  const valid = !!value.title.trim() && !!value.content.trim()
  return (
    <section className="competition-editor" aria-label="채용 공고 편집">
      <h2>미리보기 및 게시 설정</h2>
      <label>
        제목
        <input
          maxLength={100}
          value={value.title}
          onChange={(e) => setValue((v) => ({ ...v, title: e.target.value, autoExcluded: true }))}
        />
      </label>
      <label>
        본문
        <textarea
          rows={14}
          maxLength={500000}
          value={value.content}
          onChange={(e) => setValue((v) => ({ ...v, content: e.target.value, autoExcluded: true }))}
        />
      </label>
      <details>
        <summary>게시글 미리보기</summary>
        <h3>{value.title}</h3>
        <pre>{value.content || '아직 정리된 본문이 없습니다.'}</pre>
      </details>
      <label>
        채용 상태
        <select
          value={value.statusOverride}
          onChange={(e) =>
            setValue((v) => ({ ...v, statusOverride: e.target.value as Edit['statusOverride'] }))
          }
        >
          <option value="AUTO">출처에 따라 자동 갱신</option>
          {Object.entries(statusLabels)
            .filter(([key]) => ['REG_SCHEDULED', 'REG_OPEN', 'REG_CLOSED'].includes(key))
            .map(([key, label]) => (
              <option key={key} value={key}>
                {label}으로 지정
              </option>
            ))}
        </select>
      </label>
      <label className="competition-checkbox">
        <input
          type="checkbox"
          checked={value.autoExcluded}
          onChange={(e) => setValue((v) => ({ ...v, autoExcluded: e.target.checked }))}
        />
        자동 수정 제외 (직접 수정한 본문 보호)
      </label>
      <label className="competition-checkbox">
        <input
          type="checkbox"
          checked={value.suppressed}
          onChange={(e) => setValue((v) => ({ ...v, suppressed: e.target.checked }))}
        />
        게시 제외 (기존 글 숨김·재등록 방지)
      </label>
      <p className="news-review-note">
        제외를 해제하면 이후 수집에서 다시 게시될 수 있습니다. 본문을 직접 고치면 자동 수정 제외가
        적용됩니다.
      </p>
      <div className="competition-toolbar">
        <button
          className="primary-button"
          disabled={busy || !valid || value.suppressed}
          onClick={() => void onSave(value, true)}
        >
          {item.postId ? '수정 내용 게시글에 반영' : '이 채용 공고 게시'}
        </button>
        <button
          className="secondary-button"
          disabled={busy || !valid}
          onClick={() => void onSave(value, false)}
        >
          설정·초안 저장
        </button>
        <button className="text-button" disabled={busy} onClick={onCancel}>
          닫기
        </button>
      </div>
    </section>
  )
}
function DraftEditor({
  busy,
  onCancel,
  onSave,
}: {
  busy: boolean
  onCancel: () => void
  onSave: (value: { title: string; content: string; officialUrl: string }) => Promise<void>
}) {
  const [draft, setDraft] = useState({ title: '', content: '', officialUrl: '' })
  return (
    <form
      className="competition-editor"
      onSubmit={(e) => {
        e.preventDefault()
        void onSave(draft)
      }}
    >
      <h2>채용 공고 직접 작성</h2>
      <label>
        공식 공고 링크
        <input
          type="url"
          required
          placeholder="https://"
          maxLength={2048}
          value={draft.officialUrl}
          onChange={(e) => setDraft((v) => ({ ...v, officialUrl: e.target.value }))}
        />
      </label>
      <label>
        제목
        <input
          required
          maxLength={100}
          value={draft.title}
          onChange={(e) => setDraft((v) => ({ ...v, title: e.target.value }))}
        />
      </label>
      <label>
        본문
        <textarea
          required
          rows={10}
          maxLength={500000}
          value={draft.content}
          onChange={(e) => setDraft((v) => ({ ...v, content: e.target.value }))}
        />
      </label>
      <div className="competition-toolbar">
        <button className="primary-button" disabled={busy}>
          초안 저장
        </button>
        <button type="button" className="secondary-button" disabled={busy} onClick={onCancel}>
          취소
        </button>
      </div>
    </form>
  )
}
