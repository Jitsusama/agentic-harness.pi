#!/usr/bin/env bash
# run-set.sh TOOL PREFIX CORES DIR:TAG...: runs TOOL.mts (judge, asks, as-main) over the eight sets for each DIR:TAG, CORES at a time.
tool=$1; prefix=$2; cores=$3; shift 3
cd "$(dirname "$0")"
for pair in "$@"; do for f in cases2 plain2 after after2 fuzz1 fuzz2 fuzz3 fuzz4; do echo "${pair%%:*} $f ${pair##*:}"; done; done |
  xargs -P "$cores" -L 1 sh -c 'node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON --stack-size=4000 '"$tool"'.mts $0 $1.json '"$prefix"'-$1-$2.json | tail -1'
