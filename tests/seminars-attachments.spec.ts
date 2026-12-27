import { expect, test, type Page } from '@playwright/test'
import type { Attachment, Seminar } from '../src/types'
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAHUlEQVR4nGMUCVjwn4ECwESJ5lEDRg0YNWAwGQAAaygCI+iL2fsAAAAASUVORK5CYII=',
  'base64',
)
function samplePdf() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 5 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 6 0 R >>',
    '<< /Length 23 >>\nstream\n0 0 1 rg 20 20 80 80 re f\nendstream',
    '<< /Length 23 >>\nstream\n1 0 0 rg 20 20 80 80 re f\nendstream',
  ]
  let result = '%PDF-1.4\n',
    offsets = [0]
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(result))
    result += `${index + 1} 0 obj\n${object}\nendobj\n`
  })
  const xref = Buffer.byteLength(result)
  result +=
    'xref\n0 7\n0000000000 65535 f \n' +
    offsets
      .slice(1)
      .map((n) => `${String(n).padStart(10, '0')} 00000 n \n`)
      .join('') +
    `trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return Buffer.from(result)
}
const pdf = samplePdf()
async function setup(page: Page, role: 'ADMIN' | 'MEMBER' | 'GUEST' = 'ADMIN') {
  let seminars: Seminar[] = [],
    counter = 0,
    post: any = null
  const uploads = new Map<string, Attachment>(),
    bound = new Set<string>()
  const uploadedBytes = new Map<string, Buffer>()
  await page.addInitScript(() =>
    localStorage.setItem('rokai-intro-hidden-until', String(Date.now() + 21600000)),
  )
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname,
      method = req.method()
    const send = (json: unknown, status = 200) => route.fulfill({ json, status })
    if (path === '/api/auth/me')
      return send({
        user:
          role === 'GUEST'
            ? null
            : {
                id: 'member-1',
                nickname: '테스트 회원',
                role,
                profileCompleted: true,
                banned: false,
              },
      })
    if (path === '/api/auth/csrf') return send({ token: 'csrf', headerName: 'X-CSRF-TOKEN' })
    if (path === '/api/auth/interests') return send({ interests: [] })
    if (path.endsWith('/preview')) return send([])
    if (path === '/api/posts/announcements') return send([])
    if (path === '/api/news/featured') return send({ articles: [], revision: 0 })
    if (path === '/api/notifications') return send({ notifications: [], unreadCount: 0 })
    if (path === '/api/notifications/stream')
      return route.fulfill({ contentType: 'text/event-stream', body: ': ready\n\n' })
    if (path === '/api/attachments' && method === 'POST') {
      expect(req.headers()['x-csrf-token']).toBe('csrf')
      const isPdf = req.postDataBuffer()?.includes(Buffer.from('%PDF-'))
      const body = req.postDataBuffer()!
      const start = body.indexOf(Buffer.from('RIFF'))
      if (!isPdf) {
        expect(body.toString('latin1')).toContain('image/webp')
        expect(start).toBeGreaterThan(0)
        expect(body.subarray(start + 8, start + 12).toString()).toBe('WEBP')
      }
      const bytes = isPdf ? pdf : body.subarray(start, start + 8 + body.readUInt32LE(start + 4))
      const id = 'file-' + ++counter,
        file = {
          id,
          name: isPdf ? 'slides.pdf' : 'photo.webp',
          contentType: isPdf ? 'application/pdf' : 'image/webp',
          size: bytes.length,
          pages: isPdf ? 2 : 1,
          url: `/api/attachments/${id}/file`,
        }
      uploads.set(id, file)
      uploadedBytes.set(id, bytes)
      return send(file, 201)
    }
    const fileMatch = /^\/api\/attachments\/([^/]+)\/file$/.exec(path)
    if (fileMatch) {
      const file = uploads.get(fileMatch[1])
      if (!file) return send({}, 404)
      return route.fulfill({
        contentType: file.contentType,
        body: uploadedBytes.get(file.id)!,
      })
    }
    if (path.startsWith('/api/attachments/') && method === 'DELETE') {
      const id = path.split('/').pop()!
      if (!bound.has(id)) uploads.delete(id)
      return route.fulfill({ status: 204 })
    }
    if (path === '/api/admin/seminars' && method === 'POST') {
      if (role !== 'ADMIN') return send({}, 403)
      const body = req.postDataJSON()
      body.attachmentIds.forEach((id: string) => bound.add(id))
      const seminar = {
        ...body,
        id: 'seminar-1',
        attachments: body.attachmentIds.map((id: string) => uploads.get(id)),
        joined: false,
        participantCount: 0,
      }
      seminars.push(seminar)
      return send(seminar, 201)
    }
    if (path.startsWith('/api/admin/seminars/') && method === 'PUT') {
      const body = req.postDataJSON()
      seminars = seminars.map((s) => ({
        ...s,
        ...body,
        attachments: body.attachmentIds.map((id: string) => uploads.get(id)),
      }))
      return send(seminars[0])
    }
    if (path.startsWith('/api/admin/seminars/') && method === 'DELETE') {
      seminars = []
      return route.fulfill({ status: 204 })
    }
    if (path.endsWith('/participation')) {
      seminars = seminars.map((s) => ({ ...s, joined: req.postDataJSON().enabled }))
      return send(seminars[0])
    }
    if (path === '/api/seminars') {
      const category = url.searchParams.get('category')
      const filtered = seminars.filter((s) =>
        category === 'joined'
          ? s.joined
          : category === 'rokai'
            ? s.category === 'ROKAI'
            : category === 'external'
              ? s.category === 'EXTERNAL'
              : true,
      )
      return send({ seminars: filtered, total: filtered.length })
    }
    if (path === '/api/posts' && method === 'POST') {
      const body = req.postDataJSON()
      body.attachmentIds.forEach((id: string) => bound.add(id))
      post = {
        ...body,
        id: 'post-1',
        authorId: 'member-1',
        author: '테스트 회원',
        createdAt: new Date().toISOString(),
        comments: [],
        likes: 0,
        commentCount: 0,
        attachments: body.attachmentIds.map((id: string) => uploads.get(id)),
      }
      return send(post, 201)
    }
    if (path === '/api/posts/post-1' && method === 'PATCH') {
      const body = req.postDataJSON()
      post = {
        ...post,
        ...body,
        attachments: body.attachmentIds.map((id: string) => uploads.get(id)),
      }
      return send(post)
    }
    if (path === '/api/posts/post-1') return send(post)
    if (path === '/api/posts') return send({ posts: post ? [post] : [], total: post ? 1 : 0 })
    return send({}, 404)
  })
}
async function attach(page: Page) {
  await page.getByLabel('사진 또는 PDF 선택').setInputFiles([
    { name: 'photo.png', mimeType: 'image/png', buffer: png },
    { name: 'slides.pdf', mimeType: 'application/pdf', buffer: pdf },
  ])
  await expect(page.getByRole('button', { name: 'slides.pdf 제거' })).toBeVisible()
  await expect(page.getByText('파일을 업로드하고 있습니다.', { exact: true })).toHaveCount(0)
}
async function verifyGallery(page: Page) {
  const gallery = page.getByRole('region', { name: '첨부파일 보기' })
  await expect(gallery.locator('img')).toBeVisible()
  await expect(gallery.locator('.attachment-controls')).toContainText('1 / 3')
  await gallery.getByRole('button', { name: '다음 첨부 페이지' }).click()
  await expect(gallery.getByRole('img', { name: 'slides.pdf 1페이지' })).toBeVisible({
    timeout: 15000,
  })
  await gallery.getByRole('button', { name: '다음 첨부 페이지' }).click()
  await expect(gallery.getByRole('img', { name: 'slides.pdf 2페이지' })).toBeVisible({
    timeout: 15000,
  })
  await expect(gallery.getByRole('button', { name: '다음 첨부 페이지' })).toBeDisabled()
  await expect(gallery.getByRole('link', { name: 'slides.pdf 다운로드' })).toHaveAttribute(
    'download',
    'slides.pdf',
  )
}
test('관리자 세미나 등록·첨부 캐러셀·수정·참여·삭제', async ({ page }, info) => {
  await setup(page)
  await page.goto('/seminars')
  await page.getByRole('button', { name: '세미나 등록', exact: true }).click()
  const form = page.getByRole('region', { name: '세미나 등록', exact: true })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await form.getByLabel('세미나 제목', { exact: true }).fill('검증용 세미나')
  await form.getByLabel('시작 일시 (한국 시간)', { exact: true }).fill('2099-01-01T10:00')
  await form.getByLabel('종료 일시 (한국 시간)', { exact: true }).fill('2099-01-01T12:00')
  await form.getByLabel('주최', { exact: true }).fill('운영팀')
  await form.getByLabel('장소 또는 온라인 진행 안내', { exact: true }).fill('온라인')
  await form.getByLabel('참가비', { exact: true }).fill('무료')
  await form
    .getByRole('textbox', { name: '세미나 소개', exact: true })
    .fill('실제 API로 저장할 세미나 소개')
  await attach(page)
  await form.getByRole('button', { name: '등록하기', exact: true }).click()
  await page.getByRole('heading', { name: '검증용 세미나', exact: true }).click()
  await verifyGallery(page)
  await page.screenshot({
    path: `/tmp/rokai-seminar-gallery-${info.project.name}.png`,
    fullPage: true,
  })
  await page.getByRole('button', { name: '참여 목록에 추가', exact: true }).click()
  await page.getByRole('tab', { name: '참여한 세미나', exact: true }).click()
  await page.getByRole('heading', { name: '검증용 세미나', exact: true }).click()
  await page.getByRole('button', { name: '세미나 수정', exact: true }).click()
  await page.getByLabel('세미나 제목', { exact: true }).fill('수정된 세미나')
  await page.getByRole('button', { name: '수정 완료', exact: true }).click()
  await page.reload()
  await page.getByRole('heading', { name: '수정된 세미나', exact: true }).click()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: '세미나 삭제', exact: true }).click()
  await expect(page.getByText('등록된 세미나가 없습니다.', { exact: true })).toBeVisible()
})
for (const board of ['/ai', '/boards/news', '/promo', '/free'])
  test(`일반 회원 ${board} 사진·PDF 업로드와 수정`, async ({ page }) => {
    await setup(page, 'MEMBER')
    await page.goto(board)
    await page.getByRole('main').getByRole('button', { name: '글쓰기', exact: true }).click()
    await page.getByLabel('제목', { exact: true }).fill('첨부파일 테스트')
    await page.getByRole('textbox', { name: '내용', exact: true }).fill('사진과 자료')
    await attach(page)
    await page.getByRole('button', { name: '등록하기', exact: true }).click()
    await page
      .getByRole('main')
      .getByRole('heading', { name: '첨부파일 테스트', exact: true })
      .click()
    await verifyGallery(page)
    await page.reload()
    await expect(page.getByRole('region', { name: '첨부파일 보기' })).toBeVisible()
    await page.getByRole('button', { name: '글 수정', exact: true }).click()
    await page.getByRole('button', { name: 'slides.pdf 제거' }).click()
    await page.getByRole('button', { name: '수정 완료', exact: true }).click()
    await page
      .getByRole('main')
      .getByRole('heading', { name: '첨부파일 테스트', exact: true })
      .click()
    await expect(page.locator('.attachment-controls')).toContainText('1 / 1')
  })
for (const role of ['MEMBER', 'GUEST'] as const)
  test(`${role} 세미나 등록 숨김`, async ({ page }) => {
    await setup(page, role)
    await page.goto('/seminars')
    await expect(page.getByRole('heading', { name: '세미나', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: '세미나 등록', exact: true })).toHaveCount(0)
    await page.getByRole('tab', { name: '참여한 세미나', exact: true }).click()
    if (role === 'GUEST')
      await expect(
        page.getByText('로그인 후 참여한 세미나를 확인할 수 있습니다.', { exact: true }),
      ).toBeVisible()
  })
