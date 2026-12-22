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
  terms: {
    title: '이용약관',
    description:
      '정식 서비스 이용약관을 준비하고 있습니다. 서비스 공개 전 이곳에서 안내해 드리겠습니다.',
  },
  privacy: {
    title: '개인정보처리방침',
    description:
      '정식 개인정보처리방침을 준비하고 있습니다. Google 로그인 시 회원 식별 정보와 프로필을, 커뮤니티 이용 시 작성한 글과 댓글을 서버에 저장합니다. 정식 공개 전 상세 처리방침을 안내하겠습니다.',
  },
  youth: {
    title: '청소년보호정책',
    description:
      '청소년보호정책을 준비하고 있습니다. 정식 서비스 공개 전 운영 기준과 담당 연락처를 안내하겠습니다.',
  },
  notices: {
    title: '공지사항',
    description:
      'ROKAI에 오신 것을 환영합니다. Google 계정으로 로그인한 후 게시판에서 질문과 경험을 나눠 보세요. 예시 게시글은 실제 뉴스나 모집 공고가 아닙니다.',
  },
  contact: {
    title: '문의하기',
    description:
      '공식 문의 채널을 준비하고 있습니다. 문의를 접수할 수 있게 되면 이곳에 안내하겠습니다.',
  },
} as const

type FooterPage = keyof typeof footerPages

export default function Footer({ onOpenGuide }: { onOpenGuide: () => void }) {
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
            <li>
              <button onClick={() => setActivePage('terms')}>이용약관</button>
            </li>
            <li>
              <button className="footer-emphasis" onClick={() => setActivePage('privacy')}>
                개인정보처리방침
              </button>
            </li>
            <li>
              <button onClick={() => setActivePage('youth')}>청소년보호정책</button>
            </li>
            <li>
              <button onClick={onOpenGuide}>커뮤니티이용규칙</button>
            </li>
            <li>
              <button onClick={() => setActivePage('notices')}>공지사항</button>
            </li>
            <li>
              <button onClick={() => setActivePage('contact')}>문의하기</button>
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
