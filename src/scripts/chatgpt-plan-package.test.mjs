import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { copyChatGPTPlanToExtension } from "./chatgpt-plan-package.mjs";

const expectedFiles = [
  "host.mjs",
  "protocol.mjs",
  "platform.mjs",
  "install.ps1",
  "uninstall.ps1",
  "install-macos.sh",
  "uninstall-macos.sh",
];

for (const target of ["chrome", "edge"]) {
  test(`${target} packages the runnable helper and installation guide`, async (t) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), "chatgpt-package-"));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const sourceDir = path.join(root, "native/chatgpt");
    const outputDir = path.join(root, "build", target);
    await fs.mkdir(sourceDir, { recursive: true });
    await fs.mkdir(path.join(root, "docs"));
    for (const file of expectedFiles) {
      await fs.writeFile(path.join(sourceDir, file), `contents: ${file}`);
    }
    for (const file of [
      "host.test.mjs",
      "platform.test.mjs",
      "credentials.enc",
    ]) {
      await fs.writeFile(path.join(sourceDir, file), "do not distribute");
    }
    await fs.writeFile(
      path.join(root, "docs/CHATGPT-PLAN.md"),
      "installation guide"
    );

    assert.equal(
      await copyChatGPTPlanToExtension(target, outputDir, root),
      true
    );
    assert.deepEqual(
      (await fs.readdir(path.join(outputDir, "native/chatgpt"))).sort(),
      [...expectedFiles].sort()
    );
    for (const file of expectedFiles) {
      assert.equal(
        await fs.readFile(path.join(outputDir, "native/chatgpt", file), "utf8"),
        `contents: ${file}`
      );
    }
    assert.equal(
      await fs.readFile(path.join(outputDir, "CHATGPT-PLAN.md"), "utf8"),
      "installation guide"
    );
  });
}

test("other build targets do not receive the ChatGPT helper", async () => {
  for (const target of [
    "firefox",
    "thunderbird",
    "safari",
    "web",
    "userscript",
  ]) {
    // Invalid paths also verify unsupported targets do not read or write files.
    assert.equal(await copyChatGPTPlanToExtension(target, "", ""), false);
  }
});
