import { browser } from "./browser";
import { insertByPriority } from "./translationPriority";

let port;
let nextId = 0;
const pending = new Map();
const queued = [];
const inFlight = new Map();
const accountChanges = new Set();
// All tabs, frames, language pairs and API instances share one native host.
// Keep two of its six slots available for account/model commands.
const MAX_TRANSLATIONS = 4;
const MAX_NATIVE_REQUESTS = 6;
const MAX_QUEUED_TRANSLATIONS = 128;
const MAX_QUEUED_MANAGEMENT = 16;
const QUEUE_TIMEOUT = 600000;
const CANCEL_TIMEOUT = 30000;
let dispatching = false;
const helperError =
  "ChatGPT 本机助手未安装或已断开。请按安装包内 CHATGPT-PLAN.md 安装后重试。";

const ownerOf = (sender) =>
  `${sender.tab?.id}:${sender.frameId}:${sender.documentId}:${sender.url}`;

const settle = (id, result) => {
  const item = pending.get(id);
  if (!item) return;
  clearTimeout(item.timer);
  item.signal?.removeEventListener?.("abort", item.abort);
  pending.delete(id);
  if (!inFlight.has(id)) accountChanges.delete(id);
  const index = queued.indexOf(id);
  if (index !== -1) queued.splice(index, 1);
  item.resolve(result);
};

const disconnectNative = (nativePort) => {
  if (port !== nativePort) return;
  port = undefined;
  for (const request of inFlight.values()) clearTimeout(request.cancelTimer);
  inFlight.clear();
  accountChanges.clear();
  queued.length = 0;
  for (const id of [...pending.keys()]) {
    settle(id, { ok: false, error: helperError });
  }
  try {
    nativePort.disconnect?.();
  } catch {}
};

const ensurePort = () => {
  if (port) return true;
  try {
    const nativePort = browser.runtime.connectNative(
      "com.kiss_translator.chatgpt"
    );
    port = nativePort;
    nativePort.onMessage.addListener(({ id, type, ...result }) => {
      if (port !== nativePort || !inFlight.has(id)) return;
      const item = pending.get(id);
      if (type === "delta") {
        if (typeof result.data === "string" && result.data) {
          item?.onDelta?.(result.data);
        }
        return;
      }
      clearTimeout(inFlight.get(id).cancelTimer);
      inFlight.delete(id);
      accountChanges.delete(id);
      settle(id, result);
      drainQueue();
    });
    nativePort.onDisconnect.addListener(() => disconnectNative(nativePort));
    return true;
  } catch {
    if (port) disconnectNative(port);
    port = undefined;
    return false;
  }
};

const cancelRequest = (id, result) => {
  const nativeRequest = inFlight.get(id);
  settle(id, result);
  if (nativeRequest && !nativeRequest.cancelTimer) {
    const nativePort = port;
    // Caller cancellation is immediate, but the host still owns its slot until
    // its terminal reply. If it stops replying, close the connection before
    // dropping any slots. This dispatcher does not replay the interrupted work.
    nativeRequest.cancelTimer = setTimeout(
      () => disconnectNative(nativePort),
      CANCEL_TIMEOUT
    );
    try {
      nativePort.postMessage({ command: "cancel", id });
    } catch {
      disconnectNative(nativePort);
    }
  }
  drainQueue();
};

function drainQueue() {
  if (dispatching) return;
  dispatching = true;
  try {
    while (port && inFlight.size < MAX_NATIVE_REQUESTS) {
      // Finish old requests (including credential refresh) before changing
      // accounts. No translation may cross a pending login/logout boundary.
      if (accountChanges.size && inFlight.size) break;
      const translations = [...inFlight.values()].filter(
        ({ command }) => command === "translate"
      ).length;
      const index = queued.findIndex((id) => {
        const item = pending.get(id);
        return (
          item &&
          (accountChanges.size
            ? accountChanges.has(id)
            : item.command !== "translate" || translations < MAX_TRANSLATIONS)
        );
      });
      if (index === -1) break;
      const [id] = queued.splice(index, 1);
      const item = pending.get(id);
      const nativePort = port;
      const timeout = item.command === "login" ? 310000 : 240000;
      clearTimeout(item.timer);
      item.timer = setTimeout(
        () =>
          cancelRequest(id, {
            ok: false,
            error: "ChatGPT 请求超时，请重试。",
          }),
        timeout
      );
      inFlight.set(id, { command: item.command, cancelTimer: null });
      try {
        nativePort.postMessage({
          id,
          command: item.command,
          body: item.body,
          stream: item.stream,
          deadline: Date.now() + timeout,
        });
      } catch {
        disconnectNative(nativePort);
      }
    }
  } finally {
    dispatching = false;
  }
}

const startNativeRequest = ({
  command,
  body,
  requestId,
  owner,
  signal,
  onDelta,
  priority,
  stream = false,
}) => {
  if (signal?.aborted || (command === "translate" && accountChanges.size))
    return Promise.resolve({ ok: false, error: "Aborted" });
  const isTranslation = command === "translate";
  const waiting = queued.filter(
    (id) => (pending.get(id)?.command === "translate") === isTranslation
  ).length;
  if (
    waiting >= (isTranslation ? MAX_QUEUED_TRANSLATIONS : MAX_QUEUED_MANAGEMENT)
  ) {
    return Promise.resolve({
      ok: false,
      error: "ChatGPT 排队请求过多，请稍后重试。",
    });
  }
  if (!ensurePort()) return Promise.resolve({ ok: false, error: helperError });

  const nativePort = port;
  const id = ++nextId;
  if (command === "login" || command === "logout") {
    accountChanges.add(id);
    const translations = [...pending.entries()].filter(
      ([, item]) => item.command === "translate"
    );
    // Drop waiting payloads before canceling sent work, so cancellation cannot
    // dispatch another page's old-account translation into the freed space.
    for (const [translationId] of translations) {
      if (!inFlight.has(translationId)) {
        settle(translationId, { ok: false, error: "Aborted" });
      }
    }
    for (const [translationId] of translations) {
      if (inFlight.has(translationId)) {
        cancelRequest(translationId, { ok: false, error: "Aborted" });
      }
    }
    if (port !== nativePort) {
      accountChanges.delete(id);
      return Promise.resolve({ ok: false, error: helperError });
    }
  }
  return new Promise((resolve) => {
    const abort = () => cancelRequest(id, { ok: false, error: "Aborted" });
    // Waiting for another page is separate from the actual native request's
    // timeout. Canceled/expired queued work must never reach the helper.
    const timer = setTimeout(
      () =>
        cancelRequest(id, {
          ok: false,
          error: "ChatGPT 排队等待超时，请稍后重试。",
        }),
      QUEUE_TIMEOUT
    );
    pending.set(id, {
      body,
      stream,
      resolve,
      timer,
      requestId,
      owner,
      command,
      signal,
      abort,
      onDelta,
      priority,
    });
    insertByPriority(queued, id, (key) => pending.get(key)?.priority);
    signal?.addEventListener?.("abort", abort, { once: true });
    if (signal?.aborted) {
      abort();
      return;
    }
    drainQueue();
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
        cancelRequest(id, { ok: false, error: "Aborted" });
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
  return startNativeRequest({
    command,
    body,
    requestId,
    owner,
    priority: args.priority,
  });
}

export async function streamChatGPTTranslation(
  body,
  sender,
  { signal, onDelta, priority } = {}
) {
  if (sender?.id !== browser.runtime.id) throw new Error("Invalid sender");
  const result = await startNativeRequest({
    command: "translate",
    body,
    owner: ownerOf(sender),
    signal,
    onDelta,
    priority,
    stream: true,
  });
  if (signal?.aborted || result?.error === "Aborted") {
    throw new DOMException("The operation was aborted.", "AbortError");
  }
  if (!result?.ok) throw new Error(result?.error || helperError);
  return result.data;
}
