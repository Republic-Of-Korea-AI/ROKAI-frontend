import { ArrowRight, Home, Search, UserRound } from 'lucide-react'
import { boards } from '../data'
import type { View } from '../types'
import './header.css'

export interface HeaderProps {
  view: View
  search: string
  nickname: string
  onNavigate: (view: View) => void
  onSearchChange: (value: string) => void
  onSearch: (query: string) => void
  onOpenGuide: () => void
  onOpenProfile: () => void
}

export default function Header({
  view,
  search,
  nickname,
  onNavigate,
  onSearchChange,
  onSearch,
  onOpenGuide,
  onOpenProfile,
}: HeaderProps) {
  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <a
            className="brand"
            href="#view=home"
            aria-label="ROKAI 홈"
            onClick={(e) => {
              e.preventDefault()
              onNavigate('home')
            }}
          >
            <span className="brand-symbol">
              R<span />
            </span>
            <span>
              ROK<span className="blue-text">AI</span>
            </span>
          </a>
          <span className="brand-description">AI를 이야기하는 우리들의 공간</span>
          <form
            className="header-search"
            onSubmit={(event) => {
              event.preventDefault()
              onSearch(search.trim())
            }}
            role="search"
          >
            <Search size={17} />
            <input
              aria-label="게시글 검색"
              placeholder="궁금한 AI 이야기를 검색해 보세요"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              maxLength={100}
            />
            <button type="submit" aria-label="검색하기">
              <ArrowRight size={17} />
            </button>
          </form>
          <div className="header-actions">
            <button className="header-guide" onClick={onOpenGuide}>
              커뮤니티 가이드
            </button>
            <button className="login-button" onClick={onOpenProfile}>
              <UserRound size={16} />
              {nickname ? '내 정보' : '로그인'}
            </button>
          </div>
        </div>
      </header>
      <nav className="main-navigation" aria-label="메인 메뉴">
        <div className="navigation-inner">
          <button className={view === 'home' ? 'active' : ''} onClick={() => onNavigate('home')}>
            <Home size={16} />홈
          </button>
          {boards.map((board) => (
            <button
              key={board.id}
              className={view === board.id ? 'active' : ''}
              onClick={() => onNavigate(board.id)}
            >
              {board.name}
            </button>
          ))}
          <span className="nav-note">
            <span />
            새로운 생각이 연결되는 곳
          </span>
        </div>
      </nav>
    </>
  )
}
