# 채용 자동 수집 및 게시

## 동작

고용24·Groq 키 없이도 Jobicy와 Lever 공식 공개 API로 채용 정보를 수집·게시한다. 기존 공모전의 게시글 저장·인증·CSRF·관리 화면 패턴을 재사용하며, 채용 설정과 실행 기록은 기존 `job_*` 테이블로 분리한다.

- 작성자: 기존 `rokai261222@gmail.com` / **채용 비서**. 계정의 이메일·닉네임·가입 완료·정상 상태가 일치해야 한다. 신규 계정 생성이나 다른 작성자로 대체하지 않는다.
- 매일 06:00 Asia/Seoul. 재시작 및 5분 점검으로 놓친 회차를 보완한다. 수동·자동 실행은 동일 서비스, DB 잠금, 시간당 실행 제한을 사용한다.
- `/jobs` → 관리자 전용 **채용 업데이트 하러 가기 ↗** → `/admin-jobs`.
- 키·보드 설정이 없는 출처는 `SKIPPED`, 비활성 출처는 `DISABLED`. 한 출처의 실패로 다른 출처를 중단하지 않는다. 전체 실패 `FAILED`, 일부 실패 `PARTIAL`, 정상 완료 `SUCCEEDED`, 실행 가능한 출처가 없으면 `SKIPPED`.
- 분야 필터: AI·데이터·소프트웨어·개발자·연구원·인턴 등. 교육생·훈련생·세미나·공모전 공고는 제외한다. 해외 공고의 국내 지원 자격을 추정하지 않는다.
- 근무 지역의 `Anywhere`는 `무관`으로 표시한다. 시간은 한국 시간으로 변환하되 `(KST)` 표기는 생략하고, 별도 출처 이름·최종 업데이트 날짜는 표시하지 않는다. 공식 공고·지원 링크는 유지한다.
- 전문 대신 기업, 직무, 지역, 고용 형태, 확인된 일정 등 핵심 필드와 공식 공고·지원 링크를 게시한다. 빈 필드·미확인 날짜를 채우지 않는다. 공개 ATS·공식 페이지에서 설명 전문을 저장하거나 AI에 보내지 않는다.
- Groq는 선택 사항이다. 키가 없거나 실행당 AI 한도를 소진해도 구조화 필드로 게시한다. 호출 실패는 확인된 필드로 대체하고 오류·재시도 상태를 기록한다.
- 변경 없는 정보는 AI 호출과 게시글 수정을 생략한다. 기존 자동 글에는 렌더링 버전 3를 적용하되 수동 수정 보호를 유지한다.
- 원본 ID·공식 URL·지원 URL을 정규화해 DB 고유 식별자로 중복을 방지한다. 제목이 같다는 이유만으로 서로 다른 채용을 합치지 않는다.
- 게시글 ID·작성일·조회수·좋아요·댓글을 유지한다. 직접 수정된 글은 자동 수정 제외, 삭제·게시 제외한 글은 재게시하지 않는다.
- 실행 중 60초마다 DB lease를 갱신하고, 모든 쓰기에서 lease 소유권을 재검증한다.

## 배포 순서

1. 기존 설치라면 백엔드 **`sql/035_job_sources.sql`**을 적용한다. 신규 설치는 `034_job_automation.sql` 적용 후 035를 적용한다. 035는 수집처 5개만 추가하며 기존 관리자의 on/off 선택과 게시글을 변경하지 않는다. 반복 실행 가능하다.
2. 백엔드와 프론트엔드를 배포한다. 다음 환경변수는 백엔드에만 설정한다.
3. `/admin-jobs`의 작성 계정 상태와 수집처 상태를 확인한다. 035로 신규 추가된 출처는 활성 상태지만 설정이 없으면 건너뛴다. 이미 관리자가 끈 출처는 환경변수 설정만으로 켜지지 않으므로 관리 화면에서 활성화한다.
4. 수동 업데이트 후 제공자별 HTTP 응답, 원본·후보·신규·수정 건수, 제외 사유와 오류를 확인한다.

```ini
JOB_AUTO_UPDATE_ENABLED=true
JOB_UPDATE_CRON=0 0 6 * * *
JOB_UPDATE_TIMEZONE=Asia/Seoul
JOB_BOT_EMAIL=rokai261222@gmail.com
JOB_BOT_NICKNAME=채용 비서
JOB_AI_LIMIT_PER_RUN=20

# 인증키 없이 조회 가능한 Lever 보드. 최대 5개, 쉼표 구분.
JOB_LEVER_SITES=palantir=Palantir
# 이용 조건을 확인한 기업의 Greenhouse 보드 토큰=표시명. 기본 빈 값.
JOB_GREENHOUSE_BOARDS=

# 선택: 해당 공공데이터 API 활용 승인 + Decoding 인증키
JOB_ALIO_API_KEY=
NARA_JOBS_API_KEY=
# 선택: 추후 고용24 승인 키를 발급받으면 입력하고 관리자 화면에서 활성화
WORK24_API_KEY=

# 선택: 수집 및 핵심 정보 재게시 허용을 확인한 공식 출처
JOB_OFFICIAL_SOURCES_JSON=[]
```

Railway에서는 값 자체를 입력한다. 쉘에서는 공백·JSON이 있는 값을 인용한다. 기존 `.env` 파일을 사용할 때 비ASCII 문자열의 Java properties 인코딩에 주의하고, Railway 환경변수를 권장한다. 설정만 점검할 때는 `JOB_AUTO_UPDATE_ENABLED=false`로 배포한다. 활성 상태로 배포하면 놓친 06:00 회차가 실행될 수 있다.

## 수집처와 이용 조건

| 출처 | 키/설정 | 구현 범위와 제한 |
| --- | --- | --- |
| Jobicy | 키 없음, 기존 기본 활성 | Anywhere 원격 채용. 최근 피드 최대 500건, 기존 공고 최대 500건 상태 조회·10건 상세 갱신. 공식 이용 안내에 맞춰 시간당 실행, 정각 요청은 다음 분까지 대기. |
| Lever | 키 없음, 기본 `palantir=Palantir` | 기업별 공개 Postings API. 100개씩 최대 1,000개. 공식 API 안내가 제3자 수집·채용 보드 사용을 명시한다. 기업별 추가 조건도 확인해야 한다. |
| Greenhouse | 키 없음, 보드 목록 직접 설정 | 공식 Job Board API의 공개 GET. 보드별 최대 1,000개. 공개 API 문서 자체가 모든 기업 공고의 재사용 허가는 아니므로 기업의 재사용 조건을 확인한 보드만 설정한다. |
| 잡알리오 | `JOB_ALIO_API_KEY`, 활용 승인 필요 | 공공기관 채용 목록 JSON, 현재 진행 공고 최대 1,000건. 기존 공고 상세 최대 20건 순환 확인. |
| 나라일터 | `NARA_JOBS_API_KEY`, 활용 승인 필요 | 공공취업정보 XML. 최근 180일 등록 공고 중 8개 검색어별 최대 300건. 마감일을 사용하며 등록일을 접수 시작일로 오인하지 않는다. |
| 기업 공식 페이지·RSS | 승인한 출처 JSON 설정 | RSS/Atom 또는 JSON-LD `JobPosting`, `ItemList`. 최대 5개 출처, 상세 조회 최대 20건/출처. 일반 HTML만 제공하는 페이지는 별도 파서가 필요하다. |
| 고용24 | `WORK24_API_KEY`, 기본 비활성 유지 | 기존 XML 수집 유지. 키가 없으면 건너뛴다. 다른 출처의 실행에 영향을 주지 않는다. |

참고한 공식 문서:

- [Lever Postings API](https://github.com/lever/postings-api)
- [Greenhouse Job Board API](https://docs.greenhouse.io/job-board.html)
- [잡알리오 공공기관 채용정보 API](https://www.data.go.kr/data/15125273/openapi.do)
- [나라일터 공공취업정보 API](https://www.data.go.kr/data/15156780/openapi.do)
- [Jobicy 공개 API 이용 안내](https://jobicy.com/jobs-rss-feed)
- [고용24 API 안내](https://www.work24.go.kr/cm/e/a/0110/selectOpenApiIntro.do)

잡알리오·나라일터는 공공데이터포털에서 이용허락범위가 ‘제한 없음’으로 안내되어 있지만 **인증키 없이 호출하는 API는 아니다**. 이 구현에서는 선택 출처로 두며, 키 없는 국내 채용 수집을 보장하지 않는다.

Lever/Greenhouse/공식 페이지 요청 전에 robots.txt를 확인하고 Crawl-delay를 준수한다. robots 확인 실패나 금지 규칙은 건너뛰며, 접근 제한을 우회하지 않는다. HTTPS·승인 호스트·공인 DNS만 허용하고 리다이렉트는 거부한다. 뉴스·공모전의 기존 HTTP 호출 방식은 변경하지 않았다. 공공데이터/고용24는 문서화된 API에만 요청한다.

### 공식 페이지·RSS 설정 예시

아래는 **형식 예시**이며 실제 기업 출처가 아니다. 수집 및 요약 재게시가 허용된다는 정책·허가를 확인한 뒤 실제 값으로 바꾼다. `robots.txt` 허용만으로 재게시 권한을 대신하지 않는다.

```json
[
  {
    "name": "기업 공식 채용",
    "url": "https://careers.example.com/jobs/feed.xml",
    "type": "rss",
    "hosts": ["careers.example.com"],
    "policyUrl": "https://careers.example.com/reuse-policy",
    "reuseApproved": true
  }
]
```

JSON-LD 페이지는 `type: "jsonld"`를 사용한다. 직접 설정한 출처 안에서만 탐색한다. `reuseApproved`가 false이면 요청하지 않는다. 잘못된 출처 설정은 해당 제공자를 건너뛰며 백엔드 기동을 막지 않는다. 기본값 `[]`에서는 임의 기업 사이트를 수집하지 않는다.

## 마감 처리

- 확인된 지원 마감일 또는 게시 유효기간이 지나면 기존 글을 마감 처리한다. 지원 마감과 게시 만료를 구분해 표시한다.
- Lever/Greenhouse는 **동일 기업 보드의 완전한 조회·파싱 성공**이 확인된 경우에만 목록에서 사라진 기존 공고를 마감한다. 요청·파싱 오류, 페이지 한도 초과, 다른 기업 보드의 성공을 근거로 마감하지 않는다.
- 공공데이터·RSS처럼 검색·기간 제한이 있는 목록에서는 사라졌다는 이유로 마감하지 않는다. 잡알리오는 별도 상세 조회로 기존 공고 변경을 확인한다.
- 실패한 출처의 저장된 일정은 그 실행에서 자동 진행하지 않는다. 나라일터의 180일 조회 범위 밖 공고에 발생한 연장·변경은 목록만으로 재확인할 수 없다는 한계가 있다.
- 마감 후 재공고가 같은 원본 ID로 돌아오면 기존 게시글을 갱신한다. 관리자가 보호·제외한 글은 덮어쓰지 않는다.

## API 및 변경 파일

기존 관리 API와 권한/CSRF 계약을 유지하며 추가 공개 API는 없다.

- `GET /api/admin/jobs`, `GET /api/admin/jobs/items`
- `PATCH /api/admin/jobs/settings`, `PATCH /api/admin/jobs/sources/{id}`
- `POST /api/admin/jobs/run`, `POST /api/admin/jobs/items`
- `PATCH /api/admin/jobs/items/{id}`

이번 프론트엔드 변경: `src/Components/AdminJobs.tsx`, `docs/job-automation.md`.

이번 백엔드 변경:

- `jobs/JobAtsSources.java`, `JobPublicDataSources.java`, `JobOfficialSources.java` — 신규 제공자
- `jobs/JobPublicHttp.java`, `JobParsing.java` — 제한된 공개 HTTP/robots 및 구조화 파싱
- `jobs/JobService.java` — 선택 설정 건너뛰기, 키 없는 게시, 상태 판정, lease 갱신
- `jobs/JobProviders.java`, `JobText.java` — Work24 선택 처리, 필터·URL 식별자·짧은 출력
- `news/NewsHttp.java` — 기존 동작 유지, 리다이렉트 없는 제한 조회 메서드 추가
- `src/main/resources/application.yml`, `.env.example`, `sql/035_job_sources.sql`

추가 라이브러리는 없다. API 키·토큰·키가 포함된 요청 URL/응답 원문은 로그와 관리자 화면에 저장하지 않는다.

## 검증 (2026-12-30)

- 실제 Lever Palantir API: HTTP 200 네 번, 원본 315건, 파싱 315건, 분야 필터 통과 191건.
- 실제 Greenhouse Anthropic API: HTTP 200, 원본 735건, 파싱 735건, 분야 필터 통과 332건. API 연결/파싱 검증만 수행했으며 기본 수집 기업으로 활성화하지 않았다.
- 실제 Lever 데이터 3건으로 로컬 PostgreSQL 게시 성공. 제목·핵심 정보·공식 링크 포함, 설명 전문 제외 확인.
- 키/Groq 없는 25건 게시, 키 없는 제공자 HTTP 요청 생략, 전체 건너뛰기·실패·부분 성공 판정, 중복, 마감·재개, 수동 수정 보존, 삭제·게시 제외 보호, 잠금·재시작 보완, 관리자 권한 등 Java 임시 검증 65개와 RSS·robots·허용 호스트 검증 4개, **총 69개 통과**.
- 잡알리오·나라일터는 공식 문서의 JSON/XML 형식으로 파싱, 날짜, 인증 오류, XXE 차단을 검증했다. 실제 승인 키가 없어 실 API 인증 수집은 미검증이다.
- 공식 페이지의 JSON-LD·허가 설정·설명 전문 제외는 테스트 데이터로 검증했다. 운영할 기업 페이지/RSS가 지정되지 않아 해당 출처의 실수집은 미검증이다.
- 035 마이그레이션 반복 적용 시 기존 게시글이 바뀌지 않음을 로컬 DB에서 확인했다.
- 프론트엔드 client·SSR 빌드 및 백엔드 `bootJar` 성공.
- 로컬 HTTP 검증 16개 통과: 관리자/일반 회원/비로그인 권한, CSRF, 키 없는 수집처 준비 상태, 관리자 게시, 기존 뉴스·공모전 API.
- Chromium 모바일 390px·데스크톱 1440px 검증 13개 통과: Groq/고용24 키 없는 실행 버튼 활성화, 수집처 표시, 가로 넘침 없음, 기존 게시글·작성자 표시, 런타임 오류 없음.

임시 검증 파일은 `/tmp/rokai-job-sources`에만 보관한다. 운영 DB 변경·게시 및 배포는 하지 않았다.
