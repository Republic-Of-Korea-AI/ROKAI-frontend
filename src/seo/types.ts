import type { Post, PublishedNews } from '../types'
export interface InitialPage {
  renderedAt: number
  url: string
  siteUrl: string
  posts: Post[]
  total: number
  popularPosts?: Post[]
  popularTotal?: number
  post?: Post
  news?: PublishedNews
  status: number
  error?: string
}
