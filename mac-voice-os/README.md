# mac-voice-os

A hands-free, low-cost AI operating environment built **around** Claude Code on
an always-on Mac mini — not a rewrite of it. The design goal: interacting with
your computer should feel like collaborating with a person, not operating
software. Speak → AI works → it tells you it's done → it speaks the result →
you reply. Minimal typing, minimal reading, minimal context-switching.

This repo is the **glue layer**. The hard parts (speech recognition, speech
synthesis, completion detection) are delegated to excellent existing
open-source projects. We only wire them together.

---

## Design principle: reuse, don't rebuild

The key insight from the research phase: most of the "hard" pieces are already
solved primitives. In particular, **completion detection is built into Claude
Code** via its hooks — you do not need to poll or build it.

| Your loop step        | Who solves it                                             | Status here |
|-----------------------|-----------------------------------------------------------|-------------|
| Speak (dictation)     | VoiceInk / superwhisper / macOS dictation (local Whisper) | you install |
| AI works              | Claude Code (+ subagents, long tasks)                     | you have it |
| **Completion detected** | Claude Code `Stop` / `SubagentStop` hooks               | **built in** |
| Needs-input detected  | Claude Code `Notification` hook                           | **built in** |
| Notify / speak result | **this repo** (`router.sh` → `speak.sh`)                  | ✅ Phase 1 |
| Reply / interrupt     | dictation (push-to-talk) → conversational MCP (Phase 3)   | roadmap     |

### Cost: $0

Everything in Phase 1 uses only Claude Code + the macOS built-in `say` command.
No paid dictation app, no paid TTS, no subscriptions. Upgrades (Kokoro, ntfy,
VoiceMode) are all free/open-source too. Paid options (ElevenLabs, Wispr Flow,
Keyboard Maestro) are deliberately *optional and one-line swappable* — see
"Roadmap & alternatives".

---

## What's in this repo (Phase 1 — Ambient mode)

```
mac-voice-os/
├── hooks/router.sh              # entry point Claude Code calls on each event
├── bin/speak.sh                 # swappable TTS + chime layer (say | kokoro | …)
├── bin/summarize.sh             # long message -> short speakable one-liner
├── config.example.sh            # your settings (voices, engine, limits)
├── claude-settings.example.json # the hook wiring to add to ~/.claude/settings.json
├── install.sh                   # dep check + config scaffold + prints hook JSON
└── test/run-tests.sh            # verifies routing/parsing without a Mac or audio
```

**Flow:** Claude Code finishes → fires the `Stop` hook → `router.sh` reads the
event JSON on stdin → extracts Claude's last message from the transcript →
`summarize.sh` shortens it → `speak.sh` plays a chime and speaks it. A
`Notification` event (Claude needs input/permission) is spoken with a different
chime so you can tell "done" from "waiting on you" without looking.

---

## Install (on the Mac mini)

```bash
cd mac-voice-os
./install.sh          # checks jq + say, scaffolds ~/.mac-voice-os/config.sh,
                      # and prints the exact hook JSON with your absolute path
```

Then merge the printed `hooks` block into `~/.claude/settings.json` (or a
project `.claude/settings.json`). Restart Claude Code. Done.

Requirements: `jq` (`brew install jq`) and macOS `say` (built in). That's it.

### Try it immediately

```bash
echo '{"hook_event_name":"Notification","message":"Testing one two three"}' | ./hooks/router.sh
```

You should hear a chime and the phrase. Run a real Claude Code task and it will
speak a summary when it finishes.

---

## Phone push (get notified anywhere)

Completions can ping your phone via **ntfy** (a free push service with an
iOS/Android app). No VPN, no server to run.

1. Install the **ntfy** app on your phone.
2. In the app, subscribe to a private, random topic (channel) name, e.g.
   `mac-voice-7f3q9x2`. Anyone who knows the name can message you, so keep it secret.
3. Put that same name in `~/.mac-voice-os/config.sh` as `NTFY_TOPIC`.

Now every finish/error/needs-you also lands on your phone, tagged ✅/⚠️/❓.
Leave `NTFY_TOPIC` blank to keep it desk-only. (This is notifications only —
replying by voice from the phone uses Tailscale + a terminal app; see Roadmap.)

## Configure

Edit `~/.mac-voice-os/config.sh` (created by the installer). Highlights:

- `VOICE_TTS` — `say` (default), `kokoro`, `spd-say`, or `none`.
- `VOICE_MAIN` / `VOICE_SUBAGENT` — give the main agent and subagents different
  voices (`say -v '?'` lists installed voices) so you can hear *who* is talking.
- `VOICE_MAX_CHARS` — how much gets spoken before it's truncated.
- `VOICE_CHIME` — per-category chime (success / error / needs-input).
- `VOICE_DETECT_ERRORS` — opt-in heuristic to speak failures with the error
  chime (off by default; see Roadmap for the robust approach).

Every setting is also an env var, so you can experiment without editing files.

---

## Test

```bash
./test/run-tests.sh
```

Drives the router with synthetic hook payloads (audio disabled) and asserts the
routing, transcript parsing, summarisation, and category selection are correct.
Runs anywhere — no Mac or speakers needed.

---

## Roadmap & alternatives (later phases, all optional)

Phase 1 is intentionally the smallest useful thing. Planned increments, each
self-contained and independently useful:

- **Phase 2 — Remote / away-from-desk.** Add [ntfy](https://ntfy.sh) push to
  `speak.sh` so completions reach your phone, plus Tailscale + tmux for full
  remote control. Free. (Anthropic also shipped official Remote Control in 2026.)
- **Phase 2 — Better voices (free).** Swap `say` for local
  [Kokoro](https://github.com/hexgrad/kokoro) (Apache-2, per-agent voicepacks)
  via `KOKORO_CMD`. Or [Chatterbox](https://github.com/resemble-ai/chatterbox)
  (MIT) for cloned voices.
- **Phase 2 — Robust success/error.** Add a `PostToolUse` hook that records
  non-zero tool exits to a flag file the `Stop` hook reads — a real signal
  instead of the keyword heuristic.
- **Phase 3 — Two-way conversation.** Add [VoiceMode](https://voicemode.dev)
  (MIT MCP server, local whisper.cpp + Kokoro) for turn-based back-and-forth.
- **Phase 4 — True barge-in.** [Pipecat](https://github.com/pipecat-ai/pipecat)
  + [smart-turn-v2](https://huggingface.co/pipecat-ai/smart-turn-v2) for talk-
  over-it interruption. Highest "feels human" payoff, highest complexity —
  deferred on purpose.

### Paid vs free, honestly

| Tool you might reach for | Free replacement            | Worth paying? |
|--------------------------|-----------------------------|---------------|
| Wispr Flow (dictation)   | VoiceInk / macOS dictation  | No, for personal use |
| ElevenLabs (TTS)         | Kokoro / `say`              | Only if voice quality is the point |
| Keyboard Maestro         | Hammerspoon (free, scriptable) | No |
| Pushover                 | ntfy                        | No |

The architecture keeps all of these swappable so you're never locked in.
