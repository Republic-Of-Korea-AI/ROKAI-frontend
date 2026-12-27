import {
  activityDay,
  shareableDocument,
  sectionLabels,
  statistics,
  type PortfolioDocument,
  type PortfolioLink,
} from './model'
export const escape = (value: unknown) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )
export function safeLink(value: string) {
  try {
    const u = new URL(value)
    return !/[\x00-\x1f\x7f]/.test(value) &&
      !u.username &&
      !u.password &&
      (['http:', 'https:'].includes(u.protocol) || (u.protocol === 'mailto:' && !u.search))
      ? u.href
      : ''
  } catch {
    return ''
  }
}
const links = (values: PortfolioLink[]) =>
  values
    .map((l) =>
      safeLink(l.url)
        ? `<a href="${escape(safeLink(l.url))}" target="_blank" rel="noopener noreferrer">${escape(l.label || l.url)}</a>`
        : '',
    )
    .join(' ')
const text = (s: string) => `<p class="prose">${escape(s)}</p>`
const svg = (label: string, width: number, height: number, inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escape(label)}"><title>${escape(label)}</title>${inner}</svg>`
export function graphs(doc: PortfolioDocument) {
  const data = statistics(doc),
    accent = /^#[\da-f]{6}$/i.test(doc.theme.accent) ? doc.theme.accent : '#3565f2'
  const months = data.months.slice(-12),
    max = Math.max(1, ...months.map(([, m]) => m.posts + m.comments))
  const bars = months
    .map(([month, m], i) => {
      const x = 60 + i * 42,
        p = (m.posts / max) * 110,
        c = (m.comments / max) * 110
      return `<rect x="${x}" y="${140 - p}" width="14" height="${p}" fill="${accent}"/><rect x="${x + 15}" y="${140 - c}" width="14" height="${c}" fill="#73859f"/><text x="${x}" y="158" font-size="8">${escape(month)}</text><text x="${x}" y="${135 - p}" font-size="9">${m.posts}</text><text x="${x + 15}" y="${135 - c}" font-size="9">${m.comments}</text>`
    })
    .join('')
  const monthly = svg(
    '월별 게시글·댓글 작성 수 (최근 활동 12개월)',
    600,
    175,
    `<text x="10" y="18" font-size="12">게시글 · 댓글</text>${bars}`,
  )
  const end = Date.parse((activityDay(doc.capturedAt) || '1970-01-01') + 'T00:00:00Z'),
    start = end - 364 * 86400000
  const weekday = new Date(start).getUTCDay()
  const cells = Array.from({ length: 365 }, (_, i) => {
    const day = new Date(start + i * 86400000).toISOString().slice(0, 10),
      count = data.days.get(day) || 0
    const x = 34 + Math.floor((i + weekday) / 7) * 10,
      y = 28 + ((i + weekday) % 7) * 10
    return `<rect x="${x}" y="${y}" width="8" height="8" rx="1" fill="${count ? accent : '#e9edf4'}" opacity="${count ? Math.min(1, 0.35 + count * 0.15) : 1}"><title>${day}: ${count}개</title></rect>`
  }).join('')
  const heatmap = svg(
    '저장 기준일 이전 365일 활동 히트맵',
    600,
    125,
    `<text x="10" y="16" font-size="12">날짜별 활동 · 한국 시간</text>${cells}<text x="34" y="118" font-size="10">${new Date(start).toISOString().slice(0, 10)} — ${new Date(end).toISOString().slice(0, 10)}</text>`,
  )
  const keywordMax = Math.max(1, ...data.keywords.map(([, n]) => n))
  const keywords = svg(
    '게시글 해시태그별 작성 빈도',
    600,
    Math.max(45, data.keywords.length * 26 + 25),
    data.keywords
      .map(
        ([k, n], i) =>
          `<text x="5" y="${i * 26 + 20}" font-size="11">${escape(k)}</text><rect x="170" y="${i * 26 + 6}" width="${(n / keywordMax) * 370}" height="17" fill="${accent}"/><text x="${178 + (n / keywordMax) * 370}" y="${i * 26 + 20}" font-size="11">${n}</text>`,
      )
      .join(''),
  )
  return `<div class="metrics"><div><strong>${data.posts}</strong>게시글</div><div><strong>${data.comments}</strong>댓글</div><div><strong>${data.likes}</strong>받은 좋아요</div></div><p class="muted">선택한 활동 기준 · ${escape(activityDay(doc.capturedAt))} 저장 데이터</p>${data.months.length ? monthly : '<p>선택한 활동이 없습니다.</p>'}${heatmap}${data.keywords.length ? keywords : '<p class="muted">선택한 게시글에 해시태그가 없습니다.</p>'}`
}
// This renderer accepts structured data only. Every text/attribute is escaped; no user HTML or script is injected.
export function renderPortfolio(doc: PortfolioDocument, assets: Record<string, string> = {}) {
  doc = shareableDocument(doc)
  const accent = /^#[\da-f]{6}$/i.test(doc.theme.accent) ? doc.theme.accent : '#3565f2',
    background = /^#[\da-f]{6}$/i.test(doc.theme.background) ? doc.theme.background : '#ffffff'
  const font =
    (
      {
        sans: 'Arial,"Apple SD Gothic Neo",sans-serif',
        serif: 'Georgia,"Batang",serif',
        mono: 'Consolas,"D2Coding",monospace',
      } as const
    )[doc.theme.font] || 'sans-serif'
  const template = ['minimal', 'developer', 'researcher'].includes(doc.theme.template)
    ? doc.theme.template
    : 'minimal'
  const sections = doc.sections
    .filter((s) => s.enabled)
    .map((s) => {
      const activities = doc.activities
        .filter((a) => a.category === s.key)
        .map((a) => {
          const media = a.attachments
            .map((f) => {
              const url = assets[f.id],
                valid =
                  url &&
                  (/^(data:(image\/(png|jpeg|webp)|application\/pdf);base64,|blob:)/.test(url) ||
                    /^assets\/[\w.-]+$/.test(url))
              if (!valid)
                return `<p class="muted">${escape(f.name)} · 미리보기 준비 중 또는 첨부파일 접근 불가</p>`
              return f.contentType.startsWith('image/')
                ? `<figure><img src="${escape(url)}" alt="${escape(f.name)}" loading="lazy"/><figcaption>${escape(f.name)}</figcaption></figure>`
                : `<a href="${escape(url)}" download="${escape(f.name)}">📎 ${escape(f.name)}</a>`
            })
            .join('')
          return `<article><p class="muted">${a.kind === 'comment' ? '내가 작성한 댓글' : '게시글'} · ${escape(activityDay(a.createdAt))}</p><h3>${escape(a.title)}</h3>${text(a.body)}<p class="tags">${a.hashtags.map((t) => '#' + escape(t)).join(' ')}</p><div class="links">${links(a.links)}</div>${media}</article>`
        })
        .join('')
      const timeline =
        s.key === 'timeline'
          ? `<ol class="timeline">${[...doc.activities]
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .map(
                (a) =>
                  `<li><time>${escape(activityDay(a.createdAt))}</time><span>${escape(a.title)}</span></li>`,
              )
              .join('')}</ol>`
          : ''
      return `<section><h2>${escape(sectionLabels[s.key] || s.key)}</h2>${s.content ? text(s.content) : ''}${activities}${s.key === 'stats' ? graphs(doc) : ''}${timeline}${s.key === 'contact' ? `<div class="links">${links(doc.links)}</div>` : ''}</section>`
    })
    .join('')
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data: blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escape(doc.name || '나의 포트폴리오')}</title><style>
*{box-sizing:border-box}body{margin:0;background:${background};color:#202938;font-family:${font};line-height:1.7;overflow-wrap:anywhere}main{max-width:1000px;margin:auto;padding:48px 36px}header{border-bottom:3px solid ${accent};padding-bottom:28px;margin-bottom:32px}h1{font-size:38px;line-height:1.25;margin:8px 0}h2{font-size:21px;color:${accent};margin:0 0 16px}h3{font-size:18px;margin:8px 0}section{break-inside:avoid;margin-bottom:28px;min-width:0}article{border-top:1px solid #dce4ef;padding:16px 0;margin-top:16px}.prose{white-space:pre-wrap}.muted,figcaption{font-size:12px;color:#59677b}a{color:${accent};text-underline-offset:3px}.links{display:flex;gap:16px;flex-wrap:wrap}img{display:block;max-width:100%;max-height:480px;object-fit:contain}figure{margin:16px 0}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.metrics div{background:#f3f6fc;padding:12px;font-size:12px}.metrics strong{display:block;font-size:27px;color:${accent}}svg{display:block;width:100%;height:auto;margin:16px 0;fill:#35445a}.timeline{padding:0;list-style:none}.timeline li{display:flex;gap:20px;padding:10px 0;border-bottom:1px solid #e5eaf2}.timeline time{flex-shrink:0;font-size:12px}.tags{font-size:12px;color:${accent}}footer{font-size:11px;text-align:center;color:#77849a;padding:30px}.developer header{background:#111f38;color:#fff;padding:30px}.developer article{border:1px solid #dce4ef;padding:20px;background:#f8faff}.researcher h2{font-variant:small-caps;border-bottom:1px solid #b4bfce;padding-bottom:8px}.researcher article{border-left:3px solid ${accent};padding-left:18px}.split .sections{columns:2;column-gap:32px}.split section{display:inline-block;width:100%}@media(max-width:620px){main{padding:28px 20px}h1{font-size:30px}.split .sections{columns:1}.timeline li{display:block}.timeline time{display:block}}@media print{main{padding:0}section{break-inside:avoid}}
</style></head><body class="${template} ${doc.theme.layout === 'split' ? 'split' : 'single'}"><main><header><p class="muted">PORTFOLIO</p><h1>${escape(doc.name || '이름을 입력해 주세요')}</h1>${text(doc.headline)}</header><div class="sections">${sections}</div></main><footer>Created with ROKAI</footer></body></html>`
}
