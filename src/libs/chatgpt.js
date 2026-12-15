import { browser } from "./browser";

export const CHATGPT_URL = "kiss-chatgpt://translate";
export const CHATGPT_ACTION = "chatgpt-plan";

export async function chatgptCommand(command, body, signal, priority) {
  if (!browser?.runtime)
    throw new Error("ChatGPT plan requires the Chrome extension.");
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  const requestId = Array.from(
    crypto.getRandomValues(new Uint8Array(16)),
    (b) => b.toString(16).padStart(2, "0")
  ).join("");
  const request = browser.runtime.sendMessage({
    action: CHATGPT_ACTION,
    args: { command, body, requestId, ...(priority && { priority }) },
  });
  let abort;
  const canceled = new Promise((_, reject) => {
    abort = () => {
      browser.runtime
        .sendMessage({
          action: CHATGPT_ACTION,
          args: { command: "cancel", requestId },
        })
        .catch(() => {});
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
  });
  let result;
  try {
    result = await Promise.race([request, canceled]);
  } finally {
    signal?.removeEventListener("abort", abort);
  }
  if (!result?.ok)
    throw new Error(result?.error || "ChatGPT local helper unavailable.");
  return result.data;
}
