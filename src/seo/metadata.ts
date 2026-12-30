import { sitePages } from '../lib/sitePages'
import type { Post } from '../types'
import { boards } from '../data'
import { postPath, publicPaths, readRoute, viewPaths } from './routes'
import logo from '../assets/images/ROKAI.png'

const description =
  '대한민국 AI 커뮤니티 ROKAI. 인공지능 질문과 개발 경험, 최신 AI 뉴스와 프로젝트 소식을 함께 나누세요.'
export function metadata(url: string, siteUrl: string, post?: Post, failed = false) {
  const route = readRoute(url)
  const board = boards.find((item) => item.id === route.view)
  const labels: Record<string, string> = {
    home: '대한민국 AI 커뮤니티',
    'activity-report': '분석보고서 뽑기',
    hot: '인기게시판',
    interests: '개인 관심분야 게시판',
    'friends-board': '친구 게시판',
    'community-info': '커뮤니티 정보',
    'developer-info': '개발자 정보',
    contact: '문의하기',
    terms: sitePages.terms.title,
    privacy: sitePages.privacy.title,
    youth: sitePages.youth.title,
    seminars: '세미나',
    friends: '친구',
    search: '검색 결과',
    mine: '내가 쓴 글',
    profile: '내 프로필',
    comments: '내 댓글',
    bookmarks: '내 스크랩',
    'admin-news': '뉴스 관리',
    'admin-competitions': '공모전 관리',
    'admin-jobs': '채용 관리',
    'admin-members': '회원 관리',
  }
  const missing = route.notFound || (route.postId && !post)
  const title = `${missing ? '페이지를 찾을 수 없습니다' : post?.title || board?.name || labels[route.view]} | ROKAI`
  const summary = (
    post?.content ||
    board?.description ||
    (route.view === 'hot' ? '좋아요 10개 이상을 받은 ROKAI 인기게시글을 만나보세요.' : description)
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
  const path = post ? postPath(post.id) : route.path
  const canonical = siteUrl ? `${siteUrl}${path}` : undefined
  const noindex =
    !!post?.hidden ||
    !siteUrl ||
    failed ||
    !!missing ||
    (!post && !publicPaths.includes(route.path))
  // Share the header logo; Vite's content hash changes its URL when the image changes.
  const image = siteUrl ? new URL(logo, `${siteUrl}/`).href : undefined
  const structured: Record<string, unknown>[] = []
  if (!noindex && canonical) {
    if (post) {
      structured.push({
        '@context': 'https://schema.org',
        '@type': 'DiscussionForumPosting',
        headline: post.title,
        text: post.content,
        datePublished: post.createdAt,
        author: { '@type': 'Person', name: post.author },
        url: canonical,
        mainEntityOfPage: canonical,
        publisher: { '@type': 'Organization', name: 'ROKAI', url: siteUrl },
      })
      structured.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: '홈', item: `${siteUrl}/` },
          {
            '@type': 'ListItem',
            position: 2,
            name: boards.find((b) => b.id === post.board)?.name,
            item: `${siteUrl}${viewPaths[post.board]}`,
          },
          { '@type': 'ListItem', position: 3, name: post.title, item: canonical },
        ],
      })
    } else if (route.view === 'home') {
      structured.push({
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: 'ROKAI',
        alternateName: '대한민국 AI 커뮤니티',
        url: canonical,
        description,
        inLanguage: 'ko-KR',
      })
      structured.push({
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: 'ROKAI',
        url: canonical,
        logo: image,
      })
    }
  }
  return {
    title,
    description: summary,
    canonical,
    noindex,
    image,
    structured,
    type: post ? 'article' : 'website',
  }
}
export function safeJson(value: unknown) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}
export function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
  )
}
export function headHtml(meta: ReturnType<typeof metadata>) {
  const tag = (name: string, value: string, property = false) =>
    `<meta data-rokai-seo ${property ? 'property' : 'name'}="${name}" content="${escapeHtml(value)}">`
  return (
    `<title data-rokai-seo>${escapeHtml(meta.title)}</title>` +
    tag('description', meta.description) +
    tag('robots', meta.noindex ? 'noindex, follow' : 'index, follow, max-image-preview:large') +
    (meta.canonical
      ? `<link data-rokai-seo rel="canonical" href="${escapeHtml(meta.canonical)}">` +
        tag('og:url', meta.canonical, true)
      : '') +
    tag('og:site_name', 'ROKAI', true) +
    tag('og:locale', 'ko_KR', true) +
    tag('og:type', meta.type, true) +
    tag('og:title', meta.title, true) +
    tag('og:description', meta.description, true) +
    tag('twitter:card', 'summary_large_image') +
    tag('twitter:title', meta.title) +
    tag('twitter:description', meta.description) +
    (meta.image
      ? tag('og:image', meta.image, true) +
        tag('og:image:alt', 'ROKAI 대한민국 AI 커뮤니티', true) +
        tag('twitter:image', meta.image)
      : '') +
    meta.structured
      .map((data) => `<script data-rokai-seo type="application/ld+json">${safeJson(data)}</script>`)
      .join('')
  )
}
