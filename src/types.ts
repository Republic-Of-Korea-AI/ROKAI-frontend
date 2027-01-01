export type BoardId = 'ai' | 'news' | 'promo' | 'free' | 'contests' | 'jobs'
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
  | 'friends-board'
  | 'community-info'
  | 'developer-info'
  | 'contact'
  | 'terms'
  | 'privacy'
  | 'youth'
  | 'admin-members'
  | 'admin-news'
  | 'admin-competitions'
  | 'admin-jobs'
  | 'activity-report'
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
export interface SelfProfile {
  user: User
  nicknameChangeAvailableAt: string | null
  canChangeNickname: boolean
}
export interface ProfileInput {
  nickname: string
  realName: string | null
  birthDate: string | null
  gender: 'MALE' | 'FEMALE' | 'OTHER' | 'UNSPECIFIED'
}
export interface Comment {
  likes?: number
  liked?: boolean
  parentId?: string | null
  avatarUrl?: string | null
  status?: 'pending'
  id: string
  authorId: string
  author: string
  content: string
  createdAt: string
}
export interface Attachment {
  id: string
  name: string
  contentType: string
  size: number
  pages: number
  url: string
}

export interface Post {
  views?: number
  avatarUrl?: string | null
  saveState?: 'pending' | 'failed'
  id: string
  board: BoardId
  authorId?: string
  title: string
  content: string
  contentHtml?: string | null
  attachments?: Attachment[]
  author: string
  createdAt: string
  likes: number
  commentCount: number
  comments: Comment[]
  hidden?: boolean
  liked?: boolean
  saved?: boolean
  commented?: boolean
}
export interface PostInput {
  board: BoardId
  title: string
  content: string
  contentHtml?: string | null
  attachmentIds?: string[]
}
export interface Board {
  id: BoardId
  name: string
  description: string
  color: string
}

export interface NewsArticle {
  imageUrl?: string | null
  id: string
  title: string
  url: string
  summary: string
  publisher: string
  publishedAt: string | null
  updatedAt: string | null
}
export interface NewsCandidate extends NewsArticle {
  imageStatus?: 'AVAILABLE' | 'UNAVAILABLE' | 'UNCHECKED'
  imageReason?: string | null
  imageCheckedAt?: string | null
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

export type SitePageKey =
  'community-info' | 'developer-info' | 'contact' | 'terms' | 'privacy' | 'youth'
export interface SitePageContent {
  attachments?: Attachment[]
  key: SitePageKey
  html: string
  revision: number
  updatedAt: string | null
}

export interface Seminar {
  id: string
  title: string
  category: 'ROKAI' | 'EXTERNAL'
  format: 'ONLINE' | 'OFFLINE' | 'HYBRID'
  startsAt: string
  endsAt: string
  organizer: string
  location: string
  fee: string
  registrationUrl: string
  status: 'OPEN' | 'CLOSED'
  tags: string[]
  contentHtml: string
  joined: boolean
  participantCount: number
  attachments: Attachment[]
}
