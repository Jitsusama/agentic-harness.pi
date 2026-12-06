#!/usr/bin/env bash
# let-in.sh CORES NAME COMMAND...: asks pick-room for CORES until it lets the run in (a turn-away, rc 75, is asked again a minute on), says how long it waited, and ends as the run ends.
cores=$1; name=$2; shift 2
from=$(date +%s); turned=0
while :; do
  PI_HEAVY_CORES=$cores /world/trees/.room/bin/pick-room --cores "$cores" --name "$name" -- "$@"; rc=$?
  [[ $rc == 75 ]] || break
  turned=$((turned + 1)); sleep 60
done
echo "let-in $name: rc=$rc, turned away $turned times, $(( $(date +%s) - from )) s from first ask to end, ended $(date -u +%FT%TZ)"
exit $rc
