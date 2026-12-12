#!/usr/bin/env bash
# pnpm, as gate-here.test.ts stands it in for host-gate.sh's run of
# test:host on a room: an install that does nothing, or fails where the
# commit holds host/uninstalled.ts, then the suite, which says what it
# ran at, on and with, notes the run in $FAKE_RUNS, and fails where the
# commit holds host/broken.ts. Where it holds host/twice.ts, the suite
# says, as its reporter does, which cases it asked twice, and where it
# holds host/twice-many.ts, twenty-five of them.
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
if [[ -e host/twice.ts ]]; then
  echo "pnpm test:host asked 2 case(s) twice, each passing the second time:"
  echo "  tests/host/end-to-end/early-attach.test.ts: draws a window"
  echo "  tests/host/engine/engine.test.ts: opens"
  echo " Test Files  1 passed (1)"
  echo "  Duration  3.00s"
fi
if [[ -e host/twice-many.ts ]]; then
  echo "pnpm test:host asked 25 case(s) twice, each passing the second time:"
  for nth in {1..25}; do echo "  engine.test.ts: case $nth"; done
fi
exit 0
