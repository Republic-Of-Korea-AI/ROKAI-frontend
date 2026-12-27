import type { View } from '../types'

export const viewPaths: Record<View, string> = {
  home: '/',
  'portfolio-create': '/portfolio/create',
  portfolio: '/portfolio',
  ai: '/ai',
  news: '/boards/news',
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
}
export const publicPaths = [
  '/',
  '/ai',
  '/boards/news',
  '/promo',
  '/free',
  '/hot',
  '/community-info',
  '/terms',
  '/privacy',
  '/youth',
]
export const memberPath = (id: string) => `/members/${encodeURIComponent(id)}`
export const postPath = (id: string) => `/posts/${encodeURIComponent(id)}`
export function readRoute(input: string) {
  const url = new URL(input, 'http://localhost')
  const path = url.pathname.replace(/\/+$/, '') || '/'
  const portfolioMatch = /^\/portfolio\/([a-z0-9][a-z0-9-]{2,39})$/.exec(path)
  const portfolioUsername =
    portfolioMatch && portfolioMatch[1] !== 'create' ? portfolioMatch[1] : null
  const memberMatch = /^\/members\/([a-zA-Z0-9-]+)$/.exec(path)
  const postMatch = /^\/posts\/([a-zA-Z0-9-]+)$/.exec(path)
  const entry = Object.entries(viewPaths).find(([, value]) => value === path)
  return {
    view: (portfolioUsername
      ? 'portfolio'
      : memberMatch
        ? 'profile'
        : entry?.[0] || 'home') as View,
    portfolioUsername,
    query: url.searchParams.get('q') || '',
    memberId: memberMatch?.[1] || null,
    postId: postMatch?.[1] || null,
    notFound: !entry && !postMatch && !memberMatch && !portfolioUsername,
    path,
  }
}
