# mac-voice-os configuration (shell, sourced by the scripts).
#
# Copy to ~/.mac-voice-os/config.sh and edit. Every value is overridable by an
# environment variable of the same name, so you can experiment inline:
#   VOICE_TTS=none  hooks/router.sh < test/...
#
# --- Text-to-speech engine -------------------------------------------------
# auto  : say (macOS) -> kokoro (if KOKORO_CMD set) -> spd-say -> none
# say   : macOS built-in `say` (zero setup, decent quality) — START HERE
# kokoro: local Kokoro via KOKORO_CMD (upgrade path, still free + private)
# none  : log only, no audio (useful for testing / Linux)
VOICE_TTS="${VOICE_TTS:-auto}"

# --- Per-agent voices ------------------------------------------------------
# For `say`, run `say -v '?'` to list installed voices (e.g. Samantha, Daniel,
# Karen, Serena). Leave blank for the system default. Giving the main agent and
# subagents different voices is how you tell "who is talking" without looking.
VOICE_MAIN="${VOICE_MAIN:-}"          # e.g. "Samantha"
VOICE_SUBAGENT="${VOICE_SUBAGENT:-}"  # e.g. "Daniel"

# --- Speech shaping --------------------------------------------------------
VOICE_MAX_CHARS="${VOICE_MAX_CHARS:-240}"   # cap on how much gets spoken
VOICE_CHIME="${VOICE_CHIME:-1}"             # 1 = play a per-category chime first

# --- Success/error classification ------------------------------------------
# 0 (default): Stop/SubagentStop are always "success" (Glass chime).
# 1: enable a conservative keyword heuristic that flags likely failures with the
#    error chime. See README "Roadmap" for the robust PostToolUse approach.
VOICE_DETECT_ERRORS="${VOICE_DETECT_ERRORS:-0}"

# --- Kokoro (only used when VOICE_TTS=kokoro) ------------------------------
# A command that READS TEXT ON STDIN and plays it. Example using kokoro-onnx or
# a small wrapper you install later:
#   KOKORO_CMD="python3 $HOME/.mac-voice-os/kokoro_say.py"
KOKORO_CMD="${KOKORO_CMD:-}"

# --- Phone push (ntfy) -----------------------------------------------------
# ntfy = a free push-notification service with an iOS/Android app.
# 1. Install the "ntfy" app on your phone.
# 2. Subscribe it to a PRIVATE, hard-to-guess topic (channel) name.
# 3. Put that same name here. Leave blank to disable phone push.
# Anyone who knows the topic name can send you notes, so make it random.
NTFY_TOPIC="${NTFY_TOPIC:-}"                       # e.g. "mac-voice-7f3q9x2"
NTFY_SERVER="${NTFY_SERVER:-https://ntfy.sh}"     # or your self-hosted server

# --- Logging ---------------------------------------------------------------
VOICE_LOG="${VOICE_LOG:-$HOME/.mac-voice-os/voice.log}"
