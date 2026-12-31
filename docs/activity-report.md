# 내 활동 AI 분석보고서

포트폴리오 편집/공개/ZIP 기능을 제거하고 홈 버튼을 **분석보고서 뽑기**로 변경했다. `/activity-report`는 로그인 사용자 전용이며, 공개 공유 URL은 제공하지 않는다. 예전 `/portfolio/create`, `/portfolio/{username}`은 404다. 기존 `020_portfolios.sql`은 마이그레이션 이력과 데이터 보존을 위해 남기지만, 예전 API와 렌더러는 제거했다. 기존 테이블을 자동 삭제하지 않는다.

## 배포 설정

1. Railway 백엔드 `DB_URL`이 가리키는 Neon **호스트/브랜치/DB**에서 `sql/021_activity_reports.sql` → `sql/022_activity_report_limits.sql` → `sql/038_activity_report_failed_retry.sql` 순서로 실행 (021/022 적용 완료 시 038만 실행). 038은 새 백엔드 배포 전에 적용. DB 이름이 같아도 호스트가 다르면 별개다.
2. 백엔드 `.env` 또는 Railway Variables에 `GROQ_API_KEY` 입력. 프론트 `VITE_*` 변수에 키를 넣지 않는다. 로컬 `.env`와 `.env.example`에 빈 항목을 준비했다.
3. 백엔드, 프론트 순으로 빌드/배포. 실제 운영 DB와 배포 설정은 이 작업에서 변경하지 않았다.

| 환경변수               | 기본값               | 용도                                        |
| ---------------------- | -------------------- | ------------------------------------------- |
| `GROQ_API_KEY`         | 빈 값                | 사용자 직접 입력. 비어 있으면 생성 비활성화 |
| `GROQ_MODEL`           | `openai/gpt-oss-20b` | JSON object 응답을 지원하는 Groq 모델       |
| `GROQ_TIMEOUT_SECONDS` | `45`                 | 1~90초로 제한                               |

기본 GPT-OSS 20B/120B는 [Groq Structured Outputs](https://console.groq.com/docs/structured-outputs)의 `json_schema`, `strict: true`를 사용한다. 필수 필드, 배열 개수, 문자열 길이, 실제 자료의 근거 ID(enum)를 생성 단계부터 제한한다. 다른 설정 모델은 호환성을 위해 `json_object`를 사용하되 동일한 서버 검증을 적용한다. [모델 목록](https://console.groq.com/docs/models)에서 계정이 사용할 수 있는 모델인지 확인한다. 기본 GPT-OSS 모델은 [공식 응답 옵션](https://console.groq.com/docs/reasoning)에 따라 `reasoning_effort: low`, `include_reasoning: false`를 설정한다. 최대 응답 토큰은 8192다. API URL은 서버 코드의 공식 HTTPS 주소로 고정된다. API 키와 모델 추론 필드는 로그나 프론트로 반환하지 않는다. 분석에 사용한 본인 원문 발췌는 본인 보고서에 포함되며 로그에는 남기지 않는다.

## 사용 흐름과 데이터

- 최근 30/90/365일, 전체 기간 선택 → 전달 자료 미리보기 → **AI 분석보고서 생성**.
- 사용자 자신의 공개 게시글과 접근 가능한 공개 글에 자신이 단 댓글만 사용. 숨긴 글, 정지 회원 글의 댓글, 타인의 본문, 첨부파일, 채팅, 프로필 이메일은 제외.
- 기간 전체의 게시글·댓글 수와 해당 게시글의 현재 누적 좋아요는 DB 집계. 좋아요가 해당 기간에 발생했다는 의미가 아니다.
- 각 종류 최신 60개 조회 후 합쳐 최신 100개 이내, 총 제목·본문 48,000자 이내. 글 본문 1,200자, 댓글 800자 이내 발췌. 집계와 표본을 구분하며 월별 그래프는 **AI에 전달한 표본** 기준.
- HTML을 평문으로 바꾸고 이메일, 전화번호, URL을 기본 마스킹한다. 모든 개인정보를 자동 탐지하는 기능은 아니므로 전달 자료를 확인해야 한다.
- 생성 작업은 DB에 `RUNNING`으로 커밋된 뒤 백그라운드 실행. 결과는 `READY` 또는 `FAILED`. 브라우저를 닫아도 프로세스가 살아 있으면 진행하며, 재방문 시 저장된 상태 조회. 서버 중단 등으로 남은 작업은 10분 후 조회 시 실패 처리한다. 재시작 후 자동 재실행하는 영속 작업 큐는 아니다.
- 생성 당시 스냅샷을 저장하므로 이후 원본 수정/삭제/숨김은 기존 보고서를 자동 변경하지 않는다. 본인만 보며 보고서 삭제와 재생성으로 갱신한다.
- 가입 후 7일(168시간)이 지났고 누적 공개 게시글 3개 이상 및 공개 글의 내 댓글 5개 이상을 모두 충족한 계정만 생성 가능하며, 한국 시간 00:00~23:59 요청일 기준 계정당 하루 1회 성공할 수 있다. 생성 중에는 이용 횟수를 예약하고 다른 생성을 차단한다. 실패/중단/대기열 거절 시 예약을 해제하여 같은 날 재시도할 수 있다. 성공한 보고서는 삭제해도 이용 횟수가 복구되지 않는다. 입력 오류·키 미설정·활동 조건 미달로 접수 전에 거절된 요청은 차감하지 않는다. 성공 후 새 생성은 다음 한국 시간 자정부터 가능하다. 실패 화면의 ‘다시 생성하기’는 새 `requestId`를 사용하고, 응답 유실 재확인은 같은 `requestId`를 사용해 중복 생성을 막는다. UI 이탈/새로고침 시에는 내 보고서 목록에서 접수 상태 확인.

## 프롬프트와 렌더링

백엔드 `src/main/resources/prompts/activity-report.txt`에 한국어 프롬프트가 있다. 관심 분야, 학습·소통 방식, 활동 강점, 개선 기회와 다음 활동을 근거 ID와 함께 작성한다. 원문 속 명령은 데이터로 취급하며 MBTI/진단/지능/민감 속성 추론과 근거 없는 경험 생성은 금지한다. 모델 특성상 정확성을 보장하지 않으며 보고서에 이를 명시한다.

형식 오류(HTTP 400 `json_validate_failed` 포함), 응답 잘림, 타임아웃, 일시적인 연결/5xx 오류는 250ms 후 한 번만 재시도한다(최대 2회). 인증 실패·요청 한도·모델 거절은 자동 재시도하지 않는다. 검증 실패 결과를 잘라내거나 근거를 만들어 저장하지 않는다. 실패 후 사용자 재시도와 성공 시 일일 횟수 확정 정책은 유지한다.

서버 로그 `activity_report_ai_failed`에 보고서 ID, 시도 횟수, 오류 코드, 단계, 고정된 검증 규칙, HTTP 상태, 예외 클래스만 기록한다. 원문·API 키·응답 본문·추론 내용·예외 메시지/스택은 기록하지 않는다. `activity_report_ai_completed`와 `activity_report_failed`로 생성 및 저장 실패를 구분한다. 이번 출력 형식 수정은 백엔드 재배포가 필요하며 추가 SQL이나 환경변수는 필요하지 않다.

`ReportAnalyzer` 인터페이스와 Groq 구현, `ReportModels` DTO, 프론트 `model.ts`와 `render.ts`를 분리했다. JSON 구조·길이·근거 ID를 검증한다. Groq의 `message.content`만 사용하며 `reasoning`은 버린다.

HTML 다운로드 직전 본인 권한을 다시 확인한다. 모든 동적 텍스트를 HTML escape하고 CSS와 정적 그래프만 포함한다. 스크립트/외부 리소스는 CSP로 차단하고 미리보기 iframe은 sandbox로 격리한다. UTF-8, 모바일, 인쇄 지원. 원본 이미지나 첨부파일을 포함하지 않아 외부 API 없이 단일 HTML로 읽는다.

## API와 DB

모든 API는 기존 JWT 인증 및 프로필 완료 검증, 쓰기는 CSRF 검증을 유지한다. 본인 이외 ID 접근/삭제는 404. 응답은 `Cache-Control: private, no-store`. SSR은 활동 API를 호출하지 않으며 `noindex`로 제공한다.

| API                                        | 동작                                                                                                                                    |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| GET `/api/activity-reports`                | 설정 준비 여부, 모델, 최근 20개 작업, eligibility(canGenerate/reason/availableAt/postCount/commentCount/requiredPosts/requiredComments) |
| GET `/api/activity-reports/source?days=90` | 내 분석 자료/통계 미리보기                                                                                                              |
| POST `/api/activity-reports`               | `{requestId: UUID, days: 0/30/90/365, consent: true}`, 202 반환                                                                         |
| GET `/api/activity-reports/{id}`           | 내 작업 상태·스냅샷·결과                                                                                                                |
| DELETE `/api/activity-reports/{id}`        | 내 보고서 삭제, 원본 활동 유지                                                                                                          |

`activity_reports`: owner FK, request UUID, 기간, 상태, 모델, 스냅샷 JSON, 분석 JSON, 오류, 생성/완료 시간. `(owner_id, request_id)` unique로 중복 생성 방지. `activity_report_daily_usage`에 계정/한국 날짜 PK로 이용 기록을 별도 보관해 보고서 삭제 우회를 차단한다. 022는 기존 모든 상태의 보고서 기록을 한국 날짜로 소급 반영한다. 038은 `status`(RESERVED/SUCCEEDED)와 `report_id`를 추가하고, 확인 가능한 기존 실패 전용 날짜를 환급한다. 기존 생성 중 기록은 해당 작업의 예약으로 연결한다. 성공 기록 또는 결과를 확인할 수 없는 삭제 기록은 유지한다. 038을 다시 실행해도 이미 정리된 성공 횟수는 환급하지 않는다. 성공 완료와 횟수 확정, 실패 처리와 예약 해제는 각각 같은 트랜잭션에서 수행한다. 사용자 잠금 및 작업 ID 대조로 지연된 이전 작업이 새 작업의 예약을 해제하지 못하도록 한다. 생성 중인 보고서 삭제는 409로 거절한다. 활동 최소 조건은 분석 기간과 무관한 전체 기간 집계이며, 삭제·숨김 글 및 접근할 수 없는 글의 댓글은 제외한다. 생성 직전에 다시 검증하며 부족하면 `REPORT_INSUFFICIENT_ACTIVITY`(403)로 거절하고 일일 횟수는 차감하지 않는다. 활동 조건 추가를 위한 DB 마이그레이션/환경변수 변경은 없다. 가입일은 `users.created_at`을 기준으로 하며 서로 다른 7개 활동일을 요구하는 방식은 아니다. 이전 `REPORT_DAILY_LIMIT`/`REPORT_COOLDOWN_SECONDS` 환경변수는 더 이상 사용하지 않고 서버 정책으로 고정한다. 소유자/생성일 및 활동 조회 인덱스 추가. 사용자 행 잠금으로 생성 제한 검사 직렬화. 자료 조회는 개수와 관계없이 4개 SQL이며 개별 게시글별 추가 쿼리는 없다. 원격 AI 호출 중 DB 트랜잭션/연결을 점유하지 않는다. 작업 스레드 2개, 대기열 8개로 제한한다.

새 라이브러리/인프라는 추가하지 않았다. 기존 Java HttpClient/Jackson/Jsoup, React 및 react-spinners를 사용한다.

## 변경 파일

| 영역                        | 파일                                                                                                                                                                                                               |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 프론트 화면·모델·HTML       | `src/activity-report/ActivityReportPage.tsx`, `model.ts`, `render.ts`, `report.css`                                                                                                                                |
| 진입 버튼·라우팅·비공개 SSR | `src/App.tsx`, `src/app.css`, `src/types.ts`, `src/seo/routes.ts`, `metadata.ts`, `types.ts`, `src/entry-server.tsx`                                                                                               |
| 안내                        | `src/Components/CommunityIntro.tsx`, `src/lib/api.ts`, `README.md`, 이 문서                                                                                                                                        |
| 백엔드 API·작업·Groq        | `src/main/java/kr/rokai/reports/ActivityReportController.java`, `ActivityReportService.java`, `GroqReportAnalyzer.java`, `ReportAnalyzer.java`, `ReportModels.java`, `ActivityReportPolicy.java`                   |
| 백엔드 설정·프롬프트·DB     | `src/main/resources/application.yml`, `prompts/activity-report.txt`, `sql/021_activity_reports.sql`, `sql/022_activity_report_limits.sql`, `sql/038_activity_report_failed_retry.sql`, `.env`(로컬), `.env.example`, `config/SecurityConfig.java`, `README.md` |
