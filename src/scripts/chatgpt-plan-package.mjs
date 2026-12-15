import fs from "node:fs/promises";
import path from "node:path";

// Keep the installer self-contained without shipping tests or local credentials.
const CHATGPT_HELPER_FILES = [
  "host.mjs",
  "protocol.mjs",
  "platform.mjs",
  "install.ps1",
  "uninstall.ps1",
  "install-macos.sh",
  "uninstall-macos.sh",
];

export async function copyChatGPTPlanToExtension(
  target,
  targetDir,
  projectRoot = process.cwd()
) {
  if (!["chrome", "edge"].includes(target)) return false;

  const sourceDir = path.resolve(projectRoot, "native/chatgpt");
  const helperDir = path.resolve(targetDir, "native/chatgpt");
  await fs.mkdir(helperDir, { recursive: true });
  for (const file of CHATGPT_HELPER_FILES) {
    await fs.copyFile(path.join(sourceDir, file), path.join(helperDir, file));
  }
  await fs.copyFile(
    path.resolve(projectRoot, "docs/CHATGPT-PLAN.md"),
    path.resolve(targetDir, "CHATGPT-PLAN.md")
  );
  return true;
}
