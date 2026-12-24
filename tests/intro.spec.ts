import { expect, test } from '@playwright/test'

const key = 'rokai-intro-hidden-until'
test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => {
    const path = new URL(route.request().url()).pathname
    const body =
      path === '/api/auth/me'
        ? { user: null }
        : path === '/api/news/featured'
          ? { articles: [], updatedAt: null, revision: 0 }
          : { posts: [], total: 0 }
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })
  })
})

test('소개 이미지와 키보드 닫기, 체크하지 않으면 다음 방문에 표시', async ({ page }, info) => {
  await page.goto('/')
  const dialog = page.getByRole('dialog', { name: 'ROKAI 커뮤니티 소개' })
  await expect(dialog).toBeVisible()
  const img = dialog.getByRole('img')
  await expect(img).toBeVisible()
  await expect
    .poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0))
    .toBe(true)
  const close = dialog.getByRole('button', { name: '닫기', exact: true })
  await expect(close).toBeInViewport()
  await expect(dialog.getByRole('checkbox')).toBeInViewport()
  await page.keyboard.press('Tab')
  await expect.poll(() => dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  await page.screenshot({ path: `test-results/intro-${info.project.name}.png` })
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('header a[href="/"]').first()).toBeFocused()
  await page.reload()
  await expect(dialog).toBeVisible()
  await close.click()
  await expect(dialog).toHaveCount(0)
})

test('6시간 숨김 저장, 새로고침 유지, 만료 후 재표시 및 체크 해제', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-24T03:00:00Z'))
  await page.goto('/')
  const dialog = page.getByRole('dialog', { name: 'ROKAI 커뮤니티 소개' })
  await dialog.getByRole('checkbox', { name: '6시간 동안 보지 않기' }).check()
  const until = await page.evaluate((key) => Number(localStorage.getItem(key)), key)
  expect(until).toBe(Date.parse('2026-12-24T09:00:00Z'))
  await dialog.getByRole('button', { name: '닫기', exact: true }).click()
  await page.clock.setFixedTime(new Date(until - 1))
  await page.reload()
  await expect(page.locator('.interest-panel fieldset')).toBeEnabled()
  await expect(dialog).toHaveCount(0)
  await page.clock.setFixedTime(new Date(until))
  await page.reload()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('checkbox').check()
  await dialog.getByRole('checkbox').uncheck()
  expect(await page.evaluate((key) => localStorage.getItem(key), key)).toBeNull()
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(dialog).toBeVisible()
})

test('스토리지 차단 시에도 팝업을 닫을 수 있음', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Blocked', 'SecurityError')
    }
  })
  await page.goto('/')
  const dialog = page.getByRole('dialog', { name: 'ROKAI 커뮤니티 소개' })
  await dialog.getByRole('checkbox').check()
  await expect(dialog.getByRole('status')).toContainText('브라우저 저장이 차단')
  await dialog.getByRole('button', { name: '닫기', exact: true }).click()
  await expect(dialog).toHaveCount(0)
})

test('첫 로그인 회원정보 입력 중에는 소개 팝업이 겹치지 않음', async ({ page }) => {
  await page.route('**/api/auth/me', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        user: {
          id: 'new-user',
          nickname: '새 회원',
          role: 'MEMBER',
          email: 'new@example.com',
          profileCompleted: false,
        },
      }),
    }),
  )
  await page.goto('/')
  await expect(page.getByRole('dialog', { name: 'ROKAI 회원 정보 입력' })).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'ROKAI 커뮤니티 소개' })).toHaveCount(0)
})

test('팝업 상단 드래그와 화면 경계·창 크기 변경', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', '마우스 드래그 검증')
  await page.goto('/')
  const dialog = page.getByRole('dialog', { name: 'ROKAI 커뮤니티 소개' })
  await expect(dialog).toBeVisible()
  await expect
    .poll(() => dialog.getByRole('img').evaluate((el: HTMLImageElement) => el.complete))
    .toBe(true)
  const before = (await dialog.boundingBox())!
  expect(before.x).toBeLessThan(150)
  expect(before.y).toBeCloseTo(120, 0)
  await page.mouse.move(before.x + 100, before.y + 30)
  await page.mouse.down()
  await page.mouse.move(before.x + 250, before.y - 50, { steps: 8 })
  await page.mouse.up()
  const after = (await dialog.boundingBox())!
  expect(after.x - before.x).toBeCloseTo(150, 0)
  expect(after.y - before.y).toBeCloseTo(-80, 0)
  await page.mouse.move(after.x + 100, after.y + 30)
  await page.mouse.down()
  await page.mouse.move(1438, 1098, { steps: 8 })
  await page.mouse.up()
  const edge = (await dialog.boundingBox())!
  expect(edge.x + edge.width).toBeLessThanOrEqual(1428)
  expect(edge.y + edge.height).toBeLessThanOrEqual(1088)
  await page.setViewportSize({ width: 600, height: 700 })
  await expect
    .poll(async () => {
      const box = (await dialog.boundingBox())!
      return box.x >= 12 && box.y >= 12 && box.x + box.width <= 588 && box.y + box.height <= 688
    })
    .toBe(true)
  await dialog.getByRole('button', { name: '소개 팝업 닫기' }).click()
  await expect(dialog).toHaveCount(0)
})
