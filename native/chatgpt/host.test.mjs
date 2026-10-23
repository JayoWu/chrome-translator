import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  copyFile,
  writeFile,
  readFile,
  mkdir,
  rm,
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
      for (const name of ["host.mjs", "protocol.mjs"])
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
