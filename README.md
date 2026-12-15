# Chrome Translator

[中文](README.md) | [English](README.en.md)

面向 Windows 和 macOS 的浏览器扩展，支持网页与 PDF 双语对照、ChatGPT 会员翻译、技术术语保护、划词朗读和 YouTube 字幕翻译。

开发与维护：[FeiNiao（@JayoWu）](https://github.com/JayoWu) · [项目仓库](https://github.com/JayoWu/chrome-translator) · [问题反馈](https://github.com/JayoWu/chrome-translator/issues)

本项目基于 [fishjar/kiss-translator](https://github.com/fishjar/kiss-translator) 开发。

## 功能

- **双语阅读**：网页原文与译文对照、仅显示译文、自定义样式和网站规则。
- **ChatGPT 会员翻译**：通过本机助手完成官方登录，使用授权账户提供的模型与会员额度。
- **技术内容阅读**：自动保护技术术语、自定义术语表，支持划词翻译、词典查询和原文朗读。
- **多种翻译场景**：输入框翻译、鼠标悬停翻译、YouTube 双语字幕与字幕样式设置。
- **多种翻译接口**：Microsoft、Google、DeepL、OpenAI 兼容接口及其他服务；支持批量请求与流式输出。
- **规则与同步**：可视化编辑网站规则，支持 WebDAV、Gist 和自建 Worker 同步配置。

## 论文网页

自动扫描默认跳过 arXiv 的作者栏、引用格式、DOI 和期刊引用，以及带有明确标记的参考文献列表。标题、摘要和包含行内引用的正文仍会翻译。可在网站规则中关闭「自动扫描时跳过论文作者和参考文献」。手动指定选择器、扫描全部节点或纯文本模式会绕过此过滤。

ChatGPT 会员翻译默认启用「自动保留技术术语」，OpenAI API 用户可在翻译服务中开启。中文译文保留 `3D Gaussians`、`3D Gaussian Splatting` 和 `4D Gaussian Splatting` 等完整术语，单独使用的 `Gaussians` 和 `4D Gaussians` 分别写作 `Gaussian` 和 `4D Gaussian`。模型根据当前片段判断 `agent`、`token` 等多义词。

## PDF 对照阅读

在 Chrome 打开 PDF 或 [arXiv 论文](https://arxiv.org/pdf/1706.03762)，点击插件中的「打开当前 PDF 并对照翻译」。也可以从任意普通网页点击「PDF 翻译」，拖入本地文件或粘贴 PDF 直链。链接读取不携带登录 Cookie，受限文档请先下载再打开。

默认双栏连续滚动，左侧原文和右侧译文共用滚动条。可以输入页码跳转，也可以切换为「仅原文」或「仅译文」。阅读器按需渲染视口附近的页面，尽量保留图表、独立公式、作者署名和参考文献。未翻译区域显示原文。点击已译正文或「双语精读」可放大查看双语文字。

选择服务和语言后点击「翻译本页」或「翻译全文」。全文从当前页开始，每翻完一页会优先处理正在阅读的未译页。停止后再次翻译会跳过已完成的段落。PDF 的 AI 提示词针对科技论文，要求保留技术术语、方法名、作者名和引用。扩展会在本地保护 `3DGS`、`token`、`tokens` 和代码标识符，译后还原原文大小写。

PDF 阅读器单独根据排版识别作者和参考文献，已识别的条目保留原文。整页没有待译文字时跳过该页，混排页继续翻译正文和附录。排版不规则时可能漏识别或误判。

阅读器使用随扩展打包的 [Mozilla PDF.js](three_party/pdfjs/README.md) 在本机解析文件。翻译时向所选服务提交待译文字，禁用历史上下文，不上传 PDF 文件。译文保留在当前阅读页内存中，关闭、换文件或更换语言和服务前，可将已完成段落导出为双语 TXT 或通过打印另存为 PDF。导出按原页码分组并重新排版，图表和公式以左侧原件为准。

支持最大 100 MB 的文本型 PDF。扫描件需先做 OCR，加密文件需先解锁。复杂多栏、表格、竖排和行内数学符号的提取顺序可能不完整。

## Windows / macOS 支持

| 系统与浏览器     | 常规翻译   | ChatGPT 会员本机助手 |
| ---------------- | ---------- | -------------------- |
| Windows / Chrome | 支持       | 支持                 |
| Windows / Edge   | 可构建扩展 | 暂未提供对应安装脚本 |
| macOS / Chrome   | 支持       | 支持                 |
| macOS / Edge     | 支持       | 支持                 |

会员翻译需要 Node.js 22+ 和符合条件的 ChatGPT 账户。扩展中显示的接口名称为 **ChatGPT**，通过 **Continue with ChatGPT** 独立授权，无需填写 API Key。实际可用模型与额度以账户授权结果为准；不读取 Codex 桌面应用的登录凭据，也不保证共用同一额度池。普通 OpenAI API Key 接口独立计费。

Firefox、Thunderbird、Safari 和网页／油猴脚本保留各自的构建入口，会员本机助手的支持范围以上表为准。

## 构建与安装

构建环境与本仓库 CI 一致：**Node.js 24**、**pnpm 9.14.4**。

```sh
git clone https://github.com/JayoWu/chrome-translator.git
cd chrome-translator
pnpm install --frozen-lockfile
pnpm build:chrome
pnpm build:edge
```

`build:edge` 复用 Chrome 产物，需要先执行 `build:chrome`。日常开发可运行 `pnpm start`；其他构建命令见 [package.json](package.json)。

1. Chrome 打开 `chrome://extensions`，Edge 打开 `edge://extensions`。
2. 开启「开发者模式」，选择「加载已解压的扩展程序」。
3. Chrome 选择 `build/chrome`，Edge 选择 `build/edge`。使用本仓库构建包时，解压后选择含 `manifest.json` 的目录。

本分支通过本仓库发布和源码构建提供更新。已解压扩展更新后，需要在扩展管理页手动重新加载；网页和油猴版产物需另行部署。

## 启用 ChatGPT 会员翻译

在扩展管理页复制 **32 位扩展 ID**。下面的命令在项目根目录，或构建产物的 `chrome`／`edge` 文件夹中执行，将 `YOUR_EXTENSION_ID` 替换为实际 ID。

macOS：

```sh
# Chrome
bash native/chatgpt/install-macos.sh YOUR_EXTENSION_ID chrome
# Edge
bash native/chatgpt/install-macos.sh YOUR_EXTENSION_ID edge
```

Windows Chrome（PowerShell）：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\chatgpt\install.ps1 -ExtensionId YOUR_EXTENSION_ID
```

安装后重新打开浏览器并重新加载扩展，进入「设置 → 翻译服务」，添加或启用 **ChatGPT**，点击 **Continue with ChatGPT** 登录，再从 **Model** 列表选择模型、保存并测试。

macOS 安装器会固定当前 Node 的绝对路径，兼容 Homebrew 和 nvm；Node 路径改变后需重新安装助手。Windows 使用当前用户 DPAPI 保护凭据，macOS 使用钥匙串密钥加密保存。安装权限、更新、卸载及使用限制见 [会员翻译与本机助手说明](docs/CHATGPT-PLAN.md)，构建包内也附带 `CHATGPT-PLAN.md`。

## 使用 OpenAI API Key

进入 **设置 → 翻译服务**，选择 OpenAI，填写接口地址、API Key 和模型，保存并测试。如果 Chrome 仅允许扩展访问特定网站，需要同时允许目标网页和接口域名。

使用内置「聚合翻译（JSON）」模板，启用聚合请求和流式传输，选择实时渲染并关闭智能上下文。这样首屏长段落会独立返回译文，短句仍合并请求。阅读技术文章时，可在该服务的「更多」中开启「自动保留技术术语」。自定义提示词、请求体、钩子或显式上下文会沿用原有请求格式。

## 默认接口与网站规则

进入 **设置 → 网页翻译 → 全局规则 → 编辑 → 翻译服务**，选择你配置的 OpenAI 或 ChatGPT 服务并保存，新网站就会使用该服务。

- 翻译服务页面的「保存」保存接口参数；网页弹窗的「保存」保存当前网站规则。
- 规则优先级为 **个人规则 → 订阅规则 → 全局规则**。已有网站若单独指定了其他接口，可将其改为继承全局。
- 划词、输入框和字幕翻译有各自的接口设置，可按场景调整。
- 同一系统用户下，多个浏览器或配置文件不能同时占用会员助手；切换前需关闭另一实例。

## 目录结构

| 目录 | 内容 |
| --- | --- |
| [src/](src/) | 扩展源码，包括 [PDF 阅读器](src/pdf/)、[翻译接口](src/apis/)、[界面](src/views/) 和[构建脚本](src/scripts/) |
| [public/](public/) | 扩展清单、图标和多语言资源 |
| [native/chatgpt/](native/chatgpt/) | ChatGPT 本机助手和安装脚本 |
| [three_party/pdfjs/](three_party/pdfjs/) | 本地 PDF.js 运行文件和许可证 |
| [testdata/](testdata/) | 字幕测试样本 |
| [docs/](docs/) | 安装说明、接口示例、性能测试与维护文档 |
| `build/chrome/` | 本地构建生成的 Chrome 插件，重新编译后在扩展管理页刷新即可 |

## 文档与反馈

- [ChatGPT 会员翻译与 Windows／macOS 本机助手](docs/CHATGPT-PLAN.md)
- [翻译性能分析](docs/performance/CHATGPT-PERFORMANCE.md) · [会员翻译实测](docs/performance/CHROME-BENCHMARK.md) · [OpenAI API Key 实测](docs/performance/OPENAI-API-BENCHMARK.md)
- [设置存储与同步](docs/storage-consistency.md)
- [自定义 API 示例](docs/custom-api.md)
- [版本管理](docs/versioning.md)
- [版本记录](CHANGELOG.md)
- [提交问题或建议](https://github.com/JayoWu/chrome-translator/issues)

## 许可

[GNU GPL v3](LICENSE)。
