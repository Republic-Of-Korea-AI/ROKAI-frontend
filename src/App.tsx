import Modal from './Components/Modal'
import { pushDestination } from './pwa/push'
import FriendSyncFeedback from './Components/FriendSyncFeedback'
import ActivityReportPage from './activity-report/ActivityReportPage'
import MemberActions from './Components/MemberActions'
import { isSitePage } from './lib/sitePages'
import ChatProvider from './Components/ChatProvider'
import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ChevronRight,
  Flame,
  Info,
  List,
  MessageCircle,
  PenLine,
  Search,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  UserRound,
} from 'lucide-react'
import { boards, timeAgo } from './data'
import type { Post, View } from './types'
import { postListPath } from './lib/postListScope'
import { useCommunity, type PostSave } from './hooks/useCommunity'
import MainFeature from './Components/MainFeature'
import HomeBoards from './Components/HomeBoards'
import Announcements from './Components/Announcements'
import BoardIcon from './Components/BoardIcon'
import InfoPage from './Components/InfoPage'
import Layout from './Components/Layout'
import AuthDialog from './Components/AuthDialog'
import ProfilePage from './Components/ProfilePage'
import FriendsPage from './Components/FriendsPage'
import SeminarsPage from './Components/SeminarsPage'
import MemberAvatar from './Components/MemberAvatar'
import LoadingSpinner from './Components/LoadingSpinner'
import PostComposer from './Components/PostComposer'
import PostDetail from './Components/PostDetail'
import AdminMembers from './Components/AdminMembers'
import AdminNews from './Components/AdminNews'
import ProfileSetup from './Components/ProfileSetup'
import './app.css'
import { readRoute, postPath, memberPath, viewPaths, legacyBoardPaths } from './seo/routes'
import type { InitialPage } from './seo/types'
import Seo from './seo/Seo'
import AppLink from './Components/AppLink'
import InterestPanel from './Components/InterestPanel'
import InterestBoard from './Components/InterestBoard'
import FriendsBoard from './Components/FriendsBoard'
import { useInterests } from './hooks/useInterests'

const AdminCompetitions = lazy(() => import('./Components/AdminCompetitions'))
const AdminJobs = lazy(() => import('./Components/AdminJobs'))

export default function App({ initial }: { initial?: InitialPage }) {
  const [route, setRoute] = useState(() => readRoute(initial?.url || window.location.href))
  const { view, query } = route
  const community = useCommunity(initial, postListPath(view, query))
  const [now, setNow] = useState(initial?.renderedAt || Date.now())
  useEffect(() => {
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 60000)
    return () => window.clearInterval(timer)
  }, [])
  const needsProfile = community.user?.profileCompleted === false
  useEffect(() => {
    const target = legacyBoardPaths[window.location.pathname.replace(/\/+$/, '')]
    if (target)
      window.history.replaceState(null, '', target + window.location.search + window.location.hash)
  }, [route.path])
  const interests = useInterests(community.user, view === 'interests' && !route.postId)
  const [search, setSearch] = useState(query)
  const [modal, setModal] = useState<'login' | null>(null)
  const [writing, setWriting] = useState(false)
  const [restoredDraft, setRestoredDraft] = useState<PostSave | null>(null)
  const [editingPost, setEditingPost] = useState<Post | null>(null)
  const [postError, setPostError] = useState(
    initial?.status === 404 ? '게시글이 없거나 삭제되었습니다.' : initial?.error || '',
  )
  const [toast, setToast] = useState('')
  const [sort, setSort] = useState<'latest' | 'popular'>('latest')
  useEffect(() => {
    setWriting(false)
    setEditingPost(null)
    setRestoredDraft(null)
  }, [community.user?.id])
  useEffect(() => {
    const update = () => {
      const next = readRoute(window.location.href)
      setRoute(next)
      setWriting(false)
      setEditingPost(null)
      setRestoredDraft(null)
      setPostError('')
      setSearch(next.query)
    }
    window.addEventListener('popstate', update)
    return () => window.removeEventListener('popstate', update)
  }, [])
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 3000)
    return () => clearTimeout(timer)
  }, [toast])
  function navigate(next: View, q = '') {
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    const url = viewPaths[next] + (params.size ? `?${params}` : '')
    go(url)
    setSearch(q)
    setSort('latest')
  }
  function go(url: string) {
    if (!window.dispatchEvent(new Event('rokai-before-navigate', { cancelable: true }))) return
    setWriting(false)
    setEditingPost(null)
    setRestoredDraft(null)
    if (url !== window.location.pathname + window.location.search)
      window.history.pushState(null, '', url)
    setRoute(readRoute(url))
    setPostError('')
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    const open = (event: MessageEvent) => {
      if (
        !community.user ||
        event.data?.type !== 'ROKAI_PUSH_OPEN' ||
        event.data.owner !== community.user.id
      )
        return
      const url = pushDestination(event.data.url, community.user.id)
      if (!url) return
      if (url.startsWith('/?chat='))
        window.dispatchEvent(new CustomEvent('rokai-push-chat', { detail: url }))
      else go(url)
    }
    navigator.serviceWorker.addEventListener('message', open)
    return () => navigator.serviceWorker.removeEventListener('message', open)
  }, [community.user?.id])
  useEffect(() => {
    if (!route.postId || !community.sessionReady) return
    let active = true
    setPostError('')
    void community.fetchPost(route.postId).catch((error) => {
      if (active) setPostError(error.message)
    })
    return () => {
      active = false
    }
  }, [route.postId, community.fetchPost, community.user?.id, community.sessionReady])
  const normalPosts = community.posts
  const hotPosts = community.popularPosts.filter((post) => post.likes >= 10)
  useEffect(() => {
    if (view === 'hot') void community.refreshPopular()
  }, [view, community.refreshPopular])
  const currentBoard = boards.find((b) => b.id === view)
  const currentPost =
    !postError && community.activePost?.id === route.postId ? community.activePost : undefined
  const filtered = useMemo(() => {
    let result =
      view === 'hot' ? community.popularPosts.filter((post) => post.likes >= 10) : community.posts
    if (boards.some((b) => b.id === view)) result = result.filter((p) => p.board === view)
    if (view === 'search') {
      const terms = query.toLocaleLowerCase().split(/\s+/).filter(Boolean)
      result = result.filter((p) =>
        terms.every((term) => `${p.title} ${p.content}`.toLocaleLowerCase().includes(term)),
      )
    }
    if (view === 'mine')
      result = result.filter((p) => !!community.user && p.authorId === community.user.id)
    if (view === 'comments') result = community.posts.filter((p) => p.commented)
    if (view === 'bookmarks') result = community.posts.filter((p) => community.saved.includes(p.id))
    return result.sort((a, b) =>
      sort === 'popular' || view === 'hot'
        ? b.likes - a.likes
        : Date.parse(b.createdAt) - Date.parse(a.createdAt),
    )
  }, [community.posts, community.popularPosts, community.saved, community.user, view, query, sort])
  const title =
    currentBoard?.name ||
    (
      {
        search: '검색 결과',
        mine: '내가 쓴 글',
        comments: '댓글 단 글',
        bookmarks: '내 스크랩',
        hot: '인기게시판',
      } as Record<string, string>
    )[view]
  function openPost(post: Pick<Post, 'id' | 'saveState'>) {
    if (post.saveState) return
    go(postPath(post.id))
  }
  function openProfile() {
    if (community.user) navigate('profile')
    else setModal('login')
  }
  function startWrite() {
    if (!community.user) {
      setModal('login')
      return
    }
    if (writing) {
      document.getElementById('post-composer')?.scrollIntoView({ block: 'start' })
      return
    }
    navigate(currentBoard?.id || currentPost?.board || 'ai')
    setWriting(true)
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const login = params.get('login')
    if (login) {
      setToast(
        login === 'banned'
          ? '제명된 계정은 로그인할 수 없습니다.'
          : 'Google 로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.',
      )
      params.delete('login')
      window.history.replaceState(
        null,
        '',
        window.location.pathname +
          (params.size ? '?' + params.toString() : '') +
          window.location.hash,
      )
    }
  }, [])

  return (
    <ChatProvider user={community.user}>
      <FriendSyncFeedback userId={community.user?.id} />
      <Seo
        url={route.postId ? postPath(route.postId) : route.path}
        siteUrl={initial?.siteUrl || ''}
        post={currentPost}
        failed={!!postError || !!community.error || (view === 'hot' && !!community.popularError)}
      />
      <Layout
        onPost={openPost}
        fullWidth={
          view === 'admin-members' ||
          view === 'admin-news' ||
          view === 'admin-competitions' ||
          view === 'admin-jobs' ||
          view === 'activity-report'
        }
        header={{
          view,
          search,
          nickname: community.nickname,
          userId: community.user?.id,
          pushReady: community.user?.profileCompleted === true,
          onOpenNotification: (id) => go(postPath(id)),
          onNavigate: navigate,
          onSearchChange: setSearch,
          onSearch: (query) => navigate('search', query),
          onOpenGuide: () => navigate('community-info'),
          onOpenProfile: openProfile,
        }}
        leftSidebar={
          <aside className="left-sidebar" aria-label="내 정보와 게시판">
            <section className="profile-card panel">
              <div className="avatar">
                <MemberAvatar src={community.user?.avatarUrl} />
                <span className="avatar-sparkle">
                  <Sparkles size={12} />
                </span>
              </div>
              <h2>{community.nickname ? `${community.nickname} 님` : '선생님, 안녕하세요.'}</h2>
              <p>
                아는 것을 공유하고,
                <br />
                함께 배우며,
                <br />
                나의 활동을 분석보고서로
              </p>
              <button className="primary-button profile-start" onClick={openProfile}>
                {community.nickname ? '내 프로필' : 'Google로 로그인'}
                <ArrowRight size={15} />
              </button>
              {community.user && (
                <button
                  className="secondary-button profile-report"
                  onClick={() => navigate('activity-report')}
                >
                  분석보고서 뽑기
                  <ArrowRight size={15} aria-hidden="true" />
                </button>
              )}
              {community.nickname && (
                <span className="profile-caption">
                  {community.user?.role === 'ADMIN' ? '관리자' : 'ROKAI 회원'}
                </span>
              )}
            </section>
            <section className="activity-card panel" aria-label="내 활동">
              <AppLink
                href={viewPaths['mine']}
                onNavigate={() => navigate('mine')}
                className={view === 'mine' ? 'selected' : ''}
              >
                <List size={17} />
                내가 쓴 글<span>{community.activity?.mine ?? '—'}</span>
              </AppLink>
              <AppLink
                href={viewPaths['comments']}
                onNavigate={() => navigate('comments')}
                className={view === 'comments' ? 'selected' : ''}
              >
                <MessageCircle size={17} />
                댓글 단 글<span>{community.activity?.comments ?? '—'}</span>
              </AppLink>
              <AppLink
                href={viewPaths['bookmarks']}
                onNavigate={() => navigate('bookmarks')}
                className={view === 'bookmarks' ? 'selected' : ''}
              >
                <Bookmark size={17} />내 스크랩<span>{community.activity?.bookmarks ?? '—'}</span>
              </AppLink>
            </section>
            <section className="sidebar-boards panel">
              <h3>우리들의 게시판</h3>
              {boards.map((b) => (
                <AppLink
                  key={b.id}
                  href={viewPaths[b.id]}
                  onNavigate={() => navigate(b.id)}
                  className={view === b.id ? 'selected' : ''}
                >
                  <BoardIcon id={b.id} size={17} />
                  {b.name}
                  <ChevronRight size={13} />
                </AppLink>
              ))}
              <AppLink
                href="/boards/friends"
                className={view === 'friends-board' ? 'selected' : ''}
                onNavigate={() => navigate('friends-board')}
              >
                <UserRound size={17} />
                친구 게시판
                <ChevronRight size={13} />
              </AppLink>
              <AppLink
                href="/interests"
                className={view === 'interests' ? 'selected' : ''}
                onNavigate={() => navigate('interests')}
              >
                <Sparkles size={17} />
                개인 관심분야 게시판
                <ChevronRight size={13} />
              </AppLink>
            </section>
            <section className="sidebar-info panel" aria-label="커뮤니티와 개발자 정보">
              <AppLink
                href={viewPaths['community-info']}
                aria-current={view === 'community-info' ? 'page' : undefined}
                onNavigate={() => navigate('community-info')}
              >
                <Info size={17} aria-hidden="true" />
                커뮤니티 정보
                <ChevronRight size={13} aria-hidden="true" />
              </AppLink>
              <AppLink
                href={viewPaths['developer-info']}
                aria-current={view === 'developer-info' ? 'page' : undefined}
                onNavigate={() => navigate('developer-info')}
              >
                <UserRound size={17} aria-hidden="true" />
                개발자 정보
                <ChevronRight size={13} aria-hidden="true" />
              </AppLink>
              <AppLink
                href={viewPaths.contact}
                aria-current={view === 'contact' ? 'page' : undefined}
                onNavigate={() => navigate('contact')}
              >
                <MessageCircle size={17} aria-hidden="true" />
                문의하기
                <ChevronRight size={13} aria-hidden="true" />
              </AppLink>
            </section>
          </aside>
        }
        rightSidebar={
          <aside className="right-sidebar" aria-label="인기게시판과 관심 키워드">
            <button className="primary-button new-post-button" onClick={startWrite}>
              <PenLine size={17} />새 글 쓰기
            </button>
            <section className="hot-card panel">
              <div className="sidebar-heading">
                <h2>
                  <Flame size={19} />
                  인기게시판
                </h2>
                <span>좋아요순</span>
              </div>
              <div className="hot-posts">
                {community.popularError ? (
                  <p className="hot-empty" role="alert">
                    {community.popularError}
                    <button onClick={() => void community.refreshPopular(0, true)}>
                      다시 불러오기
                    </button>
                  </p>
                ) : (
                  hotPosts.length === 0 && (
                    <p className="hot-empty">
                      {community.popularLoading ? (
                        <LoadingSpinner label="인기게시판을 불러오는 중…" />
                      ) : (
                        '좋아요 10개 이상인 글이 아직 없습니다.'
                      )}
                    </p>
                  )
                )}
                {hotPosts.slice(0, 4).map((post, i) => (
                  <AppLink
                    href={postPath(post.id)}
                    key={post.id}
                    onNavigate={() => openPost(post)}
                    className="hot-post"
                  >
                    <span className={`rank ${i === 0 ? 'first' : ''}`}>{i + 1}</span>
                    <div>
                      <span className="hot-board">
                        {boards.find((b) => b.id === post.board)?.name}
                      </span>
                      <h3>{post.title}</h3>
                      <span className="hot-meta">
                        <span>
                          <ThumbsUp size={12} />
                          {post.likes}
                        </span>
                        <span>
                          <MessageCircle size={12} />
                          {post.commentCount}
                        </span>
                      </span>
                    </div>
                  </AppLink>
                ))}
              </div>
              <AppLink
                className="hot-more"
                href={viewPaths['hot']}
                onNavigate={() => navigate('hot')}
              >
                인기게시판 모두 보기
                <ChevronRight size={14} />
              </AppLink>
            </section>
            {view !== 'interests' && (
              <InterestPanel interests={interests} onOpen={() => navigate('interests')} />
            )}
            <section className="guide-card">
              <span className="guide-art">
                <ShieldCheck size={25} />
              </span>
              <h3>
                타인에 대한 비방 대신 배려를,
                <br />
                비난 대신 건설적인 피드백을.
              </h3>
              <p>
                오늘 나눈 지식이
                <br />
                우리 모두의 내일을 발전시킵니다.
              </p>
            </section>
            <div className="preview-note">
              <Info size={14} />
              <p>글과 댓글은 로그인 후 작성 가능합니다.</p>
            </div>
          </aside>
        }
      >
        {view === 'home' && (
          <button
            className="secondary-button report-mobile-entry"
            onClick={() => navigate('activity-report')}
          >
            분석보고서 뽑기
          </button>
        )}
        {community.postSaves.map((job) => (
          <div
            key={job.requestId}
            className={`post-save-notice${job.state === 'failed' ? ' is-failed' : ''}`}
            role={job.state === 'failed' ? 'alert' : undefined}
          >
            <strong>{job.input.title}</strong>
            {job.state === 'pending' ? (
              <>
                <span>저장 중…</span>
                <LoadingSpinner label="저장 중…" />
              </>
            ) : (
              <>
                <span>저장하지 못했습니다. {job.error}</span>
                <button
                  onClick={() => {
                    if (
                      writing &&
                      !window.confirm('현재 작성창을 닫고 저장하지 못한 글을 복구할까요?')
                    )
                      return
                    const draft = community.restorePostSave(job.requestId)
                    if (!draft) return
                    navigate(draft.input.board)
                    setRestoredDraft(draft)
                    setEditingPost(draft.postId ? draft.original || null : null)
                    setWriting(true)
                  }}
                >
                  작성 내용 복구
                </button>
                <button
                  onClick={() => {
                    if (window.confirm('저장하지 못한 초안을 삭제할까요?'))
                      community.discardPostSave(job.requestId)
                  }}
                >
                  초안 삭제
                </button>
              </>
            )}
          </div>
        ))}
        {route.notFound ? (
          <section className="post-list-section panel">
            <h1>페이지를 찾을 수 없습니다</h1>
            <p>주소를 확인해 주세요.</p>
            <AppLink href="/" onNavigate={() => navigate('home')}>
              홈으로
            </AppLink>
          </section>
        ) : route.postId ? (
          currentPost ? (
            <PostDetail
              key={`${currentPost.id}:${community.user?.id || 'guest'}`}
              post={currentPost}
              community={community}
              now={now}
              onClose={() => navigate(currentPost.board)}
              onEdit={(post) => {
                navigate(post.board)
                setEditingPost(post)
                setWriting(true)
              }}
              onProfile={(id) => go(memberPath(id))}
              onLogin={() => setModal('login')}
            />
          ) : (
            <section className="post-list-section panel">
              {postError ? (
                <h1>{postError}</h1>
              ) : (
                <LoadingSpinner label="게시글을 불러오는 중…" size={24} />
              )}
              <AppLink href="/" onNavigate={() => navigate('home')}>
                홈으로
              </AppLink>
            </section>
          )
        ) : view === 'activity-report' ? (
          <ActivityReportPage
            key={community.user?.id || 'guest'}
            user={community.user}
            sessionReady={community.sessionReady}
            onLogin={() => setModal('login')}
          />
        ) : view === 'profile' ? (
          <ProfilePage
            key={`${route.memberId || 'self'}:${community.user?.id || 'guest'}`}
            memberId={route.memberId}
            onProfile={(id) => go(memberPath(id))}
            onPost={(id) => go(postPath(id))}
            onLogin={() => setModal('login')}
            community={community}
            onHome={() => navigate('home')}
            onManage={() => navigate('admin-members')}
          />
        ) : isSitePage(view) ? (
          <InfoPage
            key={`${view}:${community.user?.id || 'guest'}`}
            view={view}
            onNavigate={navigate}
            admin={
              community.user?.role === 'ADMIN' &&
              community.user.profileCompleted &&
              !community.user.banned
            }
            initial={initial?.sitePage}
          />
        ) : view === 'friends-board' ? (
          <FriendsBoard
            key={community.user?.id || 'guest'}
            user={community.user}
            sessionReady={community.sessionReady}
            onHome={() => navigate('home')}
            onPost={openPost}
            onLogin={() => setModal('login')}
            now={now}
          />
        ) : view === 'interests' ? (
          <InterestBoard
            interests={interests}
            onHome={() => navigate('home')}
            onPost={openPost}
            now={now}
          />
        ) : view === 'admin-members' ||
          view === 'admin-news' ||
          view === 'admin-competitions' ||
          view === 'admin-jobs' ? (
          community.user?.role === 'ADMIN' && !community.user.banned && !needsProfile ? (
            view === 'admin-jobs' ? (
              <Suspense fallback={<LoadingSpinner label="채용 관리 화면을 불러오는 중…" />}>
                <AdminJobs
                  key={community.user.id}
                  onBack={() => {
                    void community.refresh()
                    navigate('jobs')
                  }}
                  onPost={(id) => openPost({ id })}
                />
              </Suspense>
            ) : view === 'admin-competitions' ? (
              <Suspense fallback={<LoadingSpinner label="공모전 관리 화면을 불러오는 중…" />}>
                <AdminCompetitions
                  key={community.user.id}
                  onBack={() => {
                    void community.refresh()
                    navigate('contests')
                  }}
                  onPost={(id) => openPost({ id })}
                />
              </Suspense>
            ) : view === 'admin-news' ? (
              <AdminNews key={community.user.id} onHome={() => navigate('home')} />
            ) : (
              <AdminMembers
                key={community.user.id}
                currentUser={community.user}
                onHome={() => navigate('home')}
                onCurrentUserChanged={community.refresh}
              />
            )
          ) : (
            <section className="admin-access panel">
              <ShieldCheck size={32} />
              <h1>{community.loading ? '접근 권한 확인 중…' : '관리자 전용 페이지입니다'}</h1>
              <p>
                {community.error ||
                  (community.user
                    ? '관리자 권한이 있는 계정으로 접속해 주세요.'
                    : '관리자 Google 계정으로 로그인해 주세요.')}
              </p>
              {!community.loading && !community.user && (
                <button className="primary-button" onClick={() => setModal('login')}>
                  로그인
                </button>
              )}
              {community.error && (
                <button className="secondary-button" onClick={() => void community.refresh()}>
                  다시 시도
                </button>
              )}
              <AppLink
                className="text-button"
                href={viewPaths['home']}
                onNavigate={() => navigate('home')}
              >
                홈으로 돌아가기
              </AppLink>
            </section>
          )
        ) : view === 'friends' ? (
          <FriendsPage
            key={community.user?.id || 'guest'}
            user={community.user}
            sessionReady={community.sessionReady}
            savedInterests={interests.saved}
            onHome={() => navigate('home')}
            onLogin={() => setModal('login')}
            onProfile={(id) => go(memberPath(id))}
            onInterests={() => navigate('interests')}
          />
        ) : view === 'seminars' ? (
          <SeminarsPage user={community.user} onLogin={() => setModal('login')} />
        ) : (
          <>
            {community.error && (
              <div className="server-status" role="alert">
                <span>{community.error}</span>
                <button onClick={() => void community.refresh()}>다시 시도</button>
              </div>
            )}
            {community.loading && (
              <p className="loading-status">
                <LoadingSpinner label="이야기를 불러오는 중…" />
              </p>
            )}
            <div className="mobile-quick-links" aria-label="빠른 메뉴">
              <AppLink href={viewPaths['hot']} onNavigate={() => navigate('hot')}>
                <Flame size={14} />
                인기게시판
              </AppLink>
              <AppLink href={viewPaths['mine']} onNavigate={() => navigate('mine')}>
                <List size={14} />내 글
              </AppLink>
              <AppLink href={viewPaths['comments']} onNavigate={() => navigate('comments')}>
                <MessageCircle size={14} />내 댓글
              </AppLink>
              <AppLink href={viewPaths['bookmarks']} onNavigate={() => navigate('bookmarks')}>
                <Bookmark size={14} />
                스크랩
              </AppLink>
            </div>
            {view === 'home' ? (
              <>
                <h1 className="sr-only">ROKAI 대한민국 AI 커뮤니티</h1>
                <MainFeature
                  initialNews={initial?.news}
                  onManageNews={
                    community.user?.role === 'ADMIN' && !community.user.banned && !needsProfile
                      ? () => navigate('admin-news')
                      : undefined
                  }
                />
                <Announcements onPost={openPost} />
                <HomeBoards
                  key={community.user?.id || 'guest'}
                  user={community.user}
                  sessionReady={community.sessionReady}
                  topics={interests.saved}
                  interestsReady={interests.ready}
                  now={now}
                  posts={normalPosts}
                  loading={community.loading}
                  error={community.error}
                  onRetry={() => void community.refresh()}
                  onBoard={navigate}
                  onPost={openPost}
                />
              </>
            ) : (
              <section className="post-list-section panel">
                <AppLink
                  className="back-link"
                  href={viewPaths['home']}
                  onNavigate={() => navigate('home')}
                >
                  <ArrowLeft size={14} />
                  홈으로
                </AppLink>
                <div className="list-heading">
                  <div>
                    <span className="eyebrow">ROKAI COMMUNITY</span>
                    <h1>{title}</h1>
                    {(view === 'contests' || view === 'jobs') &&
                      community.user?.role === 'ADMIN' &&
                      !community.user.banned &&
                      !needsProfile && (
                        <button
                          className="news-refresh"
                          onClick={() =>
                            navigate(view === 'jobs' ? 'admin-jobs' : 'admin-competitions')
                          }
                        >
                          {view === 'jobs'
                            ? '채용 업데이트 하러 가기 ↗'
                            : '공모전 업데이트 하러 가기 ↗'}
                        </button>
                      )}
                    <p>
                      {currentBoard?.description ||
                        (view === 'hot'
                          ? '좋아요 10개 이상을 받은 글을 좋아요순으로 보여드립니다.'
                          : view === 'search'
                            ? query
                              ? `“${query}” 검색 결과`
                              : '전체 게시글을 확인하거나 검색어를 입력해 주세요.'
                            : '이야기를 이어 가는 나만의 공간')}
                    </p>
                  </div>
                  <button className="primary-button" onClick={startWrite}>
                    <PenLine size={15} />
                    글쓰기
                  </button>
                </div>
                {writing && !needsProfile && community.user && (
                  <PostComposer
                    key={restoredDraft?.requestId || editingPost?.id || 'new'}
                    community={community}
                    board={currentBoard?.id || 'ai'}
                    post={editingPost}
                    draft={restoredDraft}
                    onClose={() => {
                      setWriting(false)
                      setEditingPost(null)
                    }}
                    onSaved={(post) => {
                      navigate(post.board)
                    }}
                  />
                )}
                {view === 'ai' && (
                  <p className="board-policy">
                    <Info size={14} />
                    AI와 관련 없는 글은 운영 정책에 따라 이동 또는 제한될 수 있어요.
                  </p>
                )}
                <div className="list-toolbar">
                  <span>
                    전체 <b>{view === 'hot' ? community.popularTotal : community.total}</b>개의 글
                  </span>
                  {view !== 'hot' && (
                    <select
                      aria-label="게시글 정렬"
                      value={sort}
                      onChange={(e) => setSort(e.target.value as 'latest' | 'popular')}
                    >
                      <option value="latest">최신순</option>
                      <option value="popular">인기순</option>
                    </select>
                  )}
                </div>
                <div>
                  {filtered.map((post) => (
                    <div className="post-row-wrap" key={post.id}>
                      <AppLink
                        href={post.saveState ? undefined : postPath(post.id)}
                        aria-disabled={!!post.saveState}
                        data-save-state={post.saveState}
                        className="post-list-row"
                        onNavigate={() => openPost(post)}
                      >
                        <span className="list-post-tag">
                          {boards.find((b) => b.id === post.board)?.name} · 이야기
                        </span>
                        <h3>{post.title}</h3>
                        {post.saveState === 'pending' && <span>저장 중…</span>}
                        {post.saveState === 'failed' && (
                          <span className="form-error">저장 실패 · 작성 내용을 복구해 주세요.</span>
                        )}
                        <p>{post.content.split('\n')[0]}</p>
                        <span className="list-post-meta">
                          <span>
                            {post.author} · {timeAgo(post.createdAt, now)}
                          </span>
                          <span>
                            <ThumbsUp size={13} />
                            {post.likes + 0}
                            <MessageCircle size={13} />
                            {post.commentCount}
                          </span>
                        </span>
                      </AppLink>
                      <MemberActions id={post.authorId} name={post.author} />
                    </div>
                  ))}
                </div>
                {view === 'hot' && community.popularError && (
                  <p className="form-error" role="alert">
                    {community.popularError}
                    <button onClick={() => void community.refreshPopular(0, true)}>
                      다시 불러오기
                    </button>
                  </p>
                )}
                {filtered.length === 0 &&
                  !community.loading &&
                  !community.popularLoading &&
                  !community.error &&
                  !community.popularError && (
                    <div className="empty-state">
                      <Search size={32} />
                      <h3>
                        {view === 'hot'
                          ? '좋아요 10개 이상인 글이 아직 없습니다.'
                          : view === 'search'
                            ? '일치하는 이야기를 찾지 못했어요'
                            : '아직 담긴 이야기가 없어요'}
                      </h3>
                      <p>
                        {view === 'search'
                          ? '다른 키워드나 조금 더 짧은 검색어를 사용해 보세요.'
                          : '마음에 드는 글을 읽고 첫 활동을 시작해 보세요.'}
                      </p>
                      <AppLink
                        className="secondary-button"
                        href={viewPaths['home']}
                        onNavigate={() => navigate('home')}
                      >
                        게시판 둘러보기
                      </AppLink>
                    </div>
                  )}
              </section>
            )}
            {view === 'hot'
              ? community.popularPosts.length < community.popularTotal && (
                  <div className="load-more">
                    <button
                      className="secondary-button"
                      disabled={community.popularLoading}
                      onClick={() => void community.refreshPopular(community.popularPosts.length)}
                    >
                      {community.popularLoading ? (
                        <>
                          <span>불러오는 중…</span>
                          <LoadingSpinner label="불러오는 중…" />
                        </>
                      ) : (
                        '인기게시글 더 불러오기'
                      )}
                    </button>
                  </div>
                )
              : view !== 'home' &&
                community.hasMore && (
                  <div className="load-more">
                    <p>
                      최근 {community.posts.length}개 글을 불러왔어요. 이전 글도 불러와 검색할 수
                      있습니다.
                    </p>
                    <button
                      className="secondary-button"
                      disabled={community.loading}
                      onClick={() => void community.loadMore()}
                    >
                      {community.loading ? (
                        <>
                          <span>불러오는 중…</span>
                          <LoadingSpinner label="불러오는 중…" />
                        </>
                      ) : (
                        '이전 글 더 불러오기'
                      )}
                    </button>
                  </div>
                )}
          </>
        )}
      </Layout>
      {toast && (
        <div className="toast" role="status">
          <Check size={17} />
          {toast}
        </div>
      )}
      {community.postCooldownNotice && (
        <Modal title="게시글 등록 대기 안내" onClose={community.dismissPostCooldown}>
          <div className="post-cooldown-notice">
            <p>{community.postCooldownNotice}</p>
            <p>
              작성한 내용은 유지됩니다. 저장에 실패한 글은 ‘작성 내용 복구’로 다시 열 수 있습니다.
            </p>
            <button
              type="button"
              className="primary-button"
              onClick={community.dismissPostCooldown}
            >
              확인
            </button>
          </div>
        </Modal>
      )}
      {needsProfile && <ProfileSetup community={community} />}
      {!needsProfile && modal === 'login' && !community.user && (
        <AuthDialog
          community={community}
          onClose={() => setModal(null)}
          onManage={() => {
            setModal(null)
            navigate('admin-members')
          }}
        />
      )}
      {!writing &&
        view !== 'admin-members' &&
        view !== 'admin-news' &&
        view !== 'admin-competitions' &&
        view !== 'admin-jobs' &&
        view !== 'activity-report' && (
          <button className="mobile-compose" aria-label="글쓰기" onClick={startWrite}>
            <PenLine size={22} />
          </button>
        )}
    </ChatProvider>
  )
}
