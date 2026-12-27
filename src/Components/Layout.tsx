import type { ReactNode } from 'react'
import Header from './Header'
import type { HeaderProps } from './Header'
import Footer from './Footer'
import './layout.css'

interface LayoutProps {
  header: HeaderProps
  onPost: (post: { id: string }) => void
  leftSidebar: ReactNode
  rightSidebar: ReactNode
  children: ReactNode
  fullWidth?: boolean
}

export default function Layout({
  header,
  onPost,
  leftSidebar,
  rightSidebar,
  children,
  fullWidth = false,
}: LayoutProps) {
  return (
    <div className="site-layout">
      <a className="skip-link" href="#main-content">
        본문 바로가기
      </a>
      <Header {...header} />
      <div className={`page-layout${fullWidth ? ' page-layout-full' : ''}`}>
        {!fullWidth && leftSidebar}
        <main id="main-content" className="main-content" tabIndex={-1}>
          {children}
        </main>
        {!fullWidth && rightSidebar}
      </div>
      <Footer onNavigate={header.onNavigate} onPost={onPost} />
    </div>
  )
}
