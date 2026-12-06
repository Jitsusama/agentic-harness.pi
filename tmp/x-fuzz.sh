#!/usr/bin/env bash
# x-fuzz.sh TAG X...: what each broken copy X lets by that the tree asks about (fuzz-files2 and fuzz-files, five seeds each).
cd /world/trees/wcjqsg-1205124927-1765835e/probe
N="node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000"
T=$1; shift
{
for x in "$@"; do
for s in 41 42 43; do echo "$N fuzz-files2.mts 20000 $s $x fupw > ../logs/xf2-$T-$x-$s.log 2>&1"; done
for s in 41 42; do echo "$N fuzz-files.mts 20000 $s $x fupw > ../logs/xf1-$T-$x-$s.log 2>&1"; done
done
} | xargs -P 20 -I{} bash -c '{}'
for f in ../logs/xf?-$T-*.log; do echo "$(basename $f): $(grep -c '^LOST\|^LESS\|^LET\|^MISS' $f) lost | $(grep '^commands' $f | tail -1 | cut -c1-160)"; done
