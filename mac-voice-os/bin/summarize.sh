#!/usr/bin/env bash
#
# summarize.sh — turn a (possibly long, markdown-heavy) assistant message on
# stdin into a short, speakable one-liner on stdout.
#
# The goal is "minimise reading / minimise listening": we speak the gist, not
# a wall of text. This is deliberately dumb-but-fast (no LLM call, zero latency,
# zero cost). Phase 2 can swap this for a `claude -p` one-line summary if wanted.
#
# Env:
#   VOICE_MAX_CHARS  Max characters to speak (default 240).
#
set -uo pipefail

max="${VOICE_MAX_CHARS:-240}"

# 1. Drop fenced code blocks entirely (nobody wants ``` read aloud).
# 2. Strip inline code, markdown links -> link text, bullets/headings, emphasis.
# 3. Flatten to a single spaced line.
clean="$(
  awk '
    /^[[:space:]]*```/ { infence = !infence; next }
    { if (!infence) print }
  ' \
  | sed -E \
      -e 's/`[^`]*`//g' \
      -e 's/\[([^]]*)\]\([^)]*\)/\1/g' \
      -e 's/^[[:space:]]*[-*+>#]+[[:space:]]*//' \
      -e 's/[*_~]+//g' \
  | tr '\n' ' ' \
  | sed -E 's/[[:space:]]+/ /g; s/^ +//; s/ +$//'
)"

[ -z "$clean" ] && exit 0

# Prefer the first sentence if it's a reasonable standalone thought.
first="${clean%%. *}"
if [ -n "$first" ] && [ "${#first}" -ge 20 ] && [ "${#first}" -lt "${#clean}" ]; then
  out="${first}."
else
  out="$clean"
fi

# Hard cap, trimmed to a word boundary with an ellipsis.
if [ "${#out}" -gt "$max" ]; then
  out="${out:0:max}"
  out="${out% *}…"
fi

printf '%s' "$out"
