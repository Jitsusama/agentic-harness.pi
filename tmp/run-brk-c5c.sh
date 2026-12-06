#!/usr/bin/env bash
# run-brk-c5c.sh: on plain copies of followup, the break lists the second council mend moved: below (fbrk1), the council list's r8..r11 (brk5) and the two added to the second mend's own (brk1).
lane=/world/trees/wcjqsg-1205124927-1765835e
bash $lane/.tmp/brk-fresh-fup.sh 1 5
d=$lane/probe/fbrk1; rm -rf "$d"; mkdir -p "$d"
(cd $lane/followup && git ls-files -z | tar --null -T - -cf - 2>/dev/null) | tar -xf - -C "$d"
ln -sfn ../../followup/node_modules "$d/node_modules"
(cd $d && python3 $lane/.tmp/brk-below.py > $lane/logs/fbrk-below.log 2>&1) &
(cd $lane/probe/brk5 && BRK_ONLY='^r(8|9|10|11) ' python3 $lane/.tmp/brk-council.py 0 1 > $lane/logs/brk-council-r.log 2>&1) &
(cd $lane/probe/brk1 && BRK_ONLY='^(s1d|h1c) ' python3 $lane/.tmp/brk-c5.py 0 1 > $lane/logs/brk-c5c.log 2>&1) &
wait
cat $lane/logs/fbrk-below.log $lane/logs/brk-council-r.log $lane/logs/brk-c5c.log | cut -c1-330
