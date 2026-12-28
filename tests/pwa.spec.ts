import { test, expect, type Page } from '@playwright/test'
test.skip(process.env.PLAYWRIGHT_PRODUCTION !== '1', 'Service worker is production-only')
async function setup(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
  await page.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const json =
      path === '/api/auth/me'
        ? { user: null }
        : path === '/api/posts'
          ? { posts: [], total: 0 }
          : path === '/api/news/featured'
            ? { articles: [], revision: 0, updatedAt: null }
            : path === '/api/pwa-probe'
              ? { method: route.request().method() }
              : []
    await route.fulfill({ json })
  })
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
}
test('install manifest, network requests and offline recovery keep private responses out of caches', async ({
  page,
  context,
}) => {
  await setup(page)
  const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  expect(href).toBe('/manifest.webmanifest')
  const manifest = await (await page.request.get(href!)).json()
  expect(manifest.display).toBe('standalone')
  expect(manifest.icons).toHaveLength(3)
  const result = await page.evaluate(async () => {
    const response = await fetch('/api/pwa-probe', {
      method: 'POST',
      body: 'test',
      headers: { 'X-CSRF-TOKEN': 'test' },
    })
    return response.json()
  })
  expect(result.method).toBe('POST')
  const cached = await page.evaluate(async () => {
    const keys = await caches.keys()
    return (
      await Promise.all(
        keys.map(async (key) =>
          (await (await caches.open(key)).keys()).map((r) => new URL(r.url).pathname),
        ),
      )
    ).flat()
  })
  expect(cached).toEqual(['/_offline.html'])
  await context.setOffline(true)
  await page.goto('/activity-report')
  await expect(page.getByRole('heading', { name: '인터넷 연결을 확인해 주세요' })).toBeVisible()
  await context.setOffline(false)
  await page.getByRole('link', { name: '홈 다시 열기' }).click()
  await expect(page.getByRole('heading', { name: 'ROKAI 대한민국 AI 커뮤니티' })).toBeAttached()
})
