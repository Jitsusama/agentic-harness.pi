#!/usr/bin/env bash
cd "$(dirname "$0")/../probe/here"
for f in cases2 plain2 after after2 fuzz1 fuzz2 fuzz3 fuzz4; do echo "mfix shellReadings $f main"; echo "gport mainReadings $f $1"; done |
  xargs -P 8 -L 1 sh -c 'node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000 mainr.mts $0 $1 $2.json mainr-$2-$3.json | tail -1'
for f in cases2 plain2 after after2 fuzz1 fuzz2 fuzz3 fuzz4; do python3 cmp-eq.py $f.json mainr-$f-main.json mainr-$f-$1.json | cut -c1-700; done
