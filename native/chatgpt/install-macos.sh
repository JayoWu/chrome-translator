#!/bin/bash
set -euo pipefail

usage() {
  echo "Usage: bash install-macos.sh <ExtensionId> [chrome|edge]" >&2
}

if [[ $# -lt 1 || $# -gt 2 ]]; then
  usage
  exit 2
fi

extension_id="$1"
browser="${2:-chrome}"
if [[ ! "$extension_id" =~ ^[a-p]{32}$ ]]; then
  echo "ExtensionId must contain exactly 32 lowercase letters from a to p." >&2
  exit 2
fi
case "$browser" in
  chrome|edge) ;;
  *) usage; exit 2 ;;
esac

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22 or newer is required. Make node available in this terminal, then run this script again." >&2
  exit 1
fi
# Browser GUI processes do not inherit nvm or Homebrew's shell setup. Resolve the
# running executable now, then put its absolute path in the launcher.
node_path="$(command node -p 'process.execPath')"
if [[ "$node_path" != /* || ! -x "$node_path" ]]; then
  echo "Cannot resolve an executable absolute path for Node.js." >&2
  exit 1
fi
script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
umask 077

"$node_path" --input-type=module - "$script_dir" "${HOME:-}" "$extension_id" "$browser" <<'NODE'
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, join } from "node:path";

try {
  if (Number(process.versions.node.split(".")[0]) < 22) {
    throw new Error("Node.js 22 or newer is required.");
  }
  const [sourceDirectory, home, extensionId, browser] = process.argv.slice(2);
  if (!isAbsolute(home) || home === "/") {
    throw new Error("HOME must be an absolute user home directory.");
  }
  const files = ["host.mjs", "protocol.mjs", "platform.mjs"];
  for (const file of files) {
    if (!statSync(join(sourceDirectory, file)).isFile()) {
      throw new Error(`Missing helper file: ${file}`);
    }
  }

  const dataDirectory = join(home, "Library/Application Support/KissTranslatorChatGPT");
  const hostRootDirectory = join(dataDirectory, "host");
  // Each browser has its own allowed origin and launcher, so installing Edge
  // with a different extension ID cannot change Chrome's authorization.
  const hostDirectory = join(hostRootDirectory, browser);
  const browserDirectory = browser === "edge" ? "Microsoft Edge" : "Google/Chrome";
  const manifestDirectory = join(home, "Library/Application Support", browserDirectory, "NativeMessagingHosts");
  for (const directory of [dataDirectory, hostRootDirectory, hostDirectory, manifestDirectory]) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    chmodSync(directory, 0o700);
  }
  for (const file of files) {
    const destination = join(hostDirectory, file);
    copyFileSync(join(sourceDirectory, file), destination);
    chmodSync(destination, 0o600);
  }

  const origin = `chrome-extension://${extensionId}/`;
  const writePrivateFile = (path, content, mode = 0o600) => {
    writeFileSync(path, content, { mode });
    chmodSync(path, mode);
  };
  writePrivateFile(join(hostDirectory, "allowed-origin.json"), JSON.stringify({ origin }, null, 2) + "\n");

  // Single-quote each argument for /bin/sh, including paths containing quotes,
  // spaces, dollar signs or backticks. Browser-provided arguments stay separate.
  const shellQuote = (value) => "'" + value.replaceAll("'", "'\\''") + "'";
  const launcher = join(hostDirectory, "host.sh");
  writePrivateFile(launcher, `#!/bin/sh\nexec ${shellQuote(process.execPath)} ${shellQuote(join(hostDirectory, "host.mjs"))} "$@"\n`, 0o700);

  const manifest = {
    name: "com.kiss_translator.chatgpt",
    description: "Chrome Translator local ChatGPT plan integration",
    path: launcher,
    type: "stdio",
    allowed_origins: [origin],
  };
  writePrivateFile(join(manifestDirectory, "com.kiss_translator.chatgpt.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(`Installed for this ${browser === "edge" ? "Edge" : "Chrome"} extension only. Open Chrome Translator settings and select ChatGPT.`);
  console.log(`Node.js: ${process.execPath}`);
  console.log("If you move or remove this Node.js installation, run this installer again.");
} catch (error) {
  console.error(`Installation failed: ${error.message}`);
  process.exitCode = 1;
}
NODE
