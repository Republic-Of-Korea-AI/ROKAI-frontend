export type SectionKey =
  | 'about'
  | 'role'
  | 'education'
  | 'skills'
  | 'projects'
  | 'articles'
  | 'qa'
  | 'contributions'
  | 'stats'
  | 'timeline'
  | 'contact'
export const sectionLabels: Record<SectionKey, string> = {
  about: '자기소개',
  role: '희망 직무',
  education: '학력 및 경력',
  skills: '기술 스택',
  projects: '프로젝트 경험',
  articles: '기술 게시글',
  qa: '기술 질문 및 답변',
  contributions: '커뮤니티 기여 활동',
  stats: '활동 통계',
  timeline: '학습 타임라인',
  contact: '연락처 및 외부 링크',
}
export interface PortfolioAsset {
  id: string
  sourceId: string
  name: string
  contentType: string
  size: number
  url: string
}
export interface PortfolioLink {
  label: string
  url: string
}
export interface Activity {
  kind: 'post' | 'comment'
  id: string
  postId: string
  title: string
  body: string
  category: 'projects' | 'articles' | 'qa' | 'contributions'
  createdAt: string
  likes: number
  hashtags: string[]
  links: PortfolioLink[]
  attachments: PortfolioAsset[]
}
export interface PortfolioDocument {
  version: 1
  name: string
  headline: string
  sections: { key: SectionKey; enabled: boolean; content: string }[]
  links: PortfolioLink[]
  activities: Activity[]
  theme: {
    template: 'minimal' | 'developer' | 'researcher'
    accent: string
    background: string
    font: 'sans' | 'serif' | 'mono'
    layout: 'single' | 'split'
  }
  capturedAt: string
}
export interface Portfolio {
  username: string
  document: PortfolioDocument | null
  revision: number
  published: boolean
  publishedRevision: number | null
  updatedAt: string | null
}
export interface SourceProfile {
  nickname: string
  joinedAt: string
  posts: number
  comments: number
  likes: number
}
export interface SourcePage {
  items: Activity[]
  hasMore: boolean
  nextOffset: number
}
export const activityKey = (a: Activity) => `${a.kind}:${a.id}`
export function emptyPortfolio(name = ''): PortfolioDocument {
  return {
    version: 1,
    name,
    headline: '',
    sections: (Object.keys(sectionLabels) as SectionKey[]).map((key) => ({
      key,
      enabled: ['about', 'projects', 'articles', 'stats', 'contact'].includes(key),
      content: '',
    })),
    links: [],
    activities: [],
    theme: {
      template: 'minimal',
      accent: '#3565f2',
      background: '#ffffff',
      font: 'sans',
      layout: 'single',
    },
    capturedAt: new Date().toISOString(),
  }
}
export const allAssets = (doc: PortfolioDocument) => [
  ...new Map(doc.activities.flatMap((a) => a.attachments).map((a) => [a.id, a])).values(),
]
export function activityDay(date: string) {
  const time = Date.parse(date)
  return Number.isFinite(time) ? new Date(time + 9 * 3600000).toISOString().slice(0, 10) : ''
}
export function statistics(doc: PortfolioDocument) {
  const months = new Map<string, { posts: number; comments: number }>(),
    days = new Map<string, number>(),
    keywords = new Map<string, number>()
  let posts = 0,
    comments = 0,
    likes = 0
  for (const a of doc.activities) {
    const day = activityDay(a.createdAt)
    if (day) {
      days.set(day, (days.get(day) || 0) + 1)
      const month = day.slice(0, 7),
        value = months.get(month) || { posts: 0, comments: 0 }
      value[a.kind === 'post' ? 'posts' : 'comments']++
      months.set(month, value)
    }
    if (a.kind === 'post') {
      posts++
      likes += a.likes
      for (const tag of new Set(a.hashtags)) keywords.set(tag, (keywords.get(tag) || 0) + 1)
    } else comments++
  }
  return {
    posts,
    comments,
    likes,
    months: [...months].sort(([a], [b]) => a.localeCompare(b)),
    days,
    keywords: [...keywords].sort((a, b) => b[1] - a[1]).slice(0, 15),
  }
}

// Disabled sections remain in the private draft only, never in downloads/public snapshots.
export function shareableDocument(doc: PortfolioDocument): PortfolioDocument {
  const sections = doc.sections.filter((s) => s.enabled)
  const enabled = new Set(sections.map((s) => s.key))
  return {
    ...doc,
    sections,
    links: enabled.has('contact') ? doc.links : [],
    activities: doc.activities.filter((a) => enabled.has(a.category)),
  }
}
