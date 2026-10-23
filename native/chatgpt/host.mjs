import { createServer } from "node:http";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import {
  readFile,
  writeFile,
  mkdir,
  rename,
  unlink,
  open,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { unlinkSync, closeSync } from "node:fs";
import {
  AUTH,
  API,
  SCOPES,
  responseBody,
  validateIdToken,
  readTranslation,
} from "./protocol.mjs";

const directory = dirname(fileURLToPath(import.meta.url));
const dataDir = join(process.env.LOCALAPPDATA, "KissTranslatorChatGPT");
const credentials = join(dataDir, "credentials.dpapi");
const exec = promisify(execFile);
const powershell = join(
  process.env.SystemRoot,
  "System32",
  "WindowsPowerShell",
  "v1.0",
  "powershell.exe"
);
let record;
let tokenRefresh;

async function protect(value, decrypt = false) {
  // Secret travels over stdin, never command-line arguments or stdout logs.
  const code = `Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $r=[Security.Cryptography.ProtectedData]::${decrypt ? "Unprotect" : "Protect"}($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($r))`;
  return new Promise((resolve, reject) => {
    const child = spawn(
      powershell,
      ["-NoProfile", "-NonInteractive", "-Command", code],
      { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] }
    );
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.stderr.resume();
    child.on("error", () =>
      reject(new Error("Windows credential protection unavailable"))
    );
    child.on("exit", (status) =>
      status === 0
        ? resolve(Buffer.from(output, "base64"))
        : reject(new Error("Windows credential protection failed"))
    );
    child.stdin.end(value.toString("base64"));
  });
}

async function load() {
  if (record) return record;
  try {
    record = JSON.parse(
      (await protect(await readFile(credentials), true)).toString()
    );
  } catch (error) {
    if (error.code !== "ENOENT")
      throw new Error("无法读取本机加密凭据，请退出后重新登录。");
  }
  return record;
}

async function save(next) {
  const temporary = `${credentials}.${randomUUID()}.tmp`;
  await writeFile(temporary, await protect(Buffer.from(JSON.stringify(next))), {
    mode: 0o600,
  });
  await rename(temporary, credentials);
  record = next;
}

async function official(url, init = {}) {
  const parsed = new URL(url);
  if (
    ![AUTH, "https://api.openai.com"].includes(parsed.origin) ||
    parsed.username ||
    parsed.password
  )
    throw new Error("Blocked non-OpenAI destination");
  let response;
  try {
    response = await fetch(url, {
      ...init,
      redirect: "error",
      signal: init.signal
        ? AbortSignal.any([init.signal, AbortSignal.timeout(180000)])
        : AbortSignal.timeout(180000),
    });
  } catch {
    throw new Error("无法连接 OpenAI，请检查本机网络。");
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(
      `OpenAI HTTP ${response.status}：请检查登录、模型权限或会员额度。`
    );
  }
  return response;
}

async function idClaims(token, clientId, nonce) {
  const metadata = await (
    await official(`${AUTH}/.well-known/openid-configuration`)
  ).json();
  if (metadata.issuer !== AUTH || new URL(metadata.jwks_uri).origin !== AUTH)
    throw new Error("Invalid OpenAI discovery metadata");
  const { keys } = await (await official(metadata.jwks_uri)).json();
  return validateIdToken(token, keys, clientId, nonce);
}

async function tokenGrant(fields) {
  return (
    await official(`${AUTH}/api/accounts/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ ...fields, resource: API }),
    })
  ).json();
}

function tokenRecord(tokens, previous) {
  const scope = tokens.scope ?? previous.scope;
  if (
    !scope?.split(" ").includes("chatgpt.tokens.use.direct") ||
    !scope.split(" ").includes("resource.invoke") ||
    !tokens.access_token ||
    tokens.token_type?.toLowerCase() !== "bearer" ||
    !Number.isFinite(tokens.expires_in) ||
    tokens.expires_in <= 0
  ) {
    throw new Error(
      "未获得 ChatGPT 会员模型授权，请重新登录并同意使用会员额度。"
    );
  }
  return {
    ...previous,
    ...tokens,
    scope,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  };
}

async function accessToken() {
  const saved = await load();
  if (!saved?.access_token)
    throw new Error("请先 Continue with ChatGPT 登录。");
  if (saved.expiresAt > Date.now() + 60000) return saved.access_token;
  if (!saved.refresh_token) throw new Error("登录已过期，请重新登录。");
  if (!tokenRefresh) {
    tokenRefresh = (async () => {
      const tokens = await tokenGrant({
        grant_type: "refresh_token",
        client_id: saved.client_id,
        refresh_token: saved.refresh_token,
      });
      if (tokens.id_token) {
        const claims = await idClaims(tokens.id_token, saved.client_id);
        if (claims.sub !== saved.subject)
          throw new Error("Account identity changed; sign in again");
      }
      const next = tokenRecord(tokens, saved);
      await save(next);
      return next.access_token;
    })();
  }
  try {
    return await tokenRefresh;
  } finally {
    tokenRefresh = undefined;
  }
}

async function login() {
  const previous = await load();
  const hostFile = join(dataDir, "host-id");
  let hostId;
  try {
    hostId = await readFile(hostFile, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    hostId = `urn:uuid:${randomUUID()}`;
    await writeFile(hostFile, hostId, { mode: 0o600 });
  }
  const state = randomBytes(32).toString("base64url");
  const nonce = randomBytes(32).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  let finish;
  const callback = new Promise((resolve) => {
    finish = resolve;
  });
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Security-Policy", "default-src 'none'");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (
      req.method !== "GET" ||
      url.pathname !== "/auth/callback" ||
      url.searchParams.get("state") !== state
    ) {
      res.writeHead(400);
      res.end("Invalid callback");
      return;
    }
    res.end(
      "Authorization received. Return to KISS Translator to check the result."
    );
    finish(url.searchParams);
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const redirect = `http://127.0.0.1:${server.address().port}/auth/callback`;
  const params = new URLSearchParams({
    client_id: previous?.client_id || "dynamic_agent_client",
    ext_agent_host_id: hostId,
    response_type: "code",
    redirect_uri: redirect,
    scope: SCOPES,
    resource: API,
    state,
    nonce,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  if (previous?.client_id) {
    if (previous.id_token) params.set("id_token_hint", previous.id_token);
  } else params.set("agent_name_hint", "KISS Translator");
  let timer;
  try {
    const url = `${AUTH}/api/accounts/authorize?${params}`;
    // Base64 is data in a fixed script, avoiding shell interpretation of URL characters.
    const encoded = Buffer.from(url).toString("base64");
    await exec(
      powershell,
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        `Start-Process ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}')))`,
      ],
      { windowsHide: true }
    );
    const result = await Promise.race([
      callback,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("登录超时，请重试。")),
          300000
        );
      }),
    ]);
    if (result.has("error") || !result.get("code"))
      throw new Error("登录取消或授权未完成。");
    const clientId = result.get("client_id") || previous?.client_id;
    if (
      !clientId ||
      clientId === "dynamic_agent_client" ||
      (previous?.client_id && clientId !== previous.client_id)
    )
      throw new Error("Invalid issued client ID");
    const tokens = await tokenGrant({
      grant_type: "authorization_code",
      client_id: clientId,
      code: result.get("code"),
      code_verifier: verifier,
      redirect_uri: redirect,
    });
    const claims = await idClaims(tokens.id_token, clientId, nonce);
    if (previous && claims.sub !== previous.subject)
      throw new Error("账号不一致，请先退出本机登录再切换账号。");
    await save(
      tokenRecord(tokens, {
        client_id: clientId,
        subject: claims.sub,
        email: claims.email,
        ext_agent_host_id: hostId,
      })
    );
    return status();
  } finally {
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
  }
}

async function status() {
  const saved = await load();
  return { signedIn: !!saved?.access_token, email: saved?.email || "" };
}

async function command({ command: name, body }, signal, onDelta) {
  if (name === "status") return status();
  if (name === "login") return login();
  if (name === "logout") {
    await unlink(credentials).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    record = undefined;
    return { signedIn: false };
  }
  if (!["models", "translate"].includes(name))
    throw new Error("Unsupported command");
  const payload = name === "translate" ? responseBody(body) : undefined;
  const token = await accessToken();
  signal.throwIfAborted();
  const headers = {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
  if (name === "models") {
    const data = await (await official(`${API}/models`, { headers })).json();
    if (!Array.isArray(data.models))
      throw new Error("Invalid ChatGPT model catalog");
    return data.models
      .filter(
        (model) => model.visibility === "list" && typeof model.slug === "string"
      )
      .map((model) => model.slug);
  }
  const response = await official(`${API}/responses`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    signal,
  });
  const result = await readTranslation(response.body, onDelta);
  // A streaming caller already received the text deltas. Keep the terminal
  // message small while still waiting for response.completed validation.
  return onDelta ? { streamed: true } : result;
}

// Chrome starts this executable only for its registered extension origin.
// Verify again so a modified manifest cannot silently allow another extension.
const settings = JSON.parse(
  (await readFile(join(directory, "allowed-origin.json"), "utf8")).replace(
    /^\uFEFF/,
    ""
  )
);
if (process.platform !== "win32" || !process.argv.includes(settings.origin))
  process.exit(1);
await mkdir(dataDir, { recursive: true });
// Lifetime lock prevents concurrent refresh-token rotation across Chrome profiles.
let lock;
const lockPath = join(dataDir, "host.lock");
try {
  lock = await open(lockPath, "wx");
} catch {
  // Reclaim only a lock whose recorded process is demonstrably gone.
  const pid = Number(await readFile(lockPath, "utf8").catch(() => ""));
  if (!Number.isInteger(pid) || pid <= 0) process.exit(1);
  try {
    process.kill(pid, 0);
    process.exit(1);
  } catch (error) {
    if (error.code !== "ESRCH") process.exit(1);
  }
  await unlink(lockPath);
  try {
    lock = await open(lockPath, "wx");
  } catch {
    process.exit(1);
  }
}
await lock.writeFile(String(process.pid));
process.on("exit", () => {
  try {
    closeSync(lock.fd);
  } catch {}
  try {
    unlinkSync(lockPath);
  } catch {}
});
const cleanup = () => process.exit(0);
process.stdin.on("end", cleanup);
process.on("SIGTERM", cleanup);
const controllers = new Map();
const MAX_ACTIVE_REQUESTS = 6;
let incoming = Buffer.alloc(0),
  activeRequests = 0;
function reply(message) {
  const bytes = Buffer.from(JSON.stringify(message));
  if (bytes.length > 900000)
    return reply({ id: message.id, ok: false, error: "Response too large" });
  const header = Buffer.alloc(4);
  header.writeUInt32LE(bytes.length);
  process.stdout.write(Buffer.concat([header, bytes]));
}
process.stdin.on("data", (chunk) => {
  incoming = Buffer.concat([incoming, chunk]);
  while (incoming.length >= 4) {
    const size = incoming.readUInt32LE();
    if (size > 1000000) {
      cleanup();
      return;
    }
    if (incoming.length < size + 4) return;
    let message;
    try {
      message = JSON.parse(incoming.subarray(4, size + 4));
    } catch {
      cleanup();
      return;
    }
    incoming = incoming.subarray(size + 4);
    if (message.command === "cancel") {
      controllers.get(message.id)?.abort();
      continue;
    }
    if (activeRequests >= MAX_ACTIVE_REQUESTS) {
      reply({ id: message.id, ok: false, error: "Too many pending requests" });
      continue;
    }
    const controller = new AbortController();
    controllers.set(message.id, controller);
    activeRequests++;
    void (async () => {
      try {
        controller.signal.throwIfAborted();
        if (!Number.isFinite(message.deadline) || Date.now() > message.deadline)
          throw new Error("登录或请求已超时，请重试。");
        const onDelta =
          message.stream === true
            ? (data) => reply({ id: message.id, type: "delta", data })
            : undefined;
        reply({
          id: message.id,
          ok: true,
          data: await command(message, controller.signal, onDelta),
        });
      } catch (error) {
        reply({ id: message.id, ok: false, error: safeError(error) });
      } finally {
        controllers.delete(message.id);
        activeRequests--;
      }
    })();
  }
});

function safeError(error) {
  // Only our fixed diagnostics may cross into the extension; never raw network/JSON errors.
  const message = error?.message || "";
  if (
    /^(OpenAI HTTP \d+：|OpenAI 未完成|OpenAI 响应|请先|登录|账号不一致|未获得|无法|Account identity changed|Invalid issued client ID|ID token .*failed|Windows credential protection|Only text translation|Translation request too large|Translation response too large)/.test(
      message
    )
  )
    return message;
  return "ChatGPT 本机助手请求失败，请检查登录与安装状态。";
}
