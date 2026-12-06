#!/usr/bin/env bash
# costs-late.sh MAIN: the costs of the late judgement on the tree as it stands, against MAIN and a822846f, one after another.
cd /world/trees/wcjqsg-1205124927-1765835e/probe
M=${1:-h3w}
N="node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000"
echo "load $(cut -c1-16 /proc/loadavg)"
for p in cost-shut cost-shut2 cost-small cost-lt cost-hb; do echo "== $p"; $N $p.mts $M a82 fupw 2>&1 | cut -c1-220 | tail -12; done
echo "== joined-paid"; $N joined-paid.mts $M a82 fupw 2>&1 | cut -c1-220 | tail -6
echo "== slow22"; $N time-case.mts ../.tmp/slow22.json $M a82 fupw 2>&1 | grep -v "^RUN\|^PAST\|^PASS" | cut -c1-200
echo "== cost-fuzz2"; for s in 1 2 3; do (ABS=250 SEED=$s COUNT=1700 $N cost-fuzz2.mts fupw $M > ../logs/cf2-late-$s.log 2>&1 &); done; wait
for s in 1 2 3; do while ! grep -q "^seed" ../logs/cf2-late-$s.log; do sleep 5; done; grep -c "^GROWS\|^SLOW60" ../logs/cf2-late-$s.log; tail -1 ../logs/cf2-late-$s.log | cut -c1-200; grep "^GROWS\|^SLOW60" ../logs/cf2-late-$s.log | cut -c1-200 | head -5; done
echo "load $(cut -c1-16 /proc/loadavg)"
