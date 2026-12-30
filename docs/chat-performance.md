# 메신저 실시간 처리 개선

아래는 이전 WebSocket 개선 기록입니다. 이후 추가한 Redis 캐시·재진입 최적화·환경변수·실측 결과는 [채팅 Redis 문서](chat-redis.md)를 참고하세요.

기존 React/TypeScript, Spring Boot, Neon PostgreSQL, WebSocket과 인증 구조를 유지한다. 신규 라이브러리는 없다. UI 레이아웃/CSS는 변경하지 않았다.

## 동작

- `message`/`ack` 프레임의 메시지를 React 상태에 바로 병합한다. 메시지마다 내역/목록을 HTTP로 다시 읽지 않는다.
- 메시지 ID로 중복 수신을 제거하고, `(senderId, clientId)`로 임시 메시지를 저장된 메시지와 대응시킨다. 기존 wire 필드 `clientId`가 clientMessageId 역할을 한다.
- Enter/전송 버튼은 즉시 입력창을 비우고 `pending` 메시지를 표시한다. 이미지 압축/업로드도 임시 미리보기 표시 후 실행한다. 성공 시 `sent`, 실패 시 `failed`와 재전송 버튼을 표시한다. 재전송은 원래 clientId/본문/이미지 ID를 유지한다.
- 이미지 첨부·음성 입력·모바일 드래그·PC X 닫기 기능을 유지한다. 인증 계정 변경 시 대화 상태와 임시 이미지 URL을 정리한다.
- 이벤트의 상대 프로필, 최근 메시지, 최근 활동 시간, 대화별 미읽음 수로 목록/배지를 갱신한다. `(latestId, through)`가 더 오래된 읽음 상태는 무시한다.
- 최초 진입은 최근 50개, 이전 메시지는 `before` 커서로 조회한다. 재연결은 `after` 커서로 누락분을 50개씩 끝까지 조회한다. 재연결/명시적 재시도 때 목록 요약도 갱신한다.
- `previousId`로 연속 수신 지점을 추적한다. 더 큰 ID의 이벤트가 먼저 도착한 직후 연결이 끊겨도 중간 메시지를 건너뛰지 않는다. 읽음 처리도 연속 수신 범위 안에서만 수행한다.
- 송신자에게는 커밋 후 이벤트 자체를 ACK로 전달해 중복 프레임을 줄인다. 이미 저장된 재전송도 동일한 전달 권한 검증을 거친다.
- WebSocket 수신자별 전송 직전 인증 버전·차단 여부·프로필 완료·친구 관계를 한 SQL로 재검증한다. 저장 트랜잭션의 AFTER_COMMIT 이벤트만 전파한다.
- 친구 관계 행 잠금으로 같은 대화의 저장 순서를 직렬화한다. 계정 잠금은 중복 검사 전에 취득하여 다른 연결의 동일 clientId 재시도도 보호한다. 기존 UNIQUE(sender_id, client_id), 이미지 권한, CSRF/Origin, 발급 티켓, 전송 빈도 제한을 유지한다.

## DB 및 HTTP 변경

- 전송 시 중복 회원 조회를 제거하고 친구/상대 상태 검사를 JOIN 한 번으로 합쳤다.
- JDBC generated keys로 저장 ID/시간을 받아 INSERT 뒤 SELECT를 제거했다.
- 대화 목록을 하나의 SQL로 조회하여 친구마다 마지막 메시지/미읽음 수를 다시 요청하는 N+1 패턴을 제거했다.
- 최근/이전 메시지 ID는 방향별 MAX로 조회하여 기존 `(sender_id, recipient_id, id)` / `(recipient_id, sender_id, id)` 인덱스를 활용한다.
- `014_chat_performance.sql`: `(sender_id, created_at)` 인덱스. 계정별 1분 전송 제한 검사를 지원하며 기존 데이터를 수정하지 않는다.
- 메시지 수신 시 읽음 POST는 필요할 때 수행하지만 내역/목록 GET은 수행하지 않는다. 이미지 파일 업로드 HTTP는 유지한다.

## 배포

1. 실제 Railway가 연결하는 Neon DB에 백엔드 `sql/014_chat_performance.sql`을 적용한다. 선행 `012_chat.sql`이 있어야 한다.
2. Railway 백엔드를 먼저 배포한다. 추가 이벤트 필드와 `after` 조회를 지원해야 한다.
3. Cloudflare 프론트엔드를 배포하고 페이지를 새로고침한다.
4. 운영 계정 두 개로 전송/재연결을 확인한다.

새 필수 환경 변수나 라이브러리는 없다. 기존처럼 소켓/티켓은 단일 프로세스 메모리에 있으므로 Railway replica 1 구성을 유지한다. 이번 작업에서 커밋·푸시·배포는 실행하지 않았다.

## 변경 파일

프론트엔드:

- `src/Components/ChatProvider.tsx`: 메시지 상태, 낙관적 전송, 재시도, 이벤트 기반 목록/미읽음, 연속 수신 커서, 계측.
- `src/Components/ChatDock.tsx`: 직접 메시지 표시, 증분/과거 조회, 전송 상태/재시도 UI.
- `src/lib/chatMessages.ts`: ID/clientId 중복 제거 및 정렬 공통 함수.
- `docs/chat-performance.md`: 동작·측정·배포 기록.

백엔드:

- `src/main/java/kr/rokai/chat/ChatController.java`: after 조회, 미읽음 요약 응답.
- `src/main/java/kr/rokai/chat/ChatService.java`: SQL 최적화, 증분 조회, 중복 전송 직렬화, 이벤트 수신 권한/상태 조회.
- `src/main/java/kr/rokai/chat/ChatSocket.java`: 커밋 후 이벤트 데이터, 중복 검증 제거, 소켓/서버 계측.
- `src/main/java/kr/rokai/chat/ChatJdbc.java`: JDBC 호출 수/시간 계측 래퍼.
- `src/main/java/kr/rokai/chat/ChatMetrics.java`: 전송 요청별 계측 및 DEBUG 로그.
- `sql/014_chat_performance.sql`: 전송 빈도 검사 인덱스.
