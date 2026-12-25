# 메신저 실시간 처리 개선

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

## 측정 방법

브라우저 비교는 수정 전 Git HEAD 복사본과 수정 후 코드에 동일한 가상 WebSocket/HTTP 서버를 적용했다. ACK 지연 600ms, 내역 조회 지연 300ms를 고정했다. MutationObserver로 Enter 입력부터 메시지 DOM 표시까지 측정했다. 이 수치는 실제 Railway 왕복 지연을 의미하지 않는다.

서버 비교는 같은 머신의 Spring Boot 임의 포트 + H2 PostgreSQL 모드 + 실제 Java WebSocket 클라이언트 2개로 실행했다. 워밍업 2회 후 10회의 중앙값을 비교한다. DB 호출 수는 ChatJdbc와 회원 검증의 JDBC 작업을 계측하며 INSERT도 포함한다. 서버 시간은 트랜잭션/커밋/이벤트 전달을 포함한 send 처리 시간, JDBC 시간은 왕복·매핑을 포함한 JDBC 작업 시간, 소켓 쓰기 시간은 서버 sendMessage 호출 시간이다. 소켓 쓰기 시간은 상대 브라우저에 도착하는 인터넷 편도 시간이 아니다.

측정 결과는 아래 표에 기록한다. 운영 Railway ↔ Neon 지연이나 인터넷 편도 지연은 아직 측정하지 않았다.

| 항목                                                      | 수정 전 | 수정 후 |
| --------------------------------------------------------- | ------: | ------: |
| 브라우저 전송 → DOM 표시 (데스크톱 단일 비교)             | 957.8ms |  21.2ms |
| 전송당 내역 GET                                           |     1회 |     0회 |
| 전송당 목록 GET                                           |     1회 |     0회 |
| 본인 전송에 따른 불필요한 읽음 POST                       |     1회 |     0회 |
| 실시간 텍스트 전송 DB 작업 (소켓 2개)                     |    16회 |     8회 |
| 친구 30명 목록/미읽음 조회 DB 작업                        |    64회 |     4회 |
| 서버 send 처리 중앙값                                     | 3.676ms | 2.101ms |
| JDBC 작업 중앙값                                          | 2.321ms | 1.152ms |
| 서버 WebSocket 쓰기 중앙값                                | 0.359ms | 0.311ms |
| 클라이언트 전송 → 상대 클라이언트 수신 확인 중앙값 (로컬) | 3.937ms | 2.760ms |

모바일 에뮬레이션의 수정 후 DOM 표시는 21.0ms였다. 서버 수치는 로컬 H2/loopback에서 측정했으며 운영 성능 보장 수치가 아니다. ACK를 기다리도록 고정한 600ms 동안에도 입력창 초기화와 pending 표시가 즉시 이루어지는 것을 확인했다. 서버의 인터넷 편도 전달 시간은 측정하지 않았다. 측정 원본은 [chat-performance-results.json](./chat-performance-results.json)에 보관했다.

검증 결과: 브라우저 20개 통과, 전체 백엔드 88개 통과/외부 RSS 선택 테스트 1개 건너뜀, 마지막 ACK 최적화 후 채팅 통합 테스트 7개 재통과. 일반/Cloudflare 프론트 빌드 및 백엔드 bootJar 성공.

## 검증 및 범위

- 브라우저: Chromium 데스크톱 및 모바일 에뮬레이션. 전송 즉시 표시/입력 초기화, 연속 전송, 메시지/ACK 중복, 실패 재전송, 저장 후 ACK 유실, 62개 누락 메시지 복구, 이벤트 순서 역전 후 단절, 목록/미읽음 갱신, 이미지 압축 업로드, 음성 입력, 최소화/닫기를 확인한다.
- 독립 브라우저 컨텍스트 두 개에서 양방향 이벤트를 검증한다. UI 테스트의 전송 서버는 가상 서버이며, 백엔드는 별도의 실제 WebSocket 통합 테스트로 검증한다. Safari/Firefox 및 운영 계정 간 최종 E2E는 수행하지 않았다.
- 백엔드: 실제 소켓 2개 송수신, 중복 저장 방지, 동시 양방향 전송, 4개 동시 재시도, 증분/이전 페이지 조회, 롤백 미전달, 비친구 접근 차단, 세션 철회, Origin/티켓/CSRF, 이미지 권한/시그니처/용량 제한을 검증한다.
- Neon PostgreSQL에는 수정 SQL에 대해 읽기 전용 EXPLAIN을 실행했다. 운영 채팅 데이터 생성/수정 및 014 적용은 하지 않았다.
- 일반 프론트 빌드, Cloudflare 빌드, 백엔드 bootJar를 확인한다.

## 재현

```sh
# 프론트엔드
PLAYWRIGHT_PORT=5197 npx playwright test tests/chat.spec.ts --workers=1
npm run build
npm run build:cloudflare

# 백엔드 (Java 21)
./gradlew test bootJar
./gradlew test --tests 'kr.rokai.chat.ChatIntegrationTests.measuresRealWebSocketServerJdbcAndRoundTrip' --rerun-tasks
./gradlew test --tests 'kr.rokai.chat.ChatIntegrationTests.measuresConversationQueryCountForThirtyFriends' --rerun-tasks
```

`CHAT_BENCH`, `CHAT_LIST_BENCH`는 Gradle 테스트 XML/HTML의 표준 출력에서, `CHAT_COMPARISON`은 Playwright 출력에서 확인한다. 브라우저의 `performance.getEntriesByName('chat:optimistic-paint')`는 React 갱신 후 두 번의 animation frame까지의 시간, `chat:confirmation`은 저장 확인/동기화 완료까지의 시간이다. 실패 후 뒤늦게 확인된 메시지는 재시도 대기 시간도 포함한다.

운영에서 JDBC 왕복을 포함한 서버 계측이 필요하면 Railway에 `LOGGING_LEVEL_KR_ROKAI_CHAT=DEBUG`를 설정한다. `chat_send server_ms=... jdbc_ms=... websocket_write_ms=... statements=...` 로그는 메시지 본문이나 인증 정보를 기록하지 않는다. 기본 설정에서는 이 DEBUG 로그를 출력하지 않는다.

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
- `tests/chat.spec.ts`: UI 회귀/네트워크 횟수/표시 시간 테스트.
- `docs/chat-performance.md`: 동작·측정·배포 기록.
- `docs/chat-performance-results.json`: 전후 측정 원본.

백엔드:

- `src/main/java/kr/rokai/chat/ChatController.java`: after 조회, 미읽음 요약 응답.
- `src/main/java/kr/rokai/chat/ChatService.java`: SQL 최적화, 증분 조회, 중복 전송 직렬화, 이벤트 수신 권한/상태 조회.
- `src/main/java/kr/rokai/chat/ChatSocket.java`: 커밋 후 이벤트 데이터, 중복 검증 제거, 소켓/서버 계측.
- `src/main/java/kr/rokai/chat/ChatJdbc.java`: JDBC 호출 수/시간 계측 래퍼.
- `src/main/java/kr/rokai/chat/ChatMetrics.java`: 전송 요청별 계측 및 DEBUG 로그.
- `sql/014_chat_performance.sql`: 전송 빈도 검사 인덱스.
- `src/test/java/kr/rokai/chat/ChatIntegrationTests.java`: 통합/동시성/성능 테스트.
- `src/test/resources/application-test.yml`: 014 테스트 적용.
