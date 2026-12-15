import { useEffect, useState } from "react";
import { Alert, Button, Stack, Typography } from "@mui/material";
import { CLIENT_CHROME } from "../../config";
import { chatgptCommand } from "../../libs/chatgpt";
import { client } from "../../libs/client";

export default function ChatGPTLogin({ onAccountChange }) {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const platform =
    navigator.userAgentData?.platform || navigator.platform || "";
  const isEdge = /\bEdg\//.test(navigator.userAgent);
  const installCommand =
    client !== CLIENT_CHROME
      ? ""
      : /Mac/i.test(platform)
        ? `bash native/chatgpt/install-macos.sh <扩展ID> ${isEdge ? "edge" : "chrome"}`
        : /Win/i.test(platform) && !isEdge
          ? "powershell -NoProfile -ExecutionPolicy Bypass -File .\\native\\chatgpt\\install.ps1 -ExtensionId <扩展ID>"
          : "";
  useEffect(() => {
    let active = true;
    chatgptCommand("status")
      .then((value) => {
        if (active) setStatus(value);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, []);
  const run = async (command) => {
    setBusy(true);
    setError("");
    try {
      setStatus(await chatgptCommand(command));
      onAccountChange?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Stack spacing={1}>
      <Alert severity="info">
        ChatGPT 会员翻译（Plus / Pro，受账户额度限制）。支持 macOS Chrome / Edge
        和 Windows Chrome。 需要先安装本机助手，参见安装包内 CHATGPT-PLAN.md。
        独立完成官方登录，无需填写 API Key，也不读取 Codex 的登录凭据。
        登录后点击 Model 输入框获取账户可用模型并选择一个。请求直连
        OpenAI；只发送当前翻译批次、翻译指令和显式术语表，不发送历史上下文、页面标题、摘要或相邻段落。
        {installCommand && (
          <Typography component="div" variant="body2" sx={{ mt: 1 }}>
            在解压后的扩展文件夹内运行，将「&lt;扩展ID&gt;」替换为扩展管理页显示的
            32 位 ID：
            <Typography
              component="code"
              variant="body2"
              sx={{ display: "block", overflowWrap: "anywhere" }}
            >
              {installCommand}
            </Typography>
          </Typography>
        )}
      </Alert>
      {error && <Alert severity="error">{error}</Alert>}
      <Typography variant="body2">
        {status?.signedIn ? `已登录：${status.email || "ChatGPT"}` : "尚未登录"}
      </Typography>
      <Stack direction="row" spacing={1}>
        <Button variant="outlined" disabled={busy} onClick={() => run("login")}>
          Continue with ChatGPT
        </Button>
        <Button
          disabled={busy || (!status?.signedIn && !error)}
          onClick={() => run("logout")}
        >
          退出本机登录
        </Button>
      </Stack>
    </Stack>
  );
}
