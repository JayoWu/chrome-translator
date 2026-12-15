import test from "node:test";
import assert from "node:assert/strict";
import {
  access,
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";

const extensionId = "a".repeat(32);
const origin = `chrome-extension://${extensionId}/`;
const edgeExtensionId = "b".repeat(32);
const edgeOrigin = `chrome-extension://${edgeExtensionId}/`;
const manifestName = "com.kiss_translator.chatgpt.json";
const unixOnly = { skip: process.platform === "win32" };

async function withFixture(callback) {
  const root = await mkdtemp(join(tmpdir(), "kiss-chatgpt-macos-install-"));
  // Exercise both shell quoting and JSON path escaping without invoking a shell
  // from the test itself. No test uses the user's real home directory.
  const home = join(
    root,
    "home 'quoted' $(touch injected) `touch injected-too`"
  );
  const source = join(root, "source 'quoted'");
  await mkdir(home);
  await mkdir(source);
  for (const name of ["install-macos.sh", "uninstall-macos.sh"]) {
    await copyFile(new URL(name, import.meta.url), join(source, name));
  }
  await writeFile(
    join(source, "host.mjs"),
    'import { readFileSync } from "node:fs";\n' +
      'const { origin } = JSON.parse(readFileSync(new URL("allowed-origin.json", import.meta.url), "utf8"));\n' +
      "process.stdout.write(JSON.stringify({ args: process.argv.slice(2), executable: process.execPath, origin }));\n"
  );
  for (const name of ["protocol.mjs", "platform.mjs"]) {
    await writeFile(join(source, name), `// Fixture for ${name}\n`);
  }
  const environment = {
    ...process.env,
    HOME: home,
    PATH: [dirname(process.execPath), "/usr/bin", "/bin"].join(":"),
    NODE_OPTIONS: "",
  };
  const run = (name, args = [], env = {}) =>
    spawnSync("/bin/bash", [join(source, name), ...args], {
      cwd: root,
      env: { ...environment, ...env },
      encoding: "utf8",
      timeout: 10000,
    });
  const dataDirectory = join(
    home,
    "Library/Application Support/KissTranslatorChatGPT"
  );
  const hostDirectoryFor = (browser) => join(dataDirectory, "host", browser);
  const hostDirectory = hostDirectoryFor("chrome");
  const manifestPath = (browser = "chrome") =>
    join(
      home,
      "Library/Application Support",
      browser === "edge" ? "Microsoft Edge" : "Google/Chrome",
      "NativeMessagingHosts",
      manifestName
    );
  try {
    await callback({
      root,
      home,
      source,
      run,
      environment,
      dataDirectory,
      hostDirectory,
      hostDirectoryFor,
      manifestPath,
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function assertMissing(path) {
  await assert.rejects(access(path), { code: "ENOENT" });
}

async function assertMode(path, mode) {
  assert.equal((await stat(path)).mode & 0o777, mode, path);
}

test(
  "macOS installer restricts Chrome origin and launches without a shell Node PATH",
  unixOnly,
  async () => {
    await withFixture(
      async ({
        root,
        source,
        run,
        environment,
        dataDirectory,
        hostDirectory,
        manifestPath,
      }) => {
        const result = run("install-macos.sh", [extensionId]);
        assert.equal(result.status, 0, result.stderr);
        const launcher = join(hostDirectory, "host.sh");
        const manifest = JSON.parse(await readFile(manifestPath(), "utf8"));
        assert.deepEqual(manifest, {
          name: "com.kiss_translator.chatgpt",
          description: "Chrome Translator local ChatGPT plan integration",
          path: launcher,
          type: "stdio",
          allowed_origins: [origin],
        });
        assert.deepEqual(
          JSON.parse(
            await readFile(join(hostDirectory, "allowed-origin.json"), "utf8")
          ),
          { origin }
        );
        for (const name of ["host.mjs", "protocol.mjs", "platform.mjs"]) {
          assert.equal(
            await readFile(join(hostDirectory, name), "utf8"),
            await readFile(join(source, name), "utf8")
          );
          await assertMode(join(hostDirectory, name), 0o600);
        }
        for (const directory of [
          dataDirectory,
          dirname(hostDirectory),
          hostDirectory,
          dirname(manifestPath()),
        ]) {
          await assertMode(directory, 0o700);
        }
        await assertMode(manifestPath(), 0o600);
        await assertMode(join(hostDirectory, "allowed-origin.json"), 0o600);
        await assertMode(launcher, 0o700);
        const args = [origin, "spaced argument", "'quoted'", "$HOME", "`node`"];
        const launched = spawnSync(launcher, args, {
          cwd: root,
          env: { ...environment, PATH: join(root, "no-node-here") },
          encoding: "utf8",
          timeout: 10000,
        });
        assert.equal(launched.status, 0, launched.stderr);
        assert.deepEqual(JSON.parse(launched.stdout), {
          args,
          executable: process.execPath,
          origin,
        });
        await assertMissing(join(root, "injected"));
        await assertMissing(join(root, "injected-too"));
        await assertMissing(manifestPath("edge"));

        // Reinstallation must repair overly broad modes on existing files.
        await chmod(join(hostDirectory, "host.mjs"), 0o777);
        await chmod(manifestPath(), 0o777);
        const reinstalled = run("install-macos.sh", [extensionId]);
        assert.equal(reinstalled.status, 0, reinstalled.stderr);
        await assertMode(join(hostDirectory, "host.mjs"), 0o600);
        await assertMode(manifestPath(), 0o600);
      }
    );
  }
);

test(
  "macOS Chrome and Edge keep different extension origins isolated and retain shared credentials on uninstall",
  unixOnly,
  async () => {
    await withFixture(
      async ({
        root,
        run,
        environment,
        dataDirectory,
        hostDirectory,
        hostDirectoryFor,
        manifestPath,
      }) => {
        for (const [browser, id] of [
          ["chrome", extensionId],
          ["edge", edgeExtensionId],
        ]) {
          const result = run("install-macos.sh", [id, browser]);
          assert.equal(result.status, 0, result.stderr);
        }
        for (const [browser, expectedOrigin] of [
          ["chrome", origin],
          ["edge", edgeOrigin],
        ]) {
          const directory = hostDirectoryFor(browser);
          const manifest = JSON.parse(
            await readFile(manifestPath(browser), "utf8")
          );
          assert.equal(manifest.path, join(directory, "host.sh"));
          assert.deepEqual(manifest.allowed_origins, [expectedOrigin]);
          assert.deepEqual(
            JSON.parse(
              await readFile(join(directory, "allowed-origin.json"), "utf8")
            ),
            { origin: expectedOrigin }
          );
          const args = [
            expectedOrigin,
            `${browser} argument with spaces`,
            "'quoted'",
          ];
          const launched = spawnSync(manifest.path, args, {
            cwd: root,
            env: { ...environment, PATH: join(root, "no-node-here") },
            encoding: "utf8",
            timeout: 10000,
          });
          assert.equal(launched.status, 0, launched.stderr);
          assert.deepEqual(JSON.parse(launched.stdout), {
            args,
            executable: process.execPath,
            origin: expectedOrigin,
          });
        }
        const credentials = join(dataDirectory, "saved-credentials-fixture");
        await writeFile(credentials, "synthetic credentials");
        const result = run("uninstall-macos.sh", ["edge"]);
        assert.equal(result.status, 0, result.stderr);
        assert.match(result.stdout, /logout/i);
        await assertMissing(manifestPath("edge"));
        await access(manifestPath());
        await access(join(hostDirectory, "host.mjs"));
        assert.equal(
          await readFile(credentials, "utf8"),
          "synthetic credentials"
        );
        assert.equal(run("uninstall-macos.sh", ["edge"]).status, 0);
        assert.equal(run("uninstall-macos.sh").status, 0);
        await assertMissing(manifestPath());
        assert.equal(
          await readFile(credentials, "utf8"),
          "synthetic credentials"
        );
      }
    );
  }
);

test(
  "macOS installer rejects invalid arguments before creating browser registrations",
  unixOnly,
  async () => {
    await withFixture(async ({ home, run }) => {
      for (const args of [
        [],
        ["q".repeat(32)],
        ["A".repeat(32)],
        ["a".repeat(31)],
        [extensionId, "safari"],
        [extensionId, "chrome", "extra"],
      ]) {
        const result = run("install-macos.sh", args);
        assert.equal(
          result.status,
          2,
          JSON.stringify({ args, stderr: result.stderr })
        );
      }
      assert.equal(run("uninstall-macos.sh", ["safari"]).status, 2);
      assert.equal(run("uninstall-macos.sh", ["chrome", "extra"]).status, 2);
      await assertMissing(join(home, "Library"));
    });
  }
);

test(
  "macOS installer reports missing or old Node and incomplete helper packages without installing",
  unixOnly,
  async () => {
    await withFixture(async ({ root, home, source, run }) => {
      const missingNode = run("install-macos.sh", [extensionId], {
        PATH: join(root, "empty-path"),
      });
      assert.equal(missingNode.status, 1);
      assert.match(missingNode.stderr, /Node\.js 22 or newer/);
      const oldNodeShim = join(root, "old-node.cjs");
      await writeFile(
        oldNodeShim,
        'Object.defineProperty(process.versions, "node", { value: "20.0.0" });\n'
      );
      const oldNode = run("install-macos.sh", [extensionId], {
        NODE_OPTIONS: `--require=${oldNodeShim}`,
      });
      assert.equal(oldNode.status, 1, oldNode.stderr);
      assert.match(oldNode.stderr, /Node\.js 22 or newer/);
      const invalidHome = run("install-macos.sh", [extensionId], {
        HOME: "relative-home",
      });
      assert.equal(invalidHome.status, 1, invalidHome.stderr);
      assert.match(invalidHome.stderr, /HOME must be an absolute/);
      assert.equal(run("uninstall-macos.sh", [], { HOME: "" }).status, 1);
      await rm(join(source, "platform.mjs"));
      const missingHelper = run("install-macos.sh", [extensionId]);
      assert.equal(missingHelper.status, 1);
      assert.match(missingHelper.stderr, /platform\.mjs/);
      await assertMissing(join(home, "Library"));
    });
  }
);
