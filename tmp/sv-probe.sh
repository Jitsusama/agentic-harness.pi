#!/usr/bin/env bash
# sv-probe.sh PROBE.mts NAME...: for each break NAME of brk-guessed.py (or brk-council.py for c/r names), a fresh probe/brk7 with it applied, and the probe's lines there.
lane=/world/trees/wcjqsg-1205124927-1765835e
probe=$1; shift
for name in "$@"; do
  bash $lane/.tmp/brk-fresh-fup.sh 7
  case $name in g*) list=brk-guessed.py;; *) list=brk-council.py;; esac
  (cd $lane/probe/brk7 && python3 $lane/.tmp/brk-apply.py $lane/.tmp/$list $name) >/dev/null || echo "NOT APPLIED $name"
  (cd $lane/probe && node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000 $probe brk7 2>&1 | sed "s/^brk7 /$name /" | cut -c1-200)
done
