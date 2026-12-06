#!/usr/bin/env bash
# brk-fresh.sh N...: remakes probe/brkN as a plain folder (no git) holding harness3's files as they stand.
lane=/world/trees/wcjqsg-1205124927-1765835e
for n in "$@"; do
  d=$lane/probe/brk$n
  rm -rf "$d"; mkdir -p "$d"
  (cd $lane/harness3 && git ls-files -z | tar --null -T - -cf - 2>/dev/null) | tar -xf - -C "$d"
  ln -sfn ../../harness3/node_modules "$d/node_modules"
done
