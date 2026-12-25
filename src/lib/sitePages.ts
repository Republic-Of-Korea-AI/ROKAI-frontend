import type { SitePageKey } from '../types'

export const sitePages: Record<SitePageKey, { title: string; description: string }> = {
  'community-info': {
    title: '커뮤니티 정보',
    description: 'ROKAI 소개와 커뮤니티 이용 안내입니다.',
  },
  'developer-info': { title: '개발자 정보', description: 'ROKAI를 만드는 개발자를 소개합니다.' },
  contact: { title: '문의하기', description: 'ROKAI 서비스 문의 안내입니다.' },
  terms: { title: '이용약관', description: 'ROKAI 서비스 이용약관입니다.' },
  privacy: { title: '개인정보처리방침', description: 'ROKAI 개인정보처리방침입니다.' },
  youth: { title: '청소년보호정책', description: 'ROKAI 청소년보호정책입니다.' },
}
export const policyPages = ['terms', 'privacy', 'youth'] as const
export function isSitePage(view: string): view is SitePageKey {
  return Object.prototype.hasOwnProperty.call(sitePages, view)
}
