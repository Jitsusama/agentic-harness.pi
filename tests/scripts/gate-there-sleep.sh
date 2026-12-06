#!/usr/bin/env bash
# sleep, as gate-there.test.ts stands it in: it keeps how long it was
# asked to wait, a line each time, beside the stand-in mycelium's
# words, and waits not at all.
printf '%s\n' "$*" >> "$FAKE_WORDS.sleeps"
