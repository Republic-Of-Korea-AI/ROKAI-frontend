# 채팅·댓글 모바일 알림

## 원인과 구현

기존 SSE는 앱 안의 댓글 목록을, WebSocket은 채팅을 갱신합니다. 둘 다 모바일에서 앱이 정지·종료된 동안 OS 알림을 전달하는 수단은 아닙니다. 기존 PWA/TWA에는 Web Push가 구현되어 있지 않았습니다.

이번 변경은 표준 Web Push를 추가합니다. 앱이 열려 있을 때의 SSE/WebSocket은 유지하며, 앱 복귀·네트워크 복구 시 댓글 SSE도 다시 연결합니다. [Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API)는 페이지가 열려 있지 않아도 서비스 워커를 깨워 알림을 표시할 수 있습니다. iPhone/iPad는 iOS 16.4+ 홈 화면 웹앱에서 사용자 클릭에 따라 알림 권한을 요청해야 합니다. [WebKit 안내](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

- 사용자가 상단 종 모양 버튼 → **이 기기 알림 켜기**를 눌러 동의합니다. 자동으로 권한 창을 띄우지 않습니다.
- 새 채팅은 받는 사람의 등록 기기에, 댓글은 글 작성자의 등록 기기에 보냅니다. 자기 글에 단 자기 댓글은 제외합니다.
- 채팅 알림 제목은 **보낸 사람의 닉네임**, 본문은 **메시지 미리보기(최대 140자)**입니다. 사진만 보낸 경우 ‘사진을 보냈습니다.’, 사진과 텍스트를 함께 보낸 경우 ‘사진 · 내용’으로 표시합니다. 댓글은 ‘닉네임님의 댓글’과 댓글 미리보기를 표시합니다.
- iOS의 `from ROKAI` 같은 앱 출처 표시는 운영체제가 정합니다. 앱 이름은 유지하고, 알림 제목을 닉네임으로 바꿔 중복을 없앱니다. 실제 잠금 화면 미리보기 노출은 휴대전화의 알림 미리보기 설정을 따릅니다.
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

표준 VAPID/암호화는 `nl.martijndwars:web-push:5.1.2`를 사용합니다. 전송은 Java HttpClient로 제한 시간을 적용하며 Bouncy Castle 1.83과 jose4j 0.9.6을 명시합니다. 자체 암호화 알고리즘을 만들지 않았습니다. 알림 미리보기는 발송 직전 현재 메시지·댓글과 닉네임을 함께 조회해 만들고, 기존 라이브러리가 암호화한 Web Push payload로 보냅니다. outbox·로그·웹앱 캐시·IndexedDB에는 미리보기 본문을 추가 저장하지 않습니다. OS 알림에는 닉네임과 미리보기가 표시됩니다.

## 미리보기 업데이트 배포

추가 SQL·환경변수·라이브러리는 없습니다. 백엔드와 프론트엔드를 모두 배포하세요. 앱을 열어 새 서비스 워커를 내려받은 뒤, 열려 있는 ROKAI 창/앱을 완전히 닫았다가 다시 열면 적용됩니다. 구독이나 알림 권한을 다시 만들 필요는 없습니다. 이전 서비스 워커는 새 payload에서도 기존 일반 안내를 표시하고, 새 워커는 이전 payload를 ‘새 채팅/새 댓글’ 일반 안내로 표시합니다.

## 실기기 확인

각 기기에서 알림을 켠 뒤 **서로 다른 두 계정**으로 확인하세요.

1. A가 B에게 채팅을 보냅니다. B의 앱을 뒤로 보내거나 화면을 잠근 상태에서 알림을 확인합니다.
2. 알림을 누르면 B 계정의 A와의 대화창이 열리는지 확인합니다.
3. A가 B의 글에 댓글을 달고 B에게 댓글 알림이 오는지 확인합니다. 누르면 해당 글로 이동해야 합니다.
4. B의 한 기기에서 알림을 끄면 그 기기에만 오지 않는지, 로그아웃 후 이전 계정 알림이 남지 않는지 확인합니다.
5. iPhone: 홈 화면 웹앱으로 실행했는지, 설정 → 알림의 ROKAI 권한·집중 모드를 확인합니다. Android: ROKAI 또는 Chrome/사용 브라우저의 시스템 알림과 사이트 권한을 확인합니다.

권한 허용 뒤에도 안 오면 API `/api/push/config`의 enabled, `/api/push/subscriptions` 등록 응답, 실제 연결 DB의 두 테이블, Railway의 `Web Push` 로그를 확인하세요. 로그에 endpoint·키·본문을 추가해서는 안 됩니다.

## 변경 파일

- 프론트: `src/pwa/push.ts`, `PushNotificationSettings.tsx`, `NotificationBell.tsx`, `notifications.css`, `ChatProvider.tsx`, `App.tsx`, `main.tsx`, `useCommunity.ts`, `useNotifications.ts`, `public/sw.js`
- 도구/Android: `scripts/generate-web-push-keys.mjs`, `package.json`, `android/twa-manifest.json`, 생성된 Gradle·Manifest·알림 아이콘
- 백엔드: `push/PushConfig.java`, `PushSubscriptions.java`, `PushController.java`, `PushTransport.java`, `PushOutbox.java`, `NotificationInbox.java`, `application.yml`, `build.gradle`, `sql/024_web_push.sql`
