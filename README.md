# 123 파인더 (123 Finder)

**한국어** | [English](README.en.md)

웹페이지에서 원하는 키워드를 실시간으로 찾아 하이라이트하는 크롬 확장 프로그램입니다.

[Chrome 웹 스토어에서 설치](https://chromewebstore.google.com/detail/bgclnjlccmldhhkjjkjgejppgdemcjdp)

## 주요 기능

- **키워드 리스트**: 리스트마다 하이라이트 색상을 지정하고, 그룹으로 묶어 관리합니다.
- **조건 키워드**: 페이지에 특정 단어가 있을 때만 리스트를 켭니다.
- **매칭 모드**: 부분 일치, 단어 일치, 접두어 일치 중에서 고릅니다.
- **키워드 메모**: 하이라이트에 마우스를 올리면 키워드별 메모를 보여 줍니다.
- **현재 페이지 패널**: 팝업에서 이 페이지에서 찾은 키워드와 개수를 보고, 누르면 그 위치로 이동합니다.
- **사이트 규칙**: 리스트별로 적용하거나 제외할 사이트를 정하고, 전체 제외 사이트도 지정합니다.
- **동적 페이지 지원**: SPA, iframe, Shadow DOM 안의 텍스트도 찾습니다.
- **URL 구독**: 외부 JSON 키워드 리스트를 구독하면 6시간마다 자동으로 갱신합니다.
- **클라우드 동기화**: Google 계정으로 여러 기기 사이에서 리스트를 병합해 동기화합니다.
- **백업/복원**: 전체 데이터를 JSON 파일로 내보내고 불러옵니다.
- **다국어**: 한국어와 영어를 지원합니다.

### 단축키

| 동작 | 기본 키 |
|---|---|
| 하이라이트 전체 켜기/끄기 | `Alt+Shift+H` |
| 다음 하이라이트로 이동 | `Alt+Shift+N` |
| 이전 하이라이트로 이동 | `Alt+Shift+P` |

`chrome://extensions/shortcuts`에서 바꿀 수 있습니다.

## 개발

빌드 단계 없이 소스 폴더를 그대로 확장으로 로드합니다.

1. `chrome://extensions`를 열고 **개발자 모드**를 켭니다.
2. **압축해제된 확장 프로그램 로드**를 눌러 이 폴더를 선택합니다.

`manifest.json`에 `key`가 있어서 로컬에서 로드해도 확장 ID가 스토어판과 같고, Google 로그인(OAuth)도 그대로 동작합니다. 스토어판과 동시에 켜 두면 충돌하므로 한쪽은 꺼 두세요.

### 테스트

```bash
npm install
npm run setup:browser   # E2E용 Chromium 설치 (최초 1회)
npm test                # 단위 + 동기화 + 서비스워커 + E2E
npm run test:unit       # 브라우저 없이 단위 테스트만
```

### 배포 패키지

```bash
npm run package         # dist/123-finder-<버전>.zip 생성
```

릴리스 전에 `manifest.json`의 `version`을 스토어에 올라가 있는 버전보다 높게 올리세요.

## 구조

```
manifest.json
background/   service-worker.js (마이그레이션·배지·단축키·구독·동기화 예약), sync.js (Firestore 동기화)
content/      content-script.js (페이지 하이라이트, 결과 이동, 메모 말풍선)
shared/       data-utils.js (스키마 v2·병합), i18n.js, ui-utils.js, firebase-auth.js, firebase-config.js
pages/        popup, sync, howtouse, notice, coffee 페이지 (HTML + JS) 와 common.css
lang/         ko.json, en.json
icons/        확장 아이콘
assets/       예제 데이터, QR 이미지
tests/        단위·동기화·서비스워커·E2E 테스트
scripts/      package.mjs (배포 zip 생성)
docs/         notice-api-sample.json (공지 API 응답 예시)
firestore.rules  Firestore 보안 규칙 (Firebase 콘솔에 배포)
```

배포 zip에는 `manifest.json`과 `background/ content/ shared/ pages/ lang/ icons/ assets/`만 들어갑니다.

## 클라우드 동기화

- 데이터는 Firestore의 `users/{uid}/chunks/c{n}` 문서에 나누어 저장합니다.
- 기기 간에는 항목별 수정 시각을 기준으로 병합합니다.
- `firestore.rules`는 본인 문서만 읽고 쓸 수 있게 제한합니다.
- `shared/firebase-config.js`의 API 키와 OAuth 클라이언트 ID는 클라이언트에 공개되는 값이고, 접근 제어는 보안 규칙이 담당합니다.

## 권한

| 권한 | 용도 |
|---|---|
| `storage` | 키워드 리스트와 설정 저장 |
| `identity` | Google 로그인 (동기화) |
| `alarms` | 동기화(30분)·구독 갱신(6시간) 예약 |
| 모든 사이트 콘텐츠 스크립트 | 페이지 내 키워드 하이라이트 (페이지 내용은 외부로 전송하지 않음) |
| `https://*/*` (선택) | URL 구독 시 해당 도메인에 한해 사용자 동의를 받아 요청 |
