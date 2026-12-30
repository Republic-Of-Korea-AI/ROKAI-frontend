# 채용 자동 수집 및 게시

## 적용 범위

기존 공모전 관리 UI와 게시글 저장·인증·CSRF 구조를 재사용하되, 채용 수집처·잠금·실행 기록·중복 식별자는 별도 테이블로 분리했다. 기존 공모전 수집 설정은 변경하지 않는다.

- 작성자: 기존 `rokai261222@gmail.com` / **채용 비서**. 이메일·닉네임·가입 완료·이용정지 여부가 일치해야 게시한다. 계정을 생성하거나 다른 계정으로 대체하지 않는다.
- 매일 06:00 Asia/Seoul 실행. 서버 시작 및 5분 간격 점검으로 누락된 회차를 보완한다.
- 채용 게시판 `/jobs`의 관리자 전용 **채용 업데이트 하러 가기 ↗** → `/admin-jobs`.
- 수동 실행, 자동 실행 설정, 수집처 설정, 초안 작성, 미리보기, 게시·수정, 게시 제외, 자동 수정 제외, 상태 변경, 제공자별 실행 기록을 지원한다.
- 신규 공고 등록, 변경된 공고 갱신, 확인된 마감 상태 반영. 변경 없는 공고는 AI 호출·게시글 수정을 생략한다.
- 게시글 ID·작성일·조회수·좋아요·댓글 유지. 관리자가 직접 수정한 글은 자동 수정에서 제외하고, 삭제·게시 제외한 공고는 자동 재게시하지 않는다.
- DB lease와 트랜잭션 검증으로 다중 인스턴스·재시작·수동 동시 실행을 제어한다.
- Groq는 원문에 있는 정보만 추출한다. 원문 검증이나 API 호출 실패 시 확인된 구조화 정보만 게시하고 PARTIAL·오류 기록을 남긴 뒤 다음 실행에서 재시도한다.

## 운영 적용 순서

1. 기존 마이그레이션이 적용된 Neon DB에 백엔드 `sql/034_job_automation.sql`을 실행한다. 새 테이블 5개와 게시글 수동 수정 보호 트리거를 추가한다. 반복 실행할 수 있으며 기존 게시글을 변경하지 않는다.
2. 아래 환경변수를 Railway 백엔드에 설정하고 백엔드·프론트엔드를 배포한다. Groq 관련 기존 환경변수는 그대로 사용한다.
3. 관리자 계정으로 `/admin-jobs`에서 작성 계정 준비 상태, 수집처 활성화 여부 및 오류를 확인한다.
4. 국내 채용을 수집하려면 고용24 OPEN API 이용 승인을 받아 키를 입력한 뒤 **고용24 수집처 체크박스를 활성화**한다. 키 입력만으로 DB의 수집처 활성화 상태가 바뀌지는 않는다.
5. 수동 업데이트를 실행하고 제공자별 HTTP 상태·수집/후보/신규/수정/제외/실패 건수를 확인한다.

```ini
JOB_AUTO_UPDATE_ENABLED=true
JOB_UPDATE_CRON=0 0 6 * * *
JOB_UPDATE_TIMEZONE=Asia/Seoul
JOB_BOT_EMAIL=rokai261222@gmail.com
JOB_BOT_NICKNAME=채용 비서
JOB_AI_LIMIT_PER_RUN=20
WORK24_API_KEY=
```

Railway에는 값 자체를 입력한다. 쉘에서 직접 설정할 때 공백이 있는 닉네임·cron은 따옴표로 감싼다. 최초 배포 때 이미 06:00이 지났으면 누락 회차가 자동 실행될 수 있다. 먼저 설정만 점검하려면 `JOB_AUTO_UPDATE_ENABLED=false`로 배포하고 점검 후 켠다.

## 수집처와 제한

| 제공자 | 기본 상태 | 범위·제한 |
| --- | --- | --- |
| Jobicy | 활성화, 키 불필요 | 공식 공개 API의 Anywhere 원격 AI/SW·데이터·클라우드 관련 채용. 최근 7일 피드 최대 500건, 기존 열린 공고 최대 500건 상태 점검, 피드 밖 상세 갱신 최대 10건/실행. 고용·비자 자격은 별도 확인해야 하며 한국 취업 가능성을 보장하지 않는다. |
| 고용24 | 비활성화, 승인 키 필요 | 공식 채용목록 XML API에서 인공지능·소프트웨어·개발자·데이터 키워드 검색. 최대 1,000건/실행. 기업회원 OPEN API 신청·승인이 필요하다. |

[Jobicy 공개 API 이용 안내](https://jobicy.com/jobs-rss-feed)는 원문 링크·출처 표시 조건의 재사용과 시간당 동기화 정책을 안내한다. 이를 따라 전체 수동·자동 실행 간격을 1시간으로 제한한다. Jobicy는 정각 요청 회피 정책에 따라 06:00 작업 내 첫 요청이 약 06:01에 이뤄질 수 있다. 목록에서 사라졌다는 이유만으로 마감 처리하지 않는다.

국내 채용은 [고용24 OPEN API 안내](https://www.work24.go.kr/cm/e/a/0110/selectOpenApiIntro.do)에 따라 승인된 키로 이용한다. 이번 검증 환경에는 고용24 키가 없어 실제 인증 응답은 검증하지 못했다. 키 없는 상태에서 국내 채용이 수집된다고 표시하지 않는다. 임의의 채용 사이트 스크래핑이나 접근 제한 우회는 추가하지 않았다.

## API 및 파일

모든 관리 API는 기존 로그인·관리자 권한 및 쓰기 요청 CSRF 보호를 유지한다.

| 메서드 | 경로 | 동작 |
| --- | --- | --- |
| GET | `/api/admin/jobs` | 설정·수집처·최근 실행 기록 |
| GET | `/api/admin/jobs/items?offset=0` | 수집 공고 목록 |
| PATCH | `/api/admin/jobs/settings` | 자동 실행 설정 |
| PATCH | `/api/admin/jobs/sources/{id}` | 수집처 활성화 |
| POST | `/api/admin/jobs/run` | 수동 실행 |
| POST | `/api/admin/jobs/items` | 직접 초안 작성 |
| PATCH | `/api/admin/jobs/items/{id}` | 편집·게시·제외·상태 설정 |

프론트엔드 변경 파일:

- `src/Components/AdminJobs.tsx`
- `src/App.tsx`
- `src/types.ts`
- `src/seo/routes.ts`
- `src/seo/metadata.ts`
- `docs/job-automation.md`

백엔드 변경 파일:

- `src/main/java/kr/rokai/jobs/JobSource.java`
- `src/main/java/kr/rokai/jobs/JobProviders.java`
- `src/main/java/kr/rokai/jobs/JobText.java`
- `src/main/java/kr/rokai/jobs/JobWriter.java`
- `src/main/java/kr/rokai/jobs/JobService.java`
- `src/main/java/kr/rokai/jobs/JobScheduler.java`
- `src/main/java/kr/rokai/jobs/JobController.java`
- `src/main/java/kr/rokai/community/CommunityService.java`
- `src/main/java/kr/rokai/config/SecurityConfig.java`
- `src/main/resources/application.yml`
- `.env.example`
- `sql/034_job_automation.sql`

추가 라이브러리는 없다. API 키·토큰·인증 URL을 로그나 관리자 화면에 저장하지 않는다.

## 검증 결과 (2026-12-30)

- 프론트엔드 client·SSR 빌드, 백엔드 Java 컴파일·bootJar 성공.
- 독립된 로컬 PostgreSQL에서 신규 게시, 변경·기간 연장, 마감, 중복 제거, 수동 수정 보존, 삭제·제외 후 재게시 방지, 동시 실행·누락 회차 복구·시간 제한 검증 통과.
- 일반 회원·비로그인 관리자 API 차단, CSRF 누락 차단, 관리자 초안 생성·게시, 채용 비서 작성자 확인, 공개 게시글 조회 통과.
- 기존 공모전 게시글 저장 경로와 공모전 관리·뉴스 조회 API 회귀 검증 통과. 로컬 DB에는 기존 033 마이그레이션도 적용했다.
- Chromium 모바일 390px·데스크톱 1440px에서 관리 화면 가로 넘침 없음, 관리자 버튼 노출·비로그인 숨김, 채용 상태 메뉴, 공개 게시글·작성자 표시 및 브라우저 런타임 오류 없음 확인.
- 실제 Jobicy HTTP 200 응답에서 3건을 받아 3건 파싱·분야 검증. 해당 원본으로 로컬 DB에 채용 게시글 3건 생성 확인.
- 실제 Groq 호출 3건은 원문 근거 검증을 통과하지 못해 확인된 필드로 대체 게시. 실행 결과 PARTIAL, 오류 기록 및 재시도 상태를 확인했다. AI 요약 성공으로 보고하지 않는다.
- 고용24는 공식 XML 형식 테스트 데이터로 파싱·한국 시간 마감일·오류 응답·XXE 차단 검증. 실제 키를 사용한 수집은 미검증.
- 운영 계정은 읽기 전용 조회로 이메일·닉네임 `채용 비서`·가입 완료·정상 상태 확인. 운영 DB 마이그레이션, 운영 게시글 생성, 배포는 수행하지 않았다.

검증용 데이터·스크립트는 `/tmp/rokai-jobs`에만 보관하며 배포 소스에 포함하지 않았다.
