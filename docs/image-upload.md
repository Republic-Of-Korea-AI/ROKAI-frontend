# 이미지 업로드 개선 (2026-12-25)

기존 UI/CSS와 DB 스키마를 유지하고 이미지 압축·업로드 검증·저장 부분을 변경했습니다. 기존 DB에 대한 마이그레이션, 이미지 재처리 또는 데이터 변경은 수행하지 않았습니다.

## 설정 비교

단위는 코드의 1024 기준입니다. 해상도는 긴 변의 상한이고 용량은 압축 목표입니다. initialQuality는 시작 품질이며 목표 용량에 따라 라이브러리가 추가 조정할 수 있습니다.

| 구분   | 이전 프론트            | 새 프론트              | initialQuality | 서버 업로드 상한(이전 → 새) |
| ------ | ---------------------- | ---------------------- | -------------- | --------------------------- |
| 프로필 | JPEG / 1024px / 0.35MB | WebP / 1024px / 0.35MB | 기본값 → 0.9   | 512KB → 512KB               |
| 커버   | JPEG / 2048px / 0.35MB | WebP / 2560px / 1.5MB  | 기본값 → 0.95  | 512KB → 2MB                 |
| 게시글 | JPEG / 2048px / 2MB    | WebP / 2048px / 2MB    | 기본값 → 0.9   | 10MB → 3MB                  |
| 세미나 | JPEG / 2048px / 2MB    | WebP / 2048px / 2MB    | 기본값 → 0.9   | 10MB → 3MB                  |

사이트 안내 페이지의 첨부도 게시글·세미나와 같은 공통 첨부 정책을 사용합니다. JPEG/PNG/WebP 원본 선택 한도 10MB, PDF 20MB, 글당 10개/50MB/200페이지 제한은 유지합니다. multipart는 PDF를 위해 파일 20MB/요청 21MB로 유지하고 이미지는 서비스에서 더 작은 한도를 적용합니다. 요청마다 파일 하나씩 업로드하므로 충돌하지 않습니다.

## 구현

- `prepareImage`에서 종류별 정책, 원본 해상도 확인, Web Worker 압축, 오류/취소, 출력 확장자와 MIME 처리를 공통화했습니다. 원본보다 확대하지 않습니다.
- 이미 목표 용량과 해상도를 만족하는 WebP는 재인코딩하지 않습니다. 압축 워커도 기존처럼 사이트에서 제공합니다.
- Java ImageIO의 WebP 디코딩에 TwelveMonkeys `imageio-webp:3.15.3`을 사용합니다. 서버에서 JPEG/PNG/WebP를 모두 실제 디코딩해 검증합니다.
- MIME·확장자·시그니처·컨테이너 길이·PNG CRC·해상도·파일 크기·디코딩 성공을 검사합니다. 손상/형식 위장/과대 해상도/컨테이너 뒤 추가 데이터/애니메이션 이미지는 거부합니다. 해상도는 픽셀 버퍼를 만들기 전에 검사합니다.
- 서버 재인코딩을 제거했습니다. 검증된 이미지 바이트를 그대로 저장하므로 추가 손실, 투명도 제거 또는 강제 JPEG 변환이 없습니다.
- 조회는 DB에 기록된 실제 Content-Type을 사용하고 이미지 응답에 `nosniff` 및 CSP sandbox를 적용합니다. 첨부파일 다운로드 이름도 실제 형식으로 정규화합니다. 기존 권한·CSRF·비공개 글 검사는 유지됩니다.
- 서버에서 메타데이터를 제거한다고 보장하지 않습니다. 브라우저에서 새로 인코딩할 때는 `preserveExif: false`이며, 재압축을 생략하는 WebP의 메타데이터는 그대로 남습니다.
- 기존 JPEG/PNG 조회와 사진 변경/삭제가 유지됩니다. 이미지 저장 컬럼은 기존 bytea/content_type을 그대로 사용합니다.

## 실측

동일한 자체 생성 3000×1000 PNG(10,064,604 bytes, 약 9.60MiB)를 Chromium에서 처리한 결과입니다. 이미지 내용에 따라 결과는 달라집니다.

| 용도   | 압축 후 해상도 | 압축 후 용량                 |
| ------ | -------------- | ---------------------------- |
| 프로필 | 1024×341       | 257,358 bytes (약 251KiB)    |
| 커버   | 2432×810       | 1,291,332 bytes (약 1.23MiB) |
| 첨부   | 2048×682       | 1,019,596 bytes (약 996KiB)  |

작은 320×180 JPEG/PNG/WebP는 해상도 확대 없이 처리됐습니다. 적정 크기 WebP는 압축 전후 바이트 일치, JPEG/PNG/WebP는 서버 업로드·DB 저장·조회 후 바이트 일치를 확인했습니다. 이는 서버에서 추가 손실이 없다는 검증이며 원본 사진 대비 주관적 화질 점수를 측정한 것은 아닙니다.

## 검증

- `npm run test:images`: 실제 Chromium 이미지 압축 테스트 6개 통과. 형식별 처리, 워커 사용, 크기 비교, 재압축 생략, 투명도, 잘못된 파일, 원본 용량 제한 및 취소 확인.
- Playwright 이미지 관련 UI 테스트 10개 통과. 프로필·커버 미리보기/저장/삭제, 모든 일반 게시판 이미지/PDF 등록·수정, 세미나 등록·캐러셀·수정·삭제 확인. API는 모킹하며 실제 압축 데이터를 검증합니다.
- `./gradlew test bootJar`: 백엔드 전체 82개 중 81개 통과, 외부 RSS 테스트 1개 조건부 생략. ImageUpload 단위 테스트와 H2/MockMvc API 통합 테스트 포함.
- 서버 테스트: 형식·MIME·확장자 불일치, 정확한 용량 경계 및 초과, 해상도 경계/폭탄 헤더, 손상/추가 데이터, WebP 불투명/알파/무손실 디코딩, 기존 JPEG/PNG 조회, 실패 시 기존 사진 유지, 변경·삭제·권한을 확인했습니다.
- `npm run build:cloudflare`: TypeScript, 브라우저 번들, Workers SSR 번들 통과. 기존 PDF 청크 크기 경고가 있습니다.

테스트는 로컬 Chromium 및 격리된 H2 DB에서 수행했습니다. Railway/Cloudflare 운영 업로드는 배포 후 확인해야 합니다.

## 수정 파일

프론트:

- `src/lib/imageUpload.ts` (신규 공통 압축 함수)
- `src/Components/ProfilePage.tsx`
- `src/Components/AttachmentUpload.tsx`
- `tests-images/image-upload.test.mjs` (신규)
- `tests/profiles.spec.ts`
- `tests/seminars-attachments.spec.ts` (유효한 PNG 샘플 및 실제 WebP 요청/응답 검증)
- `package.json` (`test:images` 명령)
- `README.md`, `docs/image-upload.md`

백엔드:

- `build.gradle` (WebP 디코더)
- `src/main/java/kr/rokai/media/ImageUpload.java` (신규 공통 검증기)
- `src/main/java/kr/rokai/media/AttachmentService.java`
- `src/main/java/kr/rokai/media/AttachmentController.java`
- `src/main/java/kr/rokai/profiles/AvatarService.java`
- `src/main/java/kr/rokai/profiles/CoverService.java`
- `src/main/java/kr/rokai/profiles/ProfileController.java`
- `src/test/java/kr/rokai/media/ImageUploadTests.java` (신규)
- `src/test/java/kr/rokai/SecurityIntegrationTests.java`
- `src/test/resources/images/{opaque,transparent,lossless}.webp` (자체 생성 작은 테스트 이미지)
- `README.md`

## 배포

**백엔드 → 프론트 순서로 배포합니다.** 예전 서버는 새 WebP를 거부하므로 프론트를 먼저 배포하지 않습니다.

신규 프론트 라이브러리는 없습니다. 기존 browser-image-compression 2.0.2를 유지합니다. 백엔드 디코더는 Gradle에서 자동 다운로드되며 별도 OS 패키지·네이티브 라이브러리·환경변수는 필요 없습니다. DB 마이그레이션도 없습니다.

TwelveMonkeys 의존성: https://central.sonatype.com/artifact/com.twelvemonkeys.imageio/imageio-webp/3.15.3
