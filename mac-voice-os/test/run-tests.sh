#!/usr/bin/env bash
#
# run-tests.sh — verify routing + summarisation without needing a Mac or audio.
#
# We drive router.sh with synthetic Claude Code hook payloads (engine forced to
# `none`) and assert on the log line it produces. This exercises the real logic:
# event routing, transcript parsing, summarisation, and category selection.
#
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

LOG="$WORK/voice.log"
export VOICE_TTS="none"        # log only, no audio
export VOICE_CHIME="0"
export VOICE_LOG="$LOG"
export VOICE_CONFIG="/nonexistent"   # ignore any real user config
export VOICE_DETECT_ERRORS="1"       # exercise the error heuristic in tests

pass=0; fail=0
check() { # check "name" "expected-substring"
  local name="$1" needle="$2" last
  last="$(tail -n 1 "$LOG")"
  if printf '%s' "$last" | grep -qF -- "$needle"; then
    printf '  \033[32mPASS\033[0m %s\n' "$name"; pass=$((pass+1))
  else
    printf '  \033[31mFAIL\033[0m %s\n    wanted substring: %s\n    got: %s\n' "$name" "$needle" "$last"; fail=$((fail+1))
  fi
}
run() { : >"$LOG"; printf '%s' "$1" | "$ROOT/hooks/router.sh"; }

# --- Fixtures --------------------------------------------------------------
TRANSCRIPT="$WORK/transcript.jsonl"
cat >"$TRANSCRIPT" <<'JSONL'
{"type":"user","message":{"role":"user","content":"refactor the auth module"}}
{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"I refactored the auth module and all tests pass. The token refresh logic now lives in a single helper.\n\n```js\nconst x = 1;\n```\nLet me know if you want anything else."}]}}
JSONL

TRANSCRIPT_ERR="$WORK/transcript_err.jsonl"
cat >"$TRANSCRIPT_ERR" <<'JSONL'
{"type":"assistant","message":{"role":"assistant","content":[{"type":"text","text":"The build failed with an exception — the migration could not connect to the database."}]}}
JSONL

TRANSCRIPT_STR="$WORK/transcript_str.jsonl"
cat >"$TRANSCRIPT_STR" <<'JSONL'
{"type":"assistant","message":{"role":"assistant","content":"Deployed to staging successfully."}}
JSONL

echo "mac-voice-os tests"
echo "------------------"

# 1. Notification carries its message straight through, category=input.
run '{"hook_event_name":"Notification","message":"Claude needs permission to run Bash"}'
check "notification speaks message"      "Claude needs permission to run Bash"
check "notification category=input"      $'\tinput\t'

# 2. Stop summarises the last assistant message (first sentence, no code fence).
run "{\"hook_event_name\":\"Stop\",\"transcript_path\":\"$TRANSCRIPT\"}"
check "stop speaks first sentence"       "I refactored the auth module and all tests pass."
# Code fence content must NOT be spoken (explicit absence assertion):
if tail -n1 "$LOG" | grep -qF 'const x'; then printf '  \033[31mFAIL\033[0m code fence leaked into speech\n'; fail=$((fail+1)); else printf '  \033[32mPASS\033[0m code fence excluded from speech\n'; pass=$((pass+1)); fi
check "stop category=success"            $'\tsuccess\t'

# 3. Stop with failure-flavoured text -> category=error (heuristic on).
run "{\"hook_event_name\":\"Stop\",\"transcript_path\":\"$TRANSCRIPT_ERR\"}"
check "stop error category"              $'\terror\t'

# 4. content-as-string transcript format is handled.
run "{\"hook_event_name\":\"Stop\",\"transcript_path\":\"$TRANSCRIPT_STR\"}"
check "string-content parsed"            "Deployed to staging successfully."

# 5. SubagentStop uses the subagent voice.
VOICE_SUBAGENT="Daniel" run "{\"hook_event_name\":\"SubagentStop\",\"transcript_path\":\"$TRANSCRIPT\"}"
check "subagent uses subagent voice"     $'\tDaniel\t'

# 6. Missing transcript -> graceful fallback phrase, still exits cleanly.
run '{"hook_event_name":"Stop","transcript_path":"/no/such/file.jsonl"}'
check "missing transcript fallback"      "Task complete."

# 7. Empty stdin -> must not crash, falls back to Stop/Task complete.
run ''
check "empty input fallback"             "Task complete."

# 8. Phone push (ntfy): stub `curl` so we can capture what WOULD be sent.
CURLCAP="$WORK/curl.args"
mkdir -p "$WORK/stubbin"
cat >"$WORK/stubbin/curl" <<EOF
#!/usr/bin/env bash
printf '%s\n' "\$*" >>"$CURLCAP"
EOF
chmod +x "$WORK/stubbin/curl"

: >"$CURLCAP"
PATH="$WORK/stubbin:$PATH" NTFY_TOPIC="test-topic-123" NTFY_SERVER="https://ntfy.example" \
  run '{"hook_event_name":"Notification","message":"Deploy needs approval"}'
# push is backgrounded; wait briefly for the capture file to appear
for _ in 1 2 3 4 5 6 7 8 9 10; do [ -s "$CURLCAP" ] && break; sleep 0.1; done
if grep -q 'test-topic-123' "$CURLCAP" && grep -q 'Deploy needs approval' "$CURLCAP" && grep -q 'ntfy.example' "$CURLCAP"; then
  printf '  \033[32mPASS\033[0m ntfy push sent with topic + message\n'; pass=$((pass+1))
else
  printf '  \033[31mFAIL\033[0m ntfy push not sent correctly\n    got: %s\n' "$(cat "$CURLCAP")"; fail=$((fail+1))
fi

# 9. No NTFY_TOPIC set -> no push attempted (curl never called).
: >"$CURLCAP"
PATH="$WORK/stubbin:$PATH" NTFY_TOPIC="" run '{"hook_event_name":"Stop","transcript_path":"'"$TRANSCRIPT_STR"'"}'
sleep 0.3
if [ -s "$CURLCAP" ]; then
  printf '  \033[31mFAIL\033[0m push sent even though NTFY_TOPIC was empty\n'; fail=$((fail+1))
else
  printf '  \033[32mPASS\033[0m no push when NTFY_TOPIC unset\n'; pass=$((pass+1))
fi

echo "------------------"
printf 'passed: %d  failed: %d\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
