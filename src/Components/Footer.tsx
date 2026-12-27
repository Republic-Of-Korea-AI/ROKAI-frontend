import AppLink from './AppLink'
import { policyPages, sitePages } from '../lib/sitePages'
import { viewPaths } from '../seo/routes'
import type { View } from '../types'
import { useRef, useState } from 'react'
import { api } from '../lib/api'
import LoadingSpinner from './LoadingSpinner'
import Modal from './Modal'
import './footer.css'

// 실제 운영 정보가 확정되면 이곳에 추가합니다. 미등록 정보는 표시하지 않습니다.
const serviceInfo = {
  name: 'ROKAI',
  description: 'AI를 이야기하는 우리들의 공간',
  audience: '대한민국 AI 커뮤니티',
}

export default function Footer({
  onNavigate,
  onPost,
}: {
  onNavigate: (view: View) => void
  onPost: (post: { id: string }) => void
}) {
  const [noticeMessage, setNoticeMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const opening = useRef(false)
  async function openFirstNotice() {
    if (opening.current) return
    opening.current = true
    setLoading(true)
    setNoticeMessage('')
    try {
      const posts = await api<{ id: string }[]>('/posts/announcements')
      if (posts[0]) onPost(posts[0])
      else setNoticeMessage('현재 등록된 공지사항이 없습니다.')
    } catch (error) {
      setNoticeMessage((error as Error).message)
    } finally {
      opening.current = false
      setLoading(false)
    }
  }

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
              <button disabled={loading} onClick={() => void openFirstNotice()}>
                공지사항
              </button>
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
      {loading && <LoadingSpinner label="공지사항을 불러오는 중…" />}
      {noticeMessage && (
        <Modal title="공지사항" onClose={() => setNoticeMessage('')}>
          <div className="footer-dialog-content">
            <p>{noticeMessage}</p>
            <button className="primary-button" onClick={() => setNoticeMessage('')}>
              확인
            </button>
          </div>
        </Modal>
      )}
    </footer>
  )
}
