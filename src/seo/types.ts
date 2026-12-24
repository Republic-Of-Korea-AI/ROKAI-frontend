import type { Post, PublishedNews, SitePageContent } from '../types'
export interface InitialPage {
  renderedAt: number
  url: string
  siteUrl: string
  posts: Post[]
  total: number
  popularPosts?: Post[]
  popularTotal?: number
  sitePage?: SitePageContent
  post?: Post
  news?: PublishedNews
  status: number
  error?: string
}
