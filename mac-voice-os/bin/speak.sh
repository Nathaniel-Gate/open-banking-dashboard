#!/usr/bin/env bash
#
# speak.sh — the swappable TTS + chime layer.
#
# Usage:
#   speak.sh --category success|error|input [--voice NAME] -- "text to speak"
#
# It always logs (synchronously) and then plays audio in the background so the
# caller (a Claude Code hook) never blocks the terminal. Choosing the TTS
# engine is a one-line config change — this is the whole point of the layer:
# `say` today, Kokoro tomorrow, ElevenLabs never-unless-you-want-to.
#
# Env / config (see config.sh):
#   VOICE_TTS     auto | say | spd-say | kokoro | none   (default: auto)
#   VOICE_CHIME   1 to play a per-category chime first    (default: 1)
#   VOICE_LOG     log file path
#   KOKORO_CMD    command that reads text on stdin and speaks it (for VOICE_TTS=kokoro)
#
set -uo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$DIR/.." && pwd)"

# Load config: repo default first, then user override.
[ -f "$ROOT/config.sh" ] && . "$ROOT/config.sh"
[ -f "${VOICE_CONFIG:-$HOME/.mac-voice-os/config.sh}" ] && . "${VOICE_CONFIG:-$HOME/.mac-voice-os/config.sh}"

: "${VOICE_TTS:=auto}"
: "${VOICE_CHIME:=1}"
: "${VOICE_LOG:=$HOME/.mac-voice-os/voice.log}"
: "${KOKORO_CMD:=}"

category="success"
voice=""
while [ $# -gt 0 ]; do
  case "$1" in
    --category) category="${2:-success}"; shift 2 ;;
    --voice)    voice="${2:-}"; shift 2 ;;
    --)         shift; break ;;
    *)          break ;;
  esac
done
text="$*"

# Resolve engine when set to auto.
engine="$VOICE_TTS"
if [ "$engine" = "auto" ]; then
  if command -v say >/dev/null 2>&1; then engine="say"
  elif [ -n "$KOKORO_CMD" ]; then engine="kokoro"
  elif command -v spd-say >/dev/null 2>&1; then engine="spd-say"
  else engine="none"
  fi
fi

# Always log first (synchronous) so tests + debugging see it even if audio is
# backgrounded or the engine is a no-op.
mkdir -p "$(dirname "$VOICE_LOG")" 2>/dev/null || true
printf '%s\t%s\t%s\t%s\t%s\n' \
  "$(date '+%Y-%m-%dT%H:%M:%S' 2>/dev/null || echo now)" \
  "$category" "${voice:-default}" "$engine" "$text" >>"$VOICE_LOG" 2>/dev/null || true

[ -z "$text" ] && exit 0
# NB: we do NOT early-exit when engine=none — the phone push (ntfy) should still
# fire even with no local audio (e.g. push-only setups, or testing).

play_chime() {
  [ "$VOICE_CHIME" = "1" ] || return 0
  command -v afplay >/dev/null 2>&1 || return 0   # macOS only; silently skip elsewhere
  local snd
  case "$category" in
    error) snd="/System/Library/Sounds/Sosumi.aiff" ;;
    input) snd="/System/Library/Sounds/Ping.aiff" ;;
    *)     snd="/System/Library/Sounds/Glass.aiff" ;;
  esac
  [ -f "$snd" ] && afplay "$snd" >/dev/null 2>&1
}

do_speak() {
  case "$engine" in
    say)
      if [ -n "$voice" ]; then say -v "$voice" "$text"; else say "$text"; fi ;;
    spd-say)
      if [ -n "$voice" ]; then spd-say -t "$voice" "$text"; else spd-say "$text"; fi ;;
    kokoro)
      [ -n "$KOKORO_CMD" ] && printf '%s' "$text" | sh -c "$KOKORO_CMD" ;;
    *) : ;;
  esac
}

# Send a push to your phone via ntfy (a free push-notification service with an
# iOS/Android app). Only fires if you set NTFY_TOPIC. Different title, tag and
# priority per category so you can tell "done" from "error" from "needs you"
# from the lock screen.
send_ntfy() {
  [ -n "$NTFY_TOPIC" ] || return 0
  command -v curl >/dev/null 2>&1 || return 0
  local title tags prio
  case "$category" in
    error) title="⚠️ Claude — error";    tags="warning";        prio="high" ;;
    input) title="❓ Claude needs you";   tags="question";       prio="high" ;;
    *)     title="✅ Claude — done";      tags="white_check_mark"; prio="default" ;;
  esac
  curl -fsS --max-time 8 \
    -H "Title: $title" \
    -H "Tags: $tags" \
    -H "Priority: $prio" \
    -d "$text" \
    "${NTFY_SERVER:-https://ntfy.sh}/$NTFY_TOPIC" >/dev/null 2>&1
}

# Fire audio + phone push in the background; the hook returns immediately.
( send_ntfy; play_chime; do_speak ) >/dev/null 2>&1 &

exit 0
