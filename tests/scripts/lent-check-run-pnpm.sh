#!/usr/bin/env bash
# A stand-in for pnpm in lent-check-run.test.ts. Every command but
# `pnpm exec vitest run` passes. That writes a vitest JSON report where
# --outputFile.json= says, failing the cases the scenario names for the
# run in $SCEN/<stage>, a `file|case|message` line each, and passing each
# other test file it was asked for. A run's stage is its report's name,
# and base-alone for one at the base a file at a time. Where the run
# asks for scripts/lent-check-errors.ts as a reporter and
# LENT_CHECK_ERRORS names a file, the count of errors outside any test in
# $SCEN/<stage>.errors, or 0, goes there, as that reporter writes it,
# and $SCEN/<stage>.from, where there is one, beside it as the files
# they came from. Each run's stage is logged to $SCEN/log, and the words
# after `vitest run` to $SCEN/asked-<stage>. Where $SCEN/<stage>.none is
# there, the run fails having counted no test, as vitest does when it
# won't start: a report of none, and nothing more. What PI_HOST_WORKERS
# the run was given goes to $SCEN/workers-<stage>, or `unset`.
[[ "$1 $2 $3" == "exec vitest run" ]] || exit 0
out=""
files=()
for word in "$@"; do
  case $word in
    --outputFile.json=*) out=${word#*=} ;;
    tests/*) files+=("$word") ;;
  esac
done
stage=$(basename "$out" .json)
if [[ $stage == base && " $* " == *" --no-file-parallelism "* ]]; then
  stage=base-alone
fi
echo "$stage" >> "$SCEN/log"
echo "${*:4}" > "$SCEN/asked-$stage"
echo "${PI_HOST_WORKERS-unset}" > "$SCEN/workers-$stage"
if [[ -e $SCEN/$stage.none ]]; then
  echo '{"numTotalTests":0,"success":true,"testResults":[]}' > "$out"
  exit 1
fi
errors=0
if [[ -s $SCEN/$stage.errors ]]; then errors=$(< "$SCEN/$stage.errors"); fi
if [[ -n ${LENT_CHECK_ERRORS:-} && " $* " == *"lent-check-errors.ts "* ]]; then
  echo "$errors" > "$LENT_CHECK_ERRORS"
  if [[ -s $SCEN/$stage.from ]]; then cp "$SCEN/$stage.from" "$LENT_CHECK_ERRORS.from"; fi
fi
results=()
failing=" "
if [[ -s $SCEN/$stage ]]; then
  while IFS='|' read -r file name message; do
    results+=("{\"name\":\"$PWD/$file\",\"status\":\"failed\",\"assertionResults\":[{\"fullName\":\"$name\",\"status\":\"failed\",\"failureMessages\":[\"$message\"]}]}")
    failing+="$file "
  done < "$SCEN/$stage"
fi
for file in ${files[@]+"${files[@]}"}; do
  if [[ $failing == *" $file "* ]]; then continue; fi
  results+=("{\"name\":\"$PWD/$file\",\"status\":\"passed\",\"assertionResults\":[{\"fullName\":\"passes\",\"status\":\"passed\"}]}")
done
(
  IFS=,
  echo "{\"testResults\":[${results[*]}]}"
) > "$out"
[[ $failing == " " && $errors == 0 ]]
