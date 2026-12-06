#!/usr/bin/env bash
# brk-base.sh N TESTS -- NAME...: each named break of breaks16 alone on a fresh plain copy of probe/h3-f84 (the base) in probe/brkN, TESTS run with one worker.
lane=/world/trees/wcjqsg-1205124927-1765835e
n=$1; tests=$2; shift 3
for name in "$@"; do
  d=$lane/probe/brk$n
  rm -rf "$d"; mkdir -p "$d"
  (cd $lane/probe/h3-f84 && git ls-files -z | tar --null -T - -cf - 2>/dev/null) | tar -xf - -C "$d"
  ln -sfn ../../harness3/node_modules "$d/node_modules"
  python3 $lane/.tmp/brk-one.py $d $name | cut -c1-120
  (cd $d && node node_modules/vitest/vitest.mjs run --maxWorkers=1 $tests 2>&1 | grep " × \|AssertionError\|^Error\|TypeError\|      Tests " | cut -c1-230)
done
