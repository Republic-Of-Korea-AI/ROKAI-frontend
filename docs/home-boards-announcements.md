# 메인 게시판 미리보기와 공지

## 동작

- 메인 친구·개인 관심분야 게시판에도 제목, 작성 시각, 댓글 수와 ‘더 보기’를 표시합니다. 각 카드에는 최신 글을 최대 3개 표시합니다.
- 친구 카드는 수락된 친구의 공개 글만 조회합니다. 비로그인 상태에서는 로그인 안내를 표시합니다.
- 관심분야 카드는 저장된 관심분야에 일치하는 글을 최신순으로 조회합니다. 본인의 비공개 글은 본인에게만 표시됩니다. 기존 관심분야 전체 게시판의 관련도 정렬은 유지합니다.
- 미리보기 API는 첨부파일·본문·전체 글 수를 조회하지 않습니다. 기존 계정별 메모리 캐시(30초)를 사용하며 게시글·친구·관심분야 변경 시 기존 무효화 규칙을 따릅니다.
- 게시판 카드는 세로 flex 구조로 변경해 글 개수가 달라도 ‘더 보기’가 카드 맨 아래에 위치합니다.
- 관리자는 본인 게시글 상세 화면의 **공지로 지정 / 공지 해제** 버튼을 사용합니다. AI·뉴스·홍보·자유게시판 모두 동일하게 사용할 수 있습니다.
- 사이트 전체 공지는 최대 3개입니다. 네 번째 지정은 기존 공지를 먼저 해제하라는 오류를 반환합니다. 공지는 최근 지정 순으로 메인에 표시되며 제목을 누르면 원래 게시글로 이동합니다.
- 공개된 관리자 본인 글만 지정할 수 있습니다. 삭제·비공개·작성자 제명 또는 관리자 자격 상실 시 공개 공지에서 제외됩니다. 숨겨진 공지는 다시 공개하면 복원될 수 있으며, 다른 공지를 지정할 때 유효하지 않은 슬롯을 정리합니다.
- 모든 공지를 해제하면 메인 공지 영역을 숨깁니다. 기존 ‘반가워요’ 문구는 표시하지 않습니다.

## 배포

1. 실제 백엔드가 사용하는 DB에 `ROKAI-backend/sql/016_post_announcements.sql`을 적용합니다. 기존 미적용 마이그레이션도 기존 배포 안내에 따라 적용합니다.
2. Railway 백엔드와 Cloudflare 프론트엔드를 배포합니다.
3. 관리자 본인 글 상세 화면에서 공지를 지정합니다. 자동으로 등록되는 기본 공지는 없습니다.

016은 게시글을 변경하지 않고 세 개의 공지 슬롯만 추가합니다. 재실행해도 기존 지정 상태를 덮어쓰지 않습니다. 슬롯 범위 제약과 트랜잭션 행 잠금으로 동시 등록 시에도 최대 3개를 보장합니다. 삭제된 게시글은 FK `ON DELETE SET NULL`로 슬롯을 비웁니다. 운영 DB 적용과 배포는 이번 코드 수정 작업에서 실행하지 않았습니다. 신규 라이브러리는 없습니다.

## API

- `GET /api/posts/friends/preview`: 인증·프로필 완료 필요, 최신 글 3개.
- `GET /api/posts/interests/preview?interest=LLM`: 관심분야별 최신 글 3개, 서버에서 공개 범위 검증.
- `GET /api/posts/announcements`: 공개 공지 목록, 최대 3개.
- `PUT /api/posts/{id}/announcement` `{ "enabled": true | false }`: 관리자·작성자 일치 및 CSRF 검증. 성공 시 현재 공개 공지 목록 반환.

## 검증

- 백엔드 통합 테스트: 친구 수락/비공개/제명 필터, 관심분야 최신순/본인 비공개/입력 검증, 4개 게시판의 관리자 소유권과 CSRF, 공지 동시 등록·멱등성·삭제 후 슬롯 재사용.
- Playwright: PC·모바일 최근 3개 카드와 하단 정렬, 비로그인 친구 조회 방지, 공지 지정/해제/최대 개수/링크 이동/일반 회원 버튼 비노출.

## 이번 변경 파일

- 프론트엔드: `src/App.tsx`, `src/Components/BoardCard.tsx`, `src/Components/HomeFeedCard.tsx`(추가), `src/Components/Announcements.tsx`(추가), `src/Components/PostDetail.tsx`, `src/Components/board-card.css`, `src/app.css`, `src/lib/boardCache.ts`.
- 백엔드: `HomePostsController.java`·`HomePostsService.java`(추가), `SecurityConfig.java`, `sql/016_post_announcements.sql`(추가), `README.md`.
- 테스트: `tests/home-boards-announcements.spec.ts`(추가), `tests/community.spec.ts`의 홈 카드 수 기대값 및 기존 관리자 테스트의 정보 탭 이동, 백엔드 `SecurityIntegrationTests.java`, `application-test.yml`.

검증 결과: 새 브라우저 테스트 8개와 관련 기존 회귀 테스트 12개(PC·모바일) 통과. 기존 관리자 테스트는 현재 UI의 ‘정보’ 탭 이동을 추가한 뒤 재실행하여 통과했습니다. 백엔드 전체 112개 중 110개 통과, 외부 뉴스 확인용 2개 건너뜀. `npm run build`, `npm run build:cloudflare`, 백엔드 `test bootJar` 통과. 프론트 빌드에는 기존 대용량 번들 경고가 있으며 빌드 실패는 없습니다. 백엔드 통합 테스트 DB는 H2 PostgreSQL 호환 모드이고 운영 Neon DB에서는 실행하지 않았습니다.
