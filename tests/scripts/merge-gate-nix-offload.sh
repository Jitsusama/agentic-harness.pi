#!/usr/bin/env bash
# nix-offload, as merge-gate.test.ts stands it in: its keeper holds a
# passing lent check of every commit against each of its forebears, so
# lent-check-gate.sh, which lent-check-gate.test.ts judges, passes
# whatever base the gate finds. $LENT_CHECK_WORDS names the words' script.
[[ "$1 $2" == "passed ran" ]] || exit 64
# shellcheck source=../../scripts/lent-check-words.sh
source "$LENT_CHECK_WORDS"
for base in $(git rev-list "$3" 2> /dev/null); do
  lent_check_words "$base" && echo "{$(lent_check_ran)}"
done
exit 0
