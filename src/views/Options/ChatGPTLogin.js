import { useEffect, useState } from "react";
import { Alert, Button, Stack, Typography } from "@mui/material";
import { chatgptCommand } from "../../libs/chatgpt";

export default function ChatGPTLogin({ onAccountChange }) {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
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
        ChatGPT 会员翻译（Plus /
        Pro，受账户额度限制）。需要先安装本机助手，参见安装包内
        CHATGPT-PLAN.md。 登录后点击 Model
        输入框获取账户可用模型并选择一个。无需填写 API Key。请求直连
        OpenAI；只发送当前翻译批次、翻译指令和显式术语表，不发送历史上下文、页面标题、摘要或相邻段落。
        当前版本在完整响应成功后显示译文。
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
          disabled={busy || !status?.signedIn}
          onClick={() => run("logout")}
        >
          退出本机登录
        </Button>
      </Stack>
    </Stack>
  );
}
