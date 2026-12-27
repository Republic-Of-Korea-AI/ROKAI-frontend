import { test, expect, type Page } from '@playwright/test'
import { seoulDate } from '../src/lib/news'

const pixel = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  'base64',
)
async function setup(page: Page) {
  const now = new Date().toISOString()
  const candidates = Array.from({ length: 4 }, (_, index) => ({
    id: String(index + 1),
    title: `대표 사진 테스트 기사 ${index + 1}`,
    publisher: '테스트 뉴스',
    url: `https://publisher.example/${index + 1}`,
    summary: '',
    publishedAt: now,
    updatedAt: null,
    dateEvidence: 'RSS',
    rank: index + 1,
    imageStatus:
      index === 0 || index === 3 ? 'AVAILABLE' : index === 1 ? 'UNAVAILABLE' : 'UNCHECKED',
    imageUrl: index === 0 || index === 3 ? `/api/admin/news/${index + 1}/image` : null,
    imageReason: index === 1 ? '기사 대표 이미지 없음' : null,
    imageCheckedAt: now,
  }))
  let published = {
    articles: candidates.map((c) => ({
      ...c,
      imageUrl: c.imageUrl ? `/api/news/images/${c.id}` : null,
    })),
    updatedAt: now,
    revision: 0,
  }
  let refreshed = 0
  const state = () => ({
    search: { id: 'search', searchDate: seoulDate(), searchedAt: now, model: 'RSS', candidates },
    published,
    model: 'RSS',
    searchConfigured: true,
    searchInProgress: false,
  })
  await page.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname
    const reply = (json: unknown, status = 200) => route.fulfill({ json, status })
    if (path === '/api/auth/me')
      return reply({
        user: { id: 'admin', nickname: '관리자', role: 'ADMIN', profileCompleted: true },
      })
    if (path === '/api/auth/csrf') return reply({ token: 'csrf', headerName: 'X-CSRF-TOKEN' })
    if (path === '/api/auth/interests') return reply({ interests: [] })
    if (path === '/api/notifications') return reply({ notifications: [], unreadCount: 0 })
    if (path === '/api/notifications/stream')
      return route.fulfill({ contentType: 'text/event-stream', body: ':ready\n\n' })
    if (path === '/api/chat/socket-ticket') return reply({ message: 'test' }, 503)
    if (path === '/api/posts') return reply({ posts: [], total: 0 })
    if (path.endsWith('/preview')) return reply([])
    if (path === '/api/posts/announcements') return reply([])
    if (path === '/api/news/featured') return reply(published)
    if (path === '/api/admin/news') return reply(state())
    if (path === '/api/admin/news/images/refresh') {
      refreshed++
      await new Promise((resolve) => setTimeout(resolve, 250))
      candidates[1].imageStatus = 'AVAILABLE'
      candidates[1].imageUrl = '/api/admin/news/2/image'
      candidates[1].imageCheckedAt = new Date().toISOString()
      candidates[1].imageReason = null
      return reply(state())
    }
    if (path === '/api/admin/news/publish') {
      const input = req.postDataJSON()
      published = {
        articles: input.candidateIds.map((id: string) => {
          const c = candidates.find((c) => c.id === id)!
          return { ...c, imageUrl: c.imageUrl ? `/api/news/images/${id}` : null }
        }),
        updatedAt: now,
        revision: 1,
      }
      return reply(published)
    }
    if (/\/image$|\/images\/\d+$/.test(path)) {
      if (path.includes('/4/')) return reply({}, 404)
      if (path.endsWith('/4')) return reply({}, 404)
      return route.fulfill({ contentType: 'image/png', body: pixel })
    }
    return reply({}, 404)
  })
  return { candidates, refreshed: () => refreshed }
}

test('메인은 저장된 기사 사진을 사용하고 누락·로딩 실패는 회색으로 표시', async ({
  page,
}, info) => {
  await setup(page)
  await page.goto('/')
  const section = page.getByRole('region', { name: '오늘의 AI' })
  const hero = section.locator('.feature')
  await expect(hero.locator('img')).toHaveAttribute('src', '/api/news/images/1')
  await expect
    .poll(() => hero.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0)
  await expect(section.locator('.feature-small .news-image.is-unavailable')).toHaveCount(3)
  await expect(section.locator('img[src^="/images/"]')).toHaveCount(0)
  await expect(section.locator('.feature-small .news-image').first()).toHaveCSS(
    'background-color',
    'rgb(226, 228, 231)',
  )
  await section.screenshot({ path: `test-results/news-image-main-${info.project.name}.png` })
})

test('대표 사진이 없으면 큰 기사도 단색 회색 배경으로 표시', async ({ page }) => {
  const state = await setup(page)
  await page.route('**/api/news/featured', (route) =>
    route.fulfill({
      json: {
        articles: state.candidates.map((c) => ({ ...c, imageUrl: null })),
        updatedAt: null,
        revision: 0,
      },
    }),
  )
  await page.goto('/')
  await expect(page.locator('.feature > .news-image.is-unavailable')).toHaveCSS(
    'background-color',
    'rgb(115, 119, 125)',
  )
  await expect(page.locator('.feature-shade')).toHaveCSS('display', 'none')
  await expect(page.locator('.feature h3')).toContainText('대표 사진 테스트 기사 1')
})

test('관리자는 수집 가능·불가·미확인과 실패를 보고 재확인 후 네 기사를 선정', async ({
  page,
}, info) => {
  const state = await setup(page)
  await page.goto('/news')
  const cards = page.locator('.news-candidate')
  await expect(cards).toHaveCount(4)
  await expect(cards.nth(0)).toContainText('사진 가져오기 가능')
  await expect(cards.nth(1)).toContainText('사진 가져오기 불가 · 회색 배경')
  await expect(cards.nth(1)).toContainText('기사 대표 이미지 없음')
  await expect(cards.nth(2)).toContainText('사진 미확인')
  await cards.nth(3).scrollIntoViewIfNeeded()
  await expect(cards.nth(3)).toContainText('사진 표시 실패 · 회색 배경')
  // Existing publication preselects four. Keep a deliberate partial selection during refresh.
  await cards.nth(2).getByRole('checkbox').uncheck()
  await page.getByRole('button', { name: '사진 다시 확인', exact: true }).click()
  await expect(page.getByRole('button', { name: '사진 확인 중…', exact: true })).toBeDisabled()
  await expect(cards.nth(1)).toContainText('사진 가져오기 가능')
  expect(state.refreshed()).toBe(1)
  await expect(cards.nth(2).getByRole('checkbox')).not.toBeChecked()
  await cards.nth(2).getByRole('checkbox').check()
  await page.screenshot({
    path: `test-results/news-image-admin-${info.project.name}.png`,
    fullPage: true,
  })
  await page.getByRole('button', { name: '선택한 4개 메인에 적용', exact: true }).click()
  await expect(page.locator('.news-success')).toContainText(
    '선택한 4개 뉴스를 메인 화면에 적용했습니다.',
  )
  await page.getByRole('button', { name: '메인 화면 보기', exact: true }).click()
  await expect(page.locator('.feature-small img').first()).toHaveAttribute(
    'src',
    '/api/news/images/2',
  )
})
