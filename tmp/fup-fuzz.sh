#!/usr/bin/env bash
# fup-fuzz.sh TAG: the follow-up's two generated sets against bash: odd heredoc names (6 seeds of 30,000, run under bash, then asks compared without it) and quotes and brackets (4 seeds of 50,000).
cd /world/trees/wcjqsg-1205124927-1765835e/probe
N="node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000"
for s in 11 12 13 14 15 16; do $N fuzz-names.mts 30000 $s fupw h3w mainw > ../logs/fz-names-$1-$s.log 2>&1 & done
for s in 21 22 23 24; do $N fuzz-soon.mts 50000 $s h3w fupw > ../logs/fz-soon-$1-$s.log 2>&1 & done
for s in 11 12 13 14 15 16; do $N fuzz-names-asks.mts 30000 $s fupw h3w mainw > ../logs/fza-$1-$s.log 2>&1 & done
wait
for f in ../logs/fz-names-$1-*.log ../logs/fza-$1-*.log ../logs/fz-soon-$1-*.log; do echo "$(basename $f): $(grep -c '^MISS\|^LOST\|^LET' $f) lines | $(tail -1 $f | cut -c1-260)"; done
