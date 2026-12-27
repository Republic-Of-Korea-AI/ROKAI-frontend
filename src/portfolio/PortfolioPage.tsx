import { useEffect, useMemo, useRef, useState } from 'react'
import type { User } from '../types'
import { api } from '../lib/api'
import LoadingSpinner from '../Components/LoadingSpinner'
import {
  activityKey,
  allAssets,
  shareableDocument,
  emptyPortfolio,
  sectionLabels,
  type Activity,
  type Portfolio,
  type PortfolioDocument,
  type SectionKey,
  type SourcePage,
  type SourceProfile,
} from './model'
import { assetBlobs, exportPortfolio } from './export'
import { renderPortfolio } from './render'
import './portfolio.css'

function Preview({ doc }: { doc: PortfolioDocument }) {
  const [assets, setAssets] = useState<Record<string, string>>({}),
    [error, setError] = useState('')
  const signature = JSON.stringify(allAssets(shareableDocument(doc)).map((f) => [f.id, f.url]))
  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const urls: string[] = []
    setAssets({})
    setError('')
    void assetBlobs(doc, controller.signal)
      .then((blobs) => {
        if (!active) return
        const map: Record<string, string> = {}
        blobs.forEach((blob, id) => {
          const url = URL.createObjectURL(blob)
          urls.push(url)
          map[id] = url
        })
        setAssets(map)
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
      controller.abort()
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
    // Reload only when the selected assets change, not on every keystroke.
  }, [signature])
  const html = useMemo(() => renderPortfolio(doc, assets), [doc, assets])
  return (
    <>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <iframe
        className="portfolio-preview"
        title="포트폴리오 실시간 미리보기"
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-downloads"
        referrerPolicy="no-referrer"
        srcDoc={html}
      />
    </>
  )
}
export default function PortfolioPage({
  user,
  sessionReady,
  username,
  onLogin,
  initial,
}: {
  user: User | null
  sessionReady: boolean
  username?: string | null
  onLogin: () => void
  initial?: Portfolio
}) {
  const [saved, setSaved] = useState<Portfolio | null>(initial || null),
    [doc, setDoc] = useState<PortfolioDocument | null>(initial?.document || null)
  const [slug, setSlug] = useState(''),
    [profile, setProfile] = useState<SourceProfile | null>(null)
  const [sources, setSources] = useState<{ post: SourcePage; comment: SourcePage }>({
    post: { items: [], hasMore: false, nextOffset: 0 },
    comment: { items: [], hasMore: false, nextOffset: 0 },
  })
  const [kind, setKind] = useState<'post' | 'comment'>('post'),
    [busy, setBusy] = useState(''),
    [loading, setLoading] = useState(!initial),
    [error, setError] = useState(''),
    [message, setMessage] = useState(''),
    [dirty, setDirty] = useState(false),
    [tab, setTab] = useState<'content' | 'preview' | 'design'>('content'),
    [retry, setRetry] = useState(0)
  const lock = useRef(false),
    mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    if (!sessionReady) return
    if (!username && !user) {
      setLoading(false)
      return
    }
    if (username && initial?.username === username && retry === 0) {
      setLoading(false)
      return
    }
    let active = true
    setLoading(true)
    setError('')
    if (username) {
      void api<Portfolio>(`/portfolio/view/${encodeURIComponent(username)}`)
        .then((value) => {
          if (active) {
            setSaved(value)
            setDoc(value.document)
          }
        })
        .catch((e) => {
          if (active) setError(e.message)
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    } else {
      void Promise.all([
        api<Portfolio>('/portfolio/me'),
        api<SourceProfile>('/portfolio/source/profile'),
        api<SourcePage>('/portfolio/source/post'),
        api<SourcePage>('/portfolio/source/comment'),
      ])
        .then(([value, p, posts, comments]) => {
          if (active) {
            setSaved(value)
            setDoc(value.document || emptyPortfolio(p.nickname))
            setSlug(value.username)
            setProfile(p)
            setSources({ post: posts, comment: comments })
            setDirty(false)
          }
        })
        .catch((e) => {
          if (active) setError(e.message)
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    }
    return () => {
      active = false
    }
  }, [user?.id, sessionReady, username, retry])
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    const navigate = (e: Event) => {
      if (dirty && !window.confirm('저장하지 않은 포트폴리오 변경 사항이 있습니다. 이동할까요?'))
        e.preventDefault()
    }
    window.addEventListener('beforeunload', leave)
    window.addEventListener('rokai-before-navigate', navigate)
    return () => {
      window.removeEventListener('beforeunload', leave)
      window.removeEventListener('rokai-before-navigate', navigate)
    }
  }, [dirty])
  function edit(change: (d: PortfolioDocument) => PortfolioDocument) {
    if (lock.current || !doc) return
    setDoc(change(doc))
    setDirty(true)
    setMessage('')
  }
  async function run(label: string, action: () => Promise<void>) {
    if (lock.current) return
    lock.current = true
    setBusy(label)
    setError('')
    setMessage('')
    try {
      await action()
    } catch (e) {
      if (mounted.current)
        setError(e instanceof Error ? e.message : '처리하지 못했습니다. 다시 시도해 주세요.')
    } finally {
      lock.current = false
      if (mounted.current) setBusy('')
    }
  }
  function receive(value: Portfolio) {
    if (!mounted.current) return
    setSaved(value)
    setDoc(value.document)
    setSlug(value.username)
    setDirty(false)
  }
  async function save(refreshSources = false) {
    if (!doc || !saved) return
    await run(
      refreshSources ? '원본 활동을 반영하는 중…' : '포트폴리오를 저장하는 중…',
      async () => {
        const value = await api<Portfolio>('/portfolio/me', {
          method: 'PUT',
          body: { revision: saved.revision, username: slug, document: doc, refreshSources },
        })
        receive(value)
        setMessage(
          refreshSources
            ? '선택한 원본 활동을 새로 반영했습니다. 공개본은 바뀌지 않았습니다.'
            : '초안을 저장했습니다. 공개본은 ‘공개본 갱신’을 눌러야 변경됩니다.',
        )
      },
    )
  }
  async function publish(enabled: boolean) {
    if (!saved) return
    await run(enabled ? '공개본을 갱신하는 중…' : '비공개로 전환하는 중…', async () => {
      const value = await api<Portfolio>(`/portfolio/me/${enabled ? 'publish' : 'unpublish'}`, {
        method: 'POST',
        body: { revision: saved.revision },
      })
      receive(value)
      setMessage(enabled ? '저장된 포트폴리오를 공개했습니다.' : '비공개로 전환했습니다.')
    })
  }
  async function download(zip: boolean) {
    if (!doc || !saved?.revision) return
    await run('다운로드 파일을 준비하는 중…', async () => {
      const approved = await api<PortfolioDocument>(
        `/portfolio/me/export?revision=${saved.revision}`,
      )
      if (!mounted.current) return
      const result = await exportPortfolio(approved, zip, undefined, (done, total) => {
        if (mounted.current) setBusy(`첨부파일 준비 중… ${done}/${total}`)
      })
      if (!mounted.current) return
      const url = URL.createObjectURL(result.blob),
        a = document.createElement('a')
      a.href = url
      a.download = `${slug || username || 'portfolio'}.${result.extension}`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
      setMessage(
        result.extension === 'zip'
          ? 'ZIP을 다운로드했습니다. 압축을 풀고 portfolio.html을 열어 주세요.'
          : 'HTML을 다운로드했습니다. 인터넷 연결 없이 열 수 있습니다.',
      )
    })
  }
  function toggle(a: Activity) {
    edit((d) => ({
      ...d,
      activities: d.activities.some((v) => activityKey(v) === activityKey(a))
        ? d.activities.filter((v) => activityKey(v) !== activityKey(a))
        : [...d.activities, a],
    }))
  }
  function moveSection(index: number, delta: number) {
    edit((d) => {
      const sections = [...d.sections]
      ;[sections[index], sections[index + delta]] = [sections[index + delta], sections[index]]
      return { ...d, sections }
    })
  }
  if ((!sessionReady && !username) || loading)
    return <LoadingSpinner label="포트폴리오를 불러오는 중…" />
  if (!username && !user)
    return (
      <section className="panel portfolio-gate">
        <h1>나의 활동으로 만드는 포트폴리오</h1>
        <p>로그인 후 공개할 활동을 직접 선택하고 나만의 포트폴리오를 만들어 보세요.</p>
        <button className="primary-button" onClick={onLogin}>
          로그인하고 시작하기
        </button>
      </section>
    )
  if (!doc)
    return (
      <section className="panel portfolio-gate">
        <h1>포트폴리오를 불러올 수 없습니다</h1>
        <p role="alert">{error || '비공개이거나 존재하지 않는 포트폴리오입니다.'}</p>
        <button onClick={() => setRetry((v) => v + 1)}>다시 불러오기</button>
      </section>
    )
  if (username)
    return (
      <section className="portfolio-public">
        <h1 className="sr-only">{doc.name} 포트폴리오</h1>
        {!saved?.published && <p>본인만 볼 수 있는 비공개 포트폴리오입니다.</p>}
        <Preview doc={doc} />
      </section>
    )
  return (
    <section className="portfolio-builder" aria-label="포트폴리오 제작">
      {busy && <LoadingSpinner label={busy} />}
      <header className="portfolio-toolbar">
        <div>
          <span className="eyebrow">ROKAI PORTFOLIO</span>
          <h1>나의 활동을, 나의 포트폴리오로</h1>
          <p>원하는 활동만 골라 담으세요. 저장한 초안과 공개본은 따로 관리됩니다.</p>
        </div>
        <div className="portfolio-actions">
          <span role="status">
            {dirty ? '저장하지 않은 변경 사항' : saved?.revision ? '저장됨' : '새 포트폴리오'}
          </span>
          <button className="primary-button" disabled={!!busy} onClick={() => void save()}>
            초안 저장
          </button>
          <button
            className="secondary-button"
            disabled={!!busy || dirty || !saved?.revision}
            onClick={() => void publish(true)}
          >
            {saved?.published ? '공개본 갱신' : '공개하기'}
          </button>
          {saved?.published && (
            <button
              className="secondary-button"
              disabled={!!busy || dirty}
              onClick={() => void publish(false)}
            >
              비공개로 전환
            </button>
          )}
          <button
            disabled={!!busy || dirty || !saved?.revision}
            onClick={() => void download(false)}
          >
            HTML 다운로드
          </button>
          <button
            disabled={!!busy || dirty || !saved?.revision}
            onClick={() => void download(true)}
          >
            ZIP 다운로드
          </button>
        </div>
      </header>
      {error && (
        <div className="form-error" role="alert">
          {error}{' '}
          <button
            disabled={!!busy}
            onClick={() => {
              if (
                !dirty ||
                window.confirm('작성 중인 변경 사항을 버리고 저장된 내용을 불러올까요?')
              )
                setRetry((v) => v + 1)
            }}
          >
            저장본 다시 불러오기
          </button>
        </div>
      )}
      {message && (
        <p className="portfolio-message" role="status">
          {message}
        </p>
      )}
      <p className="portfolio-note">
        공개·다운로드 전 초안을 저장해 주세요. 첨부파일이 포함된 HTML이 8MB를 넘으면 ZIP으로
        다운로드합니다. 통계·공개·다운로드에는 활성 항목에 선택한 활동만 포함합니다.
      </p>
      <div className="portfolio-tabs" role="tablist" aria-label="제작 영역">
        {(['content', 'preview', 'design'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {{ content: '항목·활동', preview: '미리보기', design: '디자인' }[t]}
          </button>
        ))}
      </div>
      <div className={`portfolio-grid show-${tab}`}>
        <aside className="portfolio-controls panel" aria-label="포트폴리오 항목 선택 및 설정">
          <fieldset disabled={!!busy}>
            <legend>내 포트폴리오</legend>
            <label>
              공개 주소 (username)
              <input
                aria-label="포트폴리오 공개 주소"
                value={slug}
                maxLength={40}
                placeholder="your-name"
                onChange={(e) => {
                  setSlug(e.target.value)
                  setDirty(true)
                }}
                disabled={saved?.published}
              />
            </label>
            <small>/portfolio/{slug || 'username'} · 영문 소문자·숫자·하이픈 3~40자</small>
            {saved?.username && (
              <a href={`/portfolio/${saved.username}`} target="_blank" rel="noopener noreferrer">
                {saved.published ? '공개 페이지 열기' : '비공개 페이지 열기'}
              </a>
            )}
            <label>
              이름
              <input
                value={doc.name}
                maxLength={100}
                onChange={(e) => edit((d) => ({ ...d, name: e.target.value }))}
              />
            </label>
            <label>
              한 줄 소개
              <input
                value={doc.headline}
                maxLength={200}
                onChange={(e) => edit((d) => ({ ...d, headline: e.target.value }))}
              />
            </label>
            <h2>구성 항목</h2>
            {doc.sections.map((s, i) => (
              <div className="portfolio-section-control" key={s.key}>
                <div className="portfolio-section-heading">
                  <label>
                    <input
                      type="checkbox"
                      checked={s.enabled}
                      onChange={(e) =>
                        edit((d) => ({
                          ...d,
                          sections: d.sections.map((x) =>
                            x.key === s.key ? { ...x, enabled: e.target.checked } : x,
                          ),
                        }))
                      }
                    />
                    {sectionLabels[s.key]}
                  </label>
                  <button
                    type="button"
                    aria-label={`${sectionLabels[s.key]} 위로`}
                    disabled={i === 0}
                    onClick={() => moveSection(i, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    aria-label={`${sectionLabels[s.key]} 아래로`}
                    disabled={i === doc.sections.length - 1}
                    onClick={() => moveSection(i, 1)}
                  >
                    ↓
                  </button>
                </div>
                {s.enabled && (
                  <textarea
                    aria-label={`${sectionLabels[s.key]} 내용`}
                    value={s.content}
                    maxLength={10000}
                    rows={3}
                    placeholder="포함할 내용을 직접 작성하세요."
                    onChange={(e) =>
                      edit((d) => ({
                        ...d,
                        sections: d.sections.map((x) =>
                          x.key === s.key ? { ...x, content: e.target.value } : x,
                        ),
                      }))
                    }
                  />
                )}
              </div>
            ))}
            <h2>연락처·외부 링크</h2>
            <p className="portfolio-note">
              계정 이메일·실명·생년월일은 자동으로 넣지 않습니다. 공개할 정보만 직접 입력하세요.
            </p>
            {doc.links.map((l, i) => (
              <div className="portfolio-link-editor" key={i}>
                <input
                  aria-label={`링크 ${i + 1} 이름`}
                  placeholder="GitHub"
                  value={l.label}
                  maxLength={100}
                  onChange={(e) =>
                    edit((d) => ({
                      ...d,
                      links: d.links.map((x, n) => (n === i ? { ...x, label: e.target.value } : x)),
                    }))
                  }
                />
                <input
                  aria-label={`링크 ${i + 1} 주소`}
                  placeholder="https://github.com/..."
                  value={l.url}
                  maxLength={2000}
                  onChange={(e) =>
                    edit((d) => ({
                      ...d,
                      links: d.links.map((x, n) => (n === i ? { ...x, url: e.target.value } : x)),
                    }))
                  }
                />
                <button
                  onClick={() => edit((d) => ({ ...d, links: d.links.filter((_, n) => n !== i) }))}
                >
                  링크 삭제
                </button>
              </div>
            ))}
            <button
              disabled={doc.links.length >= 15}
              onClick={() => edit((d) => ({ ...d, links: [...d.links, { label: '', url: '' }] }))}
            >
              링크 추가
            </button>
            <h2>활동 선택</h2>
            {profile && (
              <p className="portfolio-note">
                가입일 {profile.joinedAt.slice(0, 10)} · 공개된 내 게시글 {profile.posts}개 · 내
                댓글 {profile.comments}개 · 받은 좋아요 {profile.likes}개. 숨긴 글과 다른 사람의
                비공개 글은 조회하지 않습니다.
              </p>
            )}
            <div className="portfolio-source-tabs">
              <button aria-pressed={kind === 'post'} onClick={() => setKind('post')}>
                게시글
              </button>
              <button aria-pressed={kind === 'comment'} onClick={() => setKind('comment')}>
                댓글
              </button>
            </div>
            {sources[kind].items.length === 0 && (
              <p>
                아직 선택할 {kind === 'post' ? '게시글' : '댓글'}이 없습니다. 자기소개부터 작성해
                보세요.
              </p>
            )}
            {sources[kind].items.map((a) => (
              <label className="portfolio-source" key={activityKey(a)}>
                <input
                  type="checkbox"
                  checked={doc.activities.some((v) => activityKey(v) === activityKey(a))}
                  disabled={
                    doc.activities.length >= 200 &&
                    !doc.activities.some((v) => activityKey(v) === activityKey(a))
                  }
                  onChange={() => toggle(a)}
                />
                <span>
                  <strong>{a.title}</strong>
                  <small>{a.body.slice(0, 100)}</small>
                  <small>
                    {a.createdAt.slice(0, 10)}
                    {a.hashtags.length ? ' · ' + a.hashtags.map((t) => '#' + t).join(' ') : ''}
                  </small>
                </span>
              </label>
            ))}
            {sources[kind].hasMore && (
              <button
                onClick={() =>
                  void run('활동을 더 불러오는 중…', async () => {
                    const page = await api<SourcePage>(
                      `/portfolio/source/${kind}?offset=${sources[kind].nextOffset}`,
                    )
                    if (mounted.current)
                      setSources((current) => ({
                        ...current,
                        [kind]: {
                          ...page,
                          items: [
                            ...new Map(
                              [...current[kind].items, ...page.items].map((a) => [
                                activityKey(a),
                                a,
                              ]),
                            ).values(),
                          ],
                        },
                      }))
                  })
                }
              >
                활동 더 불러오기
              </button>
            )}
            <h2>선택한 활동 ({doc.activities.length}/200)</h2>
            <p className="portfolio-note">
              프로젝트 여부와 게시글 분류는 직접 지정하세요. 등록되지 않은 이력은 만들지 않습니다.
            </p>
            {doc.activities.map((a, i) => (
              <details key={activityKey(a)} className="portfolio-selected">
                <summary>{a.title}</summary>
                <label>
                  표시 항목
                  <select
                    value={a.category}
                    onChange={(e) =>
                      edit((d) => ({
                        ...d,
                        activities: d.activities.map((x, n) =>
                          n === i ? { ...x, category: e.target.value as Activity['category'] } : x,
                        ),
                      }))
                    }
                  >
                    {(['projects', 'articles', 'qa', 'contributions'] as SectionKey[]).map((k) => (
                      <option key={k} value={k}>
                        {sectionLabels[k]}
                      </option>
                    ))}
                  </select>
                </label>
                <input
                  aria-label={`선택 활동 ${i + 1} 제목`}
                  value={a.title}
                  maxLength={10000}
                  onChange={(e) =>
                    edit((d) => ({
                      ...d,
                      activities: d.activities.map((x, n) =>
                        n === i ? { ...x, title: e.target.value } : x,
                      ),
                    }))
                  }
                />
                <textarea
                  aria-label={`선택 활동 ${i + 1} 내용`}
                  rows={5}
                  value={a.body}
                  maxLength={20000}
                  onChange={(e) =>
                    edit((d) => ({
                      ...d,
                      activities: d.activities.map((x, n) =>
                        n === i ? { ...x, body: e.target.value } : x,
                      ),
                    }))
                  }
                />
                <p>
                  {a.attachments.length}개 첨부 · {a.links.length}개 원문 링크
                </p>
                {a.attachments.map((f) => (
                  <div key={f.id}>
                    {f.name}{' '}
                    <button
                      onClick={() =>
                        edit((d) => ({
                          ...d,
                          activities: d.activities.map((x, n) =>
                            n === i
                              ? { ...x, attachments: x.attachments.filter((v) => v.id !== f.id) }
                              : x,
                          ),
                        }))
                      }
                    >
                      첨부 제외
                    </button>
                  </div>
                ))}
                <button
                  disabled={i === 0}
                  onClick={() =>
                    edit((d) => {
                      const activities = [...d.activities]
                      ;[activities[i - 1], activities[i]] = [activities[i], activities[i - 1]]
                      return { ...d, activities }
                    })
                  }
                >
                  활동 위로
                </button>
                <button onClick={() => toggle(a)}>활동 제외</button>
              </details>
            ))}
            <button
              disabled={!saved?.revision || dirty || doc.activities.length === 0}
              onClick={() => {
                if (
                  window.confirm(
                    '선택한 활동의 내용·좋아요·태그·첨부를 현재 원본으로 갱신합니다. 활동에 직접 수정한 제목과 본문도 원본으로 바뀝니다. 계속할까요?',
                  )
                )
                  void save(true)
              }}
            >
              원본 활동 새로 반영
            </button>
            {saved?.revision !== 0 && (
              <button
                className="portfolio-delete"
                onClick={() => {
                  if (
                    window.confirm(
                      '포트폴리오 초안과 공개본을 모두 삭제할까요? 원본 글은 삭제되지 않습니다.',
                    )
                  )
                    void run('포트폴리오를 삭제하는 중…', async () => {
                      await api(`/portfolio/me?revision=${saved?.revision}`, { method: 'DELETE' })
                      receive({
                        username: '',
                        document: emptyPortfolio(user?.nickname),
                        revision: 0,
                        published: false,
                        publishedRevision: null,
                        updatedAt: null,
                      })
                      setMessage('포트폴리오를 삭제했습니다.')
                    })
                }}
              >
                포트폴리오 삭제
              </button>
            )}
          </fieldset>
        </aside>
        <div className="portfolio-canvas" aria-label="포트폴리오 미리보기 영역">
          <div className="portfolio-canvas-heading">
            <h2>실시간 미리보기</h2>
            <span>선택한 항목만 포함됩니다</span>
          </div>
          <Preview doc={doc} />
        </div>
        <aside className="portfolio-design panel" aria-label="디자인 및 테마 설정">
          <fieldset disabled={!!busy}>
            <legend>디자인 설정</legend>
            <label>
              템플릿
              <select
                aria-label="템플릿"
                value={doc.theme.template}
                onChange={(e) =>
                  edit((d) => ({
                    ...d,
                    theme: {
                      ...d.theme,
                      template: e.target.value as PortfolioDocument['theme']['template'],
                    },
                  }))
                }
              >
                <option value="minimal">Minimal · 깔끔한 이력서</option>
                <option value="developer">Developer · 프로젝트 중심</option>
                <option value="researcher">Researcher · 연구·기술 지식</option>
              </select>
            </label>
            <label>
              테마 색상
              <input
                type="color"
                value={doc.theme.accent}
                onChange={(e) =>
                  edit((d) => ({ ...d, theme: { ...d.theme, accent: e.target.value } }))
                }
              />
            </label>
            <label>
              배경색
              <input
                type="color"
                value={doc.theme.background}
                onChange={(e) =>
                  edit((d) => ({ ...d, theme: { ...d.theme, background: e.target.value } }))
                }
              />
            </label>
            <label>
              글꼴
              <select
                aria-label="글꼴"
                value={doc.theme.font}
                onChange={(e) =>
                  edit((d) => ({
                    ...d,
                    theme: {
                      ...d.theme,
                      font: e.target.value as PortfolioDocument['theme']['font'],
                    },
                  }))
                }
              >
                <option value="sans">고딕 · Sans</option>
                <option value="serif">명조 · Serif</option>
                <option value="mono">고정폭 · Mono</option>
              </select>
            </label>
            <label>
              레이아웃
              <select
                aria-label="레이아웃"
                value={doc.theme.layout}
                onChange={(e) =>
                  edit((d) => ({
                    ...d,
                    theme: { ...d.theme, layout: e.target.value as 'single' | 'split' },
                  }))
                }
              >
                <option value="single">한 열</option>
                <option value="split">두 열</option>
              </select>
            </label>
            <p className="portfolio-note">
              글꼴은 기기에 설치된 시스템 글꼴을 사용합니다. 외부 폰트/API 없이 다운로드 파일이
              열립니다.
            </p>
            <p className="portfolio-note">
              전체 수치는 선택한 활동으로 계산합니다. 프로젝트 경험·이력은 직접 작성한 내용이며 AI가
              생성하지 않습니다.
            </p>
          </fieldset>
        </aside>
      </div>
    </section>
  )
}
