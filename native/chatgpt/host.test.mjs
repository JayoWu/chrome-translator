import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  copyFile,
  writeFile,
  readFile,
  mkdir,
  rm,
  stat,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";

test(
  "Windows native framing, DPAPI credential isolation, origin rejection and logout",
  { skip: process.platform !== "win32", timeout: 30000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), "kiss-chatgpt-test-"));
    const origin = `chrome-extension://${"a".repeat(32)}/`;
    const directory = join(root, "KissTranslatorChatGPT");
    let child;
    try {
      for (const name of ["host.mjs", "protocol.mjs", "platform.mjs"])
        await copyFile(new URL(name, import.meta.url), join(root, name));
      await writeFile(
        join(root, "allowed-origin.json"),
        JSON.stringify({ origin })
      );
      await mkdir(directory);
      const fake = JSON.stringify({
        access_token: "synthetic-secret-never-return",
        email: "test@example.invalid",
        expiresAt: Date.now() + 60000,
      });
      const script =
        "Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); [Console]::Out.Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)))";
      const ps = spawn(
        join(
          process.env.SystemRoot,
          "System32/WindowsPowerShell/v1.0/powershell.exe"
        ),
        ["-NoProfile", "-NonInteractive", "-Command", script],
        { windowsHide: true }
      );
      let encrypted = "";
      ps.stdout.on("data", (part) => {
        encrypted += part;
      });
      ps.stdin.end(Buffer.from(fake).toString("base64"));
      assert.equal((await once(ps, "exit"))[0], 0);
      await writeFile(
        join(directory, "credentials.dpapi"),
        Buffer.from(encrypted, "base64")
      );
      const rejected = spawn(
        process.execPath,
        [join(root, "host.mjs"), "chrome-extension://wrong/"],
        { env: { ...process.env, LOCALAPPDATA: root }, windowsHide: true }
      );
      assert.equal((await once(rejected, "exit"))[0], 1);
      child = spawn(process.execPath, [join(root, "host.mjs"), origin], {
        env: { ...process.env, LOCALAPPDATA: root },
        windowsHide: true,
      });
      let incoming = Buffer.alloc(0);
      const callbacks = new Map();
      child.stdout.on("data", (chunk) => {
        incoming = Buffer.concat([incoming, chunk]);
        while (
          incoming.length >= 4 &&
          incoming.length >= incoming.readUInt32LE() + 4
        ) {
          const length = incoming.readUInt32LE();
          const result = JSON.parse(incoming.subarray(4, length + 4));
          incoming = incoming.subarray(length + 4);
          callbacks.get(result.id)?.(result);
        }
      });
      const request = (id, command) =>
        new Promise((resolve) => {
          callbacks.set(id, resolve);
          const bytes = Buffer.from(
            JSON.stringify({ id, command, deadline: Date.now() + 10000 })
          );
          const header = Buffer.alloc(4);
          header.writeUInt32LE(bytes.length);
          // Exercise fragmented framing too.
          child.stdin.write(header.subarray(0, 2));
          child.stdin.write(Buffer.concat([header.subarray(2), bytes]));
        });
      const status = await request(1, "status");
      assert.deepEqual(status, {
        id: 1,
        ok: true,
        data: { signedIn: true, email: "test@example.invalid" },
      });
      assert.ok(!JSON.stringify(status).includes("synthetic-secret"));
      assert.equal((await request(2, "logout")).data.signedIn, false);
      await assert.rejects(readFile(join(directory, "credentials.dpapi")), {
        code: "ENOENT",
      });
      const exited = once(child, "exit");
      child.stdin.end();
      await exited;
      child = undefined;
      await assert.rejects(readFile(join(directory, "host.lock")), {
        code: "ENOENT",
      });
    } finally {
      if (child) {
        const exited = once(child, "exit");
        child.kill();
        await exited;
      }
      if (!root.startsWith(join(tmpdir(), "kiss-chatgpt-test-")))
        throw new Error("Unexpected test directory");
      await rm(root, { recursive: true, force: true });
    }
  }
);

test(
  "macOS native host validates origins, handles framed requests and releases its lock",
  { skip: process.platform !== "darwin", timeout: 15000 },
  async () => {
    const root = await mkdtemp(join(tmpdir(), "kiss-chatgpt-test-"));
    const origin = `chrome-extension://${"a".repeat(32)}/`;
    const dataDir = join(
      root,
      "Library/Application Support/KissTranslatorChatGPT"
    );
    const children = new Set();
    const launch = (caller = origin) => {
      const child = spawn(process.execPath, [join(root, "host.mjs"), caller], {
        env: { ...process.env, HOME: root, LOCALAPPDATA: "", SystemRoot: "" },
        stdio: ["pipe", "pipe", "pipe"],
      });
      children.add(child);
      child.once("exit", () => children.delete(child));
      // Production diagnostics must not interfere with the native protocol.
      child.stderr.resume();
      return child;
    };
    try {
      for (const name of ["host.mjs", "protocol.mjs", "platform.mjs"])
        await copyFile(new URL(name, import.meta.url), join(root, name));
      await writeFile(
        join(root, "allowed-origin.json"),
        JSON.stringify({ origin })
      );
      const rejected = launch(`chrome-extension://${"b".repeat(32)}/`);
      assert.equal((await once(rejected, "exit"))[0], 1);
      await assert.rejects(readFile(join(dataDir, "host.lock")), {
        code: "ENOENT",
      });

      const child = launch();
      let incoming = Buffer.alloc(0);
      const callbacks = new Map();
      child.stdout.on("data", (chunk) => {
        incoming = Buffer.concat([incoming, chunk]);
        while (
          incoming.length >= 4 &&
          incoming.length >= incoming.readUInt32LE() + 4
        ) {
          const length = incoming.readUInt32LE();
          const result = JSON.parse(incoming.subarray(4, length + 4));
          incoming = incoming.subarray(length + 4);
          callbacks.get(result.id)?.(result);
          callbacks.delete(result.id);
        }
      });
      const request = (id, command, body) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(
            () => reject(new Error("Native host did not reply")),
            3000
          );
          callbacks.set(id, (value) => {
            clearTimeout(timer);
            resolve(value);
          });
          const bytes = Buffer.from(
            JSON.stringify({ id, command, body, deadline: Date.now() + 10000 })
          );
          const header = Buffer.alloc(4);
          header.writeUInt32LE(bytes.length);
          child.stdin.write(header.subarray(0, 2));
          child.stdin.write(Buffer.concat([header.subarray(2), bytes]));
        });
      assert.deepEqual(await request(1, "status"), {
        id: 1,
        ok: true,
        data: { signedIn: false, email: "" },
      });
      assert.equal((await stat(dataDir)).mode & 0o777, 0o700);
      assert.equal(
        (await stat(join(dataDir, "host.lock"))).mode & 0o777,
        0o600
      );
      const duplicate = launch();
      assert.equal((await once(duplicate, "exit"))[0], 1);
      assert.deepEqual(
        await request(2, "translate", {
          model: "test-model",
          messages: [{ role: "user", content: "hello" }],
        }),
        { id: 2, ok: false, error: "请先 Continue with ChatGPT 登录。" }
      );
      assert.deepEqual(await request(3, "logout"), {
        id: 3,
        ok: true,
        data: { signedIn: false },
      });
      const exited = once(child, "exit");
      child.stdin.end();
      assert.equal((await exited)[0], 0);
      await assert.rejects(readFile(join(dataDir, "host.lock")), {
        code: "ENOENT",
      });
    } finally {
      await Promise.all(
        [...children].map(async (child) => {
          const exited = once(child, "exit");
          child.kill();
          await exited;
        })
      );
      await rm(root, { recursive: true, force: true });
    }
  }
);
