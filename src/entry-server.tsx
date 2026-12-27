import { isSitePage } from './lib/sitePages'
import { renderToString } from 'react-dom/server'
import App from './App'
import { headHtml, metadata, safeJson, escapeHtml } from './seo/metadata'
import { postPath, publicPaths, readRoute, viewPaths } from './seo/routes'
import type { InitialPage } from './seo/types'
import type { Post, PublishedNews, SitePageContent } from './types'

type Config = { siteUrl: string; backendUrl: string }

export const staticPaths = [...new Set(Object.values(viewPaths))]
export const staticSiteUrl = import.meta.env.VITE_SITE_URL || ''
export const staticPublicPaths = publicPaths

// Only the UI shell is published. Member content is always fetched at runtime so
// deleting or hiding a post cannot leave its body in a public Pages artifact.
export function renderStatic(url: string, siteUrl: string) {
  const initial: InitialPage = {
    staticShell: true,
    renderedAt: Date.now(),
    url,
    siteUrl,
    posts: [],
    total: 0,
    status: readRoute(url).notFound ? 404 : 200,
  }
  return {
    head: headHtml(metadata(url, siteUrl)),
    html: renderToString(<App initial={initial} />),
    state: `<script id="rokai-initial" type="application/json">${safeJson(initial)}</script>`,
  }
}
class UpstreamError extends Error {
  constructor(public status: number) {
    super('Public API unavailable')
  }
}
async function publicApi<T>(path: string, config: Config): Promise<T> {
  // Only public GET endpoints are used here. Never forward visitor cookies or authorization.
  const response = await fetch(`${config.backendUrl}/api${path}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
    redirect: 'error',
  })
  if (!response.ok) throw new UpstreamError(response.status)
  return response.json()
}
export async function render(url: string, config: Config) {
  const route = readRoute(url)
  const initial: InitialPage = {
    renderedAt: Date.now(),
    url,
    siteUrl: config.siteUrl,
    posts: [],
    total: 0,
    status: route.notFound ? 404 : 200,
  }
  if (route.postId) {
    try {
      initial.post = await publicApi<Post>(`/posts/${encodeURIComponent(route.postId)}`, config)
    } catch (error) {
      initial.status =
        error instanceof UpstreamError && [400, 404].includes(error.status) ? 404 : 503
      initial.error =
        initial.status === 404
          ? '게시글이 없거나 삭제되었습니다.'
          : '게시글을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'
    }
  } else if (route.portfolioUsername) {
    try {
      initial.portfolio = await publicApi(
        `/portfolio/view/${encodeURIComponent(route.portfolioUsername)}`,
        config,
      )
    } catch (error) {
      initial.status = error instanceof UpstreamError && error.status === 404 ? 404 : 503
    }
  } else if (isSitePage(route.view)) {
    try {
      initial.sitePage = await publicApi<SitePageContent>(`/pages/${route.view}`, config)
    } catch {
      initial.status = 503
      initial.error = '안내 내용을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'
    }
  } else if (publicPaths.includes(route.path)) {
    try {
      const [page, news, popular] = await Promise.all([
        publicApi<{ posts: Post[]; total: number }>('/posts', config),
        route.path === '/'
          ? publicApi<PublishedNews>('/news/featured', config)
          : Promise.resolve(undefined),
        publicApi<{ posts: Post[]; total: number }>('/posts?popular=true', config),
      ])
      initial.posts = page.posts
      initial.total = page.total
      initial.news = news
      initial.popularPosts = popular.posts.filter((post) => post.likes >= 10)
      initial.popularTotal = popular.total
    } catch {
      initial.status = 503
      initial.error = '이야기를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'
    }
  }
  const meta = metadata(url, config.siteUrl, initial.post, initial.status !== 200)
  return {
    status: initial.status,
    noindex: meta.noindex,
    head: headHtml(meta),
    html: renderToString(<App initial={initial} />),
    state: `<script id="rokai-initial" type="application/json">${safeJson(initial)}</script>`,
  }
}
export async function sitemap(path: string, config: Config) {
  if (!config.siteUrl) return { status: 503, body: 'SITE_URL is not configured.' }
  const header = '<?xml version="1.0" encoding="UTF-8"?>'
  const urlset = (paths: string[]) =>
    header +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    paths.map((path) => `<url><loc>${escapeHtml(config.siteUrl + path)}</loc></url>`).join('') +
    '</urlset>'
  try {
    if (path === '/sitemaps/pages.xml') return { status: 200, body: urlset(publicPaths) }
    if (path === '/sitemap.xml') {
      const page = await publicApi<{ posts: Post[]; total: number }>('/posts', config)
      const count = Math.ceil(page.total / 50)
      // Backend currently limits offset to 1,000,000. Fail rather than silently omit posts.
      if (count > 20001) throw new Error('Sitemap capacity exceeded')
      const paths = [
        '/sitemaps/pages.xml',
        ...Array.from({ length: count }, (_, i) => `/sitemaps/posts-${i + 1}.xml`),
      ]
      return {
        status: 200,
        body:
          header +
          '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
          paths
            .map((p) => `<sitemap><loc>${escapeHtml(config.siteUrl + p)}</loc></sitemap>`)
            .join('') +
          '</sitemapindex>',
      }
    }
    const match = /^\/sitemaps\/posts-([1-9]\d*)\.xml$/.exec(path)
    if (!match || Number(match[1]) > 20001) return { status: 404, body: 'Not found' }
    const page = await publicApi<{ posts: Post[]; total: number }>(
      `/posts?offset=${(Number(match[1]) - 1) * 50}`,
      config,
    )
    if (!page.posts.length) return { status: 404, body: 'Not found' }
    return { status: 200, body: urlset(page.posts.map((post) => postPath(post.id))) }
  } catch {
    return { status: 503, body: 'Sitemap temporarily unavailable. Please retry later.' }
  }
}
