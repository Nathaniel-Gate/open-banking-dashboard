#!/usr/bin/env bash
#
# install.sh — set up mac-voice-os on this machine (run it on the Mac mini).
#
# It is intentionally non-destructive: it never edits ~/.claude/settings.json
# for you. It checks deps, makes scripts executable, scaffolds your config, and
# prints the exact hook JSON (with the correct absolute path) to paste in.
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CFG_DIR="$HOME/.mac-voice-os"

say_ok()   { printf '  \033[32m✓\033[0m %s\n' "$1"; }
say_warn() { printf '  \033[33m!\033[0m %s\n' "$1"; }

echo "mac-voice-os installer"
echo "----------------------"

# 1. Dependencies
if command -v jq >/dev/null 2>&1; then
  say_ok "jq found ($(jq --version))"
else
  say_warn "jq NOT found — required. Install with: brew install jq"
fi

if command -v say >/dev/null 2>&1; then
  say_ok "macOS 'say' found (default TTS engine)"
else
  say_warn "'say' not found (are you on macOS?). Set VOICE_TTS=kokoro or spd-say."
fi

# 2. Make scripts executable
chmod +x "$ROOT/hooks/router.sh" "$ROOT/bin/speak.sh" "$ROOT/bin/summarize.sh" "$ROOT/test/run-tests.sh" 2>/dev/null || true
say_ok "scripts marked executable"

# 3. Scaffold user config
mkdir -p "$CFG_DIR"
if [ -f "$CFG_DIR/config.sh" ]; then
  say_ok "config exists: $CFG_DIR/config.sh (left untouched)"
else
  cp "$ROOT/config.example.sh" "$CFG_DIR/config.sh"
  say_ok "config created: $CFG_DIR/config.sh"
fi

# 4. Print the hook block with the real path filled in
echo
echo "Add this to ~/.claude/settings.json (merge into any existing \"hooks\"):"
echo "---------------------------------------------------------------------"
sed "s#ABSOLUTE_PATH/mac-voice-os#$ROOT#g" "$ROOT/claude-settings.example.json"
echo "---------------------------------------------------------------------"
echo
echo "Then run  ./test/run-tests.sh  to verify, and try a real hook:"
echo "  echo '{\"hook_event_name\":\"Notification\",\"message\":\"Testing one two three\"}' | ./hooks/router.sh"
