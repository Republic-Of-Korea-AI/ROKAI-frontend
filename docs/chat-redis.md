# 채팅 Redis 캐시 및 재진입 최적화

2026-12-29 구현·로컬 검증. 운영 Railway/Neon/Upstash 설정, 배포 및 운영 데이터 변경은 수행하지 않았습니다.

## 병목 확인

기존 목록 SQL은 이미 단일 집계 쿼리여서 애플리케이션의 친구별 N+1 호출은 없었습니다. 하지만 매번 모든 허용 상대의 최근 메시지와 미읽음 수를 집계했고, 같은 HTTP 요청 안에서 회원 조회가 중복됐습니다. 최근 메시지는 인증·권한 확인 후 변경 커서, 50개 메시지, 읽음 커서를 각각 조회했습니다.

실제 HTTP 경로의 JDBC 실행 수는 목록 5회, 최근 메시지 6회였습니다. 이 수에는 기존 보안 필터의 회원 검증도 포함됩니다. Redis 적중 후에도 보안 검증을 없애지 않아 두 API 모두 3회가 남습니다.

프론트엔드는 이미 WebSocket 메시지를 직접 병합했습니다. 이번에는 최초 연결/목록 진입 요청 공유, 읽음 POST와 겹치는 중복 GET 방지, 재진입 시 기존 대화 즉시 표시와 증분 동기화를 추가했습니다.

## 캐시와 데이터 흐름

영구 데이터는 Neon PostgreSQL에만 기록합니다. Redis를 읽기 캐시로 사용하며, 세션·JWT·권한 판정·첨부파일 바이트는 저장하지 않습니다.

| 키 | 내용 | 기본 TTL |
| --- | --- | --- |
| `rokai:chat:v1:user:{userId}` | 첫 페이지 대화 30개, 전체 상대별 미읽음 수, 총 미읽음 수 | 15초 |
| `rokai:chat:v1:room:{sortedUserA}:{sortedUserB}` | 최근 메시지 50개, 이전 페이지 유무, 변경 커서, 양쪽 읽음 커서 | 30초 |

사용자 데이터에는 접근 가능한 상대 목록·닉네임·아바타 버전의 지문을 넣습니다. 요청마다 PostgreSQL에서 현재 회원/토큰 및 허용 상대를 검증합니다. 권한·차단·프로필이 바뀌면 이전 목록을 반환하지 않습니다. 채팅방 조회도 기존 `current`/`authorize` 검사를 통과해야 Redis를 읽습니다.

- Hit: `GET` 후 검증된 범위의 JSON DTO 반환. 채팅 응답의 `serverNow`는 요청 시점으로 새로 생성합니다.
- Miss: 짧은 로딩 토큰을 `SET NX PX`로 예약 → PostgreSQL 조회 → 동일 토큰이 남아 있을 때만 Lua 비교 후 저장합니다. 다른 요청이 이미 로딩 중이면 기다리지 않고 DB에서 읽습니다.
- 메시지 전송, 삭제, 공감 변경, 읽음 처리, 대화 권한 변경의 **AFTER_COMMIT** 이벤트에서 두 사용자 키와 방 키를 한 번에 삭제합니다. 롤백 시 삭제하지 않습니다. 양쪽으로 발행되는 이벤트는 중복 무효화를 하지 않습니다.
- 느린 DB 조회 중 무효화가 발생해도 이전 결과가 캐시에 다시 저장되지 않도록 토큰을 비교합니다.
- 과거 페이지(`before`), 신규 메시지 증분(`after`), 공감/삭제 증분(`state`)은 기존 DB 조회를 유지합니다. 검색·두 번째 이후 목록 페이지는 DB에서 읽고 미읽음 요약만 사용자 캐시를 재사용합니다. 임의 검색어별 캐시 키를 만들지 않습니다.
- 현재 API에는 메시지 본문 수정 기능이 없습니다. 기존 변경 기능인 삭제·공감의 무효화를 구현했습니다. 이후 본문 수정 기능을 추가할 때도 동일 `Mutated` 커밋 이벤트를 발행해야 합니다.

캐시별 TTL은 1~60초로 제한하고 값 하나는 UTF-8 기준 최대 512KiB입니다. 기본 키 공간은 실제 조회된 사용자/방만 만들며 TTL로 정리합니다. 정기 Redis 폴링, 전체 키 스캔, 운영 DB `FLUSH`는 하지 않습니다.

## 장애와 정합성 범위

연결 제한은 기본 300ms, 명령 제한은 200ms입니다. Redis 예외는 DB 조회로 대체하고 실제 DB/인증 예외는 그대로 전달합니다. 장애 후 기본 31초(최대 캐시 TTL + 1초, 최소 10초) 동안 해당 프로세스가 Redis를 건너뜁니다. 이 기간에 쓰기가 발생하면 대기 시간을 연장합니다. 복구 후 다음 요청에서 다시 사용합니다.

캐시 무효화 실패가 발생한 프로세스는 기존 값의 TTL이 끝날 때까지 DB를 읽습니다. 네트워크가 일부 인스턴스에서만 끊기는 경우 다른 인스턴스는 TTL 동안 오래된 내용을 볼 수 있습니다. 권한/차단 검사는 매 요청 DB에서 이루어지므로 권한 철회를 TTL에 의존하지 않습니다. Redis를 완전한 동기 복제 저장소로 취급하지 않습니다.

기존 WebSocket 연결/티켓 관리가 프로세스 메모리에 있으므로 **Railway replica 1을 유지**합니다. Redis 캐시 도입은 WebSocket의 다중 인스턴스 메시지 브로커를 추가하는 작업이 아닙니다.

## 프론트엔드

- 계정별 `ChatSession` 메모리에서 목록·기존 메시지를 즉시 표시하고 서버와 동기화합니다. 로그아웃/계정 변경 시 폐기하며 localStorage나 서비스 워커에 채팅을 저장하지 않습니다.
- 목록 요청과 메시지/상태 요청의 진행 중 Promise를 공유합니다. 읽음 POST가 발생해도 진행 중인 채팅 GET이 중복되지 않습니다.
- 목록 응답의 조회 시작 시점별 읽음 버전을 기억해, 오래된 응답이 새 WebSocket 미읽음 수를 덮어쓰지 않게 합니다.
- 다시 여는 방은 안전하게 연속 수신한 ID 이후의 메시지만 가져옵니다. 변경 커서로 삭제·공감도 별도로 동기화하며 기존 과거 페이지를 유지합니다.
- 메시지 수신마다 전체 목록/내역을 요청하지 않습니다. 기존 낙관적 전송·재시도·읽음·공감·답장·모바일 키보드·UI 디자인을 유지합니다.
- 메시지 표시 목록은 `useMemo`로 재사용합니다. 최초 로딩 데이터가 없을 때만 큰 로딩 문구를 표시합니다.

## Railway 환경변수

백엔드 `.env.example`에도 같은 설정을 추가했습니다. 프론트엔드 `VITE_*`에는 추가하지 않습니다.

```ini
CHAT_REDIS_ENABLED=true
CHAT_REDIS_HOST=YOUR_DATABASE.upstash.io
CHAT_REDIS_PORT=6379
CHAT_REDIS_USERNAME=default
CHAT_REDIS_PASSWORD=YOUR_REDIS_PASSWORD
CHAT_REDIS_TLS=true
CHAT_REDIS_CONNECT_TIMEOUT_MS=300
CHAT_REDIS_COMMAND_TIMEOUT_MS=200
CHAT_REDIS_NAMESPACE=rokai:chat:production:v1
CHAT_REDIS_USER_TTL_SECONDS=15
CHAT_REDIS_ROOM_TTL_SECONDS=30
```

기본값은 `CHAT_REDIS_ENABLED=false`이므로 Redis 설정 없이도 기존 서비스가 시작됩니다. 활성화 시 host는 필수입니다. host에는 `https://`나 전체 URL 대신 호스트명만 넣습니다. 포트·사용자·비밀번호는 Upstash 콘솔의 **Redis 프로토콜 접속 정보**를 사용합니다. REST URL/REST 토큰을 넣지 않습니다.

외부 Redis는 TLS를 강제하며 인증서/호스트명 검증을 비활성화하지 않습니다. `TLS=false`는 localhost 테스트에만 허용합니다. 테스트에서 사용한 자체 서명 인증서/신뢰 저장소는 `/tmp`에만 존재하며 배포물에는 없습니다.

## Upstash 연결·배포

1. Upstash 콘솔에서 무료 Redis 데이터베이스를 만들고 Railway 백엔드와 가까운 리전을 선택합니다. 자동 유료 전환 여부를 확인합니다.
2. Redis 접속 host/port/username/password를 Railway **백엔드 서비스 Variables**에 입력합니다. TLS는 `true`로 둡니다. staging과 production은 서로 다른 namespace를 사용합니다. 다른 Neon 브랜치와 namespace를 공유하지 않습니다.
3. 백엔드 배포 후 로그인하여 채팅 목록과 방을 엽니다. 환경변수 오타/연결 실패가 있어도 정상적인 DB 조회로 동작하는지 로그를 확인합니다. Redis 활성화 시 host 자체가 없는 설정 오류는 시작 시 명확하게 거부합니다.
4. 프론트엔드를 배포하고 새로고침한 뒤 재진입, 읽음, 공감, 삭제, 재연결을 두 계정에서 확인합니다.
5. Upstash Usage에서 명령 수·저장 용량을 확인합니다. 일시적으로 `logging.level.kr.rokai.chat.ChatCache=DEBUG`를 설정하면 DTO 종류별 hit/miss 로그를 볼 수 있습니다. 로그에는 메시지 본문/비밀번호/사용자 키를 넣지 않습니다. 확인 후 DEBUG를 해제합니다.
6. 문제가 있으면 `CHAT_REDIS_ENABLED=false`로 변경해 재배포합니다. Neon 데이터나 DB 스키마를 되돌릴 필요가 없습니다.

**DB 마이그레이션과 신규 공개 API는 없습니다.** 기존 API URL·응답 필드를 유지합니다. 기존 채팅 SQL 마이그레이션은 이미 적용되어 있어야 합니다.

## 무료 요금제와 명령 수

확인 당시 Upstash 공식 문서의 무료 한도는 250MB, 월 500,000 명령, 월 대역폭 10GB입니다. 계정/요금제 화면의 실제 한도를 우선 확인합니다. [공식 요금·명령 과금 규칙](https://upstash.com/docs/redis/overall/billing)

- 정상 적중: Redis `GET` 1회.
- 정상 미스 후 저장: `GET` 1회 + `SET NX PX` 1회 + `EVAL` 1회와 내부 `GET`/`SET`. 공식 Lua 과금 규칙 기준 총 5명령입니다.
- 정상 무효화: 3개 키를 받는 `DEL` 1회. TTL은 SET에 포함하여 별도 EXPIRE를 보내지 않습니다.
- 권한 범위 변경, 오류/큰 값 삭제, 최초 접속 핸드셰이크 등에는 추가 명령이 발생할 수 있습니다. 무료 한도 내 운영을 보장하거나 실제 월 사용량을 추정하지 않습니다.
- Lettuce의 공유 연결을 사용하며 요청마다 새 연결/PING을 만들지 않습니다. 서버 인증·요금제 한도·명령 제한으로 Redis가 실패하면 PostgreSQL fallback이 적용됩니다.

[Upstash TLS 정책](https://upstash.com/docs/redis/features/security), [Spring Data Redis Lettuce 연결 설명](https://docs.spring.io/spring-data-redis/reference/4.0/redis/drivers.html)

## 측정 결과

Mac 로컬 Java 21 / PostgreSQL 16.4 / Redis 8.4.0, 격리된 동일 DB를 사용했습니다. 40개 방에 메시지 10,000개를 먼저 만들고 기능 검증용 소수 메시지를 추가한 뒤, 최종 비교의 두 서버는 동일한 데이터 상태를 조회했습니다. 요청은 순차 HTTP keep-alive이며 각 API 준비 20회 이후 100회를 측정했습니다. 임시 JDBC 프록시로 실제 `execute*` 호출을 세었고 인증 필터의 SQL도 포함했습니다. 운영 Neon/Upstash 지연을 흉내 내는 인위적 지연은 넣지 않았습니다.

| API | 변경 전 p50 / p95 | Redis 적중 p50 / p95 | SQL 전 → 후 |
| --- | --- | --- | --- |
| 대화 목록·미읽음 요약 | 25.384 / 34.066ms | 3.907 / 8.100ms | 5 → 3 |
| 최근 메시지 50개 | 1.880 / 3.650ms | 2.550 / 3.421ms | 6 → 3 |

**최근 메시지는 DB 쿼리가 줄었지만 로컬 중앙값은 오히려 0.670ms 증가했습니다.** Redis 왕복과 JSON 처리가 있으므로 모든 환경에서 빠르다고 보장하지 않습니다. DB가 가까운 이 로컬 환경에서는 단순 메시지 조회 자체가 매우 빠릅니다. Railway↔Neon↔Upstash의 실제 수치는 아직 측정하지 않았습니다. 재진입 시 화면 즉시 표시는 브라우저에서 별도로 확인했습니다.

TLS Redis 별도 측정(동일 로컬 DB·100회): 목록 p50/p95 4.429/5.780ms, 최근 메시지 6.366/15.717ms, 각각 SQL 3회. 인증서 검증을 유지한 로컬 TLS 테스트이며 Upstash 성능 수치가 아닙니다.

단일 cold miss 확인: 목록 30.401ms/SQL 5회, 최근 메시지 8.318ms/SQL 6회. 단발 수치이며 p50/p95로 해석하지 않습니다.

Redis 강제 중단 후 HTTP 200 확인: 첫 목록 32.290ms/SQL 5회, 다음 목록 32.947ms/SQL 4회, 최근 메시지 5.678ms/SQL 6회. 복구 후 첫 조회 SQL 5회 → 다음 적중 SQL 3회로 돌아왔습니다.

## 검증

- 프론트 TypeScript 및 Cloudflare 클라이언트/SSR 빌드 통과. 기존 큰 청크 경고는 유지됩니다.
- Java 21 `bootJar` 빌드 통과. 추가 런타임 의존성은 Spring Data Redis와 Lettuce이며 Spring Boot 의존성 관리 버전을 사용합니다.
- 실제 PostgreSQL·Redis: 최근 50개/과거 페이지, 양쪽 사용자 공유, 미읽음/읽음 커서, 전송·공감·삭제·삭제된 답장 미리보기, 커밋 이후 무효화, 롤백 유지, 느린 miss와 커밋 경쟁, TTL 만료, 프로필 변경을 검증했습니다.
- 캐시가 있어도 관계 철회·상대 차단·토큰 폐기 시 조회 차단/목록 제외를 확인했습니다. 실제 HTTP의 비회원 차단·CSRF 거부·검색·목록 페이지네이션도 확인했습니다.
- Redis 중단·복구 및 명령 응답이 없는 연결을 검증했습니다. 별도 100ms 명령 제한 테스트의 fallback은 144ms, 바로 다음 호출은 Redis를 건너뛰어 0ms(밀리초 반올림)였습니다.
- 외부 평문 Redis 설정 거부, 신뢰되지 않은 TLS 인증서 거부, 신뢰한 로컬 인증서로 정상 캐시 적중을 확인했습니다.
- 실제 Chromium 390px 두 계정: WebSocket 수신 시 내역/목록 GET 0회, 재진입 즉시 기존 메시지 표시, 지연시킨 동기화 중 로딩 화면으로 교체되지 않음, 재진입 증분 요청 1회, 과거 메시지, 키보드 포커스 유지, 가로 넘침·처리되지 않은 오류 없음.
- 실제 Upstash 인증 정보로 접속하거나 Railway에 배포하지 않았습니다. 테스트 코드·인증서·측정용 서버/DB는 `/tmp`에만 두었고 앱 배포 코드에 테스트 API를 추가하지 않았습니다.

## 변경 파일

백엔드:

- `build.gradle`: Spring Data Redis/Lettuce.
- `src/main/java/kr/rokai/chat/ChatCacheConfig.java`: 선택적 공유 연결·TLS·타임아웃.
- `src/main/java/kr/rokai/chat/ChatCache.java`: cache-aside·TTL·경쟁 방지·커밋 이벤트 무효화·장애 우회.
- `src/main/java/kr/rokai/chat/ChatService.java`: 사용자 요약/방 스냅샷과 실시간 권한 검증.
- `src/main/java/kr/rokai/chat/ChatController.java`: 호환되는 목록 응답과 중복 회원 조회 제거.
- `src/main/resources/application.yml`, `.env.example`: 백엔드 설정.

프론트엔드:

- `src/Components/ChatProvider.tsx`: 세션 메모리·진행 중 요청 공유·목록 응답 버전 보호·메시지 표시 재사용.
- `src/Components/ChatDock.tsx`: 즉시 표시·백그라운드 증분 조회·기존 과거 페이지 유지.
- `docs/chat-redis.md`, `docs/chat-performance.md`: 검증 결과 및 배포 안내.
