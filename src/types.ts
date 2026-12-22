export type BoardId = 'ai' | 'news' | 'promo' | 'free'
export type View = 'home' | BoardId | 'search' | 'mine' | 'comments' | 'bookmarks' | 'hot'
export interface User {
  id: string
  nickname: string
  email: string
  role: 'MEMBER' | 'ADMIN'
  banned: boolean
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
