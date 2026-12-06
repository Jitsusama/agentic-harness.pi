#!/usr/bin/env bash
# A room's door for heavy starts (pick-room), as gate-there.test.ts
# stands it in: it keeps its words in $FAKE_DOOR_WORDS, a line each
# time. $FAKE_DOOR names an asking, "check" or "run", and what that
# one ends with, running nothing: "check:75" turns the check away as
# the door does, "run:70" is a door that failed as the gate was to
# start, "run:0" one that ended well having run nothing. Otherwise a
# check says the cores fit, and a run is the command after `--`.
printf '%s\n' "$*" >> "$FAKE_DOOR_WORDS"
asking=run
[[ " $* " == *" --check "* ]] && asking=check
if [[ ${FAKE_DOOR:-} == "$asking":* ]]; then
  echo "pick-room: ended ${FAKE_DOOR#*:}, as the test asked"
  exit "${FAKE_DOOR#*:}"
fi
[[ $asking == check ]] && exit 0
while (($# > 0)) && [[ $1 != -- ]]; do shift; done
(($# > 1)) || exit 64
shift
exec "$@"
