#!/usr/bin/env bash
# pnpm, as gate-here.test.ts stands it in for host-gate.sh's run of
# test:host on a room: an install that does nothing, or fails where the
# commit holds host/uninstalled.ts, then the suite, which says what it
# ran at, on and with, and whether it was told to ask a failed case
# twice, notes the run in $FAKE_RUNS, and fails where the commit holds
# host/broken.ts. Where the commit holds host/said.txt, the suite says
# it last, as its reporter says which cases it asked twice.
if [[ $1 == install ]]; then
  [[ ! -e host/uninstalled.ts ]]
  exit
fi
[[ $1 == test:host ]] || exit 64
echo "test:host at $(git rev-parse HEAD) on $PI_HOST_RUNTIME with $MYCELIUM_BIN, $PI_HOST_WORKERS at once, in $PWD"
echo "a failed case is asked twice: ${PI_HOST_ASKS_TWICE:-no}"
echo ran >> "$FAKE_RUNS"
ended=0
if [[ -e host/broken.ts ]]; then
  echo "E7: a case failed"
  ended=1
fi
[[ ! -e host/said.txt ]] || cat host/said.txt
exit "$ended"
