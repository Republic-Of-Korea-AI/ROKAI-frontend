import { ChatLauncher } from './ChatProvider'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronDown, Home, Search, UserRound } from 'lucide-react'
import logo from '../assets/images/ROKAI.png'
import { boards } from '../data'
import type { View } from '../types'
import './header.css'
import AppLink from './AppLink'
import NotificationBell from './NotificationBell'
import { viewPaths } from '../seo/routes'

export interface HeaderProps {
  view: View
  search: string
  nickname: string
  userId?: string
  pushReady?: boolean
  onOpenNotification: (postId: string) => void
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
  userId,
  pushReady = true,
  onOpenNotification,
  onNavigate,
  onSearchChange,
  onSearch,
  onOpenProfile,
}: HeaderProps) {
  const [boardsOpen, setBoardsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const boardActive =
    view === 'friends-board' || view === 'interests' || boards.some((board) => board.id === view)

  useEffect(() => setBoardsOpen(false), [view])
  useEffect(() => {
    if (!boardsOpen) return
    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && !dropdownRef.current?.contains(event.target)) {
        setBoardsOpen(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setBoardsOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('focusin', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('focusin', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [boardsOpen])

  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <AppLink
            className="brand"
            href="/"
            aria-label="ROKAI 홈"
            onNavigate={() => onNavigate('home')}
          >
            <img className="brand-logo" src={logo} alt="" width={48} height={48} />
            <span>
              ROK<span className="blue-text">AI</span>
            </span>
          </AppLink>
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
              placeholder="검색내용을 입력해주세요"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              maxLength={100}
            />
            <button type="submit" aria-label="검색하기">
              <ArrowRight size={17} />
            </button>
          </form>
          <div className="header-actions">
            <ChatLauncher />
            {userId && (
              <NotificationBell
                key={userId}
                userId={userId}
                pushReady={pushReady}
                onOpenPost={onOpenNotification}
                onOpenFriends={() => onNavigate('friends')}
              />
            )}
            <button className="login-button" onClick={onOpenProfile}>
              <UserRound size={16} />
              {nickname ? '내 정보' : '로그인'}
            </button>
          </div>
        </div>
      </header>
      <nav className="main-navigation" aria-label="메인 메뉴">
        <div className="navigation-inner">
          <AppLink
            className={`nav-item${view === 'home' ? ' active' : ''}`}
            aria-current={view === 'home' ? 'page' : undefined}
            href={viewPaths.home}
            onNavigate={() => onNavigate('home')}
          >
            <Home size={16} />홈
          </AppLink>
          <div className="board-dropdown" ref={dropdownRef}>
            <button
              ref={triggerRef}
              className={`nav-item${boardActive ? ' active' : ''}`}
              aria-expanded={boardsOpen}
              aria-controls="board-navigation"
              onClick={() => setBoardsOpen((open) => !open)}
            >
              게시판 <ChevronDown size={14} className={boardsOpen ? 'chevron-open' : ''} />
            </button>
            <div id="board-navigation" className="board-dropdown-panel" hidden={!boardsOpen}>
              {boards.map((board) => (
                <AppLink
                  href={viewPaths[board.id]}
                  key={board.id}
                  className={view === board.id ? 'active' : ''}
                  aria-current={view === board.id ? 'page' : undefined}
                  onNavigate={() => {
                    setBoardsOpen(false)
                    triggerRef.current?.focus()
                    onNavigate(board.id)
                  }}
                >
                  {board.name}
                </AppLink>
              ))}
              <AppLink
                href="/boards/friends"
                className={view === 'friends-board' ? 'active' : ''}
                aria-current={view === 'friends-board' ? 'page' : undefined}
                onNavigate={() => {
                  setBoardsOpen(false)
                  onNavigate('friends-board')
                }}
              >
                친구 게시판
              </AppLink>
              <AppLink
                href="/interests"
                className={view === 'interests' ? 'active' : ''}
                aria-current={view === 'interests' ? 'page' : undefined}
                onNavigate={() => {
                  setBoardsOpen(false)
                  triggerRef.current?.focus()
                  onNavigate('interests')
                }}
              >
                개인 관심분야 게시판
              </AppLink>
            </div>
          </div>
          <AppLink
            className={`nav-item${view === 'seminars' ? ' active' : ''}`}
            aria-current={view === 'seminars' ? 'page' : undefined}
            href={viewPaths.seminars}
            onNavigate={() => onNavigate('seminars')}
          >
            세미나
          </AppLink>
          <AppLink
            className={`nav-item${view === 'friends' ? ' active' : ''}`}
            aria-current={view === 'friends' ? 'page' : undefined}
            href={viewPaths.friends}
            onNavigate={() => onNavigate('friends')}
          >
            친구
          </AppLink>
        </div>
      </nav>
    </>
  )
}
