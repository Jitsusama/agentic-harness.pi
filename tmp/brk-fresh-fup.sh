#!/usr/bin/env bash
# brk-fresh-fup.sh N...: remakes probe/brkN as a plain folder (no git) holding followup's files as they stand.
lane=/world/trees/wcjqsg-1205124927-1765835e
for n in "$@"; do
  d=$lane/probe/brk$n
  rm -rf "$d"; mkdir -p "$d"
  (cd $lane/followup && git ls-files -z | tar --null -T - -cf - 2>/dev/null) | tar -xf - -C "$d"
  ln -sfn ../../followup/node_modules "$d/node_modules"
done
