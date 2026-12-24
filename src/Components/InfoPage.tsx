import AttachmentGallery from './AttachmentGallery'
import { useEffect, useRef, useState } from 'react'
import SitePageEditor from './SitePageEditor'
import { api } from '../lib/api'
import type { SitePageContent, SitePageKey } from '../types'
import { ArrowLeft, MessageCircle, ShieldCheck, Sparkles, UserRound } from 'lucide-react'
import { boards } from '../data'
import AppLink from './AppLink'
import BoardIcon from './BoardIcon'
import { viewPaths } from '../seo/routes'
import type { View } from '../types'

export default function InfoPage({
  view,
  onNavigate,
  admin,
  initial,
}: {
  view: SitePageKey
  admin: boolean
  initial?: SitePageContent
  onNavigate: (view: View) => void
}) {
  const [page, setPage] = useState<SitePageContent | null>(initial?.key === view ? initial : null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const [draft, setDraft] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const fallback = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    api<SitePageContent>(`/pages/${view}`)
      .then((result) => {
        if (active) setPage(result)
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [view, retry])
  async function save(html: string, attachmentIds: string[]) {
    if (!page) return
    const updated = await api<SitePageContent>(`/admin/pages/${view}`, {
      method: 'PUT',
      body: { html, revision: page.revision, attachmentIds },
    })
    setPage(updated)
    setDraft(null)
    setSaved(true)
  }
  const community = view === 'community-info'
  const contact = view === 'contact'
  return (
    <article className="post-list-section panel info-page">
      <AppLink className="back-link" href="/" onNavigate={() => onNavigate('home')}>
        <ArrowLeft size={14} /> 홈으로
      </AppLink>
      <div className="list-heading">
        <div>
          <span className="eyebrow">ROKAI COMMUNITY</span>
          <h1>{community ? '커뮤니티 정보' : contact ? '문의하기' : '개발자 정보'}</h1>
          <p>
            {community
              ? 'ROKAI 소개와 커뮤니티 이용 안내입니다.'
              : contact
                ? 'ROKAI 서비스 문의 안내입니다.'
                : 'ROKAI를 만드는 개발자를 소개합니다.'}
          </p>
        </div>
      </div>
      <nav className="info-page-tabs" aria-label="정보 페이지">
        <AppLink
          href={viewPaths['community-info']}
          aria-current={community ? 'page' : undefined}
          onNavigate={() => onNavigate('community-info')}
        >
          커뮤니티 정보
        </AppLink>
        <AppLink
          href={viewPaths['developer-info']}
          aria-current={view === 'developer-info' ? 'page' : undefined}
          onNavigate={() => onNavigate('developer-info')}
        >
          개발자 정보
        </AppLink>
        <AppLink
          href={viewPaths.contact}
          aria-current={contact ? 'page' : undefined}
          onNavigate={() => onNavigate('contact')}
        >
          문의하기
        </AppLink>
      </nav>
      {error && (
        <div className="server-status" role="alert">
          <span>{error}</span>
          <button onClick={() => setRetry((n) => n + 1)}>다시 불러오기</button>
        </div>
      )}
      {admin && draft === null && (
        <button
          className="secondary-button site-page-edit-button"
          disabled={loading || !page || !!error}
          onClick={() => {
            setSaved(false)
            setDraft(page?.html || fallback.current?.innerHTML || '')
          }}
        >
          {page?.html ? '내용 수정' : '내용 작성'}
        </button>
      )}
      {saved && <p role="status">저장했습니다.</p>}
      {admin && draft !== null ? (
        <SitePageEditor
          initialAttachments={page?.attachments}
          initialHtml={draft}
          onSave={save}
          onCancel={() => setDraft(null)}
        />
      ) : page?.html ? (
        <div className="site-page-content" dangerouslySetInnerHTML={{ __html: page.html }} />
      ) : (
        <div ref={fallback}>
          {community ? (
            <>
              <div className="guide-intro">
                <Sparkles size={30} />
                <h2>AI를 향한 호기심이 모이는 곳.</h2>
                <p>
                  처음 만나는 AI부터 깊이 있는 기술 이야기까지,
                  <br />
                  누구나 편하게 질문하고 경험을 나눌 수 있어요.
                </p>
              </div>
              <div className="guide-board-list">
                {boards.map((board) => (
                  <div key={board.id}>
                    <BoardIcon id={board.id} />
                    <div>
                      <h3>{board.name}</h3>
                      <p>{board.description}</p>
                    </div>
                  </div>
                ))}
              </div>
              <section className="guidelines">
                <h2>
                  <ShieldCheck size={16} /> 함께 지켜 주세요
                </h2>
                <p>
                  서로 존중하는 언어를 사용하고, 자료를 공유할 때는 출처를 남겨 주세요. 홍보는
                  홍보게시판에, AI와 무관한 이야기는 자유게시판에 올려 주세요. AI 게시판의 주제에
                  맞지 않는 글은 관리자 조치 대상이 될 수 있습니다.
                </p>
              </section>
            </>
          ) : contact ? (
            <div className="empty-state">
              <MessageCircle size={30} />
              <p>
                공식 문의 채널을 준비하고 있습니다. 문의를 접수할 수 있게 되면 이곳에
                안내하겠습니다.
              </p>
            </div>
          ) : (
            <div className="empty-state">
              <UserRound size={30} />
              <p>개발자 소개를 준비하고 있습니다.</p>
            </div>
          )}
        </div>
      )}
      {draft === null && <AttachmentGallery files={page?.attachments} />}
    </article>
  )
}
