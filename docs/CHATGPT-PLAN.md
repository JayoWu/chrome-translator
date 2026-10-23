# ChatGPT 会员翻译：Windows / Google Chrome

此版本添加独立的 `ChatGPT` 翻译接口，使用官方 Sign in with ChatGPT 开源客户端授权和 Responses API。符合条件的 Plus / Pro 账户可以使用会员额度，实际可用模型与额度以授权账户为准。不是普通 OpenAI API Key 接口，也不读取 Codex 的登录文件。

## 安装

1. 解压 `kiss-translator-chrome-chatgpt-optimized.zip` 到固定目录。
2. 在 Chrome 地址栏输入 `chrome://extensions`，开启「开发者模式」，点击「加载已解压的扩展程序」，选择包内的 `chrome` 文件夹。
3. 从扩展卡片复制 32 位扩展 ID。
4. 本机需要 Node.js 22 或更新版本。在解压目录打开 PowerShell，运行：

   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\native\chatgpt\install.ps1 -ExtensionId 你的32位扩展ID
   ```

   安装仅写入当前用户的 Chrome Native Messaging 注册项，无需管理员。助手文件位于 `%LOCALAPPDATA%\KissTranslatorChatGPT\host`。这里的执行策略参数仅作用于这次安装进程。

   如果已安装过早期版本，请先完全关闭 Chrome，再使用原扩展 ID 重跑此命令，以更新本机助手。随后重新打开 Chrome，在 `chrome://extensions` 点击扩展的“重新加载”。

5. 打开插件设置 → 翻译接口 → 添加 `ChatGPT`（或启用现有 ChatGPT 项）。点击 **Continue with ChatGPT**，在 OpenAI 网页完成登录和会员额度授权。
6. 回到设置页，点击 **Model** 输入框，获取并选择账户提供的模型，保存后点击接口测试。再在插件中选择这个翻译接口。

普通 OpenAI 接口仍使用单独计费的 API Key。请勿向第三方接口粘贴 ChatGPT 登录令牌。添加会员服务不会自动改变原来的默认翻译服务。

## 数据流与安全检查

```text
当前翻译批次、翻译指令和显式术语表
  → Chrome 扩展后台
  → 仅此扩展 ID 可调用的本机助手（Native Messaging）
  → https://api.openai.com/v1/responses

登录/刷新 → https://auth.openai.com
模型列表 → https://api.openai.com/v1/models
```

- 授权使用 PKCE S256、随机 state/nonce；回调仅监听 `127.0.0.1` 临时端口，完成后关闭。
- ID token 使用官方发现文档/JWKS验证 RS256 签名、issuer、audience、有效期和 nonce；返回账号须与当前账号一致。
- 授权码交换与刷新只使用固定 OpenAI 地址。带凭据的请求禁止重定向。
- 会员 access/refresh/ID token 仅保存在本机助手内，用 Windows 当前用户 DPAPI 加密落盘；安装时限制目录 ACL。不会返回给网页脚本、插件设置或模型输出。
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
5. 本机同一 Windows 账户下运行的恶意软件可能访问/解密该用户凭据；DPAPI不能抵御已经控制当前用户会话的程序。

## 限制与验证边界

- 本机助手目前只支持 Windows + Google Chrome，需要 Node.js 22+。
- 一次维护一个 ChatGPT 账户；切换前先退出。退出删除本机凭据，远端应用授权可在 ChatGPT 设置里撤销。
- `gpt-5.6-luna` 是默认模型。插件以 80ms 聚合窗口、最多 20 段/10000 字符组成一批，最多并行 4 批；本机助手最多接收 6 个并发请求。令牌刷新仍保持单次执行，避免 refresh token 轮换冲突。
- 页面批量翻译会在每个 JSON 翻译项完整后逐段显示；单个短文本通常仍要等该项接近生成完成。速度仍受 OpenAI 首 token 延迟、会员账户限流、网络和单批输出长度影响。
- 同一 Windows 用户的多个 Chrome 配置文件不能同时占用此助手。退出另一浏览器实例后重试。
- 自动化测试覆盖请求白名单、签名/claims 拒绝、SSE 终态、消息来源和翻译兼容性；真实账户授权、可用模型与会员额度需要用户登录后验证。
- 若修改了扩展目录导致扩展 ID 变化，请重新运行安装脚本。更新助手前先关闭 Chrome，避免旧助手进程继续运行。

## 卸载

先在插件设置中退出本机登录，再运行 `native\chatgpt\uninstall.ps1`，最后在 Chrome 删除扩展。卸载脚本仅删除本机通信注册项，保留助手目录；可在关闭 Chrome 后手动删除 `%LOCALAPPDATA%\KissTranslatorChatGPT`。

## 开发与复现

```powershell
npx --yes pnpm@9.14.4 install --frozen-lockfile
node --test native/chatgpt/protocol.test.mjs
$env:CI='true'
npx react-app-rewired test --watch=false --runInBand --runTestsByPath src/apis/trans.chatgpt.test.js src/libs/chatgptBackground.test.js
$env:GENERATE_SOURCEMAP='false'
npx --yes pnpm@9.14.4 build:chrome
```

官方依据（2026-10-09）：

- [注册与登录](https://developers.openai.com/siwc/token-sharing-open-source/sign-in)
- [模型与推理](https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference)
- [预览限制](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)
