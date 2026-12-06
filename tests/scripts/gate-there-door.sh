#!/usr/bin/env bash
# A room's door for heavy starts (pick-room), as gate-there.test.ts
# stands it in: it keeps its words in $FAKE_DOOR_WORDS, a line each
# time, and turns away the asking $FAKE_DOOR names, "check" or "run",
# with the door's own 75. Otherwise a check says the cores fit, and a
# run is the command after `--`.
printf '%s\n' "$*" >> "$FAKE_DOOR_WORDS"
asking=run
[[ " $* " == *" --check "* ]] && asking=check
if [[ ${FAKE_DOOR:-} == "$asking" ]]; then
  echo "pick-room: turned away: every core is asked for"
  exit 75
fi
[[ $asking == check ]] && exit 0
while [[ $1 != -- ]]; do shift; done
shift
exec "$@"
