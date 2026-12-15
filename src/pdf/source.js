const MAX_BYTES = 100 * 1024 * 1024;

export function pdfUrl(value, allowFile = false) {
  let url;
  try {
    url = new URL(value);
  } catch {
    /* invalid URL */
  }
  if (
    !url ||
    url.username ||
    url.password ||
    !(/^https?:$/.test(url.protocol) || (allowFile && url.protocol === "file:"))
  ) {
    throw new Error("请输入有效的 HTTP 或 HTTPS 链接，或选择本地 PDF。");
  }
  return url;
}

export function isPdfTab(tab) {
  if (!Number.isInteger(tab?.id) || tab.id < 0) return false;
  try {
    const url = pdfUrl(tab.url, true);
    return (
      /\.pdf$/i.test(url.pathname) ||
      (/(^|\.)arxiv\.org$/i.test(url.hostname) &&
        /^\/pdf\//i.test(url.pathname)) ||
      /\.pdf(?:$|\s[-–|])/i.test(tab.title || "") ||
      /\.pdf(?:$|[?&])/i.test(url.search)
    );
  } catch {
    return false;
  }
}

// Verify the file before parsing and cap chunked responses even without a size header.
export async function readPdf(source, signal) {
  const local = source instanceof File;
  const response = local
    ? null
    : await fetch(source, {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal,
      });
  if (response && !response.ok)
    throw new Error(
      "下载失败（HTTP " + response.status + "），请下载后选择本地文件。"
    );
  const tooLarge = () => new Error("文件超过 100 MB，请拆分后再打开。");
  if (
    (local ? source.size : Number(response.headers.get("Content-Length"))) >
    MAX_BYTES
  ) {
    await response?.body?.cancel();
    throw tooLarge();
  }
  const reader = (local ? source.stream() : response.body).getReader();
  let size = 0;
  const chunks = [];
  try {
    while (true) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) throw tooLarge();
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const data = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.length;
  }
  if (!new TextDecoder().decode(data.subarray(0, 1024)).includes("%PDF-")) {
    throw new Error("没有读取到 PDF。请提供文件直链，或下载后从本地打开。");
  }
  return data;
}
