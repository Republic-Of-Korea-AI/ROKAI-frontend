# Cloudflare Workers + Railway 배포

| 역할                                         | 서비스                             | 주소                     |
| -------------------------------------------- | ---------------------------------- | ------------------------ |
| 도메인 구매/갱신                             | 가비아                             | rokai.kr                 |
| DNS / 프론트 / 서버 렌더링                   | Cloudflare Workers + Static Assets | https://rokai.kr         |
| Spring Boot API / Google 로그인 / SSE / 파일 | Railway                            | https://api.rokai.kr     |
| DB / 첨부파일 저장                           | 기존 Neon PostgreSQL               | 백엔드 환경변수로만 연결 |

**GitHub Pages 배포를 대체하는 현재 구성입니다.** GitHub는 코드 저장소로 사용합니다. GitHub Pages 자동 배포 workflow는 제거했습니다. 이미 Pages 사이트를 공개했다면 GitHub Settings → Pages에서 해당 사이트를 Unpublish하고 Custom domain 연결도 해제합니다. 이전 GitHub용 A 레코드는 이번 구성에 사용하지 않습니다.

## 1. 가비아 도메인을 Cloudflare DNS에 연결

1. Cloudflare에서 **Add a domain / Add a site**로 `rokai.kr`을 추가합니다.
2. 현재 DNS 레코드가 가져와졌는지 확인합니다. 사용하는 메일 MX/TXT 등의 레코드는 유지합니다.
3. Cloudflare가 이 도메인에 지정한 **네임서버 두 개**를 확인합니다. 계정별로 달라서 임의로 입력할 수 없습니다.
4. 가비아 My가비아 → 도메인 관리 → `rokai.kr` → **네임서버 설정**에서 그 두 값으로 변경합니다. 이후 DNS 레코드 편집은 가비아 DNS 관리툴이 아니라 Cloudflare DNS에서 합니다. 도메인 구매/갱신은 가비아에 그대로 남습니다.
5. Cloudflare에서 도메인 상태가 **Active**가 될 때까지 기다립니다. 기존 DNSSEC을 사용했다면 네임서버 이전 안내에 따라 기존 DS 레코드도 정리해야 합니다.

GitHub Pages용으로 추가했던 `@`의 `185.199.*.153` 레코드와 www CNAME은 해당 호스트를 새 서비스에 연결할 때 교체합니다. 다른 서비스의 레코드까지 삭제하지 않습니다.

## 2. 프론트 — Cloudflare Workers

이 앱은 **Workers + Static Assets**를 사용합니다. 요청마다 공개 게시글을 HTML로 렌더링하므로 Pages의 404 우회 없이 글 주소가 정상 200으로 열리고, 메타정보와 사이트맵도 최신 공개 데이터를 사용합니다.

Cloudflare → **Workers & Pages → Create application → Git 저장소 연결**에서 `Republic-Of-Korea-AI/ROKAI-frontend`를 연결하고 Worker로 배포합니다. 정적 Pages 프로젝트 생성 화면과 구분하세요.

| 설정              | 값                           |
| ----------------- | ---------------------------- |
| Worker name       | `rokai-frontend`             |
| Production branch | `main`                       |
| Root directory    | 저장소 루트                  |
| Build command     | `npm run build:cloudflare`   |
| Deploy command    | `npx wrangler deploy`        |
| Node              | 22 이상(프로젝트 최소 22.13) |

Cloudflare의 의존성 설치 단계에서 `npm ci`를 사용합니다. 해당 자동 단계가 없는 설정이라면 Build command에 `npm ci && npm run build:cloudflare`를 입력합니다.

`wrangler.jsonc`가 Worker 진입점과 정적 파일 폴더를 지정합니다. 별도의 Pages output directory를 입력하지 않습니다. 처음 배포되면 제공되는 `workers.dev` 주소로 런타임 실행을 확인할 수 있지만, API 로그인은 최종 도메인 연결 후 검사합니다.

배포 후 Worker → **Settings → Domains & Routes → Add → Custom Domain**에서 `rokai.kr`을 연결합니다. `www.rokai.kr`도 같은 Worker에 연결하면 코드가 `https://rokai.kr`로 308 이동시킵니다. Cloudflare가 DNS/인증서를 관리합니다. 기존 CNAME 등 충돌하는 레코드가 있다면 해당 호스트만 정리합니다.

현재 공개 설정:

```dotenv
# .env.cloudflare: 브라우저 빌드에 포함되는 공개 주소
VITE_SITE_URL=https://rokai.kr
VITE_API_ORIGIN=https://api.rokai.kr

# wrangler.jsonc: Worker 런타임 변수
SITE_URL=https://rokai.kr
BACKEND_URL=https://api.rokai.kr
```

Google Secret, JWT 키, DB 비밀번호는 프론트/Cloudflare에 넣지 않습니다. Worker는 익명 공개 GET만 읽고 방문자 쿠키나 Authorization을 Railway로 전달하지 않습니다. 로그인·쓰기·SSE·사진/PDF 요청은 브라우저에서 API 도메인으로 직접 보냅니다.

## 3. 백엔드 — Railway

백엔드 저장소에도 변경을 커밋하고 푸시해야 합니다. Railway에서 프로젝트 생성 → **Deploy from GitHub repo**로 ROKAI-backend 저장소를 연결합니다.

- 저장소 루트의 `Dockerfile`을 자동 인식하도록 둡니다. Java 21에서 `bootJar`를 빌드하고 Java 21 JRE에서 실행합니다. 별도 `bootRun` 명령은 설정하지 않습니다.
- `railway.json`이 배포 health check를 `/api/auth/me`로 지정합니다. `/`는 보안 설정상 403이므로 health check로 사용하지 않습니다. 이 경로는 프로세스/API 응답 확인용이며 DB 전체 상태 검사는 아닙니다.
- Spring은 Railway가 제공하는 `PORT`를 우선 사용합니다. 로컬은 기존 `SERVER_PORT` 또는 8080을 유지합니다.
- 초기에는 replica 1개로 운영합니다. OAuth 임시 세션과 SSE 연결 상태가 프로세스에 있으므로 다중 replica는 공유 세션/이벤트 전달 설계 후 도입합니다.
- Docker 빌드 컨텍스트에서 `.env`, 기존 build 산출물 등을 제외합니다. 비밀값은 Railway Variables에만 입력합니다.

Railway Variables에 기존 백엔드 설정을 옮깁니다. 아래는 이름/주소만 제시하며 실제 비밀값은 현재 사용하는 값을 직접 입력합니다.

```dotenv
FRONTEND_URL=https://rokai.kr
GOOGLE_REDIRECT_URI=https://api.rokai.kr/login/oauth2/code/google
SESSION_COOKIE_SECURE=true
API_DOCS_ENABLED=true
DB_POOL_SIZE=5

DB_URL=기존_Neon_JDBC_URL
DB_USERNAME=기존_DB_계정
DB_PASSWORD=기존_DB_비밀번호
GOOGLE_CLIENT_ID=기존_Google_Client_ID
GOOGLE_CLIENT_SECRET=기존_Google_Secret
JWT_SECRET=기존_JWT_키
ADMIN_EDIT_PASSWORD_HASH=기존_관리자_편집_비밀번호_해시
```

위 한글 설명값을 그대로 복사하지 않습니다. 실제 값은 저장소나 채팅에 공개하지 않습니다. 기존 Neon 데이터/DB 관리자 역할을 유지하며 배포를 이유로 계정 역할을 초기화하지 않습니다. 새 DB를 선택할 경우 백엔드 README의 스키마 준비가 별도로 필요합니다. `ADMIN_EMAILS` 등 기존 선택 설정이 있으면 함께 옮깁니다.

Railway 배포 후 **Settings → Networking → Custom Domain**에 `api.rokai.kr`을 추가합니다. Railway 화면에 표시되는 **CNAME 및 인증 TXT 값**을 Cloudflare DNS에 입력합니다. 값은 Railway 서비스별로 다르므로 GitHub 주소나 임의의 IP를 넣지 않습니다. API 레코드는 처음에는 **DNS only(회색 구름)**로 연결하고 Railway 인증서 발급 완료를 확인합니다. 대상 포트는 앱이 실제 수신하는 Railway PORT로 맞춥니다.

Google Cloud OAuth 클라이언트의 승인된 리디렉션 URI에 다음 주소를 추가합니다.

```text
https://api.rokai.kr/login/oauth2/code/google
```

CORS는 `https://rokai.kr`만 허용하고 credentials를 포함합니다. API의 기존 HttpOnly·Secure·SameSite=Lax 쿠키/CSRF 검사를 유지합니다. Cookie Domain을 전체 `.rokai.kr`로 넓힐 필요가 없습니다. Railway 기본 도메인을 브라우저 API 주소로 쓰면 교차 사이트 쿠키 문제가 생길 수 있으므로 최종 API 주소는 `api.rokai.kr`을 사용합니다.

## 4. 검증과 공개

프론트를 먼저 배포할 수 있지만 API 배포 전에는 홈/게시글에서 503 또는 연결 오류가 표시됩니다. Railway와 API DNS 연결 후 아래를 확인합니다.

1. `https://api.rokai.kr/api/auth/me`가 응답하고, 활성화한 경우 `/docs`가 열리는지.
2. `https://rokai.kr`과 실제 `/posts/글ID` 주소가 정상 응답하며, 새로고침해도 본문이 표시되는지.
3. Google 로그인 후 rokai.kr로 돌아오고 관리자/회원 권한이 유지되는지.
4. 글쓰기·좋아요·사진·PDF·세미나·실시간 알림, 비공개 글의 접근 제한이 동작하는지.
5. `/robots.txt`, `/sitemap.xml`과 게시글 HTML/공유 메타정보를 확인하고 검색엔진에 사이트맵 제출.

HTML/API를 Cloudflare Cache Everything 규칙으로 캐싱하지 않습니다. Worker HTML은 `no-store`입니다. SSE 응답을 버퍼링하거나 캐싱하지 않습니다. Workers 호출/CPU와 Railway 사용량 요금은 각 계정에서 확인합니다.

로컬 검증:

```sh
npm run build:cloudflare
npm run test:cloudflare
npx wrangler deploy --dry-run
```

`npm run preview:cloudflare`는 로컬 Workers 런타임을 실행합니다. 실제 공개 배포 명령은 `npm run deploy:cloudflare`이며 Cloudflare 계정 인증이 필요합니다. 로컬 검증만으로 계정 연결·도메인·운영 OAuth 검증이 완료되지는 않습니다.

공식 문서:

- https://developers.cloudflare.com/workers/ci-cd/builds/configuration/
- https://developers.cloudflare.com/workers/configuration/routing/custom-domains/
- https://docs.railway.com/builds/dockerfiles
- https://docs.railway.com/networking/public-networking
