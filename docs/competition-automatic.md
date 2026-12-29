# 공모전 자동 수집 및 게시

구현 기준: 2026-12-29. 프론트 `/contests` → 관리자에게만 **공모전 업데이트 하러 가기 ↗** → `/admin-competitions`.
기존 뉴스, 커뮤니티, PWA/TWA, 인증 및 CSRF 구조를 유지합니다. 운영 서비스 배포와 운영 DB 변경은 수행하지 않았습니다.

## 배포 순서

1. Railway의 **실제 `DB_URL`이 가리키는 Neon 데이터베이스/브랜치**에서 기존 001–029 적용 여부를 확인하고 백엔드 `sql/030_competition_automation.sql`과 최신 `sql/032_competition_quality.sql`을 순서대로 실행합니다. (댓글 좋아요 기능의 031도 적용해야 합니다.) 다른 Neon 프로젝트에 적용해도 운영 서버에는 반영되지 않습니다.
2. 기존 회원 `qwmk1025@gmail.com`의 닉네임이 `ROKAI 비서`이고 가입 완료·정지되지 않은 상태인지 확인합니다. 서버가 DB에서 해당 ID를 조회합니다. 계정을 만들거나 자동 개명하거나 다른 계정으로 대체하지 않습니다.
3. 아래 환경변수를 Railway **백엔드**에 설정하고 백엔드를 배포합니다. 기존 Groq 설정을 그대로 사용합니다.
4. 프론트엔드를 빌드·배포하고 관리자로 `/admin-competitions`에 접속합니다. 작성 계정/Groq 준비 상태, 수집처를 확인하고 첫 업데이트를 실행합니다.
5. 수집 내역과 실제 작성자를 확인합니다. 이후 매일 오전 6시에 자동 갱신하며 낮에도 수동 수정할 수 있습니다.

```ini
COMPETITION_AUTO_UPDATE_ENABLED=true
COMPETITION_UPDATE_CRON=0 0 6 * * *
COMPETITION_UPDATE_TIMEZONE=Asia/Seoul
COMPETITION_BOT_EMAIL=qwmk1025@gmail.com
COMPETITION_BOT_NICKNAME=ROKAI 비서
COMPETITION_AI_LIMIT_PER_RUN=20
COMPETITION_CODEFORCES_DAILY_LIMIT=1
# 별도 허가를 확인한 공식 호스트만 쉼표로 지정. 기본값은 비워 두며 공식 API만 사용합니다.
COMPETITION_OFFICIAL_NOTICE_HOSTS=
# 기존 GROQ_API_KEY / GROQ_MODEL / GROQ_TIMEOUT_SECONDS 재사용
# 선택한 공식 API를 사용할 경우에만 발급받아 입력
KAGGLE_API_TOKEN=
BIZINFO_API_KEY=
```

API 인증정보는 프론트나 `VITE_*`에 넣지 않습니다. Kaggle/기업마당은 키 입력 후 **관리 화면에서도 활성화**해야 합니다. 환경변수 `COMPETITION_AUTO_UPDATE_ENABLED=false`는 예약 실행의 상위 차단이며 수동 실행은 허용합니다. 관리 화면의 자동 실행 설정은 DB에 저장됩니다.

## 수집 가능한 경로와 정책 검토

공개 페이지/robots.txt/공개 GitHub 저장소라는 사실만으로 재게시나 LLM 입력을 허용한다고 판단하지 않습니다. 권한이 확인되지 않은 사이트는 실제 수집기를 연결하지 않았으며 UI에서도 활성화할 수 없습니다. 접근 제한 우회, 비공개 내부 API 역공학, 로그인 스크래핑은 하지 않습니다.

| 수집처 | 구현/기본 상태 | 근거 및 제한 |
| --- | --- | --- |
| Codeforces | 공식 `contest.list` API / 기본 켜짐 | [공식 API 안내](https://codeforces.com/apiHelp): 익명 공개 데이터 접근과 2초당 최대 1회 제한. 작업당 1회 요청. 프로그래밍 대회를 수집합니다. 접수 기간은 없으므로 해당 항목을 생략하고 대회 일정·상태만 표시합니다. 신규는 시작 14일 이내이며 한국 날짜 기준 하루 1건(설정 가능, 0~3건)입니다. 연말·결선 등 주요 대회를 먼저 선택하며 기존 글 갱신은 제한하지 않습니다. |
| Kaggle | 공식 대회 목록 API / 기본 꺼짐 | [공식 API](https://www.kaggle.com/docs/api), [이용약관](https://www.kaggle.com/terms). `KAGGLE_API_TOKEN` 필요. 공개 API의 인증 요구(401)를 확인했습니다. 작업당 최대 5페이지, 페이지 간 2.2초 간격. 대회 `deadline`은 접수 마감으로 추정하지 않고 대회 일정에 표시합니다. 개별 대회 규칙·자료·포스터를 재배포하지 않습니다. |
| 기업마당 | 정부 지원사업 공식 API / 기본 꺼짐 | [API 개방 안내](https://www.bizinfo.go.kr/apiList.do), [상세 규격](https://www.bizinfo.go.kr/apiDetail.do?id=bizinfoApi). `BIZINFO_API_KEY` 발급 필요. `searchCnt=0`으로 기존 모집 공고도 요청하고 AI/SW 관련 공모전·경진대회·해커톤 제목을 선별합니다. 일반 지원사업·교육 공고는 제외합니다. 공식 신청기간이 확인되는 경우에만 기한을 계산합니다. |
| DACON / DAKER | 미연결·비활성 | [DACON 약관](https://dacon.io/en/more/notice/89)의 사전 동의 없는 정보 복제·제공 제한. [DAKER](https://daker.ai/)도 DACON 약관을 연결합니다. 별도 허가/API 계약 필요. |
| AI Factory | 미연결·비활성 | [공식 사이트](https://aifactory.space)의 약관 버튼은 확인했지만 재게시·자동 수집을 허용하는 공개 API/명시적 허가를 확인하지 못했습니다. `cs@aifactory.page`를 통한 이용 허가 확인 후 연결해야 합니다. |
| 링커리어 | 미연결·비활성 | [이용약관](https://linkareer.com/terms)의 비정상적 크롤링·스크래핑 수집 제한. 공개 제휴 API/허가 확인 필요. |
| 위비티 | 미연결·비활성 | [이용약관](https://www.wevity.com/?c=intro&s=4)을 검토했으나 자동 재게시와 AI 입력에 대한 명시적 허가/공식 API를 확인하지 못했습니다. 무료 열람과 재사용 허가는 구별합니다. |
| DEV EVENT | 미연결·비활성 | [저장소 라이선스](https://github.com/brave-people/Dev-Event/blob/master/LICENSE)가 사전 서면 허가 없는 재게시와 AI 입력을 제한합니다. 과거 공개 저장소 여부만으로 수집하지 않습니다. |
| 해커블 | 미연결·비활성 | [이용약관](https://hackable.co.kr/terms)의 자동 수집·대량 재배포·보호조치 우회 제한. 개별 링크 공유와 데이터 수집은 구별합니다. |
| 기업·기관의 개별 공식 홈페이지 | 임의 크롤링 없음 | 기업마당 API 외의 사이트는 이용 허가/API/RSS 규격을 확인한 뒤 `CompetitionSource` 구현체로 추가합니다. 관리자가 공식 링크와 확인된 내용을 직접 초안으로 등록할 수 있습니다. |

포스터는 허가된 공식 공고의 해당 Event에 연결된 ImageObject에 개별 이미지의 CC BY 4.0 또는 CC0 라이선스, 저작자, 동일 공식 호스트의 이미지 URL이 모두 확인될 때만 자동 첨부합니다. 페이지가 공개되었다는 사실이나 사이트 전체 푸터의 라이선스만으로는 허용하지 않습니다. 다른 라이선스·호스트·권리 미확인 포스터는 자동 처리하지 않으며 임의 이미지를 만들지 않습니다.

## 게시·갱신 방식

- 신규 후보를 먼저 영구 저장하고 검증된 사실로 초안을 만듭니다. Groq는 외부 본문을 명령이 아닌 데이터로 처리하며, 지정된 항목에 넣을 **원문 그대로의 인용 구간**만 추출합니다. 원문에 없는 상금·일정·자격 등은 서버 검증에서 거부합니다.
- 최종 제목과 본문은 서버 템플릿이 작성합니다. 확인되지 않은 항목과 빈 정보 대체 문구는 항목 전체를 생략합니다. 한국어 소개 뒤에 확인된 정보만 동적으로 배치하며 공식 대회명은 그대로 유지합니다. 100자를 초과하는 공식명은 자동 축약하여 게시하지 않고 관리자 검토가 필요합니다. 긴 항목은 발췌하고 원문 링크를 남깁니다. AI 오류 시 기존 게시글을 유지하고 미게시 초안/오류 기록을 남깁니다.
- `source ID`, 정규화한 공식 URL, 회차/연도가 있는 정규화 이름+주최기관으로 중복을 검사합니다. URL의 추적 파라미터만 제거하고 공고 ID 등의 쿼리는 유지합니다. 긴 URL/한글 식별자는 해시로 고정 길이 저장하며 DB PK가 중복을 막습니다.
- 회차가 없는 동일한 임시 대회명은 이름만으로 합치지 않습니다. 예를 들어 같은 `Codeforces Round (Div. 2)` 제목의 서로 다른 날짜 대회를 잘못 합치지 않도록 공식 URL/원본 ID를 사용합니다. 다른 URL·다른 제목으로 재게시된 공고까지 의미상 동일성을 보장하는 fuzzy matching은 하지 않습니다.
- 여러 출처가 같은 항목을 식별하면 최초 출처가 갱신을 담당하고, 보조 출처의 식별자도 기억합니다. 서로 다른 기존 항목과 충돌하면 자동 병합하지 않고 오류로 남깁니다.
- 같은 글의 제목·본문만 갱신합니다. 게시글 ID/작성자/작성일/댓글/좋아요/조회 관련 데이터와 첨부는 보존합니다. 사용자 글쓰기의 5분 제한은 그대로 유지하고 내부 자동 게시 경로에만 적용하지 않습니다.
- 기존 게시글 편집/숨김/삭제 API를 통해 관리자가 수정해도 DB 트리거가 자동 수정 제외를 기록합니다. 삭제·게시 제외 후에도 식별자가 남아 재등록을 막습니다. 관리 화면에서 명시적으로 해제할 수 있습니다.
- 관리 화면의 `설정·초안 저장`은 편집 내용을 초안에 저장합니다. 실제 본문 반영은 `수정 내용 게시글에 반영`을 사용합니다. 게시 제외는 저장 즉시 기존 글을 숨깁니다. 직접 수정하면 자동 수정 보호가 강제 적용되며 다시 자동 갱신하려면 수정 내용을 저장한 후 제외 체크를 해제합니다.
- 관리자 모집 상태 지정은 출처 상태보다 우선합니다. 자동 상태로 되돌리면 출처에 따라 갱신합니다. 출처 오류/빈 결과만으로 게시글을 삭제하거나 마감하지 않습니다. 확인된 접수 기한 또는 대회 종료 상태만 사용합니다.

## 실행·장애 복구

- Spring Scheduler에서 설정한 cron/시간대로 실행합니다. 기본값은 매일 06:00 KST입니다.
- 실행 시 DB 단일 상태 행을 잠그고 작업 UUID와 5분 임대를 발급합니다. 외부 API 호출 중에는 DB 트랜잭션을 열어 두지 않습니다. 각 쓰기 직전에 같은 임대 UUID와 만료 시각을 검증하고 갱신하므로 중단된 이전 작업이 새 작업의 결과를 덮어쓸 수 없습니다.
- 자동/관리자 실행이 같은 서비스와 잠금을 사용합니다. 수동 재실행은 최소 1분 간격입니다. 앱 시작 시와 5분마다 누락된 예약을 확인합니다. 여러 날 중단되었더라도 과거 날짜별 글을 반복 게시하지 않고 현재 공고를 한 번 보완 수집합니다.
- 실패·AI 처리량 초과 시 1시간 후 재시도합니다. 입력 체크섬과 추출 캐시를 사용합니다. 구조화된 공식 정보만으로 충분하거나 설명이 없는 공고는 AI를 호출하지 않습니다. 일정·상태·출력 형식만 바뀔 때도 기존 추출 결과를 재사용합니다. 변경이 없으면 게시글 수정도 하지 않습니다. 기본 실행당 AI 호출은 20회이며 초과분은 다음 실행에서 처리합니다.
- HTTP 목적지는 고정 공식 API로 제한하고 리다이렉트로 인증정보를 전달하지 않습니다. 응답 전체 시간·크기를 제한합니다. Codeforces는 기존 DNS/IP 검증 전송기를 재사용합니다. 수집처 하나의 실패가 다른 수집처를 중단시키지 않습니다.
- 크기 제한은 Codeforces 8 MiB, 인증 API 4 MiB, Groq 50 KB입니다. 너무 큰 응답은 부분 결과를 적용하지 않고 실패로 기록합니다. Kaggle의 페이지 상한 밖 공고는 현재 연결 범위에 포함되지 않으며 추가 범위가 필요하면 제공자 한도에 맞춘 페이지 확장이 필요합니다.

## 추가 API

모두 기존 로그인·관리자 권한·CSRF 검증을 사용합니다. 응답은 `no-store`입니다.

| 메서드·경로 | 동작 |
| --- | --- |
| `GET /api/admin/competitions` | 설정·작성 계정/Groq 준비 상태·수집처·최근 실행 기록 |
| `GET /api/admin/competitions/items?offset=0` | 후보/게시 내역 50건 페이지 |
| `POST /api/admin/competitions/run` | 같은 수집 서비스를 비동기 실행, `202`와 runId 반환 |
| `PATCH /api/admin/competitions/settings` | 자동 실행 여부, revision 충돌 검증 |
| `PATCH /api/admin/competitions/sources/{id}` | 허용된 수집처 활성화/비활성화 |
| `POST /api/admin/competitions/items` | 공식 URL·제목·본문으로 관리자 초안 생성 |
| `PATCH /api/admin/competitions/items/{id}` | 초안/게시/제외/자동 수정 보호/모집 상태 변경, revision 검증 |

## 변경 파일

프론트엔드:
- `src/Components/AdminCompetitions.tsx`, `admin-competitions.css`: 관리 UI, 오류·빈 화면·작업 상태·모바일 레이아웃.
- `src/App.tsx`: 관리자 전용 진입 버튼·관리 화면·게시판 복귀 시 데이터 갱신.
- `src/types.ts`, `src/seo/routes.ts`, `src/seo/metadata.ts`: 관리 경로 및 noindex 메타데이터.
- `docs/competition-automatic.md`: 이 문서.

백엔드:
- `sql/030_competition_automation.sql`: `competition_state`, `competition_sources`, `competition_runs`, `competition_items`, `competition_identity`, 기존 게시글 수동 수정/삭제 보호 트리거.
- `competitions/CompetitionSource.java`, `CodeforcesSource.java`, `OfficialApiSources.java`: 모듈화한 제공자 및 공식 API 어댑터.
- `competitions/CompetitionText.java`, `CompetitionWriter.java`, `CompetitionHttp.java`: 정규화·본문 생성·Groq 근거 검증·제한된 HTTP 처리.
- `competitions/CompetitionService.java`, `CompetitionController.java`, `CompetitionScheduler.java`: DB 잠금·중복/상태 관리·관리 API·스케줄러.
- `community/CommunityService.java`: 기존 본문 처리/제약을 재사용하는 내부 자동 게시 경로.
- `config/SecurityConfig.java`, `application.yml`, `.env.example`, `README.md`: 권한 경로·환경변수·배포 안내.

앱 런타임 라이브러리는 추가하지 않았습니다. 기존 Spring/JdbcTemplate/Jsoup/Jackson/Java HTTP 및 프론트 React/lucide-react를 재사용합니다. 검증 도구와 테스트 코드는 `/tmp`에만 두었고 배포 코드에는 추가하지 않았습니다.

## 검증 결과

- 프론트 TypeScript + Cloudflare 클라이언트/SSR 빌드 통과. 기존 PDF 등 500 KB 이상 청크 경고는 남아 있습니다.
- Java 21 `bootJar` 빌드 통과.
- 격리된 PostgreSQL 16.4에서 기존 SQL 001–029와 030 적용 및 030 재실행 통과.
- 실제 DB 서비스 검증: 신규 게시/기존 봇 계정/반복 수집 및 URL 중복/마감 연장/모집 종료·재개/작성일·댓글·좋아요 보존/직접 수정 보호/게시 제외/삭제 후 재생성 방지/명시적 제외 해제/수집처·AI 실패 후 안전 재시도/일반 회원 차단/두 인스턴스 동시 실행/만료 임대 복구/하루 예약 중복 방지/오래된 작업 쓰기 차단/없는 봇 계정 대체 금지 통과.
- 실제 HTTP 검증: 비회원·일반 회원 관리 API 차단, 유효 CSRF 없는 관리자 쓰기 차단, 설정·수집처 변경, 잘못된 revision 충돌, 초안·게시·숨김, 기존 뉴스/커뮤니티/로그인 조회 통과.
- 실제 Chromium 브라우저에서 관리자 진입·초안 작성·미리보기·게시, 일반 회원/비회원 버튼 숨김과 경로 차단, 390px 모바일 가로 넘침 없음, 처리되지 않은 브라우저 오류 없음 확인.
- 실제 Codeforces API를 운영용 HTTP 어댑터로 호출해 2,185개 대회 응답을 수신·파싱했습니다. 종료된 신규 항목은 게시하지 않는 필터를 적용합니다. 악성 링크/HTML 제거와 원문에 없는 AI 상금 응답 거부 확인.
- 외부 Groq 호출은 테스트 대역을 사용했습니다. 운영 Groq 키, Kaggle 인증 API, 기업마당 인증 API, Railway 운영 스케줄의 실제 06:00 실행은 이 로컬 검증에 포함되지 않습니다. 배포 후 첫 수동 실행으로 확인해야 합니다.


## 출력 품질 개선 (형식 버전 2)

- `032_competition_quality.sql`: 여섯 가지 접수·대회 상태, 형식 버전, AI 추출 캐시, 공식 페이지 보강 캐시, 이미지 첨부/사용권 이력 추가. 재실행 가능한 SQL입니다.
- 실제 일정은 한국 시간으로 변환하고 `2026년 12월 29일 23:35 (KST)` 형태로 표시합니다. 180분은 `3시간`, 150분은 `2시간 30분`으로 표시합니다. 시간대 없는 기계 형식 날짜는 임의 변환하지 않고 생략합니다.
- 접수 예정·접수 중·접수 마감과 대회 예정·진행 중·종료를 구분합니다. 접수 기간을 모르면 접수 중으로 추측하지 않습니다. 관리자도 여섯 상태를 지정할 수 있습니다.
- 기업·기관 및 학생/개발자 참가 공고를 우선 처리합니다. Codeforces는 뒤에서 처리하고 일일 신규 한도를 적용합니다. 일반 특강·웨비나·교육생 모집·광고성 교육 행사와 이미 접수가 마감되거나 종료된 대회는 신규 게시하지 않습니다.
- 다음 정상 업데이트에서 활성 수집처의 기존 자동 글도 형식 버전 2로 바뀝니다. 현재 피드에서 빠졌더라도 저장된 공식 사실로 형식을 갱신합니다. ID·작성일·댓글·좋아요를 유지하며 관리자 직접 수정/숨김/삭제/게시 제외·자동 갱신 제외 글은 그대로 둡니다. 운영 DB의 글은 이번 로컬 개발 중 수정하지 않았습니다.
- 공식 공고 보강은 `COMPETITION_OFFICIAL_NOTICE_HOSTS`에 권한 검토를 마친 **정확한 호스트**를 지정한 경우에만 실행합니다. robots/AI 입력 제한을 확인하며 인증·접근 제한을 우회하지 않습니다. 같은 호스트의 HTTPS만 허용하며 리다이렉트도 요청 전에 검사합니다. 성공 정보는 24시간 캐시하고 실패 시 이전 정보를 보존합니다.
- 공고의 이름이 일치하는 Event 구조화 데이터 또는 제목이 일치하는 본문의 명시적 표 항목만 수집합니다. 대회 시작일·종료일·상품 판매 기간을 접수 기간으로 바꾸지 않습니다. 허가되지 않은 사이트나 robots를 읽을 수 없는 사이트는 추가 수집하지 않습니다.
- 이미지 파일은 기존 `ImageUpload` 검증과 `AttachmentService` 업로드·용량 한도·바인딩·접근 권한을 재사용합니다. 최대 3MB/2048px의 JPG·PNG·WebP만 허용하며 규격 초과나 다운로드 실패 시 글은 게시하고 관리자 오류를 남깁니다. 자동 리사이즈나 이미지 생성은 하지 않습니다.
- 이미지 URL/내용 해시 이력으로 같은 이미지의 재업로드를 막습니다. 관리자가 첨부를 삭제해도 이력을 남겨 다시 붙이지 않습니다. 기존 첨부와 저작자/라이선스 표시는 보존합니다.
- 현재 기본 Codeforces 피드에는 재사용 허가가 명시된 포스터가 없습니다. 따라서 실제 검증 예시에는 이미지가 없으며, 이미지가 없는 대회에 대체 그림을 첨부하지 않습니다. Kaggle·기업마당의 인증 API는 운영 키를 넣은 뒤 별도로 확인해야 합니다.

추가/변경 코드: `CompetitionText`, `CompetitionWriter`, `CodeforcesSource`, `OfficialApiSources`, `CompetitionService`, `CompetitionNotices`(신규), `CompetitionMedia`(신규), `AttachmentService`, `NewsHttp`, `CommunityService`, 환경변수 설정과 `AdminCompetitions.tsx`.

실제 수집 예시: [Good Bye 2026 생성 결과](examples/competition-good-bye-2026.md). 공식 Codeforces API 2,185개 응답을 확보해 검증했습니다. Groq 자체의 외부 호출은 테스트 대역으로 검증했으며 운영 키는 읽지 않았습니다. 이미지 저장/중복/삭제 보존은 사용권 메타데이터와 유효 PNG를 넣은 로컬 테스트로 확인했습니다. 실제로 허가된 외부 포스터를 확보해 첨부한 운영 검증은 아직 하지 않았습니다.

형식 버전 2 최종 검증: 프론트 Cloudflare 클라이언트/SSR 빌드, Java 21 `bootJar`, PostgreSQL 마이그레이션 재실행, 빈 항목 생략, KST 변환·기간 표시, 여섯 상태 판정, 접수 불명 시 접수 중 표기 금지, 종료 공고 신규 게시 차단, 일일 한도, 관리자 수정 보존, 기존 글 형식 갱신과 댓글·좋아요·작성일 유지, 변경 없는 공고의 AI/게시글 수정 생략, 일정 변경 시 AI 캐시 재사용, 이미지 오류 시 본문 유지, 이미지 중복·수동 삭제 보호, 실제 HTTP의 관리자 권한/CSRF, 기존 뉴스 조회를 확인했습니다. Chromium 390px 화면에서 실제 수집 데이터 기반 글과 관리자 상태 선택을 확인했고 가로 넘침·처리되지 않은 오류가 없었습니다. 검증용 코드·DB·이미지는 로컬 `/tmp`에만 두었습니다.
