# 채팅·댓글 모바일 알림

## 원인과 구현

기존 SSE는 앱 안의 댓글 목록을, WebSocket은 채팅을 갱신합니다. 둘 다 모바일에서 앱이 정지·종료된 동안 OS 알림을 전달하는 수단은 아닙니다. 기존 PWA/TWA에는 Web Push가 구현되어 있지 않았습니다.

이번 변경은 표준 Web Push를 추가합니다. 앱이 열려 있을 때의 SSE/WebSocket은 유지하며, 앱 복귀·네트워크 복구 시 댓글 SSE도 다시 연결합니다. [Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API)는 페이지가 열려 있지 않아도 서비스 워커를 깨워 알림을 표시할 수 있습니다. iPhone/iPad는 iOS 16.4+ 홈 화면 웹앱에서 사용자 클릭에 따라 알림 권한을 요청해야 합니다. [WebKit 안내](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

- 사용자가 상단 종 모양 버튼 → **이 기기 알림 켜기**를 눌러 동의합니다. 자동으로 권한 창을 띄우지 않습니다.
- 새 채팅은 받는 사람의 등록 기기에, 댓글은 글 작성자의 등록 기기에 보냅니다. 자기 글에 단 자기 댓글은 제외합니다.
- 잠금 화면에는 **새 채팅 메시지가 도착했습니다 / 내 글에 새 댓글이 달렸습니다**만 표시합니다. 본문·사진·작성자 이름·글 제목을 푸시 서버에 보내지 않습니다.
- 채팅 알림은 해당 상대의 채팅창, 댓글 알림은 해당 글로 연결됩니다. 기존 인증·접근 권한 검증은 그대로 적용됩니다.
- 같은 발송의 재시도는 같은 알림 tag를 사용합니다. 이미 읽거나 삭제한 메시지, 끊긴 채팅 권한, 로그아웃으로 폐기된 인증 버전은 발송 직전에 확인합니다.
- 로그아웃 시 이 기기의 로컬 구독·표시된 알림을 정리합니다. 서버도 token_version을 검사합니다. 계정 전환 시 기존 계정의 대기 발송을 새 계정으로 보내지 않습니다.

## 운영 적용 순서 — 아직 실행하지 않음

1. **Railway의 실제 DB_URL에 연결된 Neon DB**에서 백엔드 `sql/024_web_push.sql`을 실행하세요. `web_push_subscriptions`, `web_push_outbox` 두 테이블과 인덱스를 추가합니다. 기존 글·댓글·채팅 데이터는 수정하지 않습니다.
2. 이 작업 환경에 생성한 프론트엔드 루트의 **`.env.webpush`**를 열고 네 변수를 **Railway 백엔드 Variables**에 등록하세요. 파일 내용이나 개인 키를 채팅·저장소·프론트 배포 파일에 올리지 마세요. 파일은 Git에서 제외되며 소유자만 읽을 수 있는 권한으로 생성했습니다.

| 변수                   | 내용                                                                     |
| ---------------------- | ------------------------------------------------------------------------ |
| `WEB_PUSH_ENABLED`     | `true`                                                                   |
| `WEB_PUSH_PUBLIC_KEY`  | 생성된 VAPID 공개 키                                                     |
| `WEB_PUSH_PRIVATE_KEY` | 생성된 VAPID 개인 키, 백엔드 전용                                        |
| `WEB_PUSH_SUBJECT`     | 생성 파일 기본값 `https://rokai.kr`; 실제 운영 연락처의 `mailto:`도 가능 |

3. 수정된 백엔드와 프론트엔드를 모두 배포하세요. 기존 Node/Cloudflare/Pages 배포 방식을 그대로 사용합니다. 별도 Firebase 프로젝트나 신규 서버는 필요 없습니다. 서버는 Apple·Google·Mozilla의 HTTPS 푸시 서비스에 접속할 수 있어야 합니다.
4. 설치된 웹앱을 모두 닫았다가 다시 열고 로그인하세요. 상단 종 버튼 → **이 기기 알림 켜기** → OS 권한 **허용**을 누릅니다. 권한은 기기별로 필요합니다. 이전 서비스 워커가 대기 중이면 사용자가 이 버튼을 눌렀을 때만 새 워커를 활성화하며 페이지를 강제로 새로고침하지 않습니다.
5. Android APK 사용자는 `android/app/build/outputs/apk/debug/app-debug.apk`의 **1.0.1 / versionCode 2** 테스트 빌드로 업데이트하세요. TWA 알림 위임과 Android 알림 권한을 켰습니다. Play 릴리스는 기존 [앱 서명·Digital Asset Links 절차](android-pwa.md)를 따릅니다. 검증되지 않은 Custom Tab 상태에서는 알림이 브라우저 소속으로 표시될 수 있습니다.

새 환경에서만 `npm run push:keys`로 `.env.webpush`를 생성할 수 있습니다. 기존 파일을 덮어쓰지 않습니다. **운영 키는 재배포마다 다시 만들지 마세요.** 변경하면 기기들의 재구독이 필요합니다. 키는 백업하고 VITE_ 접두사를 붙이지 마세요.

설정 기본값은 `WEB_PUSH_ENABLED=false`입니다. 이 경우 기존 메시지·댓글 기능은 그대로 동작하고 알림 UI에는 서버 설정 준비 중임을 표시합니다. 키를 채웠어도 ENABLED가 false이면 발송하지 않습니다.

## API와 발송 흐름

| API                              | 역할                                                   |
| -------------------------------- | ------------------------------------------------------ |
| `GET /api/push/config`           | 로그인 회원에게 활성 여부·공개 키 제공, no-store       |
| `POST /api/push/subscriptions`   | 현재 기기 구독 등록/갱신; endpoint, keys, ownerId 확인 |
| `DELETE /api/push/subscriptions` | 로그인한 본인 소유의 endpoint만 해제                   |

POST/DELETE는 기존 JWT 쿠키와 CSRF 검증을 그대로 사용합니다. 프로필 완료 회원만 등록할 수 있고 계정당 최대 10개 기기를 허용합니다. URL은 HTTPS의 알려진 푸시 서비스 호스트만 허용하며 리다이렉트는 따르지 않습니다. 구독 endpoint·auth_secret과 개인 키를 로그에 출력하지 않습니다.

채팅/댓글 트랜잭션의 **BEFORE_COMMIT**에 같은 DB 트랜잭션으로 outbox를 저장합니다. 롤백하면 대기 알림도 사라집니다. 별도 작업자가 커밋된 행만 읽어 최대 2개씩 병렬 발송하므로 외부 전송 지연이 메시지 저장 응답을 막지 않습니다. 발송은 대략 1초 주기로 확인하며 실제 도착 시간은 네트워크·운영체제에 따라 달라집니다.

대기 행은 `(event_key, subscription_id)`로 중복을 방지하고 원자적인 lease로 작업을 선점합니다. 서버 재시작 후에도 대기 기록이 남습니다. lease는 60초, 연결 제한 4초/요청 제한 10초입니다. 429·일시적인 서버/네트워크 오류는 최대 6회 지수 지연 재시도합니다. 404/410은 만료된 구독을 삭제합니다. 인증 등 다른 영구 오류는 로그에 상태 코드만 남기고 중단합니다. 큐에서 30분이 지난 항목은 발송하지 않으며 푸시 서비스의 보관 TTL은 5분입니다. 오프라인·방해금지·절전·앱 강제 중지에서는 즉시 표시를 보장할 수 없습니다.

표준 VAPID/암호화는 `nl.martijndwars:web-push:5.1.2`를 사용합니다. 전송은 Java HttpClient로 제한 시간을 적용하며 Bouncy Castle 1.83과 jose4j 0.9.6을 명시합니다. 자체 암호화 알고리즘을 만들지 않았습니다. 원문 메시지는 outbox나 브라우저 캐시에 복제하지 않습니다.

## 실기기 확인

각 기기에서 알림을 켠 뒤 **서로 다른 두 계정**으로 확인하세요.

1. A가 B에게 채팅을 보냅니다. B의 앱을 뒤로 보내거나 화면을 잠근 상태에서 알림을 확인합니다.
2. 알림을 누르면 B 계정의 A와의 대화창이 열리는지 확인합니다.
3. A가 B의 글에 댓글을 달고 B에게 댓글 알림이 오는지 확인합니다. 누르면 해당 글로 이동해야 합니다.
4. B의 한 기기에서 알림을 끄면 그 기기에만 오지 않는지, 로그아웃 후 이전 계정 알림이 남지 않는지 확인합니다.
5. iPhone: 홈 화면 웹앱으로 실행했는지, 설정 → 알림의 ROKAI 권한·집중 모드를 확인합니다. Android: ROKAI 또는 Chrome/사용 브라우저의 시스템 알림과 사이트 권한을 확인합니다.

권한 허용 뒤에도 안 오면 API `/api/push/config`의 enabled, `/api/push/subscriptions` 등록 응답, 실제 연결 DB의 두 테이블, Railway의 `Web Push` 로그를 확인하세요. 로그에 endpoint·키·본문을 추가해서는 안 됩니다.

## 테스트 결과 (2026-12-28)

- 전체 백엔드 **166개 중 164개 통과, 외부 뉴스망 선택 테스트 2개 제외**, 실패 0개. 새 푸시 테스트 **9개 통과**: 실제 댓글·채팅 저장, 커밋/롤백, 중복/다중 기기, 읽음·권한·로그아웃, 계정 전환, CSRF·URL 검증, 429 재시도/410 정리, 표준 암호화 요청 생성.
- PWA/서비스 워커 단위 테스트 **9개 통과**: 기존 오프라인 격리, 채팅·댓글 표시, 중복 tag, 다른 계정/외부 URL 차단, 알림 클릭, 명시적 워커 활성화.
- 브라우저 **8개 통과**: 기존 SSE 회귀와 새 기기 동의·권한 거절·채팅/댓글 배경 알림 생성·채팅 이동·세션 정리를 데스크톱/모바일 크기에서 확인.
- TypeScript/Vite/SSR 빌드, 알림 위임을 포함한 Android 1.0.1 debug APK 빌드 성공.

브라우저 테스트에서는 실제 Chromium 서비스 워커에 DevTools로 푸시 이벤트를 전달하고 `getNotifications()` 결과를 확인했습니다. 구독 서버와 API 응답은 모의 처리했습니다. **Apple/Google 운영 푸시망의 실제 전송, 아이폰·갤럭시 실물의 잠금 화면, 운영 DB 마이그레이션·배포는 아직 검증/수행하지 않았습니다.** 위 실기기 확인을 완료해야 운영 동작을 확정할 수 있습니다.

## 변경 파일

- 프론트: `src/pwa/push.ts`, `PushNotificationSettings.tsx`, `NotificationBell.tsx`, `notifications.css`, `ChatProvider.tsx`, `App.tsx`, `main.tsx`, `useCommunity.ts`, `useNotifications.ts`, `public/sw.js`
- 도구/Android: `scripts/generate-web-push-keys.mjs`, `package.json`, `android/twa-manifest.json`, 생성된 Gradle·Manifest·알림 아이콘
- 백엔드: `push/PushConfig.java`, `PushSubscriptions.java`, `PushController.java`, `PushTransport.java`, `PushOutbox.java`, `NotificationInbox.java`, `application.yml`, `build.gradle`, `sql/024_web_push.sql`
- 테스트: `tests-pwa/push.test.mjs`, `tests-pwa/pwa.test.mjs`, `tests/web-push.spec.ts`, 백엔드 `PushIntegrationTests.java`, `PushTransportTests.java`, 테스트용 스키마 설정
