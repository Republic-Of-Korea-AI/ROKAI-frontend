import type { View } from '../types'

export const viewPaths: Record<View, string> = {
  home: '/',
  'activity-report': '/activity-report',
  ai: '/ai',
  news: '/software',
  contests: '/contests',
  jobs: '/jobs',
  promo: '/promo',
  free: '/free',
  seminars: '/seminars',
  friends: '/friends',
  search: '/search',
  mine: '/mine',
  profile: '/profile',
  comments: '/comments',
  bookmarks: '/bookmarks',
  hot: '/hot',
  interests: '/interests',
  'friends-board': '/boards/friends',
  'community-info': '/community-info',
  'developer-info': '/developer-info',
  contact: '/contact',
  terms: '/terms',
  privacy: '/privacy',
  youth: '/youth',
  'admin-members': '/admin-members',
  'admin-news': '/news',
  'admin-competitions': '/admin-competitions',
  'admin-jobs': '/admin-jobs',
}
export const publicPaths = [
  '/',
  '/ai',
  '/software',
  '/contests',
  '/jobs',
  '/promo',
  '/free',
  '/hot',
  '/community-info',
  '/terms',
  '/privacy',
  '/youth',
]
export const legacyBoardPaths: Record<string, string> = {
  '/boards/news': '/software',
  '/boards': '/',
}
export const memberPath = (id: string) => `/members/${encodeURIComponent(id)}`
export const postPath = (id: string) => `/posts/${encodeURIComponent(id)}`
export function readRoute(input: string) {
  const url = new URL(input, 'http://localhost')
  const requestedPath = url.pathname.replace(/\/+$/, '') || '/'
  const path = legacyBoardPaths[requestedPath] || requestedPath
  const memberMatch = /^\/members\/([a-zA-Z0-9-]+)$/.exec(path)
  const postMatch = /^\/posts\/([a-zA-Z0-9-]+)$/.exec(path)
  const entry = Object.entries(viewPaths).find(([, value]) => value === path)
  return {
    view: (memberMatch ? 'profile' : entry?.[0] || 'home') as View,
    query: url.searchParams.get('q') || '',
    memberId: memberMatch?.[1] || null,
    postId: postMatch?.[1] || null,
    notFound: !entry && !postMatch && !memberMatch,
    path,
  }
}
