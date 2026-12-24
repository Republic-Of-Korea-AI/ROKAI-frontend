export type BoardId = 'ai' | 'news' | 'promo' | 'free'
export type View =
  | 'home'
  | BoardId
  | 'seminars'
  | 'friends'
  | 'search'
  | 'mine'
  | 'profile'
  | 'comments'
  | 'bookmarks'
  | 'hot'
  | 'interests'
  | 'following'
  | 'community-info'
  | 'developer-info'
  | 'contact'
  | 'admin-members'
  | 'admin-news'
export interface User {
  id: string
  nickname: string
  email: string
  role: 'MEMBER' | 'ADMIN'
  banned: boolean
  avatarUrl?: string | null
  profileCompleted: boolean
  realName?: string | null
  birthDate?: string | null
  gender?: ProfileInput['gender'] | null
}
export interface ProfileInput {
  nickname: string
  realName: string
  birthDate: string
  gender: 'MALE' | 'FEMALE' | 'OTHER' | 'UNSPECIFIED'
}
export interface Comment {
  id: string
  authorId: string
  author: string
  content: string
  createdAt: string
}
export interface Post {
  id: string
  board: BoardId
  authorId?: string
  title: string
  content: string
  author: string
  createdAt: string
  likes: number
  commentCount: number
  comments: Comment[]
  hidden?: boolean
  liked?: boolean
  saved?: boolean
  commented?: boolean
  tag?: string
  image?: string
}
export interface PostInput {
  board: BoardId
  title: string
  content: string
}
export interface Board {
  id: BoardId
  name: string
  description: string
  color: string
}

export interface NewsArticle {
  id: string
  title: string
  url: string
  summary: string
  publisher: string
  publishedAt: string | null
  updatedAt: string | null
}
export interface NewsCandidate extends NewsArticle {
  dateEvidence: string
  rank: number
}
export interface PublishedNews {
  articles: NewsArticle[]
  updatedAt: string | null
  revision: number
}
export interface NewsAdminState {
  search: {
    id: string
    searchDate: string
    searchedAt: string
    model: string
    candidates: NewsCandidate[]
  } | null
  published: PublishedNews
  searchConfigured: boolean
  model: string
  searchInProgress: boolean
}
