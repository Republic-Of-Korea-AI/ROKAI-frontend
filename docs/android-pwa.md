# ROKAI PWA / Android TWA

기존 React·Spring Boot·Neon 서비스에 설치 가능한 PWA와 Android TWA 패키지를 추가했습니다. TWA는 `https://rokai.kr/`를 Android 브라우저 엔진으로 실행합니다. 게시판·친구·채팅·관리·활동보고서 화면, API, 인증·CSRF 검증은 기존 웹 구현을 사용합니다. 백엔드 환경변수나 DB 변경은 없습니다.

## 현재 상태

- 앱 ID `kr.rokai.app`, 이름 ROKAI, 버전 1.0.1 / versionCode 2
- Android 최소 API 24, target/compile API 36
- 새 앱 아이콘, 설치 manifest, 일반 오프라인 안내 화면, Android 프로젝트와 빌드 도구 포함
- 디버그 APK 빌드 완료. **서명된 Play 제출용 AAB, 실기기 검증, Play 등록·배포는 아직 하지 않았습니다.**
- `public/.well-known/assetlinks.json`은 실제 인증서를 받기 전까지 `[]`입니다. 검증된 TWA가 아니므로 Custom Tab 주소창이 보일 수 있습니다. 가짜 지문을 넣지 않았습니다.

서명 인증서 연결은 [TWA 공식 quick start](https://developer.chrome.com/docs/android/trusted-web-activity/quick-start)를 참고하세요. 패키지 ID는 첫 Play 등록 전에 확정하세요. 등록 후 같은 앱에서 바꿀 수 없습니다.

## 아이콘

원본 `src/assets/images/ROKAI.png`는 보존했습니다. 사용자 요청에 따라 원형 회로와 ROK/AI 글자를 단순화한 앱 전용 디자인을 새로 제작했습니다. 웹 로고와 공유 미리보기 이미지는 변경하지 않았습니다.

| 파일                                       | 용도                              |
| ------------------------------------------ | --------------------------------- |
| `src/assets/images/ROKAI-app-master.png`   | 새 앱 아이콘 원본                 |
| `src/assets/images/ROKAI-app-180.png`      | Apple touch icon                  |
| `src/assets/images/ROKAI-app-192.png`      | PWA 일반 아이콘                   |
| `src/assets/images/ROKAI-app-512.png`      | PWA / Play 아이콘                 |
| `src/assets/images/ROKAI-maskable-512.png` | Android 마스크 대응               |
| `public/icons/`                            | 웹 배포용 복사본                  |
| `android/store/icon-512.png`               | Play 등록용 512×512 PNG, 1MB 이하 |

`npm run app:icons`는 master에서 크기별 아이콘을 생성합니다. `npm run app:assets`는 웹 복사본을 준비하며 웹 빌드에서 자동 실행됩니다. Android 리소스까지 변경하려면 `npm run android:generate`도 실행하세요.

디자인은 **built-in imagegen / reference image edit**로 생성했고 Jimp는 생성 후 규격 변환에만 사용했습니다. 생성 프롬프트:

> Use case: logo-brand. Create a production Android/PWA app icon for ROKAI, using the attached original logo as the identity reference. Single square icon, opaque full-bleed deep navy background. Reinterpret and simplify the original round circuit-board emblem so it reads clearly at 48 pixels. Preserve exact lettering: large 'ROK' above smaller but bold 'AI', centered in one circular emblem. Bright white ROK and cyan AI, subtle royal-blue accents matching #3268ef, a small number of thick cyan circuit traces and round nodes, restrained flat/vector-like finish. No chrome bevel, no fine filigree, no photographic texture, no tiny details, no extra slogans, no star symbol, no watermark. Entire emblem and all lettering fit within the centered 70% of the square, with clean navy margins; do not pre-round the square corners or show a phone/mockup. Output one finished square app icon only. Preserve the original ROKAI identity, but make it professional and legible on a phone launcher.

## PWA 동작과 배포

`public/manifest.webmanifest`의 시작 URL·scope·id는 `/`입니다. 설치하면 standalone 화면으로 실행됩니다. 단축 경로는 자유게시판 `/free`, AI 게시판 `/ai`, 친구 `/friends`입니다. iOS의 Safari 홈 화면 추가는 Android TWA와 별개입니다.

`src/pwa/register.ts`는 프로덕션의 보안 컨텍스트에서 `/sw.js`를 등록합니다. 개발 서버에는 등록하지 않습니다. 업데이트를 위해 열린 작성창이나 채팅을 강제로 새로고침하지 않습니다. 기존 앱/탭을 모두 닫은 뒤 새 워커가 적용될 수 있습니다.

서비스 워커가 저장하는 것은 **개인정보 없는 `/_offline.html` 한 장뿐**입니다. API·OAuth·로그인·채팅·첨부파일을 캐시하지 않고, 오프라인 전송 큐를 만들지 않습니다. 일반 페이지 이동의 네트워크 연결 실패에만 안내를 표시하며 서버의 403/500을 정상 응답으로 바꾸지 않습니다. 이미 열린 앱 내부의 API 실패는 기존 오류 처리가 담당합니다.

기존 배포 방식에 맞춰 빌드하고 기존 절차로 배포하세요:

```sh
npm run build                 # Node SSR
npm run build:cloudflare      # Worker + assets
npm run build:pages           # GitHub Pages
```

Node·Cloudflare는 manifest·SW·offline 문서를 재검증하도록 헤더를 설정합니다. `public/_headers`도 포함했습니다. GitHub Pages는 이 파일의 사용자 정의 헤더를 적용하지 않지만 `.nojekyll`과 `.well-known`을 배포 결과에 보존합니다. 실제 CDN 헤더와 캐시 상태는 배포 후 확인하세요.

## Android 개발 빌드

추가 패키지는 개발 의존성 `@bubblewrap/core@1.28.1`, `jimp@0.22.12`이며 앱 실행 시 로드하지 않습니다. Bubblewrap의 Apache 라이선스 템플릿을 사용합니다.

Node 22.13+, JDK 21 권장, Android SDK가 필요합니다. Android Studio SDK Manager 또는 공식 command-line tools로 `platforms;android-36`, `build-tools;35.0.0`, `platform-tools`를 설치하고 SDK 라이선스를 확인하세요. 현재 AGP 8.9.1은 Build Tools 35를 사용하며 target SDK는 36입니다. 이 작업 환경에는 Git에서 제외한 `android/.sdk`에 SDK를 설치했습니다.

```sh
npm ci
export JAVA_HOME="/Library/Java/JavaVirtualMachines/temurin-21.jdk/Contents/Home"
export ANDROID_HOME="$PWD/android/.sdk" # 다른 컴퓨터에서는 실제 SDK 경로
npm run android:generate
npm run android:check
npm run android:debug
```

APK: `android/app/build/outputs/apk/debug/app-debug.apk`

본인 Android 기기에서 USB 디버깅을 허용한 후:

```sh
"$ANDROID_HOME/platform-tools/adb" install -r android/app/build/outputs/apk/debug/app-debug.apk
```

이 APK도 로컬 개발 서버가 아닌 **현재 배포된 rokai.kr**를 엽니다. 웹 변경은 웹 배포 후 보입니다. 디버그 APK의 사이트 연결은 별도 인증서 검증이 필요하며, 디버그 인증서를 운영 사이트에 자동 등록하지 않습니다.

설정 원본은 `android/twa-manifest.json`입니다. 설정·버전 변경 후 `android:generate`를 실행하세요. 생성된 Gradle·Manifest·리소스 직접 편집은 재생성 시 덮어씁니다. 공통 변경은 `scripts/android/generate.mjs`에 반영하세요.

## Play 서명과 AAB

1. Play Console 앱과 Play App Signing을 설정합니다.
2. 업로드 키를 안전한 로컬 경로에 만들고 별도로 백업합니다. 기존 앱/키가 있다면 재사용 여부부터 확인하세요. 비밀번호는 명령행에 쓰지 말고 대화형으로 입력하세요.

```sh
keytool -genkeypair -keystore /absolute/private/rokai-upload.jks -alias rokai-upload -keyalg RSA -keysize 3072 -validity 10000
```

3. 빌드 셸 또는 CI 비밀 변수에 다음 네 값을 설정하세요. 프론트 `.env`, VITE 변수, 저장소에는 넣지 않습니다.

| 환경변수                  | 값                        |
| ------------------------- | ------------------------- |
| `ROKAI_KEYSTORE_PATH`     | 업로드 keystore 절대 경로 |
| `ROKAI_KEYSTORE_PASSWORD` | keystore 비밀번호         |
| `ROKAI_KEY_ALIAS`         | 예: `rokai-upload`        |
| `ROKAI_KEY_PASSWORD`      | 개인 키 비밀번호          |

```sh
npm run android:bundle
```

출력: `android/app/build/outputs/bundle/release/app-release.aab`. 변수/키가 없으면 중단하며 디버그 키로 대체하지 않습니다. 업로드마다 `appVersionCode`를 올려 재생성하세요.

4. Play Console의 **App signing certificate SHA-256**을 복사합니다. 업로드 인증서와 Play가 사용자에게 배포하는 앱 서명 인증서는 다를 수 있습니다.

```sh
npm run android:assetlinks -- "실제 SHA-256 콜론 구분 지문"
npm run android:check -- --release
```

실제 지문 형식만 허용합니다. 별도 서명 APK를 직접 배포하는 경우 그 서명 지문도 필요합니다. 생성된 `public/.well-known/assetlinks.json`을 웹과 함께 배포한 뒤:

```sh
npm run android:check -- --live
```

`https://rokai.kr/.well-known/assetlinks.json`은 리다이렉트 없이 HTTP 200 / JSON으로 공개되어야 합니다. Play 테스트 트랙에서 설치한 앱에서 주소창이 사라지는지 확인하세요. 인증서 파일 형식 검사는 실기기 검증을 대신하지 않습니다.

## 제출 전 남은 작업

2026-12-28 확인 기준 새 앱의 [Play target API 요구사항](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en)에 맞춰 API 36으로 구성했습니다. 제출 시 최신 정책을 다시 확인하세요.

- Play 계정, 최종 패키지 ID, 서명/업로드 키와 실제 기기 테스트가 필요합니다.
- 512px 아이콘은 준비했습니다. 실제 휴대전화 스크린샷, 1024×500 feature graphic, 설명 등 [스토어 등록 자료](https://support.google.com/googleplay/android-developer/answer/9866151?hl=en)는 별도로 준비해야 합니다.
- 계정 생성 서비스의 [앱 내부 및 웹 계정 삭제 경로](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en)를 확인/구현해야 합니다. 이번 작업에서는 회원 탈퇴 API·UI를 새로 구현하지 않았습니다.
- 커뮤니티·1:1 채팅의 콘텐츠/사용자 신고와 차단, AI 분석보고서의 문제 결과 신고 등 [콘텐츠 정책](https://support.google.com/googleplay/android-developer/answer/18977446) 충족 여부를 검토해야 합니다. 기존 프론트에서 해당 제출 요건을 충족하는 전체 흐름은 확인되지 않았습니다.
- [개인정보처리방침과 Data safety](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en-GB)를 실제 계정·게시글·채팅·Groq 전송 데이터와 맞추고 심사용 로그인 방법을 준비하세요.
- 해당되는 신규 개인 개발자 계정은 [12명·연속 14일 비공개 테스트 요건](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)을 확인하세요.

TWA는 네이티브 백그라운드 실행을 제공하지 않습니다. 앱을 닫거나 절전 상태가 되면 WebSocket/SSE가 중단될 수 있습니다. **1.0.1부터 채팅·댓글 Web Push와 TWA 알림 위임을 추가했습니다.** [Web Push 설정·배포 안내](web-push.md)에 따라 백엔드 환경변수, DB 마이그레이션, 기기별 권한 설정이 필요합니다. 다시 열면 기존 재연결 로직도 사용합니다.

실기기에서는 로그인/OAuth 왕복, 인증 만료, 친구/채팅, 키보드·뒤로가기, 사진/PDF 선택·다운로드, 보고서 HTML 다운로드, 외부 링크, 회전, 오프라인 복귀를 확인하세요. 외부 도메인을 검증 없이 전체 화면 TWA로 강제 전환하지 않습니다.

## 검증

```sh
npm run test:pwa
npm run build
npm run test:pwa:e2e
npm run test:seo
npm run test:cloudflare
npm run test:pages
npm run android:check
npm run android:debug
```

`test:pwa:e2e`는 Playwright 1.51의 서비스 워커 네트워크 에뮬레이션을 활성화합니다. 이 옵션 없이 `context.setOffline`만 사용하면 워커 요청은 온라인으로 남을 수 있습니다. 브라우저 테스트는 로컬 목 API를 사용하며 운영 회원이나 게시글을 변경하지 않습니다.

### 실행 결과 (2026-12-28)

| 검증                                      | 결과                                                                    |
| ----------------------------------------- | ----------------------------------------------------------------------- |
| TypeScript / Vite / Node SSR 빌드         | 성공                                                                    |
| PWA 캐시·네트워크·아이콘·TWA 설정         | 5개 통과                                                                |
| 프로덕션 브라우저, 데스크톱·모바일        | 2개 통과: manifest, POST 전달, 개인정보 캐시 제외, 오프라인→온라인 복귀 |
| Node SSR·API 프록시·SSE·정적 자원 회귀    | 11개 통과                                                               |
| Cloudflare 빌드·브라우저·정적 자원 회귀   | 5개 통과                                                                |
| GitHub Pages 빌드·브라우저·배포 파일 회귀 | 7개 통과                                                                |
| Android debug APK                         | 빌드 성공, 약 6MB; 패키지·min 24·target 36을 APK에서 확인               |
| Android `:app:lintRelease`                | 성공, 오류 0개 / 경고 14개                                              |
| 서명 변수 없는 AAB 빌드                   | 예상대로 차단                                                           |
| 인증서 없는 `android:check -- --release`  | 예상대로 차단                                                           |

자동 테스트는 총 30개 통과했습니다. Android 실기기, Play 서명 TWA, 실제 운영 계정의 로그인·전송·다운로드 테스트는 미실시입니다. Vite의 기존 대형 청크 경고와 Android 템플릿의 Java 8/manifest package 폐기 예정 경고가 있으며 빌드 실패는 아닙니다. 이번 변경으로 기존 기능 전체의 실제 단말 동작까지 검증되었다고 볼 수는 없습니다.

Android lint 경고는 Android 12 데이터 백업 설정 보완, 템플릿 미사용 리소스, 구형 런처의 사각 아이콘 및 monochrome 아이콘 부재입니다. adaptive/maskable 아이콘은 제공하며 릴리스 lint를 끄거나 경고를 숨기지 않았습니다. 상세 보고서는 로컬 `android/app/build/reports/lint-results-release.html`에서 확인할 수 있습니다.

### 변경 파일 묶음

- 설치/캐시: `index.html`, `src/main.tsx`, `src/pwa/register.ts`, `public/manifest.webmanifest`, `public/sw.js`, `public/_offline.html`
- 배포 헤더/앱 연결: `server/index.mjs`, `server/cloudflare.ts`, `public/_headers`, `public/.well-known/assetlinks.json`
- 이미지: `src/assets/images/ROKAI-app-*.png`, `ROKAI-maskable-512.png`, `public/icons/*`, `android/store/icon-512.png`
- Android: `android/twa-manifest.json`, Gradle wrapper/빌드 설정, `android/app/src/main`의 Manifest·Java·리소스
- 생성/빌드: `scripts/prepare-pwa-assets.mjs`, `scripts/android/*.mjs`, `package.json`, `package-lock.json`, `.gitignore`, `.prettierignore`
- 검증: `tests-pwa/pwa.test.mjs`, `tests/pwa.spec.ts`, 기존 `tests-server`, `tests-cloudflare`, `tests-pages`의 정적 자원 제공 테스트
- 문서: `README.md`, `android/README.md`, `docs/android-pwa.md`
