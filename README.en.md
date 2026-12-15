# KISS Translator

[中文](README.md) | [English](README.en.md) | [日本語](README.ja.md) | [한국어](README.ko.md)

A bilingual browser translation extension for Windows and macOS, with ChatGPT plan integration, technical term protection, text-to-speech, and YouTube subtitle translation.

Developed and maintained by [FeiNiao (@1523369326)](https://github.com/1523369326) · [Source code](https://github.com/1523369326/chrome-translator) · [Issues](https://github.com/1523369326/chrome-translator/issues)

This project is developed on top of [fishjar/kiss-translator](https://github.com/fishjar/kiss-translator).

## Features

- Bilingual webpages, translation-only display, custom styles, and site rules.
- ChatGPT plan translation through a local helper and an independent official sign-in.
- Technical term protection, custom glossaries, selection translation, dictionary lookup, and reading selected source text aloud.
- Input-box translation, hover translation, and customizable YouTube subtitles.
- Microsoft, Google, DeepL, OpenAI-compatible APIs, and other providers, with batching and streaming.
- A visual website rule editor and configuration sync through WebDAV, Gist, or a self-hosted Worker.

## Windows and macOS support

| OS / browser     | Standard translation      | ChatGPT plan helper        |
| ---------------- | ------------------------- | -------------------------- |
| Windows / Chrome | Supported                 | Supported                  |
| Windows / Edge   | Extension build available | Installer not provided yet |
| macOS / Chrome   | Supported                 | Supported                  |
| macOS / Edge     | Supported                 | Supported                  |

The ChatGPT plan helper requires Node.js 22+ and an eligible ChatGPT account. Select the **ChatGPT** provider and authorize it through **Continue with ChatGPT**; an API key is not required. Available models and usage limits depend on the authorized account. The helper does not read Codex desktop credentials or guarantee a shared usage bucket. Standard OpenAI API key usage is billed separately.

Build targets for Firefox, Thunderbird, Safari, and web/userscript variants remain available. The local plan helper supports the environments listed above.

## Build and install

Use **Node.js 24** and **pnpm 9.14.4**, matching this repository's CI.

```sh
git clone https://github.com/1523369326/chrome-translator.git
cd chrome-translator
pnpm install --frozen-lockfile
pnpm build:chrome
pnpm build:edge
```

`build:edge` copies the Chrome output, so build Chrome first. Use `pnpm start` for local development; see [package.json](package.json) for the other build commands.

1. Open `chrome://extensions` or `edge://extensions`.
2. Enable developer mode and choose **Load unpacked**.
3. Select `build/chrome` or `build/edge`. For a packaged build from this repository, extract it and select the directory containing `manifest.json`.

Updates for this branch come from this repository's releases or source builds. Reload an unpacked extension after replacing its files. Web and userscript builds require separate hosting.

## Enable ChatGPT plan translation

Copy the **32-character extension ID** from your browser's extension management page. Run these commands from the repository root or the built `chrome` / `edge` directory, replacing `YOUR_EXTENSION_ID` with that ID.

macOS:

```sh
# Chrome
bash native/chatgpt/install-macos.sh YOUR_EXTENSION_ID chrome
# Edge
bash native/chatgpt/install-macos.sh YOUR_EXTENSION_ID edge
```

Windows Chrome (PowerShell):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\chatgpt\install.ps1 -ExtensionId YOUR_EXTENSION_ID
```

Restart the browser and reload the extension. In **Settings → Translation services**, add or enable **ChatGPT**, click **Continue with ChatGPT**, choose a model from **Model**, save, and test the provider.

The macOS installer records an absolute Node path, supporting nvm and Homebrew installations. Reinstall the helper if that path changes. Credentials use per-user DPAPI protection on Windows and encryption with a Keychain-held key on macOS. See [the local helper guide](docs/CHATGPT-PLAN.md) for permissions, updates, removal, and usage limits. Built extension packages also include `CHATGPT-PLAN.md`.

## Default provider and site rules

To use ChatGPT on new sites, open **Settings → Web translation → Global rule → Edit → Translation service**, select your ChatGPT provider, and save.

- Saving a provider stores its parameters. Saving from the webpage popup stores a rule for that site.
- Rule priority is **personal → subscription → global**. Set an existing site's provider to inherit the global rule if needed.
- Selection, input-box, and subtitle translation have separate provider settings.
- Only one browser or profile can use the plan helper at a time for the same OS user.

## Documentation and feedback

- [ChatGPT plan integration and Windows/macOS helper](docs/CHATGPT-PLAN.md)
- [Custom API examples](custom-api_v2.md)
- [Changelog](CHANGELOG.md)
- [Report a problem or suggest a change](https://github.com/1523369326/chrome-translator/issues)

## License

[GNU GPL v3](LICENSE).
