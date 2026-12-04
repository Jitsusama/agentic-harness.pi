#!/usr/bin/env bash
# pnpm, as gate-here.test.ts stands it in for host-gate.sh's run of
# test:host on a room: an install that does nothing, or fails where the
# commit holds host/uninstalled.ts, then the suite, which says what it
# ran at, on and with, notes the run in $FAKE_RUNS, and fails where the
# commit holds host/broken.ts.
if [[ $1 == install ]]; then
  [[ ! -e host/uninstalled.ts ]]
  exit
fi
[[ $1 == test:host ]] || exit 64
echo "test:host at $(git rev-parse HEAD) on $PI_HOST_RUNTIME with $MYCELIUM_BIN, $PI_HOST_WORKERS at once, in $PWD"
echo ran >> "$FAKE_RUNS"
if [[ -e host/broken.ts ]]; then
  echo "E7: a case failed"
  exit 1
fi
exit 0
