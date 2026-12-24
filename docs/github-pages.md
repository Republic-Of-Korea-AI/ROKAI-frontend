# 이전 구성: GitHub Pages

> 현재 배포는 [Cloudflare Workers + Railway](cloudflare-railway.md)로 변경했습니다. 아래 GitHub Pages DNS/배포 절차는 사용하지 않습니다. 자동 배포 workflow는 제거했고 수동 정적 빌드만 참고용으로 남겨둡니다.

프론트: **https://rokai.kr** (GitHub Pages)  
백엔드: **https://api.rokai.kr** (별도 서버, 후속 배포 필요)

코드 준비만으로 도메인 연결이나 실제 배포가 완료되지는 않습니다. 현재 로컬 서버를 종료하거나 재시작할 필요는 없습니다.

## 1. GitHub Pages 설정

저장소: https://github.com/Republic-Of-Korea-AI/ROKAI-frontend

1. `Settings → Pages → Build and deployment → Source`를 **GitHub Actions**로 유지합니다.
2. `Custom domain`에 **rokai.kr**을 입력하고 저장합니다. `https://` 또는 경로를 붙이지 않습니다.
3. GitHub 조직의 `Settings → Pages`에서 도메인 소유권을 인증할 경우, GitHub가 제공하는 TXT 레코드를 가비아에 입력합니다. 인증값은 계정별로 다르므로 화면의 값을 사용합니다.
4. 아래 DNS를 설정합니다. Pages에 도메인을 먼저 등록한 다음 DNS를 변경합니다.

Jekyll 또는 Static HTML의 Configure 버튼은 사용하지 않습니다. `.github/workflows/deploy-pages.yml`이 빌드와 배포를 담당합니다. Actions 방식에서는 산출물 CNAME 파일만으로 Custom domain 설정을 대신할 수 없습니다.

## 2. 가비아 DNS

가비아 네임서버를 이용한다면 `My가비아 → 서비스 관리 → DNS 관리툴 → rokai.kr → 설정 → 레코드 수정`으로 이동합니다. 다른 네임서버를 사용 중이라면 실제 DNS 제공업체에서 설정해야 합니다.

| 타입  | 호스트 | 값                              |
| ----- | ------ | ------------------------------- |
| A     | @      | 185.199.108.153                 |
| A     | @      | 185.199.109.153                 |
| A     | @      | 185.199.110.153                 |
| A     | @      | 185.199.111.153                 |
| CNAME | www    | republic-of-korea-ai.github.io. |

- `@`는 rokai.kr 자체를 뜻합니다. A 레코드는 네 줄을 각각 추가합니다.
- www의 CNAME은 **저장소 이름이나 /ROKAI-frontend 경로 없이** 위 호스트만 입력합니다. 가비아 입력란에서 전체 도메인의 마지막 점을 요구하면 표처럼 점을 포함합니다.
- 기존 주차/웹 호스팅의 @ A·AAAA 및 www 레코드가 있으면 위 연결과 충돌하는 항목만 교체합니다. 메일용 MX/TXT 레코드는 유지합니다. 와일드카드(*) 레코드는 추가하지 않습니다.
- TTL은 가비아 기본값을 사용합니다. DNS 반영은 환경에 따라 최대 48시간이 걸릴 수 있습니다.
- DNS 확인 후 GitHub Pages에서 **Enforce HTTPS**를 활성화합니다. 인증서 준비에 시간이 걸릴 수 있습니다.
- `api`에는 아직 GitHub Pages 레코드를 넣지 않습니다. 백엔드 배포 서비스가 안내하는 별도 레코드를 연결합니다.

## 3. 코드 업로드와 자동 배포

필요한 변경을 커밋하고 **main 브랜치**에 푸시하면 자동 실행합니다. 이미 main에 반영했다면 `Actions → Deploy frontend to GitHub Pages → Run workflow`로 다시 배포할 수 있습니다.

워크플로는 Node 22에서 `npm ci`, `npm run build:pages`를 실행하고 **dist/pages만** 배포합니다. `dist/pages-renderer`는 빌드 때 HTML을 생성하기 위한 서버 번들이며 업로드하지 않습니다. `.env`, node_modules, 소스 코드 전체를 Pages 산출물로 올리지 않습니다.

공개 빌드 설정은 `.env.pages`에 있습니다.

```dotenv
VITE_SITE_URL=https://rokai.kr
VITE_API_ORIGIN=https://api.rokai.kr
```

이 파일에는 공개 주소만 포함합니다. `VITE_*` 값은 브라우저에 노출되므로 DB 비밀번호·Google Secret·JWT 키를 넣으면 안 됩니다. `SITE_URL`, `BACKEND_URL`은 기존 Node SSR 서버 전용 설정이며 Pages는 사용하지 않습니다. GitHub 저장소 하위 경로(`/ROKAI-frontend`) 배포가 아닌 **rokai.kr 루트 도메인 전용** 구성입니다.

로컬 빌드/검증:

```sh
npm ci
npm run build:pages
# 테스트 브라우저가 아직 없다면 한 번 설치
npx playwright install chromium
npm run test:pages
```

## 4. 백엔드 배포 시 연결할 값

현재 백엔드는 FRONTEND_URL로 정확한 CORS origin을 지정하며 credentials를 허용합니다. 기존 API의 인증과 CSRF 검사를 그대로 사용합니다. 운영 환경변수는 다음과 같이 설정합니다.

```dotenv
FRONTEND_URL=https://rokai.kr
GOOGLE_REDIRECT_URI=https://api.rokai.kr/login/oauth2/code/google
SESSION_COOKIE_SECURE=true
```

Google Cloud OAuth 클라이언트의 **승인된 리디렉션 URI**에도 `https://api.rokai.kr/login/oauth2/code/google`를 등록합니다. 클라이언트 ID/Secret, DB 접속 정보, JWT 키 등은 백엔드 서버에만 설정합니다. 이 문서는 실제 OAuth 설정이나 백엔드 환경변수를 변경하지 않습니다.

- 백엔드를 `api.rokai.kr`에 HTTPS로 연결해야 합니다. 임의의 다른 호스팅 도메인을 API 주소로 사용하면 기존 SameSite=Lax 쿠키가 교차 사이트 요청에서 전달되지 않을 수 있습니다.
- 로그인은 api.rokai.kr에서 시작하고 콜백도 API 도메인으로 받습니다. 성공하면 rokai.kr로 돌아옵니다.
- 로그인·CSRF 쿠키는 API 호스트의 HttpOnly 쿠키로 유지합니다. `.rokai.kr` 전체로 Cookie Domain을 확장하거나 SameSite/CSRF를 끄지 않습니다.
- API 요청과 SSE/PDF 요청은 credentials를 포함합니다. 파일·프로필 사진의 `/api/...` 주소도 API 도메인으로 연결합니다. PDF 워커/폰트는 프론트 Pages에서 제공합니다.
- 백엔드 프록시는 SSE 응답을 버퍼링/캐싱하지 않아야 합니다. 로그아웃·권한 변경·비공개 글 접근은 백엔드가 계속 검사합니다.
- 백엔드를 배포하기 전에는 프론트 화면은 열려도 게시글·로그인·세미나·첨부파일에 연결 오류가 표시됩니다. localhost:8080은 사용자 맥북으로 연결하는 주소가 아닙니다.

## 5. 주소와 검색 노출 범위

- `/`, `/ai`, `/boards/news`, `/promo`, `/free`, `/seminars`, `/profile` 등 고정 주소는 각각 index.html을 생성합니다. Pages가 붙이는 마지막 슬래시는 브라우저에서 정리하며 검색 파라미터를 보존합니다. 해시(#) 라우터를 사용하지 않습니다.
- 각 페이지의 기본 UI·제목·설명·canonical·공유 메타정보를 빌드 시 생성합니다. 사이트맵은 공개 고정 주소만 포함합니다. 개인/관리자/검색 페이지는 noindex입니다.
- **게시글 본문·첨부파일·회원 정보는 정적 파일에 복사하지 않습니다.** 접속 시 API에서 최신 권한으로 불러옵니다. 숨김·삭제된 글이 이전 배포 파일에 남는 문제를 피하기 위한 구성입니다.
- `/posts/글ID`, `/members/회원ID`는 Pages의 `404.html`이 앱을 실행하여 정상 화면을 불러옵니다. 새로고침과 직접 접속은 가능하지만, 서버 HTTP 상태는 404이며 JavaScript가 필요합니다. 알 수 없는 주소는 계속 찾을 수 없음 화면을 보여줍니다.
- **개별 글의 검색 색인·SNS 미리보기는 기존 실시간 SSR보다 제한됩니다.** 글별 SSR이나 즉시 갱신되는 사이트맵이 필요해지면 Node 호스팅 또는 동적 렌더링을 지원하는 서비스로 이전해야 합니다. 일반 `npm run build` / `npm start` SSR 방식도 유지합니다.
- 정상 도메인과 API 연결 후 Search Console/네이버 서치어드바이저에 `https://rokai.kr/sitemap.xml`을 제출합니다.

배포 후: HTTPS, 게시판 직접 접속/새로고침, 로그인 복귀, 관리자/일반회원 권한, 글쓰기·사진·PDF, 알림을 실제 운영 환경에서 확인합니다. 테스트는 모의 API를 사용하므로 실제 Google 로그인/운영 DB 연결까지 검증한 것은 아닙니다.

공식 문서:

- GitHub Pages workflow: https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages
- GitHub custom domain/DNS: https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site
- 가비아 DNS 레코드: https://customer.gabia.com/faq/detail/3041/3040
