#!/usr/bin/env bash
# take-base.sh BASESHA BASETAG HEADTAG PREVTAG: with BASESHA merged (uncommitted or not) in harness3, the guard folders,
# the eight sets on the base and the merge, main's costs, the compare against main (c2) and the last merge's outputs, and the door.
lane=/world/trees/wcjqsg-1205124927-1765835e
cd $lane; . ./env.sh
B=$1; b=$2; h=$3; prev=$4
date -u +%FT%TZ
git -C probe/h3-f84 fetch -q ../../harness3 $B && git -C probe/h3-f84 checkout -q -f --detach $B && git -C probe/h3-f84 rev-parse HEAD | cut -c1-12
(cd harness3 && bash ../.tmp/let-in.sh 8 three-$h node node_modules/vitest/vitest.mjs run tests/core/internal/guardian tests/extensions/production-cloud-guardian tests/package > ../logs/three-$h.log 2>&1)
grep -n "Test Files\|      Tests \|let-in three" logs/three-$h.log | cut -c1-160
grep -n " FAIL \|AssertionError" logs/three-$h.log | cut -c1-200 | head -12
(bash .tmp/let-in.sh 8 sets-$h bash -c "bash .tmp/sets-head.sh h3-f84 $b; bash .tmp/sets-head.sh h3w $h; cd probe/here && ./run-set.sh costs cost 8 h3w:$h h3-f84:$b") > logs/sets-$h.log 2>&1
tail -1 logs/sets-$h.log | cut -c1-160
grep "threw" logs/sets-$h.log | grep -v " 0 threw" | head -3
bash .tmp/cmp-sets.sh $b $h c2 > logs/cmp-$h.log 2>&1
grep -v ": 0 of which\|LOST 0\|differ 0\|^cases\|^==" logs/cmp-$h.log | cut -c1-160
cd probe/here
bad=0
for f in cases2 plain2 after after2 fuzz1 fuzz2 fuzz3 fuzz4; do
  a=$(python3 cmp-costs.py $f.json cost-$f-c2.json cost-$f-$h.json | head -1); c=$(python3 cmp-costs.py $f.json cost-$f-c2.json cost-$f-$b.json | head -1)
  case "$a$c" in *"differ 0"*"differ 0"*) ;; *) bad=1; echo "$f cost main/head: $a | main/base: $c";; esac
  for p in out main asks asksf; do cmp -s $p-$f-$prev.json $p-$f-$h.json || echo "$p-$f differs from $prev"; done
done
echo "costs differ from main anywhere: $bad"
cd ../..
bash .tmp/let-in.sh 3 door3b bash .tmp/door3b.sh $b $h > logs/door-$h.log 2>&1
grep "^calls\|^NOW REFUSED\|let-in" logs/door-$h.log | cut -c1-160 | sort | uniq -c
date -u +%FT%TZ
