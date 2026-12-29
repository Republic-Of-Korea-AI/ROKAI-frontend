import type { Board } from './types'

export const boards: Board[] = [
  {
    id: 'free',
    name: '자유게시판',
    description: 'AI 밖의 이야기까지, 편하게 나누는 일상.',
    color: 'green',
  },
  {
    id: 'ai',
    name: 'AI 게시판',
    description: 'AI에 대한 질문과 발견, 함께 나눠요.',
    color: 'blue',
  },
  {
    id: 'news',
    name: '소프트웨어 게시판',
    description: '소프트웨어 개발 경험과 유용한 정보를 함께 나눠요.',
    color: 'violet',
  },
  {
    id: 'promo',
    name: '홍보게시판',
    description: '여러분의 서비스와 도전을 소개해 주세요.',
    color: 'orange',
  },
  {
    id: 'contests',
    name: '공모전 게시판',
    description: '공모전과 해커톤 소식, 도전의 경험을 함께 나눠요.',
    color: 'orange',
  },
  {
    id: 'jobs',
    name: '채용 게시판',
    description: '채용 소식과 커리어 기회를 함께 나눠요.',
    color: 'green',
  },
]
export function timeAgo(date: string, now = Date.now()) {
  const minutes = Math.max(0, Math.floor((now - new Date(date).getTime()) / 60000))
  if (minutes < 1) return '방금 전'
  if (minutes < 60) return `${minutes}분 전`
  if (minutes < 1440) return `${Math.floor(minutes / 60)}시간 전`
  return new Intl.DateTimeFormat('ko-KR', {
    month: 'numeric',
    day: 'numeric',
    timeZone: 'Asia/Seoul',
  }).format(new Date(date))
}
