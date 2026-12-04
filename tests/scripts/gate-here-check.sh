#!/usr/bin/env bash
# scripts/lent-check-run.sh, as gate-here.test.ts commits it in the
# change a gate judges on a room: it says what it ran at, against, in and
# with, notes the run in $FAKE_RUNS, and fails where the commit holds
# lib/broken.ts.
echo "checked $(git rev-parse HEAD) against $1 in $PWD, inside ${LENT_CHECK_INSIDE:-no}, TMPDIR $TMPDIR, origin $(git remote get-url origin)"
echo ran >> "$FAKE_RUNS"
if [[ -e lib/broken.ts ]]; then
  echo "tsc: lib/broken.ts is wrong"
  exit 3
fi
