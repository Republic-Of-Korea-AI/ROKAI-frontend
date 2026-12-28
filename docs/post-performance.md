# 게시글 조회·작성 성능 개선

2026-12-27. 기존 React/TypeScript, Spring Boot, Neon PostgreSQL, 파일 BYTEA 저장 구조를 유지했다. 신규 인프라·라이브러리·DB 마이그레이션은 없다. 커밋·푸시·배포는 수행하지 않았다.

후속 작업에서 게시판 조회에 선택적 30초 메모리 캐시와 낙관적 업데이트를 추가했다. 현재 캐시 동작은 [즉시 반영과 게시판 캐시](optimistic-updates.md)를 참고한다.

## 변경 내용

- 모든 게시글 목록(일반·인기·친구·관심분야·작성자)에 대해 먼저 조회 권한을 적용한 게시글 ID만 모아 첨부 메타데이터를 한 번에 조회한다. 파일 바이트는 목록에서 읽지 않는다. 빈 목록은 첨부 조회도 생략한다.
- 첨부 연결 시 최대 10개의 파일을 ID순으로 한 번에 잠그고, 소유자·기존 연결·만료·총 용량·페이지 수를 검증한다. 제거와 순서 갱신도 각각 한 SQL로 처리한다. 실패하면 게시글과 첨부 연결 변경 모두 롤백된다.
- 글 작성 결과를 만들 때 이미 검증한 회원 정보를 재사용한다. 새 글에 존재할 수 없는 댓글 목록 조회와 빈 첨부 연결 정리를 생략한다. 수정·댓글·반응 처리도 같은 요청 안에서 회원 정보를 재사용한다. 매 HTTP 요청의 JWT 검증, DB의 정지·토큰 버전 확인, 작성자/관리자 권한 검사는 유지한다.
- 업로드의 파일 검증·디코딩을 회원 행 잠금 전에 수행해 잠금 점유 시간을 줄인다. 잠금 후 임시 파일 개수·바이트 합계를 한 SQL로 다시 확인하므로 동시 업로드로 한도를 우회할 수 없다.
- 브라우저의 같은 GET 요청은 진행 중인 요청만 공유한다. 완료한 결과를 장기간 캐시하지 않으며 쓰기·로그아웃·세션 무효화 때 공유 목록을 비운다. SSR에서는 사용자별 요청이나 CSRF 토큰을 공유하지 않는다.
- 초기 회원·게시글·인기글 조회를 독립적으로 시작하고, 상세 조회는 세션 확인 뒤 시작해 로그인 상태 변경에 따른 이중 조회를 줄인다. 글 등록 후에는 기존처럼 서버의 등록 응답으로 목록을 갱신한다.
- CSRF 토큰은 브라우저 메모리에서 공유한다. 동시에 처음 쓰기를 하더라도 토큰 조회는 하나다. 서버의 `CSRF_INVALID`에만 토큰을 갱신해 정확히 한 번 재시도한다. 권한 거절·네트워크 오류·503은 쓰기를 자동 재전송하지 않는다. HTTP-only 쿠키, 마스킹, CSRF 필터, Origin/CORS 정책은 유지한다.
- 파일당 압축 → 업로드 작업을 최대 2개까지 병렬 실행한다. 전송 중인 용량도 예약해 합계 50MB 한도를 지키며, 완료 순서가 달라도 첨부 순서는 선택 순서로 유지한다. 오류가 나면 새 작업을 시작하지 않고 이미 진행 중인 작업까지 마친 뒤 오류를 표시한다. 성공한 파일은 유지하고, 페이지 한도 초과로 거절한 임시 파일은 삭제를 요청한다.

## 운영에서 구간별 시간 확인

브라우저 개발자 도구의 Performance/User Timing에 다음 항목을 기록한다. 본문·회원 ID·파일명·토큰은 기록하지 않는다. 같은 측정 이름의 항목은 100개를 넘으면 비워 장시간 열린 탭의 누적을 제한한다.

- `rokai:csrf`: 토큰 취득 시간.
- `rokai:posts:GET`, `rokai:posts:POST`: 토큰 대기(쓰기), HTTP 왕복, JSON 처리까지.
- `rokai:attachment:compress`: 파일 준비/압축.
- `rokai:attachment:upload`: 파일 전송·서버 응답.
- `rokai:attachments:batch`: 파일 선택 묶음 전체 처리.

백엔드에서 `logging.level.kr.rokai.common.OperationTiming=DEBUG`를 설정하면 다음 구간을 로그로 확인할 수 있다. Railway 환경변수로 패키지 로그를 켜려면 `LOGGING_LEVEL_KR_ROKAI_COMMON=DEBUG`를 사용할 수 있다. 필수 설정은 아니다.

- `posts_list`: authorize / rows / attachments / count / total.
- `posts_create`: authorize_validate / insert / bind / response / total.
- `attachment_upload`: authorize / validate_decode / lock_quota / insert / total.

서비스 로그의 total은 서비스 메서드 내부 시간으로 HTTP 보안 필터·직렬화·트랜잭션 최종 커밋을 포함하지 않는다. 브라우저 HTTP 구간과 함께 비교해야 네트워크/서버 지연을 구분할 수 있다. 작업 이름이 같아도 여러 사용자의 로그를 같은 요청으로 단정해서 합산하면 안 된다.

## 변경 파일

프론트엔드:

| 파일                                  | 변경                                                  |
| ------------------------------------- | ----------------------------------------------------- |
| `src/lib/api.ts`                      | 진행 중 GET 공유, CSRF 재사용·단일 갱신·제한된 재시도 |
| `src/lib/attachmentUpload.ts`         | 최대 2개 파일 처리, 용량 예약·순서·부분 실패 처리     |
| `src/lib/performance.ts`              | 제한된 개수의 브라우저 구간별 시간 기록               |
| `src/Components/AttachmentUpload.tsx` | 공통 업로드 파이프라인 연결, 기존 UI 유지             |
| `src/hooks/useCommunity.ts`           | 초기 요청 병렬화, 오래된 요청의 상태 반영 방지        |
| `src/App.tsx`                         | 세션 확인 전 중복 상세 조회 방지                      |
| `docs/post-performance.md`            | 변경 사항·측정 방법·배포 순서                         |

백엔드:

| 파일                                                     | 변경                                                  |
| -------------------------------------------------------- | ----------------------------------------------------- |
| `src/main/java/kr/rokai/community/CommunityService.java` | 첨부 일괄 조회, 요청 내 회원 재사용, 작성 조회 절감   |
| `src/main/java/kr/rokai/media/AttachmentService.java`    | 메타데이터/검증/연결 일괄 처리, 업로드 잠금 시간 감소 |
| `src/main/java/kr/rokai/config/SecurityConfig.java`      | CSRF 검증 실패를 권한 거절과 구분                     |
| `src/main/java/kr/rokai/common/OperationTiming.java`     | 서비스 구간별 시간 로그                               |
