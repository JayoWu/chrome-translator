import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, win32 } from "node:path";
import {
  createCredentialStore,
  getDataDir,
  openAuthorizationUrl,
} from "./platform.mjs";

const sample = {
  access_token: "synthetic-access-token",
  refresh_token: "synthetic-refresh-token",
  email: "test@example.invalid",
};

async function temporary(callback) {
  const directory = await mkdtemp(join(tmpdir(), "kiss-platform-test-"));
  try {
    await callback(directory);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function missingKey() {
  const error = new Error("Synthetic Keychain item not found");
  error.exitCode = 44;
  return error;
}

function keychain() {
  let key;
  const calls = [];
  return {
    calls,
    async run(file, args, options = {}) {
      calls.push({ file, args, options });
      assert.equal(file, "/usr/bin/security");
      if (args[0] === "find-generic-password") {
        assert.deepEqual(args, [
          "find-generic-password",
          "-a",
          "credentials-aes-256-gcm",
          "-s",
          "com.kiss-translator.chatgpt",
          "-w",
        ]);
        if (!key) throw missingKey();
        return { stdout: `${key}\n` };
      }
      assert.deepEqual(args, ["-i"]);
      assert.ok(!options.input.includes("-U"));
      assert.equal(key, undefined);
      const match = options.input.match(/ -w ([A-Za-z0-9+/]{43}=)\n$/);
      assert.ok(match);
      key = match[1];
      assert.ok(!args.join(" ").includes(key));
      return { stdout: "security> security> " };
    },
  };
}

test("data directories follow macOS and Windows conventions", () => {
  assert.equal(
    getDataDir("darwin", {}, "/Users/example"),
    "/Users/example/Library/Application Support/KissTranslatorChatGPT"
  );
  assert.equal(
    getDataDir("win32", { LOCALAPPDATA: "C:\\Local" }, "C:\\Users\\example"),
    "C:\\Local\\KissTranslatorChatGPT"
  );
  assert.equal(
    getDataDir("win32", {}, "C:\\Users\\example"),
    "C:\\Users\\example\\AppData\\Local\\KissTranslatorChatGPT"
  );
  assert.throws(
    () => getDataDir("linux", {}, "/home/example"),
    /仅支持 macOS 和 Windows/
  );
});

test("macOS credentials round trip encrypted with private permissions and no secrets in argv", async () => {
  await temporary(async (directory) => {
    const fake = keychain();
    const options = { platform: "darwin", run: fake.run };
    const store = createCredentialStore(directory, options);
    assert.equal(await store.load(), undefined);
    assert.equal(fake.calls.length, 0);
    await store.save(sample);
    const file = join(directory, "credentials.enc");
    const encrypted = await readFile(file);
    assert.ok(!encrypted.includes(Buffer.from(sample.access_token)));
    assert.ok(!encrypted.includes(Buffer.from(sample.refresh_token)));
    assert.ok(!encrypted.includes(Buffer.from(sample.email)));
    if (process.platform !== "win32") {
      assert.equal((await stat(directory)).mode & 0o777, 0o700);
      assert.equal((await stat(file)).mode & 0o777, 0o600);
    }
    assert.deepEqual(
      await createCredentialStore(directory, options).load(),
      sample
    );
    const before = fake.calls.length;
    await store.clear();
    assert.equal(await store.load(), undefined);
    assert.equal(fake.calls.length, before);
    await store.clear();
    assert.deepEqual(await readdir(directory), []);
    assert.ok(
      fake.calls.every(
        ({ args }) => !JSON.stringify(args).includes("synthetic-")
      )
    );
  });
});

test("macOS authenticated encryption rejects modified or truncated files without leaking diagnostics", async () => {
  await temporary(async (directory) => {
    const fake = keychain();
    const options = { platform: "darwin", run: fake.run };
    await createCredentialStore(directory, options).save(sample);
    const file = join(directory, "credentials.enc");
    const encrypted = await readFile(file);
    encrypted[encrypted.length - 1] ^= 1;
    await writeFile(file, encrypted);
    await assert.rejects(createCredentialStore(directory, options).load(), {
      message: "无法读取本机加密凭据，请检查钥匙串权限或退出后重新登录。",
    });
    await writeFile(file, "corrupted synthetic-access-token");
    const before = fake.calls.length;
    await assert.rejects(
      createCredentialStore(directory, options).load(),
      /无法读取本机加密凭据/
    );
    assert.equal(fake.calls.length, before);
    assert.equal(fake.calls.filter(({ args }) => args[0] === "-i").length, 1);
  });
});

test("macOS does not replace keys when Keychain access is denied or the stored key is invalid", async () => {
  for (const failure of ["denied", "invalid"]) {
    await temporary(async (directory) => {
      const calls = [];
      const store = createCredentialStore(directory, {
        platform: "darwin",
        async run(file, args) {
          calls.push(args);
          if (failure === "invalid")
            return { stdout: "synthetic-secret-bad-key" };
          const error = new Error("synthetic-secret-denied-diagnostic");
          error.exitCode = 51;
          throw error;
        },
      });
      await assert.rejects(store.save(sample), {
        message: "无法保存本机加密凭据，请检查钥匙串权限与磁盘空间。",
      });
      assert.equal(calls.length, 1);
      assert.deepEqual(await readdir(directory), []);
    });
  }
});

test("macOS first-key creation races use the winning key without overwriting it", async () => {
  await temporary(async (directory) => {
    const winningKey = Buffer.alloc(32, 7).toString("base64");
    let created = false;
    const options = {
      platform: "darwin",
      async run(file, args, { input } = {}) {
        if (args[0] === "-i") {
          assert.ok(!input.includes("-U"));
          assert.ok(!input.includes(winningKey));
          created = true;
          // Another process wins after the initial lookup. The duplicate
          // create may either fail or return a successful REPL exit.
          throw new Error("Synthetic duplicate item");
        }
        if (!created) throw missingKey();
        return { stdout: `${winningKey}\n` };
      },
    };
    await createCredentialStore(directory, options).save(sample);
    assert.deepEqual(
      await createCredentialStore(directory, options).load(),
      sample
    );
  });
});

test("macOS verifies interactive creation even when security -i exits successfully", async () => {
  await temporary(async (directory) => {
    let lookups = 0;
    const store = createCredentialStore(directory, {
      platform: "darwin",
      async run(file, args) {
        if (args[0] === "-i") return { stdout: "security> " };
        lookups++;
        throw missingKey();
      },
    });
    await assert.rejects(store.save(sample), /无法保存本机加密凭据/);
    assert.equal(lookups, 2);
    assert.deepEqual(await readdir(directory), []);
  });
});

test("Windows retains DPAPI file compatibility and passes plaintext only through stdin", async () => {
  await temporary(async (directory) => {
    const calls = [];
    const options = {
      platform: "win32",
      env: { SystemRoot: "C:\\Windows" },
      async run(file, args, { input, windowsHide }) {
        calls.push({ args, input });
        assert.equal(
          file,
          win32.join(
            "C:\\Windows",
            "System32",
            "WindowsPowerShell",
            "v1.0",
            "powershell.exe"
          )
        );
        assert.equal(windowsHide, true);
        const decoded = Buffer.from(input, "base64").toString();
        return {
          stdout: args[3].includes("::Unprotect")
            ? decoded.slice("synthetic-dpapi:".length)
            : Buffer.from(`synthetic-dpapi:${input}`).toString("base64"),
        };
      },
    };
    await createCredentialStore(directory, options).save(sample);
    assert.ok(
      (await readFile(join(directory, "credentials.dpapi"))).length > 0
    );
    assert.deepEqual(
      await createCredentialStore(directory, options).load(),
      sample
    );
    assert.ok(
      calls.every(
        ({ args }) => !JSON.stringify(args).includes(sample.access_token)
      )
    );
    assert.ok(
      calls[0].input.includes(
        Buffer.from(JSON.stringify(sample)).toString("base64")
      )
    );
  });
});

test("authorization opens through fixed macOS and Windows executables without a shell", async () => {
  const url =
    "https://auth.openai.com/api/accounts/authorize?state=quotes'%22&other=$(example)";
  const calls = [];
  const run = async (...args) => {
    calls.push(args);
    return { stdout: "" };
  };
  await openAuthorizationUrl(url, { platform: "darwin", run });
  assert.deepEqual(calls[0], ["/usr/bin/open", [url]]);
  await openAuthorizationUrl(url, {
    platform: "win32",
    env: { SystemRoot: "C:\\Windows" },
    run,
  });
  const [file, args, options] = calls[1];
  assert.equal(
    file,
    "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe"
  );
  assert.equal(options.input, url);
  assert.equal(options.windowsHide, true);
  assert.ok(!args.join(" ").includes(url));
  await assert.rejects(
    openAuthorizationUrl("file:///tmp/example", { platform: "darwin", run }),
    /无法打开登录浏览器/
  );
  await assert.rejects(
    openAuthorizationUrl(url, {
      platform: "darwin",
      run: async () => {
        throw new Error("synthetic-secret-diagnostic");
      },
    }),
    { message: "无法打开登录浏览器，请检查本机助手安装状态。" }
  );
});
