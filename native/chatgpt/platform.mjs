import { spawn } from "node:child_process";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from "node:crypto";
import {
  chmod,
  mkdir,
  readFile,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import { join, posix, win32 } from "node:path";

const APP = "KissTranslatorChatGPT";
const SERVICE = "com.kiss-translator.chatgpt";
const ACCOUNT = "credentials-aes-256-gcm";
const HEADER = Buffer.from("KISSCHATGPT1\0");
const KEYCHAIN = "/usr/bin/security";

function supported(platform) {
  if (!["win32", "darwin"].includes(platform))
    throw new Error("ChatGPT 本机助手仅支持 macOS 和 Windows。");
}

export function getDataDir(
  platform = process.platform,
  env = process.env,
  home = homedir()
) {
  supported(platform);
  return platform === "darwin"
    ? posix.join(home, "Library", "Application Support", APP)
    : win32.join(env.LOCALAPPDATA || win32.join(home, "AppData", "Local"), APP);
}

function powershell(env) {
  return win32.join(
    env.SystemRoot || env.SYSTEMROOT || "C:\\Windows",
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe"
  );
}

// Never attach child-process output or input to an error: it can contain keys or tokens.
function run(file, args, { input, windowsHide = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      windowsHide,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
      if (stdout.length > 1000000) {
        child.kill();
        reject(new Error("Native helper output too large"));
      }
    });
    child.stderr.resume();
    child.on("error", () =>
      reject(new Error("Native helper command unavailable"))
    );
    child.stdin.on("error", () =>
      reject(new Error("Native helper input failed"))
    );
    child.on("close", (exitCode) => {
      if (exitCode === 0) resolve({ stdout });
      else {
        const error = new Error("Native helper command failed");
        error.exitCode = exitCode;
        reject(error);
      }
    });
    child.stdin.end(input);
  });
}

export function createCredentialStore(
  dataDir,
  { platform = process.platform, env = process.env, run: execute = run } = {}
) {
  supported(platform);
  const credentials = join(
    dataDir,
    platform === "darwin" ? "credentials.enc" : "credentials.dpapi"
  );
  let record;

  async function keychainKey(create) {
    const read = async () => {
      const { stdout } = await execute(KEYCHAIN, [
        "find-generic-password",
        "-a",
        ACCOUNT,
        "-s",
        SERVICE,
        "-w",
      ]);
      const encoded = stdout.trim();
      if (!/^[A-Za-z0-9+/]{43}=$/.test(encoded))
        throw new Error("Invalid credential encryption key");
      return Buffer.from(encoded, "base64");
    };
    try {
      return await read();
    } catch (error) {
      // security returns 44 for errSecItemNotFound. A locked/denied Keychain
      // must never be mistaken for a missing key and replaced.
      if (!create || error.exitCode !== 44) throw error;
    }
    const encoded = randomBytes(32).toString("base64");
    try {
      // Interactive commands arrive on stdin; the key never appears in argv.
      // No -U: another host may have created this item after our first read.
      await execute(KEYCHAIN, ["-i"], {
        input: `add-generic-password -a ${ACCOUNT} -s ${SERVICE} -w ${encoded}\n`,
      });
    } catch {
      // A concurrent creator can win. Read its key instead of overwriting it.
    }
    // security -i may exit successfully even when its command failed. Always
    // use the item read back from Keychain, never the candidate in memory.
    return read();
  }

  async function dpapi(value, decrypt) {
    const code = `Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $r=[Security.Cryptography.ProtectedData]::${decrypt ? "Unprotect" : "Protect"}($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($r))`;
    const { stdout } = await execute(
      powershell(env),
      ["-NoProfile", "-NonInteractive", "-Command", code],
      { windowsHide: true, input: value.toString("base64") }
    );
    return Buffer.from(stdout, "base64");
  }

  async function encrypt(value) {
    if (platform === "win32") return dpapi(value, false);
    const key = await keychainKey(true);
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(HEADER);
    const ciphertext = Buffer.concat([cipher.update(value), cipher.final()]);
    return Buffer.concat([HEADER, iv, cipher.getAuthTag(), ciphertext]);
  }

  async function decrypt(value) {
    if (platform === "win32") return dpapi(value, true);
    const offset = HEADER.length;
    if (
      value.length <= offset + 28 ||
      !value.subarray(0, offset).equals(HEADER)
    )
      throw new Error("Invalid encrypted credential file");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      await keychainKey(false),
      value.subarray(offset, offset + 12)
    );
    decipher.setAAD(HEADER);
    decipher.setAuthTag(value.subarray(offset + 12, offset + 28));
    return Buffer.concat([
      decipher.update(value.subarray(offset + 28)),
      decipher.final(),
    ]);
  }

  return {
    async load() {
      if (record) return record;
      let encrypted;
      try {
        encrypted = await readFile(credentials);
      } catch (error) {
        if (error.code === "ENOENT") return undefined;
        throw new Error("无法读取本机加密凭据，请检查本机助手安装状态。");
      }
      try {
        if (platform === "darwin") {
          await chmod(dataDir, 0o700);
          await chmod(credentials, 0o600);
        }
        const value = JSON.parse((await decrypt(encrypted)).toString("utf8"));
        if (!value || typeof value !== "object" || Array.isArray(value))
          throw new Error("Invalid credential record");
        record = value;
        return record;
      } catch {
        throw new Error(
          "无法读取本机加密凭据，请检查钥匙串权限或退出后重新登录。"
        );
      }
    },

    async save(next) {
      const temporary = `${credentials}.${randomUUID()}.tmp`;
      try {
        if (!next || typeof next !== "object" || Array.isArray(next))
          throw new Error("Invalid credential record");
        await mkdir(dataDir, { recursive: true, mode: 0o700 });
        if (platform === "darwin") await chmod(dataDir, 0o700);
        await writeFile(
          temporary,
          await encrypt(Buffer.from(JSON.stringify(next))),
          {
            flag: "wx",
            mode: 0o600,
          }
        );
        await rename(temporary, credentials);
        record = next;
      } catch {
        throw new Error("无法保存本机加密凭据，请检查钥匙串权限与磁盘空间。");
      } finally {
        await unlink(temporary).catch(() => {});
      }
    },

    async clear() {
      try {
        await unlink(credentials);
      } catch (error) {
        if (error.code !== "ENOENT")
          throw new Error("无法清除本机登录凭据，请检查文件权限。");
      }
      // Retain the random Keychain key. It contains no account credentials,
      // and deleting it could invalidate a concurrent save by another host.
      record = undefined;
    },
  };
}

export async function openAuthorizationUrl(
  url,
  { platform = process.platform, env = process.env, run: execute = run } = {}
) {
  supported(platform);
  try {
    const parsed = new URL(url);
    if (
      parsed.origin !== "https://auth.openai.com" ||
      parsed.username ||
      parsed.password
    )
      throw new Error("Invalid authorization URL");
    if (platform === "darwin") await execute("/usr/bin/open", [url]);
    else
      await execute(
        powershell(env),
        [
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          "Start-Process ([Console]::In.ReadToEnd())",
        ],
        { windowsHide: true, input: url }
      );
  } catch {
    throw new Error("无法打开登录浏览器，请检查本机助手安装状态。");
  }
}
