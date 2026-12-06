#!/usr/bin/env bash
# wide-fuzz.sh TAG [MAIN]: the wider fuzzes on the tree as it stands: files (two generators), joined names, and more than main.
cd /world/trees/wcjqsg-1205124927-1765835e/probe
M=${2:-h3w}
N="node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000"
{
for s in $(seq 11 30); do echo "$N fuzz-files2.mts 20000 $s fupw $M > ../logs/wf2-$1-$s.log 2>&1"; done
for s in $(seq 1 10); do echo "$N fuzz-files.mts 20000 $s fupw $M > ../logs/wf1-$1-$s.log 2>&1"; done
for s in $(seq 1 10); do echo "$N fuzz-joined.mts 20000 $s fupw $M > ../logs/wfj-$1-$s.log 2>&1"; done
for s in 3 4 5; do echo "$N fuzz-more.mts 150000 $s fupw a82 $M > ../logs/wfm-$1-$s.log 2>&1"; done
} | xargs -P 20 -I{} bash -c '{}'
for k in wf2 wf1 wfj wfm; do for f in ../logs/$k-$1-*.log; do echo "$(basename $f): $(grep -c '^LOST\|^LESS\|^LET\|^MISS' $f) lost, $(grep -c '^SLOW' $f) slow | $(grep '^commands' $f | tail -1 | cut -c1-230)"; done; done
