import type { Portfolio } from '../portfolio/model'
import type { Post, PublishedNews, SitePageContent } from '../types'
export interface InitialPage {
  staticShell?: boolean
  renderedAt: number
  url: string
  siteUrl: string
  posts: Post[]
  total: number
  popularPosts?: Post[]
  popularTotal?: number
  portfolio?: Portfolio
  sitePage?: SitePageContent
  post?: Post
  news?: PublishedNews
  status: number
  error?: string
}
