#!/usr/bin/env bash
# card-all.sh TAG: fmt check, tests, clippy with core's lints, on a fresh copy of the World tree's crate.
set -u
lane=/world/trees/wcjqsg-1205124927-1765835e
cd $lane
bash bin/card-test.sh fmt --check > logs/card-$1-fmt.log 2>&1; echo "fmt rc=$?"
bash bin/card-test.sh test > logs/card-$1-test.log 2>&1; echo "test rc=$?"
grep -h "^test result" logs/card-$1-test.log | awk '{p+=$4; f+=$6} END {print "passed " p ", failed " f}'
export CLIPPY_CONF_DIR=$lane/.tmp/card/clippy-conf
bash bin/card-test.sh clippy --all-targets -- -D warnings -W clippy::pedantic -W clippy::allow_attributes -W clippy::allow_attributes_without_reason -A clippy::must_use_candidate -A clippy::missing_errors_doc -A clippy::missing_panics_doc > logs/card-$1-clippy.log 2>&1; echo "clippy rc=$?"
echo "clippy warnings or errors: $(grep -c "^warning\|^error" logs/card-$1-clippy.log)"
