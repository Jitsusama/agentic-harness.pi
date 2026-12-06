#!/usr/bin/env bash
# brk-few.sh N TESTS -- NAME...: each named break of breaks16 alone on a fresh probe/brkN, TESTS run with one worker.
lane=/world/trees/wcjqsg-1205124927-1765835e
n=$1; tests=$2; shift 3
for name in "$@"; do
  bash $lane/.tmp/brk-fresh.sh $n
  python3 $lane/.tmp/brk-one.py $lane/probe/brk$n $name | cut -c1-120
  (cd $lane/probe/brk$n && node node_modules/vitest/vitest.mjs run --maxWorkers=1 $tests 2>&1 | grep " × \|AssertionError\|^Error\|TypeError\|      Tests " | cut -c1-170)
done
