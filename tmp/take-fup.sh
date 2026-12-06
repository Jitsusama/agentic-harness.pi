#!/usr/bin/env bash
# take-fup.sh HEADTAG WIPTAG: the follow-up tree (followup/) through the check, the eight sets, main's costs and the door, against main (c2) and the side branch's WIPTAG.
lane=/world/trees/wcjqsg-1205124927-1765835e
cd $lane; . ./env.sh
h=$1; w=$2
date -u +%FT%TZ
(cd followup && git fetch -q origin main; git merge-base --is-ancestor origin/main HEAD && echo main-held; bash ../.tmp/let-in.sh 12 check-$h pnpm check > ../logs/check-$h.log 2>&1; echo "check rc=$?"; git add -A; bash ../.tmp/let-in.sh 12 pkg-$h node node_modules/vitest/vitest.mjs run tests/package > ../logs/pkg-$h.log 2>&1; echo "package rc=$?"; grep "Test Files\|      Tests " ../logs/pkg-$h.log | cut -c1-120)
grep -n "Test Files\|      Tests \|let-in check\|ELIFECYCLE" logs/check-$h.log | cut -c1-200 | head -8
(bash .tmp/let-in.sh 8 sets-$h bash -c "bash .tmp/sets-head.sh fupw $h; cd probe/here && ./run-set.sh costs cost 8 fupw:$h") > logs/sets-$h.log 2>&1
tail -1 logs/sets-$h.log | cut -c1-160
grep "threw" logs/sets-$h.log | grep -v " 0 threw" | head -3
bash .tmp/cmp-sets.sh $w $h c2 > logs/cmp-$h.log 2>&1
grep -v ": 0 of which\|LOST 0\|differ 0\|^cases\|^==" logs/cmp-$h.log | cut -c1-160
cd probe/here
for f in cases2 plain2 after after2 fuzz1 fuzz2 fuzz3 fuzz4; do
  a=$(python3 cmp-costs.py $f.json cost-$f-c2.json cost-$f-$h.json | head -1)
  case "$a" in *"differ 0"*) ;; *) echo "$f cost main/head: $a";; esac
  python3 cmp2.py $f.json out-$f-$w.json out-$f-$h.json | grep -v "^cases\|^LOST 0" | cut -c1-200 | head -6
done
echo costs-compared
cd ..
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000 run-any.mts $lane/followup door-$h > $lane/logs/door-run-$h.log 2>&1
node compare-stacked.mjs door-edc2e7fe door-$h > compare-door-main-$h.txt
node compare-stacked.mjs door-$w door-$h > compare-door-base-$h.txt
head -4 compare-door-main-$h.txt compare-door-base-$h.txt | cut -c1-200
grep -h "^NOW REFUSED\|^NO LONGER\|^GONE\|^LET BY\|REFUSED" compare-door-*-$h.txt | cut -c1-160 | sort | uniq -c
date -u +%FT%TZ
