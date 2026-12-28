import type { Report, Finding } from './model'
import { periodLabel, dateLabel } from './model'
const escape = (value: unknown) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )
const count = (value: number) => Math.max(0, Number(value) || 0)

export function renderReport(report: Report): string {
  if (report.status !== 'READY' || !report.analysis)
    throw new Error('완성된 보고서만 다운로드할 수 있습니다.')
  const { snapshot: source, analysis } = report
  const findings = (title: string, values: Finding[]) =>
    `<section><h2>${escape(title)}</h2>${
      values.length
        ? values
            .map(
              (item) =>
                `<article><h3>${escape(item.title)}</h3><p>${escape(item.description)}</p><div class="refs">근거 ${item.evidenceIds
                  .filter((id) => source.sources.some((s) => s.key === id))
                  .map((id) => `<a href="#source-${escape(id)}">${escape(id)}</a>`)
                  .join(' · ')}</div></article>`,
            )
            .join('')
        : '<p class="muted">이 항목을 판단할 충분한 근거가 없습니다.</p>'
    }</section>`
  const max = Math.max(1, ...source.months.map((m) => count(m.posts) + count(m.comments)))
  const bars = source.months
    .map(
      (month) =>
        `<div class="month"><span>${escape(month.month)}</span><div class="bar" role="img" aria-label="게시글 ${count(month.posts)}개, 댓글 ${count(month.comments)}개"><i style="width:${(count(month.posts) / max) * 100}%"></i><b style="width:${(count(month.comments) / max) * 100}%"></b></div><span>${count(month.posts)} / ${count(month.comments)}</span></div>`,
    )
    .join('')
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escape(source.nickname)}님의 커뮤니티 활동 분석보고서 | ROKAI</title><style>
*{box-sizing:border-box}body{margin:0;background:#f4f6fb;color:#202a3e;font-family:system-ui,-apple-system,'Malgun Gothic',sans-serif;line-height:1.8}main{max-width:980px;margin:32px auto;background:#fff;padding:44px;border:1px solid #e2e7f2}header{border-bottom:3px solid #3565f2;padding-bottom:25px}header small{color:#3565f2;font-weight:700;letter-spacing:2px}h1{font-size:30px;line-height:1.4}h2{font-size:21px;margin-top:0}h3{font-size:17px;margin:0 0 6px}p{white-space:pre-wrap;overflow-wrap:anywhere;margin:8px 0}.muted,.meta{color:#68758d;font-size:13px}.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:28px 0}.stats div{background:#f0f4ff;padding:18px;text-align:center}.stats strong{display:block;color:#3565f2;font-size:28px}section{margin-top:32px}article{border:1px solid #e3e8f3;padding:18px;margin:12px 0}.refs{font-size:13px;color:#66758a}a{color:#3565f2;text-decoration:underline}.summary{padding:22px;background:#f0f4ff}.month{display:grid;grid-template-columns:70px 1fr 70px;align-items:center;gap:10px;font-size:12px;margin:8px 0}.bar{height:15px;background:#f2f4f9;display:flex}.bar i{background:#3565f2}.bar b{background:#87a8ff}.notice{background:#faf6ec;padding:18px}.source{scroll-margin:20px}.source p{font-size:13px}.source h3{font-size:15px}footer{text-align:center;color:#7a8496;font-size:12px;margin:24px}li{overflow-wrap:anywhere} @media(max-width:600px){main{margin:0;padding:20px;border:0}h1{font-size:25px}.stats{gap:6px}.stats div{padding:10px;font-size:12px;word-break:keep-all;line-height:1.6}.stats strong{font-size:24px}} @media print{body{background:white}main{border:0;margin:0;padding:15px}article{break-inside:avoid}a{color:inherit}}
</style></head><body><main><header><small>ROKAI ACTIVITY REPORT</small><h1>${escape(source.nickname)}님의<br>커뮤니티 활동 분석보고서</h1><p class="meta">${escape(periodLabel(source.days))} · 자료 기준 ${escape(dateLabel(source.capturedAt))}<br>생성 ${escape(dateLabel(report.completedAt || report.createdAt))} · Groq / ${escape(report.model)}</p></header>
<div class="stats"><div><strong>${count(source.stats.posts)}</strong>공개 게시글</div><div><strong>${count(source.stats.comments)}</strong>공개 글의 내 댓글</div><div><strong>${count(source.stats.likes)}</strong>해당 게시글의 받은 좋아요</div></div><p class="muted">위 수치는 선택 기간 전체의 실제 DB 집계입니다. 좋아요는 그 기간에 작성한 게시글의 현재 누적 수입니다.</p>
<section class="summary"><h2>AI 활동 요약</h2><p>${escape(analysis.summary)}</p></section>
<section><h2>분석 자료와 범위</h2><p>공개된 내 글·댓글 중 ${source.sources.length}개를 분석했습니다. ${source.sampled ? '최근 자료를 선별한 표본 분석입니다.' : '선택 기간의 분석 가능한 자료를 모두 포함했습니다.'} ${source.sources.some((s) => s.truncated) ? '긴 본문은 일부를 발췌했습니다.' : ''}</p><p class="muted">숨긴 글·채팅·다른 사람의 본문·첨부파일은 포함하지 않습니다. 이메일·전화번호·URL은 기본 마스킹하며, 모든 개인정보를 완전히 제거하는 기능은 아닙니다.</p></section>
${findings('활동에 나타난 나의 경향', analysis.tendencies)}${findings('활동에서 확인되는 강점', analysis.strengths)}${findings('보완할 수 있는 활동', analysis.growthAreas)}${findings('다음 활동 제안', analysis.nextSteps)}
<section><h2>분석 표본의 월별 활동</h2><p class="muted">파랑: 게시글 / 연한 파랑: 댓글 · 아래 그래프는 AI에 전달한 표본 기준입니다.</p>${bars}</section>
<section class="notice"><h2>해석할 때 참고하세요</h2><p>이 보고서는 커뮤니티 텍스트를 바탕으로 AI가 작성한 참고 자료입니다. 성격 검사나 능력·정신건강 진단이 아니며, 표현과 해석에 오류가 있을 수 있습니다.</p><ul>${analysis.limitations.map((item) => `<li>${escape(item)}</li>`).join('')}</ul></section>
<section><h2>분석에 사용한 내 활동</h2>${source.sources.map((item) => `<article class="source" id="source-${escape(item.key)}"><h3>${escape(item.key)} · ${escape(item.title)}</h3><span class="muted">${item.kind === 'post' ? '게시글' : '댓글'} · ${escape(dateLabel(item.createdAt))}${item.truncated ? ' · 발췌' : ''}</span><p>${escape(item.text)}</p></article>`).join('')}</section>
</main><footer>Created with ROKAI · 본인용 활동 분석보고서</footer></body></html>`
}
