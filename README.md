# ROKAI Frontend

React + TypeScript + Vite 기반 한국 AI 커뮤니티. 메인 콘텐츠에는 Embla Carousel을 사용합니다.

## 실행

```sh
npm install
npm run dev
```

http://localhost:5173 에서 확인합니다. 실제 게시글 조회와 로그인에는 ../ROKAI-backend도 실행되어야 합니다. 백엔드 README의 Neon SQL 실행과 .env 설정을 완료한 뒤 백엔드에서 ./gradlew bootRun을 실행하세요.

Vite는 /api, /oauth2, /login/oauth2를 http://localhost:8080 으로 프록시합니다. Google 승인 리디렉션 URI는 http://localhost:5173/login/oauth2/code/google 입니다. 프론트엔드에는 Google Secret나 Neon 접속 정보를 넣지 않습니다.

## 구현

- 직각 모서리의 반응형 화면, Embla Carousel, 네 게시판, 내 정보/활동, 인기 글
- Google 로그인만 제공. 체험 닉네임 로그인 및 로컬 게시글 저장은 제거
- Spring Security가 발급한 HttpOnly JWT 쿠키로 인증, CSRF 헤더를 포함한 변경 요청
- 첫 로그인 시 닉네임·실명·생년월일·성별 입력. 완료 전에는 글·댓글 작성 제한
- 서버의 게시글·댓글·공감·스크랩 조회 및 저장, 글 수정, 댓글 삭제
- 관리자: 모든 글·댓글 수정/삭제, 회원 목록 및 제명
- 회원 관리: `/#view=admin-members` 별도 페이지. 검색·정렬·페이지 이동, 시트 형태의 셀 편집과 행별 저장
- 회원 정보 수정과 제명은 편집 비밀번호로 잠금을 해제한 후 가능합니다. 서버에서 권한·잠금·유효시간을 검사하며 페이지 진입/새로고침 시 다시 잠깁니다.
- 회원: 글·댓글 작성, 본인 글·댓글 수정 및 삭제
- UI의 버튼 표시와 별개로 서버에서 권한 및 소유권을 검사

메인 캐러셀의 에디터 콘텐츠는 예시입니다. 게시판 데이터는 API에서 가져오며, 서버 연결에 실패하면 오류와 재시도 버튼을 표시합니다. 이전 브라우저 체험 데이터는 인증이나 게시글 데이터로 사용하지 않습니다.

초기에는 최근 50개 글을 불러옵니다. 검색·필터·내 활동·인기 글은 불러온 글 기준이며, 하단의 ‘이전 글 더 불러오기’로 더 많은 글을 확인할 수 있습니다.

## 구조와 스타일 관리

```text
src/
  App.tsx / app.css                 화면 이동, 게시판 화면과 사이드바
  Components/
    Header.tsx / header.css         로고·검색·메뉴
    Footer.tsx / footer.css         서비스 정보·안내
    Layout.tsx / layout.css         공통 레이아웃
    MainCarousel.tsx / main-carousel.css
    BoardCard.tsx / board-card.css
    Modal.tsx / modal.css
    AuthDialog.tsx / auth-dialog.css
    ProfileSetup.tsx / profile-setup.css
    PostComposer.tsx / post-composer.css
    PostDetail.tsx / post-detail.css
    AdminMembers.tsx / admin-members.css
    BoardIcon.tsx
  hooks/useCommunity.ts             API 상태와 게시글·로그인 동작
  lib/api.ts                        JWT 쿠키·CSRF·오류 처리
  styles.css                        전역 초기화·변수·공통 UI·직각 규칙
  types.ts                          API 타입
  data.ts                           게시판 정보와 캐러셀 예시
```

컴포넌트 CSS와 반응형 규칙은 해당 TSX와 같은 폴더에 두고 직접 import합니다. 모든 UI의 border-radius는 0입니다. 푸터의 사업자 정보, 정식 약관 및 문의 채널은 아직 확정되지 않은 상태입니다.

## 검증

```sh
npm run build
npx playwright install chromium
npm run test:e2e
npm run format
```

Playwright는 macOS 13 호환을 위해 1.51.1로 고정했습니다. 프론트엔드 테스트는 API 응답을 모의하여 Google 로그인 진입, 직각 UI, 회원/관리자 화면, 글·댓글 저장, 로그아웃, 오류 처리를 데스크톱·모바일에서 확인합니다. 실제 권한 강제는 백엔드 통합 테스트에서 별도로 검증합니다. 실 Google 로그인/Neon 연결 검증은 실제 키 설정 후 진행해야 합니다.

## 이미지와 글꼴

이미지는 Unsplash 사진을 로컬에 저장해 제공합니다.

- [회로 기판](https://images.unsplash.com/photo-1518770660439-4636190af475)
- [데이터센터](https://images.unsplash.com/photo-1558494949-ef010cbdcc31)
- [로봇](https://images.unsplash.com/photo-1485827404703-89b55fcc595e)
- [개발 작업](https://images.unsplash.com/photo-1498050108023-c5249f4df085)

Noto Sans KR는 Google Fonts에서 불러오며, 네트워크가 없으면 시스템 글꼴을 사용합니다. 아이콘은 Lucide를 사용합니다. [Embla React 문서](https://www.embla-carousel.com/docs/v8/get-started/react)
