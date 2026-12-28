# 작성자 친구·채팅 신청

## 사용 흐름

- 일반 게시판, 친구 게시판, 관심분야 게시판 목록과 게시글 상세·댓글의 작성자 메뉴(…)에서 친구 신청·취소·수락 및 채팅 신청을 할 수 있습니다. 본인과 비로그인 사용자에게는 메뉴를 표시하지 않습니다.
- 친구는 **채팅하기**로 즉시 대화합니다. 비친구는 **채팅 신청**을 보내고 상대가 수락해야 대화할 수 있습니다. 서로 신청 버튼을 눌러도 자동 수락하지 않습니다.
- 헤더 메시지 버튼 → **받은 신청**에서 수락하고 대화 또는 거절, **보낸 신청**에서 취소합니다. 받은 신청 수는 메시지 배지에 포함됩니다.
- 채팅을 수락해도 친구로 자동 등록하지 않습니다. 친구와 채팅 동의는 독립적이므로 별도로 수락한 채팅 동의가 있으면 친구 삭제 후에도 대화할 수 있습니다.
- 신청·수락·거절·취소는 커밋 후 WebSocket 이벤트로 양쪽 화면을 갱신합니다. 재연결 시 신청 상태를 다시 조회합니다. 메시지는 기존 낙관적 표시·중복 방지·누락분 동기화를 유지합니다.

## 배포

1. **Railway 백엔드가 실제 연결하는 DB/브랜치**에 백엔드 `sql/017_chat_requests.sql`을 실행합니다. 기존 001–016 중 필요한 마이그레이션이 적용된 DB를 전제로 합니다. Neon 콘솔의 DB 이름이 같아도 연결 호스트/브랜치가 다를 수 있으므로 `DB_URL`의 대상과 대조합니다.
2. 백엔드 배포 후 프론트엔드를 배포합니다. SQL 자동 초기화는 꺼져 있으므로 코드 배포만으로 테이블이 만들어지지 않습니다.
3. 친구인 계정과 비친구 계정으로 각각 메시지·사진을 확인합니다. 비친구는 받은 신청을 수락하기 전 대화 API 접근이 거부되어야 합니다.

마이그레이션은 `chat_requests` 및 인덱스를 추가하며 기존 회원·친구·메시지 데이터를 변경하지 않습니다. 운영 DB 적용과 배포는 이번 로컬 구현 과정에서 수행하지 않았습니다. 기존 단일 replica 운영 구조를 유지하며 신규 인프라·라이브러리는 없습니다.

## API와 검증

- `GET /api/chat/{peer}/access`: 친구 관계와 채팅 허용 상태. 작성자 메뉴를 열 때만 조회해 목록의 작성자 수만큼 호출하지 않습니다.
- `GET /api/chat/requests?direction=incoming|outgoing&page=0`: 30개 단위 신청 목록과 받은 신청 수.
- `PUT /api/chat/requests/{peer}`: `{action: request|accept|decline|cancel, requestId?: UUID}`. 신청 이후 동작은 현재 신청 ID가 필수입니다.
- 유일한 회원 쌍과 정렬된 회원 행 잠금으로 동시 신청을 직렬화합니다. 재신청에는 새 ID를 부여해 오래된 화면에서의 수락을 거부합니다. 수락·거절은 수신자만, 취소는 신청자만 가능합니다.
- 동일 상태 재요청은 멱등 처리합니다. 취소한 신청의 동일 신청자 재신청은 최초 신청 후 1분, 거절된 신청은 거절 후 24시간을 기다립니다. 최근 1시간의 신청 대상은 최대 20명으로 제한합니다.
- 기존 JWT·CSRF·Origin·WebSocket 티켓·제명·프로필 검증을 유지합니다. 대화 목록/기록/누락분/읽음/전송/이미지 업로드·조회/실시간 수신 모두 동일한 권한 조건을 적용합니다.
- 신청 수락 이후 동의 철회·차단 기능은 이번 범위에 추가하지 않았습니다.

## 변경 파일

프론트: `MemberActions.tsx`, `member-actions.css`, `ChatRequestsPanel.tsx`, `lib/chatRequests.ts`, `App.tsx`, `PostDetail.tsx`, `FriendsBoard.tsx`, `InterestBoard.tsx`, `ChatProvider.tsx`, `ChatDock.tsx`, `chat.css`, 문서.

백엔드: `017_chat_requests.sql`, `ChatRequests.java`, `ChatRequestController.java`, `ChatPermissions.java`, `ChatService.java`, `ChatSocket.java`, `ProfileService.java`, README.
