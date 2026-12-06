#!/usr/bin/env bash
# a82-fuzz.sh TAG: what the tree lets by that a822846f asked about, over commands and files (fuzz-files2, fuzz-files, fuzz-joined).
cd /world/trees/wcjqsg-1205124927-1765835e/probe
N="node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000"
{
for s in 51 52 53; do echo "$N fuzz-files2.mts 20000 $s fupw a82 > ../logs/af2-$1-$s.log 2>&1"; done
for s in 51 52; do echo "$N fuzz-files.mts 20000 $s fupw a82 > ../logs/af1-$1-$s.log 2>&1"; done
echo "$N fuzz-joined.mts 20000 51 fupw a82 > ../logs/afj-$1-51.log 2>&1"
} | xargs -P 6 -I{} bash -c '{}'
for f in ../logs/af?-$1-*.log; do echo "$(basename $f): $(grep -c '^LOST\|^LESS\|^LET\|^MISS' $f) lost | $(grep '^commands' $f | tail -1 | cut -c1-160)"; done
