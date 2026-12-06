#!/usr/bin/env bash
# fbrk.sh: plain copies of followup (probe/fbrk1..5), then the follow-up's five break lists, one in each.
lane=/world/trees/wcjqsg-1205124927-1765835e
for n in 1 2 3 4 5; do
  d=$lane/probe/fbrk$n
  rm -rf "$d"; mkdir -p "$d"
  (cd $lane/followup && git ls-files -z | tar --null -T - -cf - 2>/dev/null) | tar -xf - -C "$d"
  ln -sfn ../../followup/node_modules "$d/node_modules"
done
cd $lane/probe
(cd fbrk1 && python3 ../../.tmp/brk-below.py > ../../logs/fbrk-below.log 2>&1) &
(cd fbrk2 && python3 ../../.tmp/brk-cased1.py > ../../logs/fbrk-cased1.log 2>&1) &
(cd fbrk3 && python3 ../../.tmp/brk-handed.py > ../../logs/fbrk-handed.log 2>&1) &
(cd fbrk4 && python3 ../../.tmp/brk-named.py > ../../logs/fbrk-named.log 2>&1) &
(cd fbrk5 && python3 ../../.tmp/fup-breaks.py tests/core/internal/guardian > ../../logs/fbrk-sooner.log 2>&1) &
wait
cd $lane
for f in below cased1 handed named sooner; do echo "$f: $(grep -c '^FAILS\| FAILS ' logs/fbrk-$f.log) fail, $(grep -c 'SURVIVES' logs/fbrk-$f.log) survive, $(grep -c '^SKIP\|NO LINE' logs/fbrk-$f.log) not found"; grep "SURVIVES\|^SKIP\|NO LINE\|Traceback" logs/fbrk-$f.log | cut -c1-160; done
