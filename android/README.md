# ROKAI Android

`https://rokai.kr/`를 여는 TWA 앱입니다. 설정 원본은 `twa-manifest.json`, 생성기는 `../scripts/android/generate.mjs`입니다. 생성 파일의 직접 편집은 재생성 시 덮어씁니다.

```sh
npm run android:generate
npm run android:check
npm run android:debug
```

JDK·SDK 준비, 서명 AAB 빌드, Digital Asset Links, Play 제출 절차는 [Android/PWA 문서](../docs/android-pwa.md)를 참고하세요. 실제 인증서 연결 전에는 검증된 전체 화면 TWA 상태가 아닙니다.

키·비밀번호·SDK·빌드 결과는 커밋하지 않습니다. `store/icon-512.png`는 Play 등록용 새 아이콘입니다.
