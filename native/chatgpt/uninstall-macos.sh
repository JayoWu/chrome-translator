#!/bin/bash
set -euo pipefail

if [[ $# -gt 1 ]]; then
  echo "Usage: bash uninstall-macos.sh [chrome|edge]" >&2
  exit 2
fi
browser="${1:-chrome}"
case "$browser" in
  chrome) browser_directory="Google/Chrome"; browser_name="Chrome" ;;
  edge) browser_directory="Microsoft Edge"; browser_name="Edge" ;;
  *) echo "Usage: bash uninstall-macos.sh [chrome|edge]" >&2; exit 2 ;;
esac
if [[ "${HOME:-}" != /* || "$HOME" == / ]]; then
  echo "HOME must be an absolute user home directory." >&2
  exit 1
fi

manifest_path="$HOME/Library/Application Support/$browser_directory/NativeMessagingHosts/com.kiss_translator.chatgpt.json"
rm -f -- "$manifest_path"
echo "$browser_name registration removed. Helper files and credentials remain."
echo "To remove saved credentials, use logout in Chrome Translator before uninstalling."
