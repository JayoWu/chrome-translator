# KISS Translator

[中文](README.md) | [English](README.en.md) | [日本語](README.ja.md) | [한국어](README.ko.md)

Web ページの対訳、選択したテキスト、入力欄、YouTube 字幕の翻訳に対応するブラウザ拡張機能です。

開発・メンテナンス：[FeiNiao（@1523369326）](https://github.com/1523369326) · [ソースコード](https://github.com/1523369326/chrome-translator) · [不具合の報告](https://github.com/1523369326/chrome-translator/issues)

本プロジェクトは [fishjar/kiss-translator](https://github.com/fishjar/kiss-translator) をベースに開発しています。

## 主な機能

- Web ページの対訳表示、翻訳文のみの表示、サイトごとの翻訳ルール。
- テキスト選択・マウスオーバー・入力欄の翻訳、原文の読み上げ。
- YouTube 字幕の翻訳と表示スタイルの調整。
- Microsoft、Google、DeepL、OpenAI 互換サービスなど、複数の翻訳サービス。
- 専門用語の保護、カスタム用語集、バッチ送信とストリーミング表示。
- ローカルヘルパーを使用する ChatGPT 会員向け翻訳。

## Windows / macOS の対応

| OS / ブラウザ    | 通常の翻訳           | ChatGPT 会員向けローカルヘルパー |
| ---------------- | -------------------- | -------------------------------- |
| Windows / Chrome | 対応                 | 対応                             |
| Windows / Edge   | 拡張機能をビルド可能 | 現在のインストーラーは未対応     |
| macOS / Chrome   | 対応                 | 対応                             |
| macOS / Edge     | 対応                 | 対応                             |

ChatGPT 会員向け翻訳には、対象アカウントでの公式ログインとローカルヘルパーの登録が必要です。利用できるモデルと使用量の上限はアカウントに依存します。Codex デスクトップのログイントークンは読み取らず、同じ使用量枠を共有する保証もありません。通常の OpenAI API Key による利用は別途課金されます。

## ソースからビルド

ビルド環境は **Node.js 24**、**pnpm 9.14.4** を使用してください。

```sh
git clone https://github.com/1523369326/chrome-translator.git
cd chrome-translator
pnpm install --frozen-lockfile
pnpm build:chrome
pnpm build:edge
```

`build:edge` は Chrome のビルドをコピーするため、先に `build:chrome` を実行します。開発画面は `pnpm start` で起動できます。

Chrome の `chrome://extensions` または Edge の `edge://extensions` で開発者モードを有効にし、「パッケージ化されていない拡張機能を読み込む」から `build/chrome` または `build/edge` を選択します。

## ChatGPT ローカルヘルパー

拡張機能の管理画面から **32 文字の拡張機能 ID** をコピーしてください。以下はリポジトリのルート、またはビルド成果物の `chrome` / `edge` フォルダーで実行します。`YOUR_EXTENSION_ID` はコピーした ID に置き換えます。

macOS：

```sh
# Chrome
bash native/chatgpt/install-macos.sh YOUR_EXTENSION_ID chrome
# Edge
bash native/chatgpt/install-macos.sh YOUR_EXTENSION_ID edge
```

Windows の Chrome（PowerShell）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\chatgpt\install.ps1 -ExtensionId YOUR_EXTENSION_ID
```

ブラウザを再起動して拡張機能を再読み込みし、設定画面で `ChatGPT` を追加または有効にします。**Continue with ChatGPT** でログインし、**Model** からモデルを選択して保存してください。新しいページにも適用する既定の翻訳サービスは、グローバルルール `*` で設定します。

ヘルパー単体の実行には Node.js 22 以降が必要です。同じ OS ユーザーでは、複数のブラウザやプロファイルから同時にヘルパーを使用できません。インストール、権限、認証、アンインストールの詳細は [ChatGPT 会員向け翻訳の説明](docs/CHATGPT-PLAN.md) を参照してください。ビルド成果物にも `CHATGPT-PLAN.md` とインストーラーが同梱されます。

## ライセンス

[GNU GPL v3](LICENSE)。
