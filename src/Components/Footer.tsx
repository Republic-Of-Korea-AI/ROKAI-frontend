import AppLink from './AppLink'
import { policyPages, sitePages } from '../lib/sitePages'
import { viewPaths } from '../seo/routes'
import type { View } from '../types'
import { useState } from 'react'
import Modal from './Modal'
import './footer.css'

// 실제 운영 정보가 확정되면 이곳에 추가합니다. 미등록 정보는 표시하지 않습니다.
const serviceInfo = {
  name: 'ROKAI',
  description: 'AI를 이야기하는 우리들의 공간',
  audience: '대한민국 AI 커뮤니티',
}

const footerPages = {
  notices: {
    title: '공지사항',
    description:
      'ROKAI에 오신 것을 환영합니다. Google 계정으로 로그인한 후 게시판에서 질문과 경험을 나눠 보세요. 예시 게시글은 실제 뉴스나 모집 공고가 아닙니다.',
  },
} as const

type FooterPage = keyof typeof footerPages

export default function Footer({ onNavigate }: { onNavigate: (view: View) => void }) {
  const [activePage, setActivePage] = useState<FooterPage | null>(null)
  const page = activePage ? footerPages[activePage] : null

  return (
    <footer className="site-footer" aria-label="ROKAI 서비스 정보">
      <div className="footer-inner">
        <h2 className="footer-service-name">{serviceInfo.name}</h2>
        <ul className="footer-service-info" aria-label="서비스 소개">
          <li>{serviceInfo.description}</li>
          <li>{serviceInfo.audience}</li>
        </ul>
        <nav className="footer-navigation" aria-label="서비스 안내">
          <ul>
            {policyPages.map((key) => (
              <li key={key}>
                <AppLink
                  className={key === 'privacy' ? 'footer-emphasis' : undefined}
                  href={viewPaths[key]}
                  onNavigate={() => onNavigate(key)}
                >
                  {sitePages[key].title}
                </AppLink>
              </li>
            ))}
            <li>
              <button onClick={() => setActivePage('notices')}>공지사항</button>
            </li>
            <li>
              <AppLink href={viewPaths.contact} onNavigate={() => onNavigate('contact')}>
                문의하기
              </AppLink>
            </li>
            <li>
              <span className="footer-copyright">© {serviceInfo.name}</span>
            </li>
          </ul>
        </nav>
      </div>
      {page && (
        <Modal title={page.title} onClose={() => setActivePage(null)}>
          <div className="footer-dialog-content">
            <p>{page.description}</p>
            <button className="primary-button" onClick={() => setActivePage(null)}>
              확인
            </button>
          </div>
        </Modal>
      )}
    </footer>
  )
}
