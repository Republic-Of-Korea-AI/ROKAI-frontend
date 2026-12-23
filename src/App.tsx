import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronRight,
  Flame,
  Info,
  List,
  MessageCircle,
  PenLine,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  UserRound,
} from 'lucide-react'
import { boards, featured, timeAgo } from './data'
import type { Post, View } from './types'
import { useCommunity } from './hooks/useCommunity'
import MainCarousel from './Components/MainCarousel'
import BoardCard from './Components/BoardCard'
import BoardIcon from './Components/BoardIcon'
import Modal from './Components/Modal'
import Layout from './Components/Layout'
import AuthDialog from './Components/AuthDialog'
import PostComposer from './Components/PostComposer'
import PostDetail from './Components/PostDetail'
import AdminMembers from './Components/AdminMembers'
import ProfileSetup from './Components/ProfileSetup'
import './app.css'

const validViews: View[] = [
  'home',
  'ai',
  'news',
  'promo',
  'free',
  'search',
  'mine',
  'comments',
  'bookmarks',
  'hot',
  'admin-members',
]
function readRoute() {
  const params = new URLSearchParams(window.location.hash.slice(1))
  const value = params.get('view') as View
  return {
    view: validViews.includes(value) ? value : ('home' as View),
    query: params.get('q') || '',
  }
}

export default function App() {
  const community = useCommunity()
  const needsProfile = community.user?.profileCompleted === false
  const [route, setRoute] = useState(readRoute)
  const { view, query } = route
  const [search, setSearch] = useState(query)
  const [modal, setModal] = useState<'profile' | 'write' | 'guide' | null>(null)
  const [editingPost, setEditingPost] = useState<Post | null>(null)
  const [selectedPost, setSelectedPost] = useState<string | null>(null)
  const [toast, setToast] = useState('')
  const [sort, setSort] = useState<'latest' | 'popular'>('latest')
  useEffect(() => {
    const update = () => {
      const next = readRoute()
      setRoute(next)
      setSearch(next.query)
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 3000)
    return () => clearTimeout(timer)
  }, [toast])
  function navigate(next: View, q = '') {
    const params = new URLSearchParams({ view: next })
    if (q) params.set('q', q)
    window.location.hash = params.toString()
    setRoute({ view: next, query: q })
    setSearch(q)
    setSort('latest')
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const normalPosts = community.posts.filter((p) => !p.id.startsWith('feature-'))
  const hotPosts = [...normalPosts].sort((a, b) => b.likes - a.likes)
  const currentBoard = boards.find((b) => b.id === view)
  const currentPost =
    community.posts.find((p) => p.id === selectedPost) ||
    featured.find((p) => p.id === selectedPost)
  const filtered = useMemo(() => {
    let result = community.posts.filter((p) => !p.id.startsWith('feature-'))
    if (boards.some((b) => b.id === view)) result = result.filter((p) => p.board === view)
    if (view === 'search') {
      const terms = query.toLocaleLowerCase().split(/\s+/).filter(Boolean)
      result = result.filter((p) =>
        terms.every((term) =>
          `${p.title} ${p.content} ${p.tag || ''}`.toLocaleLowerCase().includes(term),
        ),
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
  }, [community.posts, community.saved, community.user, view, query, sort])
  const title =
    currentBoard?.name ||
    (
      {
        search: '검색 결과',
        mine: '내가 쓴 글',
        comments: '댓글 단 글',
        bookmarks: '내 스크랩',
        hot: '인기 게시글',
      } as Record<string, string>
    )[view]
  async function openPost(post: Post) {
    try {
      if (!post.id.startsWith('feature-')) await community.fetchPost(post.id)
      setSelectedPost(post.id)
    } catch (error) {
      setToast((error as Error).message)
    }
  }
  function startWrite() {
    setEditingPost(null)
    setModal(community.user ? 'write' : 'profile')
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
    <>
      <Layout
        fullWidth={view === 'admin-members'}
        header={{
          view,
          search,
          nickname: community.nickname,
          onNavigate: navigate,
          onSearchChange: setSearch,
          onSearch: (query) => navigate('search', query),
          onOpenGuide: () => setModal('guide'),
          onOpenProfile: () => setModal('profile'),
        }}
        leftSidebar={
          <aside className="left-sidebar" aria-label="내 정보와 게시판">
            <section className="profile-card panel">
              <div className="avatar">
                <UserRound size={30} strokeWidth={1.6} />
                <span className="avatar-sparkle">
                  <Sparkles size={12} />
                </span>
              </div>
              <span className="profile-greeting">ROKAI에 오신 걸 환영해요</span>
              <h2>{community.nickname ? `${community.nickname} 님` : '반가워요, AI 탐험가!'}</h2>
              <p>
                궁금한 것을 묻고,
                <br />
                새로운 가능성을 발견하세요.
              </p>
              <button className="primary-button profile-start" onClick={() => setModal('profile')}>
                {community.nickname ? '내 프로필' : 'Google로 로그인'}
                <ArrowRight size={15} />
              </button>
              <span className="profile-caption">
                {community.nickname
                  ? community.user?.role === 'ADMIN'
                    ? '관리자'
                    : 'ROKAI 회원'
                  : '누구나 함께하는 AI 커뮤니티'}
              </span>
            </section>
            <section className="activity-card panel" aria-label="내 활동">
              <button
                onClick={() => navigate('mine')}
                className={view === 'mine' ? 'selected' : ''}
              >
                <List size={17} />
                내가 쓴 글
                <span>
                  {
                    normalPosts.filter((p) => !!community.user && p.authorId === community.user.id)
                      .length
                  }
                </span>
              </button>
              <button
                onClick={() => navigate('comments')}
                className={view === 'comments' ? 'selected' : ''}
              >
                <MessageCircle size={17} />
                댓글 단 글<span>{community.posts.filter((p) => p.commented).length}</span>
              </button>
              <button
                onClick={() => navigate('bookmarks')}
                className={view === 'bookmarks' ? 'selected' : ''}
              >
                <Bookmark size={17} />내 스크랩<span>{community.saved.length}</span>
              </button>
            </section>
            <section className="sidebar-boards panel">
              <h3>우리들의 게시판</h3>
              {boards.map((b) => (
                <button
                  key={b.id}
                  onClick={() => navigate(b.id)}
                  className={view === b.id ? 'selected' : ''}
                >
                  <BoardIcon id={b.id} size={17} />
                  {b.name}
                  <ChevronRight size={13} />
                </button>
              ))}
            </section>
            <div className="community-note">
              <span className="note-icon">
                <Sparkles size={20} />
              </span>
              <h3>AI가 처음이어도 괜찮아요</h3>
              <p>
                작은 호기심에서 시작하는
                <br />
                우리의 다음 이야기.
              </p>
              <button onClick={() => setModal('guide')}>
                ROKAI 알아보기 <ArrowUpRight size={14} />
              </button>
              <span className="note-decoration" aria-hidden="true">
                ✳
              </span>
            </div>
          </aside>
        }
        rightSidebar={
          <aside className="right-sidebar" aria-label="인기 글과 관심 키워드">
            <button className="primary-button new-post-button" onClick={startWrite}>
              <PenLine size={17} />새 이야기 쓰기
            </button>
            <section className="hot-card panel">
              <div className="sidebar-heading">
                <h2>
                  <Flame size={19} />
                  지금 뜨는 이야기
                </h2>
                <span>공감순</span>
              </div>
              <div className="hot-posts">
                {hotPosts.slice(0, 4).map((post, i) => (
                  <button key={post.id} onClick={() => openPost(post)} className="hot-post">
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
                  </button>
                ))}
              </div>
              <button className="hot-more" onClick={() => navigate('hot')}>
                인기 글 모두 보기
                <ChevronRight size={14} />
              </button>
            </section>
            <section className="keyword-card panel">
              <h2>요즘 관심 있는 키워드</h2>
              <p>관심사로 이야기를 찾아보세요</p>
              <div className="keywords">
                {['LLM', 'AI 에이전트', '오픈소스', '사이드 프로젝트', '파인튜닝', 'AI 개발자'].map(
                  (tag, i) => (
                    <button
                      className={i === 0 ? 'highlighted' : ''}
                      key={tag}
                      onClick={() => navigate('search', tag)}
                    >
                      # {tag}
                    </button>
                  ),
                )}
              </div>
            </section>
            <section className="guide-card">
              <span className="guide-art">
                <ShieldCheck size={25} />
              </span>
              <h3>
                좋은 커뮤니티는
                <br />
                함께 만들어 가는 거니까요.
              </h3>
              <p>
                서로의 생각을 존중하고,
                <br />
                지식과 경험을 나눠 주세요.
              </p>
              <button onClick={() => setModal('guide')}>
                커뮤니티 이용 가이드
                <ArrowUpRight size={14} />
              </button>
            </section>
            <div className="preview-note">
              <Info size={14} />
              <p>
                AI에 대한 호기심을 함께 나눠요.
                <br />
                글과 댓글은 로그인 후 작성할 수 있어요.
              </p>
            </div>
          </aside>
        }
      >
        {view === 'admin-members' ? (
          community.user?.role === 'ADMIN' && !needsProfile ? (
            <AdminMembers
              key={community.user.id}
              currentUser={community.user}
              onHome={() => navigate('home')}
              onCurrentUserChanged={community.refresh}
            />
          ) : (
            <section className="admin-access panel">
              <ShieldCheck size={32} />
              <h1>{community.loading ? '접근 권한 확인 중…' : '관리자 전용 페이지입니다'}</h1>
              <p>
                {community.error ||
                  (community.user
                    ? '회원 관리 권한이 있는 계정으로 접속해 주세요.'
                    : '관리자 Google 계정으로 로그인해 주세요.')}
              </p>
              {!community.loading && !community.user && (
                <button className="primary-button" onClick={() => setModal('profile')}>
                  로그인
                </button>
              )}
              {community.error && (
                <button className="secondary-button" onClick={() => void community.refresh()}>
                  다시 시도
                </button>
              )}
              <button className="text-button" onClick={() => navigate('home')}>
                홈으로 돌아가기
              </button>
            </section>
          )
        ) : (
          <>
            {community.error && (
              <div className="server-status" role="alert">
                <span>{community.error}</span>
                <button onClick={() => void community.refresh()}>다시 시도</button>
              </div>
            )}
            {community.loading && (
              <p className="loading-status" role="status">
                이야기를 불러오는 중…
              </p>
            )}
            <div className="mobile-quick-links" aria-label="빠른 메뉴">
              <button onClick={() => navigate('hot')}>
                <Flame size={14} />
                인기 글
              </button>
              <button onClick={() => navigate('mine')}>
                <List size={14} />내 글
              </button>
              <button onClick={() => navigate('comments')}>
                <MessageCircle size={14} />내 댓글
              </button>
              <button onClick={() => navigate('bookmarks')}>
                <Bookmark size={14} />
                스크랩
              </button>
            </div>
            {view === 'home' ? (
              <>
                <MainCarousel onOpen={openPost} />
                <button className="announcement" onClick={() => setModal('guide')}>
                  <span className="notice-label">공지</span>
                  <span>반가워요! ROKAI에서 새로운 AI 이야기를 시작해 보세요.</span>
                  <ChevronRight size={15} />
                </button>
                <div className="section-title board-section-title">
                  <div>
                    <h2>우리들의 이야기</h2>
                    <span className="section-subtitle">지금, 커뮤니티에서는</span>
                  </div>
                  <button className="write-small" onClick={startWrite}>
                    <PenLine size={14} />
                    글쓰기
                  </button>
                </div>
                <div className="board-grid">
                  {boards.map((board) => (
                    <BoardCard
                      key={board.id}
                      board={board}
                      posts={normalPosts.filter((p) => p.board === board.id)}
                      onBoard={() => navigate(board.id)}
                      onPost={openPost}
                    />
                  ))}
                </div>
                <section className="join-banner">
                  <span className="join-art" aria-hidden="true">
                    <MessageCircle size={29} />
                    <Sparkles size={19} />
                  </span>
                  <div>
                    <h3>혼자 고민하던 AI, 이제 함께 이야기해요.</h3>
                    <p>질문 하나, 경험 하나가 누군가에게는 큰 도움이 될 거예요.</p>
                  </div>
                  <button onClick={startWrite} aria-label="첫 이야기 쓰기">
                    <Plus size={20} />
                  </button>
                </section>
              </>
            ) : (
              <section className="post-list-section panel">
                <button className="back-link" onClick={() => navigate('home')}>
                  <ArrowLeft size={14} />
                  홈으로
                </button>
                <div className="list-heading">
                  <div>
                    <span className="eyebrow">ROKAI COMMUNITY</span>
                    <h1>{title}</h1>
                    <p>
                      {currentBoard?.description ||
                        (view === 'search'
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
                {view === 'ai' && (
                  <p className="board-policy">
                    <Info size={14} />
                    AI와 관련 없는 글은 운영 정책에 따라 이동 또는 제한될 수 있어요.
                  </p>
                )}
                <div className="list-toolbar">
                  <span>
                    전체 <b>{filtered.length}</b>개의 글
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
                    <button className="post-list-row" key={post.id} onClick={() => openPost(post)}>
                      <span className="list-post-tag">
                        {boards.find((b) => b.id === post.board)?.name} · {post.tag || '이야기'}
                      </span>
                      <h3>{post.title}</h3>
                      <p>{post.content.split('\n')[0]}</p>
                      <span className="list-post-meta">
                        <span>
                          {post.author} · {timeAgo(post.createdAt)}
                        </span>
                        <span>
                          <ThumbsUp size={13} />
                          {post.likes + 0}
                          <MessageCircle size={13} />
                          {post.commentCount}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
                {filtered.length === 0 && (
                  <div className="empty-state">
                    <Search size={32} />
                    <h3>
                      {view === 'search'
                        ? '일치하는 이야기를 찾지 못했어요'
                        : '아직 담긴 이야기가 없어요'}
                    </h3>
                    <p>
                      {view === 'search'
                        ? '다른 키워드나 조금 더 짧은 검색어를 사용해 보세요.'
                        : '마음에 드는 글을 읽고 첫 활동을 시작해 보세요.'}
                    </p>
                    <button className="secondary-button" onClick={() => navigate('home')}>
                      게시판 둘러보기
                    </button>
                  </div>
                )}
              </section>
            )}
            {community.posts.length < community.total && (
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
                  이전 글 더 불러오기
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
      {needsProfile && <ProfileSetup community={community} />}
      {!needsProfile && modal === 'profile' && (
        <AuthDialog
          community={community}
          onClose={() => setModal(null)}
          onManage={() => {
            setModal(null)
            setSelectedPost(null)
            navigate('admin-members')
          }}
        />
      )}
      {!needsProfile && modal === 'guide' && (
        <Modal title="반가워요, 여기는 ROKAI예요" onClose={() => setModal(null)}>
          <div className="guide-intro">
            <Sparkles size={30} />
            <h3>AI를 향한 호기심이 모이는 곳.</h3>
            <p>
              처음 만나는 AI부터 깊이 있는 기술 이야기까지,
              <br />
              누구나 편하게 질문하고 경험을 나눌 수 있어요.
            </p>
          </div>
          <div className="guide-board-list">
            {boards.map((b) => (
              <div key={b.id}>
                <BoardIcon id={b.id} />
                <div>
                  <h4>{b.name}</h4>
                  <p>{b.description}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="guidelines">
            <h4>
              <ShieldCheck size={16} />
              함께 지켜 주세요
            </h4>
            <p>
              서로 존중하는 언어를 사용하고, 자료를 공유할 때는 출처를 남겨 주세요. 홍보는
              홍보게시판에, AI와 무관한 이야기는 자유게시판에 올려 주세요. AI 게시판의 주제에 맞지
              않는 글은 관리자 조치 대상이 될 수 있습니다.
            </p>
          </div>
          <button className="primary-button full-width" onClick={() => setModal(null)}>
            좋아요, 함께할게요
          </button>
        </Modal>
      )}
      {!needsProfile && modal === 'write' && community.user && (
        <PostComposer
          community={community}
          board={currentBoard?.id || 'ai'}
          post={editingPost}
          onClose={() => setModal(null)}
          onSaved={(post) => {
            setModal(null)
            navigate(post.board)
            setToast(editingPost ? '글을 수정했어요.' : '새 이야기를 등록했어요.')
            setEditingPost(null)
          }}
        />
      )}
      {!needsProfile && currentPost && (
        <PostDetail
          post={currentPost}
          community={community}
          onClose={() => setSelectedPost(null)}
          onEdit={(post) => {
            setEditingPost(post)
            setSelectedPost(null)
            setModal('write')
          }}
          onLogin={() => {
            setSelectedPost(null)
            setModal('profile')
          }}
        />
      )}
      {view !== 'admin-members' && (
        <button className="mobile-compose" aria-label="글쓰기" onClick={startWrite}>
          <PenLine size={22} />
        </button>
      )}
    </>
  )
}
