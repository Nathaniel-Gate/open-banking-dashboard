#!/usr/bin/env bash
#
# router.sh — the "nervous system".
#
# Claude Code invokes this from its Stop / SubagentStop / Notification hooks,
# passing a JSON event on stdin. We turn that event into a spoken summary +
# chime. This is the piece the research called out: completion detection is
# ALREADY solved by these hooks, so we only route + voice them.
#
# Event handling:
#   Notification  -> Claude needs input/permission. Speaks the message.
#   Stop          -> Main agent finished. Speaks a summary of its last message.
#   SubagentStop  -> A long-running subagent finished. Uses the subagent voice.
#
# Contract: this MUST exit 0 quickly and never block Claude Code. Audio is
# backgrounded inside speak.sh; we just extract + hand off.
#
set -uo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$DIR/.." && pwd)"

[ -f "$ROOT/config.sh" ] && . "$ROOT/config.sh"
[ -f "${VOICE_CONFIG:-$HOME/.mac-voice-os/config.sh}" ] && . "${VOICE_CONFIG:-$HOME/.mac-voice-os/config.sh}"

: "${VOICE_MAIN:=}"
: "${VOICE_SUBAGENT:=}"
: "${VOICE_DETECT_ERRORS:=0}"   # heuristic success/error split is opt-in (see README)

SPEAK="$ROOT/bin/speak.sh"
SUMMARIZE="$ROOT/bin/summarize.sh"

# Pull the last assistant message text out of a Claude Code transcript (JSONL).
# Handles both content-as-array (text blocks) and content-as-string formats.
extract_last_assistant() {
  local path="$1"
  [ -n "$path" ] && [ -f "$path" ] || return 0
  jq -rs '
    ([ .[] | select(.type == "assistant") ] | last) // {}
    | (.message.content) as $c
    | if   ($c | type) == "string" then $c
      elif ($c | type) == "array"  then ($c | map(select(.type == "text") | .text) | join(" "))
      else "" end
  ' "$path" 2>/dev/null
}

maybe_error() {
  # Returns "error" if the text smells like a failure and detection is enabled,
  # otherwise "success". Intentionally conservative + opt-in; a robust signal
  # (PostToolUse non-zero exit) is a documented Phase-2 upgrade.
  [ "$VOICE_DETECT_ERRORS" = "1" ] || { echo "success"; return; }
  if printf '%s' "$1" | grep -qiE '\b(error|failed|failure|exception|traceback|cannot|could not|denied)\b'; then
    echo "error"
  else
    echo "success"
  fi
}

main() {
  local input event transcript message
  input="$(cat)"
  event="$(printf '%s' "$input"    | jq -r '.hook_event_name // "Stop"' 2>/dev/null)"
  transcript="$(printf '%s' "$input" | jq -r '.transcript_path // ""'    2>/dev/null)"
  message="$(printf '%s' "$input"  | jq -r '.message // ""'              2>/dev/null)"

  local category voice raw text
  case "$event" in
    Notification)
      category="input"
      voice="$VOICE_MAIN"
      text="$message"
      [ -z "$text" ] && text="Claude needs your input."
      ;;
    SubagentStop)
      voice="$VOICE_SUBAGENT"
      raw="$(extract_last_assistant "$transcript")"
      text="$(printf '%s' "$raw" | "$SUMMARIZE")"
      [ -z "$text" ] && text="Agent finished."
      category="$(maybe_error "$raw")"
      ;;
    Stop|*)
      voice="$VOICE_MAIN"
      raw="$(extract_last_assistant "$transcript")"
      text="$(printf '%s' "$raw" | "$SUMMARIZE")"
      [ -z "$text" ] && text="Task complete."
      category="$(maybe_error "$raw")"
      ;;
  esac

  if [ -n "$voice" ]; then
    "$SPEAK" --category "$category" --voice "$voice" -- "$text"
  else
    "$SPEAK" --category "$category" -- "$text"
  fi
}

main || true
exit 0
