# Chrome Translator

[中文](README.md) | [English](README.en.md)

A browser extension for reading webpages and PDFs side by side in two languages on Windows and macOS. It supports ChatGPT plan translation, technical term protection, text-to-speech, and YouTube subtitles.

Developed and maintained by [FeiNiao (@JayoWu)](https://github.com/JayoWu) · [Source code](https://github.com/JayoWu/chrome-translator) · [Issues](https://github.com/JayoWu/chrome-translator/issues)

This project is developed on top of [fishjar/kiss-translator](https://github.com/fishjar/kiss-translator).

## Features

- Bilingual webpages, translation-only display, custom styles, and site rules.
- ChatGPT plan translation through a local helper and an independent official sign-in.
- Technical term protection, custom glossaries, selection translation, dictionary lookup, and reading selected source text aloud.
- Input-box translation, hover translation, and customizable YouTube subtitles.
- Microsoft, Google, DeepL, OpenAI-compatible APIs, and other providers, with batching and streaming.
- A visual website rule editor and configuration sync through WebDAV, Gist, or a self-hosted Worker.

## Reading papers on the web

Auto-scan skips arXiv author lists, citation details, DOIs, journal references and explicitly marked bibliographies by default. Titles, abstracts and prose with inline citations remain eligible. Under site rules, turn off “Skip paper authors and references during auto-scan” to include these fields. Manual selectors, Scan All Nodes and plain-text mode bypass this filter.

ChatGPT plan translation enables “Automatically preserve technical terms” by default. OpenAI API users can enable it in their provider settings. Chinese translations preserve `3D Gaussians`, `3D Gaussian Splatting` and `4D Gaussian Splatting`. Standalone `Gaussians` and `4D Gaussians` become `Gaussian` and `4D Gaussian`. The model interprets ambiguous words such as `agent` and `token` from the supplied text.

## Reading PDFs

Open a PDF in Chrome and choose the PDF action in the extension. You can also drop a local file into the reader or paste a direct PDF URL. If the site requires login, download the file first.

The original and translation scroll together. Choose a provider and target language, then translate the current page or the whole document. The reader prioritizes the page in view. Untranslated areas keep the original text. Click translated text for a larger bilingual view.

The PDF reader uses layout cues to identify bylines and references separately from website rules. It skips pages with no remaining text to translate and keeps prose and appendices on mixed pages. Unusual layouts can cause missed or incorrect matches.

The bundled [PDF.js](three_party/pdfjs/README.md) parses files locally. Translation sends the selected text to your provider without the PDF file or conversation history. The reader preserves terms such as `3DGS` and `token` and keeps figures, author names and equations in place where possible. Export completed translations as bilingual text or print a reflowed copy before closing the reader.

Text PDFs up to 100 MB are supported. Run OCR on scans and unlock encrypted documents first. Complex columns, tables and inline formulas may need checking against the original.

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
git clone https://github.com/JayoWu/chrome-translator.git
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

## Project layout

| Directory | Contents |
| --- | --- |
| [src/](src/) | Extension source, including the [PDF reader](src/pdf/), [providers](src/apis/), [UI](src/views/) and [build scripts](src/scripts/) |
| [public/](public/) | Extension manifests, icons and locale files |
| [native/chatgpt/](native/chatgpt/) | ChatGPT helper and installers |
| [three_party/pdfjs/](three_party/pdfjs/) | Bundled PDF.js runtime and license |
| [testdata/](testdata/) | Subtitle test fixtures |
| [docs/](docs/) | Setup guides, API examples, benchmarks and maintenance notes |
| `build/chrome/` | Local Chrome build. Reload the extension after rebuilding. |

## Documentation and feedback

- [ChatGPT plan integration and Windows/macOS helper](docs/CHATGPT-PLAN.md)
- [Performance review](docs/performance/CHATGPT-PERFORMANCE.md) · [ChatGPT plan benchmarks](docs/performance/CHROME-BENCHMARK.md) · [OpenAI API benchmarks](docs/performance/OPENAI-API-BENCHMARK.md)
- [Settings storage and synchronization](docs/storage-consistency.md)
- [Custom API examples](docs/custom-api.md)
- [Version management](docs/versioning.md)
- [Changelog](CHANGELOG.md)
- [Report a problem or suggest a change](https://github.com/JayoWu/chrome-translator/issues)

## License

[GNU GPL v3](LICENSE).
