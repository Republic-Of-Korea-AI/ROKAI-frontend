# 개인 포트폴리오

## 사용

홈의 **포트폴리오 만들기** → `/portfolio/create`에서 자신의 활동을 선택합니다. 데스크톱은 항목·미리보기·디자인의 세 열, 모바일은 세 탭입니다.

- 자기소개, 희망 직무, 학력·경력, 기술 스택, 프로젝트, 기술 게시글, 질문·답변, 기여, 통계, 타임라인, 연락처의 포함 여부와 순서를 수정합니다.
- 게시글/댓글을 개별 선택하고 표시 분류·제목·본문·첨부 포함 여부를 수정합니다. 프로젝트 여부는 사용자가 분류합니다.
- Minimal / Developer / Researcher, 테마·배경 색, 시스템 글꼴, 한 열/두 열 레이아웃을 지원합니다.
- **초안 저장**은 공개본을 변경하지 않습니다. **공개하기/공개본 갱신**만 저장된 초안을 공개 스냅샷으로 반영합니다. 원본 글 변경도 자동 반영하지 않습니다.
- **원본 활동 새로 반영**은 선택된 활동의 원본 내용·좋아요·태그·첨부를 확인하여 초안을 갱신합니다. 활동에 편집한 제목/본문은 확인 후 원문으로 대체됩니다. 제외한 첨부파일과 새로 추가된 활동은 자동 선택하지 않습니다.
- 공개 주소는 사용자가 정하는 영문 소문자·숫자·하이픈 3~40자입니다. 기존 회원 테이블에는 username이 없어 포트폴리오에 고유 slug를 추가했습니다. 공개 중에는 주소 변경이 잠겨 있습니다.
- `/portfolio/{username}`: 공개본은 비회원도, 비공개본은 본인만 봅니다. 비공개 전환/삭제를 지원하며 원본 게시글은 삭제하지 않습니다.

실명·계정 이메일·생년월일은 자동 복사하지 않습니다. 연락처·GitHub URL은 직접 추가하며, 원문에 있는 링크와 해시태그만 활동에서 추출합니다. 학력·직무·경력은 직접 작성합니다. 실제 데이터가 없는 이력을 생성하거나 GitHub 활동을 수집하지 않습니다.

## 집계와 파일

편집기에는 접근 가능한 내 전체 게시글·댓글·받은 좋아요 합계가 나옵니다. 미리보기·공개본·다운로드의 통계는 **활성 항목에 선택한 활동**만 집계합니다. 숨긴 항목의 본문·활동·연락처는 공개 JSON과 ZIP에서도 제외됩니다.

월별 게시글/댓글 수(최근 활동 12개월), 실제 해시태그 빈도, 합계, 한국 시간 날짜별 365일 히트맵, 타임라인은 정적 SVG/HTML입니다. 미선택 활동이나 댓글 좋아요처럼 DB에 없는 값은 만들어 넣지 않습니다.

- 활동 최대 200개, 각 게시글 첨부 최대 10개, 전체 첨부 최대 40개/25MiB.
- PNG/JPEG/WebP/PDF를 저장 시 DB에 별도 스냅샷으로 복사합니다. 원본 접근 권한도 조회 시 재검증합니다.
- 다운로드 직전 서버에서 저장본 revision과 원본 권한을 다시 확인합니다. 숨김·삭제된 활동은 제외 후 저장해야 내보낼 수 있습니다.
- HTML: UTF-8, CSS/SVG 및 Base64 파일 포함. 외부 API/폰트/JS 없이 실행됩니다.
- Base64 포함 예상 크기 8MiB 초과 시 ZIP으로 자동 전환하거나 ZIP 버튼으로 직접 다운로드합니다. ZIP은 `portfolio.html` + `assets/` 구조이며, 압축을 푼 뒤 열면 됩니다. 기존 압축 이미지/PDF의 원본 바이트를 보존하는 ZIP STORE 방식입니다.
- 공개 후 원본을 숨기거나 삭제하면 공개 활동과 첨부 접근도 차단합니다. 이미 내려받아 보관한 오프라인 파일까지 회수할 수는 없습니다.

## API

모든 경로는 `/api/portfolio` 아래입니다. 기존 JWT 쿠키 인증과 CSRF 토큰을 사용합니다.

| 메서드 | 경로 | 동작 |
| --- | --- | --- |
| GET | `/me` | 본인 초안·revision·공개 상태 |
| GET | `/me/export?revision=N` | 다운로드 직전 revision·원본 활동·첨부 권한 재검증 |
| PUT | `/me` | `revision, username, document, refreshSources`로 본인 초안 저장 |
| DELETE | `/me?revision=N` | 본인 초안·공개본·복사 파일 삭제 |
| POST | `/me/publish` | `{revision}`의 저장본 공개 |
| POST | `/me/unpublish` | `{revision}` 확인 후 비공개 전환 |
| GET | `/source/profile` | 닉네임·가입일·접근 가능한 활동 합계 |
| GET | `/source/post?offset=N` | 공개된 본인 글 20개 + 첨부 메타데이터 |
| GET | `/source/comment?offset=N` | 접근 가능한 게시글에 작성한 본인 댓글 20개 |
| GET | `/view/{username}` | 공개 스냅샷 또는 소유자의 비공개본 |
| GET | `/assets/{id}` | 공개/소유권·원본 상태 검증 후 복사 파일 |

다른 회원의 활동 ID나 첨부 ID를 섞은 저장은 거부합니다. revision 충돌은 409로 반환하고 작성 중인 프론트 초안은 유지합니다. 계정 행 잠금과 트랜잭션으로 같은 계정의 동시 저장·공개·삭제를 직렬화합니다. 공개/파일 응답은 `no-store`입니다.

## 구조·성능·보안

- `src/portfolio/model.ts`: 버전 1 데이터 모델, 공개 항목 필터, 실제 활동 집계.
- `src/portfolio/render.ts`: 입력을 escape하는 순수 HTML/SVG 렌더러. 미리보기와 다운로드가 같은 결과를 사용합니다.
- `src/portfolio/export.ts`: 허용된 내부 첨부 경로만 동시성 2로 조회, Base64/ZIP 생성.
- `src/portfolio/PortfolioPage.tsx`, `portfolio.css`: 편집·명시적 저장/공개·오류·빈 상태·반응형 UI.
- 백엔드 `kr.rokai.portfolio`: controller / model / service 분리. 향후 추천·키워드·요약 모듈은 활동 데이터를 입력받아 사용자 선택을 보조할 수 있으며, 공개 저장 단계는 별도로 유지해야 합니다.
- 기존 jsoup으로 서버 입력을 정제하고 렌더러에서 텍스트/속성을 escape합니다. URL/테마 allowlist, iframe sandbox와 CSP를 적용하며 사용자 HTML/스크립트를 실행하지 않습니다.
- 활동 1페이지는 글 쿼리 1회 + 첨부 메타데이터 1회, 댓글 쿼리 1회입니다(기존 인증 조회 제외). 선택 활동 검증도 종류별 IN 배치이며 글별 HTTP/첨부 SELECT 루프가 없습니다. 좋아요는 기존 인덱스를 사용하는 SQL 내 집계입니다.
- 저장 시 새 복사 파일에 필요한 바이너리만 한 번에 읽고 기존 스냅샷은 재사용합니다. 복사 파일 INSERT는 파일별로 수행합니다. 참조가 끝난 스냅샷은 정리합니다.
- 편집 중 키 입력은 API를 재호출하지 않습니다. 첨부 목록이 바뀔 때만 미리보기 파일을 조회합니다. 기본 프로필/글/댓글/초안 요청은 병렬이며 기존 API 중복 제거를 사용합니다.
- 새 라이브러리/인프라/LLM API는 추가하지 않았습니다.

## DB·배포

백엔드 저장소의 `sql/020_portfolios.sql`을 **실제 백엔드 DB_URL이 가리키는 Neon DB/브랜치**에 적용한 뒤 백엔드 → 프론트 순으로 배포합니다. 기존 스키마(특히 posts/comments/attachments)가 먼저 필요합니다.

`portfolios`는 소유자별 초안·공개 JSON·고유 주소·revision을, `portfolio_assets`는 선택 첨부 스냅샷과 원본 FK를 저장합니다. 소유자/원본 첨부 인덱스와 `comments(author_id, created_at DESC, id)` 인덱스를 추가합니다. 기존 활동 데이터는 변경하지 않습니다. 기존 환경변수 그대로이며 운영 DB 마이그레이션은 자동 실행하지 않습니다.

GitHub Pages의 동적 URL은 기존 `404.html` 클라이언트 라우팅으로 열립니다(호스팅 HTTP 상태는 404). Node/Cloudflare SSR은 공개 URL을 서버에서도 조회하며, 쿠키를 공개 조회에 전달하지 않습니다. 비공개 URL은 익명 SSR에서 404 후 로그인한 본인의 브라우저에서 인증 조회합니다.

## 검증

`PortfolioIntegrationTests`는 실제 JWT/CSRF + H2 PostgreSQL 호환 모드로 소유권, 공개본 고정, 원본 숨김/삭제, 파일 접근, 비활성 항목 제거, revision, 입력 검증, 페이지네이션, 신규 회원을 검사합니다. `tests/portfolio.spec.ts`는 데스크톱/모바일에서 API 모의 응답으로 제작·저장·공개·오류·다운로드·XSS 방어를 검사합니다. 다운로드는 Chromium 오프라인 실행과 Python zipfile CRC/압축 해제까지 검증합니다.

운영 Neon/Railway 접속·실계정 Google 로그인·실제 배포는 이 작업에서 수행하지 않습니다. 운영 반영 후 실제 URL에서 최종 확인이 필요합니다.

## 변경 파일 목록

프론트엔드:

- 신규: `src/portfolio/PortfolioPage.tsx`, `model.ts`, `render.ts`, `export.ts`, `portfolio.css`
- 연결: `src/App.tsx`, `src/types.ts`, `src/seo/routes.ts`, `src/seo/types.ts`, `src/seo/metadata.ts`, `src/entry-server.tsx`
- 테스트: `tests/portfolio.spec.ts`, `tests-server/portfolio.test.mjs`, `tests-pages/deployment.test.mjs`
- 문서: `README.md`, `docs/portfolio.md`

백엔드:

- 신규: `sql/020_portfolios.sql`, `src/main/java/kr/rokai/portfolio/PortfolioModels.java`, `PortfolioService.java`, `PortfolioController.java`
- 연결: `src/main/java/kr/rokai/config/SecurityConfig.java`
- 테스트: `src/test/java/kr/rokai/PortfolioIntegrationTests.java`, `src/test/resources/application-test.yml`
- 문서: `README.md`

## 실행 결과 (2026-12-28)

| 검사 | 결과 |
| --- | --- |
| `npm run build` | TypeScript·클라이언트·SSR 빌드 통과 |
| `npm run build:pages` | 정적 경로 25개 생성, 빌드 통과 |
| 백엔드 `./gradlew test` | 135개 중 133개 통과, 기존 외부 뉴스 연결 검사 2개 생략 |
| 포트폴리오 백엔드 통합 검사 | 10개 통과. 실제 JWT/CSRF, 동시 저장 200/409, 통계 위조·파일·공개·내보내기 권한 포함 |
| 전체 Playwright 회귀 검사 | 266개 중 260개 통과, 기기 조건별 2개 생략, 기존 화면 4개 시간 초과. 해당 4개를 단일 worker로 재실행하여 모두 통과 |
| 최종 `tests/portfolio.spec.ts` | 데스크톱·모바일 12개 모두 통과. 내보내기 직전 권한 거부 검사 추가 포함 |
| `tests-server/*.test.mjs` | 10개 모두 통과 |
| `tests-pages/*.test.mjs` | 6개 모두 통과. 기존 자기 글 좋아요 정책에 맞게 작성자 fixture를 분리하고 실제 CSRF 요청을 확인 |
| 다운로드 | HTML Base64 이미지·UTF-8·SVG, ZIP CRC/압축 해제, Chromium 오프라인 이미지 표시 통과 |
| 변경 파일 | 양쪽 저장소 `git diff --check` 통과 |

Vite의 500KB 초과 청크 경고는 남아 있습니다(빌드는 성공). 브라우저 API는 모의 응답이며 실제 권한 검증은 백엔드 통합 검사에서 수행했습니다. 운영 Neon에 대한 속도나 실계정 Google 로그인 성공을 측정했다고 주장하지 않습니다. 운영 마이그레이션·배포·push는 수행하지 않았습니다.
