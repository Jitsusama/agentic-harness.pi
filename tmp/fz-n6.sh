#!/usr/bin/env bash
# fz-n6.sh: the odd-name sets on a plain copy with one line broken (probe/fbrk4) beside the follow-up.
cd /world/trees/wcjqsg-1205124927-1765835e/probe
N="node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000"
for s in 11 12 13 14 15 16; do $N fuzz-names.mts 30000 $s fbrk4 fupw > ../logs/fz-n6-$s.log 2>&1 & done
wait
for f in ../logs/fz-n6-*.log; do echo "$(basename $f): $(tail -1 $f | cut -c1-200)"; done
grep -h "MISS fbrk4" ../logs/fz-n6-*.log | cut -c1-220 | head -12
