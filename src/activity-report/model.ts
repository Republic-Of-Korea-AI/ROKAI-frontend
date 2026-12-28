export type Source = {
  key: string
  kind: 'post' | 'comment'
  title: string
  text: string
  createdAt: string
  truncated: boolean
}
export type Snapshot = {
  nickname: string
  days: number
  from: string
  capturedAt: string
  stats: { posts: number; comments: number; likes: number }
  months: { month: string; posts: number; comments: number }[]
  sources: Source[]
  sampled: boolean
}
export type Finding = { title: string; description: string; evidenceIds: string[] }
export type Analysis = {
  summary: string
  tendencies: Finding[]
  strengths: Finding[]
  growthAreas: Finding[]
  nextSteps: Finding[]
  limitations: string[]
}
export type Report = {
  id: string
  status: 'RUNNING' | 'READY' | 'FAILED'
  createdAt: string
  completedAt: string | null
  model: string
  error: string | null
  snapshot: Snapshot
  analysis: Analysis | null
}
export type ReportSummary = Pick<Report, 'id' | 'status' | 'createdAt' | 'error'> & { days: number }
export type Eligibility = {
  canGenerate: boolean
  reason: 'ACCOUNT_TOO_NEW' | 'DAILY_LIMIT' | 'INSUFFICIENT_ACTIVITY' | null
  availableAt: string | null
  postCount: number
  commentCount: number
  requiredPosts: number
  requiredComments: number
}
export type History = {
  configured: boolean
  model: string
  reports: ReportSummary[]
  eligibility: Eligibility
}
export const periodLabel = (days: number) => (days ? `최근 ${days}일` : '전체 기간')
export const dateLabel = (date: string) =>
  new Date(date).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })
