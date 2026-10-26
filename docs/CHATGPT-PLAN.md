# ChatGPT 会员翻译：Windows / macOS

此版本添加独立的 `ChatGPT` 翻译接口，使用官方 Sign in with ChatGPT 开源客户端授权和 Responses API。符合条件的 Plus / Pro 账户可以使用会员额度，实际是否可用、模型与额度以授权账户为准。需要独立完成官方登录；不会读取或复用 Codex 桌面应用的登录文件或令牌，也不保证与 Codex 桌面应用共享同一额度池。普通 OpenAI API Key 接口仍单独计费。

支持 **macOS + Google Chrome / Microsoft Edge** 和 **Windows + Google Chrome**。Windows Edge、Firefox、Safari、Thunderbird、网页版和油猴脚本暂不支持此会员接口。

## 安装

1. 解压本项目构建的 `chrome.zip` 或 `edge.zip` 到固定目录。在 Chrome 地址栏输入 `chrome://extensions`，或在 Edge 输入 `edge://extensions`，开启「开发者模式」，点击「加载已解压的扩展程序」，选择解压后的 `chrome` 或 `edge` 文件夹（含 `manifest.json`）。源码构建可直接加载 `build/chrome` 或 `build/edge`。
2. 从扩展卡片复制 **32 位扩展 ID**。本机助手只允许这个 ID 调用，不能使用其他电脑或其他安装目录的 ID。
3. 安装 Node.js **22 或更新版本**，在终端运行 `node --version` 确认可用。macOS 可沿用 nvm 管理的 Node，或使用 Homebrew 安装 Node；无需同时安装两套。
4. 安装本机助手，按下方选择操作系统。命令的工作目录为含 `CHATGPT-PLAN.md` 的扩展文件夹；在源码仓库根目录运行同样的命令也可使用。

### macOS：Chrome / Edge

在终端先进入解压后的 `chrome` / `edge` 文件夹，或源码仓库根目录，再运行：

```sh
# Chrome
bash native/chatgpt/install-macos.sh 你的32位扩展ID chrome

# Microsoft Edge
bash native/chatgpt/install-macos.sh 你的32位扩展ID edge
```

浏览器参数可以省略，默认 `chrome`。安装无需 `sudo`，仅注册到当前 macOS 用户的对应浏览器。助手按浏览器分别安装到 `~/Library/Application Support/KissTranslatorChatGPT/host/chrome` 或 `host/edge`，目录仅允许当前用户访问；两者共享本机账户凭据。首次登录或调用时，macOS 可能请求访问登录钥匙串；请核对提示来自本机安装的 Node 和本助手，再允许访问。

安装器会记录当前 `node` 的绝对路径，所以从 Dock 启动浏览器时无需加载终端的 nvm 或 Homebrew 环境。若安装时找不到 Node，请先在同一终端激活 nvm 版本或配置 Homebrew 的 PATH。通过 nvm 切换版本、Homebrew 升级或移动 Node 后，如果原路径已不存在，请关闭对应浏览器，再重新运行安装命令。

Chrome 与 Edge 的扩展 ID 可能不同，需分别运行对应命令；同一浏览器注册只允许一个扩展 ID。安装成功后，重新打开浏览器，并在扩展管理页点击扩展的「重新加载」。

### Windows：Chrome

在含 `CHATGPT-PLAN.md` 的扩展文件夹或源码仓库根目录打开 PowerShell，运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\chatgpt\install.ps1 -ExtensionId 你的32位扩展ID
```

安装仅写入当前用户的 Chrome Native Messaging 注册项，无需管理员。助手文件位于 `%LOCALAPPDATA%\KissTranslatorChatGPT\host`。这里的执行策略参数仅作用于这次安装进程。Windows 安装脚本目前不注册 Edge。

如果已安装过早期版本，请先完全关闭 Chrome，再使用原扩展 ID 重跑此命令，以更新本机助手。随后重新打开 Chrome，在 `chrome://extensions` 点击扩展的「重新加载」。Node 路径改变后也需要重新安装助手。

### 登录与选模型

1. 打开插件设置 → 翻译接口 → 添加 `ChatGPT`（或启用现有 ChatGPT 项）。点击 **Continue with ChatGPT**，在 OpenAI 网页完成登录和会员额度授权。
2. 回到设置页，点击 **Model** 输入框，获取并选择账户提供的模型，保存后点击接口测试。再在插件中选择这个翻译接口，无需填写 API Key。

若提示找不到本机助手，请检查安装命令使用的浏览器参数、扩展 ID 和实际加载的扩展是否一致，并确认安装记录的 Node 路径仍可执行。移动扩展目录或重新安装扩展可能改变 ID，需要重跑安装脚本。请勿向第三方接口粘贴 ChatGPT 登录令牌。添加会员服务不会自动改变原来的默认翻译服务。

## 数据流与安全检查

```text
当前翻译批次、翻译指令和显式术语表
  → Chrome / Edge 扩展后台
  → 仅此扩展 ID 可调用的本机助手（Native Messaging）
  → https://api.openai.com/v1/responses

登录/刷新 → https://auth.openai.com
模型列表 → https://api.openai.com/v1/models
```

- 授权使用 PKCE S256、随机 state/nonce；回调仅监听 `127.0.0.1` 临时端口，完成后关闭。
- ID token 使用官方发现文档/JWKS验证 RS256 签名、issuer、audience、有效期和 nonce；返回账号须与当前账号一致。
- 授权码交换与刷新只使用固定 OpenAI 地址。带凭据的请求禁止重定向。
- 会员 access/refresh/ID token 仅保存在本机助手内。Windows 使用当前用户 DPAPI 加密落盘，安装时限制目录 ACL；macOS 使用 AES-256-GCM 加密落盘，密钥保存在当前用户的 macOS 登录钥匙串中，数据目录限制为当前用户访问。令牌不会返回给网页脚本、插件设置或模型输出。
- 会员请求忽略配置里的 Key、自定义 URL、请求头、请求体和请求 Hook。助手只接受文本消息和模型名，不接受目标地址或工具调用。
- ChatGPT 会员接口固定禁用历史上下文，也不发送页面标题、页面摘要或相邻段落。批量请求只合并当前待翻译文本。
- 本机凭据不进入插件配置导出、WebDAV、Gist 或 Worker 同步。日志不输出授权码或令牌。
- 网页内容脚本不能调用登录、退出、状态或模型管理指令；这些指令仅允许扩展设置页调用。翻译请求取消会通知助手终止排队/推理；已经被 OpenAI 处理的部分仍可能计入额度。
- 上游固定 `store:false`、`stream:true`；文本 delta 通过 Native Messaging 和扩展长连接逐步返回，每个完整翻译段可立即上屏。只有收到 `response.completed` 才将请求视为成功；中断、额度错误和 incomplete 会触发失败/回退，不能把残缺输出当作最终结果。

### 原项目现有行为

这次对请求、模型列表、设置存储、同步、日志和构建路径做了针对性源码检查，未发现这些路径偷偷将会员令牌发送给第三方的逻辑。这不是对整个项目及全部依赖的无漏洞保证。

1. 原有 OpenAI 兼容服务允许修改 URL 与模型列表 URL，普通 API Key 会发送到用户配置的地址；第三方服务会收到填写给它的 Key。请核对域名。
2. 原有配置同步会将包含普通 API Key 的设置作为加密数据上传到用户配置的 WebDAV/Gist/Worker。源码要求同步加密口令，使用 PBKDF2-SHA-256 和 AES-GCM；远端仍持有密文。新会员令牌不在其中。
3. 本地导出的普通设置可能包含普通 API Key。不要公开分享带密钥的备份。
4. 其他翻译接口可能发送启用的标题、描述和上下文；ChatGPT 会员接口只发送当前翻译批次、翻译指令和显式术语表。`store:false` 不等于文字不离开电脑，也不保证没有服务端安全日志。
5. 已控制当前 Windows 或 macOS 用户会话的恶意程序仍可能访问该用户凭据；本机加密不能抵御已被控制的用户会话。

## 限制与验证边界

- 本机助手支持 Windows + Google Chrome，以及 macOS + Google Chrome / Microsoft Edge，需要 Node.js 22+。Chromium 扩展构建附带助手安装文件；不会自动安装到系统，需按上述步骤注册。
- 一次维护一个 ChatGPT 账户；切换前先退出。登录／退出会取消等待及在途翻译，并等待旧请求结束后切换账户；切换完成后需重新开始页面翻译。退出删除本机凭据，远端应用授权可在 ChatGPT 设置里撤销。
- `gpt-5.6-luna` 是默认模型。插件以 80ms 聚合窗口、最多 20 段/10000 字符组成一批；后台对所有页面、iframe 和接口实例统一排队，最多并行 4 个翻译请求、6 个本机请求。长页面产生的多批请求按容量逐步发送，登录和模型管理可使用预留容量。令牌刷新仍保持单次执行，避免 refresh token 轮换冲突。
- 等待队列有容量与时间上限，排队期间可取消。已发出的请求取消后，须等本机助手确认结束才释放容量；助手长时间不回应时会断开连接并报错，避免把仍在执行的请求当作已结束。这个调度修复只需重新加载新版扩展，无需重装本机助手。
- 页面批量翻译会在每个 JSON 翻译项完整后逐段显示；单个短文本通常仍要等该项接近生成完成。速度仍受 OpenAI 首 token 延迟、会员账户限流、网络和单批输出长度影响。
- 同一系统用户的多个浏览器或配置文件不能同时占用此助手。退出另一浏览器实例后重试。
- 自动化测试覆盖请求白名单、签名/claims 拒绝、SSE 终态、消息来源和翻译兼容性；真实账户授权、可用模型与会员额度需要用户登录后验证。
- 若修改了扩展目录导致扩展 ID 变化，请重新运行对应浏览器的安装脚本。更新助手前先关闭 Chrome / Edge，避免旧助手进程继续运行。

## 卸载

先在插件设置中点击「退出本机登录」，删除本机加密凭据。远端应用授权可在 ChatGPT 设置里撤销。然后运行对应卸载命令，最后在浏览器删除扩展：

```sh
# macOS：按安装时的浏览器选择，省略参数默认 Chrome
bash native/chatgpt/uninstall-macos.sh chrome
bash native/chatgpt/uninstall-macos.sh edge
```

```powershell
# Windows Chrome
powershell -NoProfile -ExecutionPolicy Bypass -File .\native\chatgpt\uninstall.ps1
```

卸载脚本仅删除对应浏览器的本机通信注册项，保留助手和本机数据，避免影响另一浏览器的安装。macOS 的钥匙串密钥也会保留；如不再使用任何此助手实例，可在关闭浏览器后删除 `~/Library/Application Support/KissTranslatorChatGPT`，并在「钥匙串访问」中删除服务名为 `com.kiss-translator.chatgpt` 的密钥。Windows 可在关闭 Chrome 后删除 `%LOCALAPPDATA%\KissTranslatorChatGPT`。

## 开发与复现

```powershell
npx --yes pnpm@9.14.4 install --frozen-lockfile
node --test native/chatgpt/protocol.test.mjs
node --test native/chatgpt/host.test.mjs native/chatgpt/platform.test.mjs src/scripts/chatgpt-plan-package.test.mjs
$env:CI='true'
npx react-app-rewired test --watch=false --runInBand --runTestsByPath src/apis/trans.chatgpt.test.js src/libs/chatgptBackground.test.js
$env:GENERATE_SOURCEMAP='false'
npx --yes pnpm@9.14.4 build:chrome
```

macOS / Linux shell 构建命令：

```sh
pnpm install --frozen-lockfile
node --test native/chatgpt/*.test.mjs src/scripts/chatgpt-plan-package.test.mjs
GENERATE_SOURCEMAP=false pnpm build:chrome
pnpm build:edge
```

产物 `build/chrome` 与 `build/edge` 均包含根目录 `CHATGPT-PLAN.md` 和 `native/chatgpt` 安装文件，不包含助手测试文件。

官方依据（2026-10-09）：

- [注册与登录](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)
- [模型与推理](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)
- [预览限制](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)
