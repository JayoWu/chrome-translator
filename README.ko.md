# KISS Translator

[中文](README.md) | [English](README.en.md) | [日本語](README.ja.md) | [한국어](README.ko.md)

웹페이지의 원문·번역 대조 표시, 선택한 텍스트, 입력창, YouTube 자막 번역을 지원하는 브라우저 확장 프로그램입니다.

개발·유지보수: [FeiNiao (@1523369326)](https://github.com/1523369326) · [소스 코드](https://github.com/1523369326/chrome-translator) · [문제 제보](https://github.com/1523369326/chrome-translator/issues)

이 프로젝트는 [fishjar/kiss-translator](https://github.com/fishjar/kiss-translator)를 기반으로 개발했습니다.

## 주요 기능

- 웹페이지의 원문·번역 대조 표시, 번역문만 표시, 사이트별 번역 규칙.
- 선택한 텍스트, 마우스오버, 입력창 번역 및 원문 읽어주기.
- YouTube 자막 번역과 표시 스타일 설정.
- Microsoft, Google, DeepL, OpenAI 호환 서비스 등 여러 번역 서비스.
- 전문 용어 보호, 사용자 용어집, 일괄 요청과 스트리밍 표시.
- 로컬 도우미를 사용하는 ChatGPT 구독 번역.

## Windows / macOS 지원

| OS / 브라우저    | 일반 번역               | ChatGPT 구독용 로컬 도우미 |
| ---------------- | ----------------------- | -------------------------- |
| Windows / Chrome | 지원                    | 지원                       |
| Windows / Edge   | 확장 프로그램 빌드 가능 | 현재 설치 스크립트 미지원  |
| macOS / Chrome   | 지원                    | 지원                       |
| macOS / Edge     | 지원                    | 지원                       |

ChatGPT 구독 번역에는 해당 계정의 공식 로그인과 로컬 도우미 등록이 필요합니다. 사용 가능한 모델과 사용량 한도는 계정에 따라 달라집니다. Codex 데스크톱의 로그인 토큰을 읽지 않으며, 동일한 사용량 한도를 공유한다고 보장하지 않습니다. 일반 OpenAI API Key를 사용하는 경우 별도로 과금됩니다.

## 소스에서 빌드

빌드 환경은 **Node.js 24**, **pnpm 9.14.4**를 사용하세요.

```sh
git clone https://github.com/1523369326/chrome-translator.git
cd chrome-translator
pnpm install --frozen-lockfile
pnpm build:chrome
pnpm build:edge
```

`build:edge`는 Chrome 빌드를 복사하므로 `build:chrome`을 먼저 실행해야 합니다. 개발 화면은 `pnpm start`로 실행할 수 있습니다.

Chrome의 `chrome://extensions` 또는 Edge의 `edge://extensions`에서 개발자 모드를 켜고, ‘압축해제된 확장 프로그램을 로드합니다’를 선택하여 `build/chrome` 또는 `build/edge`를 불러옵니다.

## ChatGPT 로컬 도우미

확장 프로그램 관리 화면에서 **32자리 확장 프로그램 ID**를 복사하세요. 아래 명령은 저장소 루트 또는 빌드 결과물의 `chrome` / `edge` 폴더에서 실행합니다. `YOUR_EXTENSION_ID`는 복사한 ID로 바꿉니다.

macOS:

```sh
# Chrome
bash native/chatgpt/install-macos.sh YOUR_EXTENSION_ID chrome
# Edge
bash native/chatgpt/install-macos.sh YOUR_EXTENSION_ID edge
```

Windows Chrome(PowerShell):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\chatgpt\install.ps1 -ExtensionId YOUR_EXTENSION_ID
```

브라우저를 다시 시작하고 확장 프로그램을 새로고침한 다음, 설정에서 `ChatGPT`를 추가하거나 활성화합니다. **Continue with ChatGPT**로 로그인하고 **Model**에서 모델을 선택한 후 저장하세요. 새 페이지에도 적용할 기본 번역 서비스는 전역 규칙 `*`에서 설정합니다.

도우미만 실행할 때는 Node.js 22 이상이 필요합니다. 같은 OS 사용자 계정에서는 여러 브라우저나 프로필이 도우미를 동시에 사용할 수 없습니다. 설치, 권한, 인증, 제거에 관한 자세한 내용은 [ChatGPT 구독 번역 안내](docs/CHATGPT-PLAN.md)를 참고하세요. 빌드 결과물에도 `CHATGPT-PLAN.md`와 설치 스크립트가 포함됩니다.

## 라이선스

[GNU GPL v3](LICENSE).
