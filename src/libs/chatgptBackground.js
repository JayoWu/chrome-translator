import { browser } from "./browser";

let port;
let nextId = 0;
const pending = new Map();
const helperError =
  "ChatGPT 本机助手未安装或已断开。请按 docs/CHATGPT-PLAN.md 安装后重试。";

const ownerOf = (sender) =>
  `${sender.tab?.id}:${sender.frameId}:${sender.documentId}:${sender.url}`;

const settle = (id, result) => {
  const item = pending.get(id);
  if (!item) return;
  clearTimeout(item.timer);
  item.signal?.removeEventListener?.("abort", item.abort);
  pending.delete(id);
  item.resolve(result);
};

const ensurePort = () => {
  if (port) return true;
  try {
    port = browser.runtime.connectNative("com.kiss_translator.chatgpt");
    port.onMessage.addListener(({ id, type, ...result }) => {
      const item = pending.get(id);
      if (!item) return;
      if (type === "delta") {
        if (typeof result.data === "string" && result.data) {
          item.onDelta?.(result.data);
        }
        return;
      }
      settle(id, result);
    });
    port.onDisconnect.addListener(() => {
      port = undefined;
      for (const id of [...pending.keys()]) {
        settle(id, { ok: false, error: helperError });
      }
    });
    return true;
  } catch {
    port = undefined;
    return false;
  }
};

const startNativeRequest = ({
  command,
  body,
  requestId,
  owner,
  signal,
  onDelta,
  stream = false,
}) => {
  if (!ensurePort()) return Promise.resolve({ ok: false, error: helperError });
  if (pending.size >= 32) {
    return Promise.resolve({
      ok: false,
      error: "ChatGPT 请求过多，请稍后重试。",
    });
  }

  const id = ++nextId;
  return new Promise((resolve) => {
    const abort = () => {
      try {
        port?.postMessage({ command: "cancel", id });
      } catch {}
      settle(id, { ok: false, error: "Aborted" });
    };
    const timer = setTimeout(
      () => {
        try {
          port?.postMessage({ command: "cancel", id });
        } catch {}
        settle(id, { ok: false, error: "ChatGPT 请求超时，请重试。" });
      },
      command === "login" ? 310000 : 240000
    );
    pending.set(id, {
      resolve,
      timer,
      requestId,
      owner,
      command,
      signal,
      abort,
      onDelta,
    });
    signal?.addEventListener?.("abort", abort, { once: true });
    if (signal?.aborted) {
      abort();
      return;
    }
    try {
      port.postMessage({
        id,
        command,
        body,
        stream,
        deadline: Date.now() + (command === "login" ? 310000 : 240000),
      });
    } catch {
      settle(id, { ok: false, error: helperError });
    }
  });
};

export async function handleChatGPTCommand(args, sender) {
  if (sender?.id !== browser.runtime.id) throw new Error("Invalid sender");
  const { command, body, requestId } = args || {};
  const owner = ownerOf(sender);
  if (command === "cancel") {
    for (const [id, item] of pending) {
      if (
        item.requestId === requestId &&
        item.owner === owner &&
        item.command === "translate"
      ) {
        try {
          port?.postMessage({ command: "cancel", id });
        } catch {}
        settle(id, { ok: false, error: "Aborted" });
      }
    }
    return { ok: true };
  }
  if (!["login", "logout", "status", "models", "translate"].includes(command)) {
    throw new Error("Invalid ChatGPT command");
  }
  // Only the extension's settings page may change/read the account or list models.
  if (
    command !== "translate" &&
    sender.url?.split(/[?#]/)[0] !== browser.runtime.getURL("options.html")
  ) {
    throw new Error("Open ChatGPT settings to manage your account");
  }
  return startNativeRequest({ command, body, requestId, owner });
}

export async function streamChatGPTTranslation(
  body,
  sender,
  { signal, onDelta } = {}
) {
  if (sender?.id !== browser.runtime.id) throw new Error("Invalid sender");
  const result = await startNativeRequest({
    command: "translate",
    body,
    owner: ownerOf(sender),
    signal,
    onDelta,
    stream: true,
  });
  if (signal?.aborted || result?.error === "Aborted") {
    throw new DOMException("The operation was aborted.", "AbortError");
  }
  if (!result?.ok) throw new Error(result?.error || helperError);
  return result.data;
}
