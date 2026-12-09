#!/usr/bin/env bash
# Runs a change's check where `nix-offload there --run` checked its commit
# out, on a lent builder, as scripts/lent-check-words.sh's words start it:
# the type check, knip, the tests the change reaches since BASE, as
# `pnpm check`'s `vitest run --changed` picks them, every test under
# tests/package, and the load check. Those read rules across every file
# and import none of them, so `--changed` reaches one only when it
# changes itself, and merges checked that way let four of them go red
# on main by 3 December.
# The merge gate (scripts/lent-check-gate.sh) lets the commit merge only
# once nix-offload's keeper holds a pass of exactly this at it.
#
#   scripts/lent-check-run.sh BASE
#
# BASE is the commit the change was cut from, which the lender fetches
# with the commit's history. node and pnpm come from nixpkgs, gcc for the
# sandbox tests' native helper, git too, since a lender's own can be too
# old for the merge gate's tests (2.39.5 on 3 December, which has no
# `merge-tree --write-tree`), and the dependencies from the network,
# there. Biome is the merge gate's own to run, and the browser lane wants
# a Chrome no lender has, so neither runs here.
#
# A change that reaches every test, as one to package.json or
# tests/setup/ does, runs the whole suite, its process files side by
# side in a first run and a file at a time in every run after it (see
# `tests` below). Main itself fails a few cases there on a lender, and
# a few timing cases lose races under its load.
# So a test file that fails runs once more, which passes what only lost a
# race, and what still fails runs again in BASE's own checkout: only a
# failure BASE doesn't share counts, as the merge gate's Biome faults
# nothing main already holds. What counts runs a file at a time, at the
# head and at BASE alike, since a case BASE fails only now and then can
# pass beside others there and fail alone; and what fails alone at the
# head and not at BASE runs alone at both once more, since a lender that
# other runs share starved four timing files alone on 3 December, at a
# head that touched none of them. It fails the check only where it fails
# alone at the head both times and not at BASE. Past the first run, the
# reports judge rather than vitest's exit, which a teardown's error can
# fail with every test passed (scripts/lent-check-failed.ts reads them).
# Errors outside any test, which the reports don't hold, are counted in
# the first run (scripts/lent-check-errors.ts) with the test files vitest
# says they came from, and a run that raised any runs those files once
# more, alone, since running again only the files that failed would
# never meet them. Running every test again instead took a lent run past
# its wall (lent-c18, 3 December), so every test runs again only when
# vitest names no file for an error. Errors that come again fail the
# check unless the same run at BASE raises them too, as a lender can
# make main do every time (1OGSE7's council on #2732, F4).
set -euo pipefail

base=${1:?lent-check-run.sh BASE}

if [[ -z ${LENT_CHECK_INSIDE:-} ]]; then
  LENT_CHECK_INSIDE=1 exec nix shell --option tarball-ttl 86400 \
    nixpkgs#nodejs_24 nixpkgs#pnpm nixpkgs#gcc nixpkgs#git -c bash "$0" "$base"
fi

# A base the lender can't read would choose no tests, so it ends the run.
if ! git cat-file -e "$base^{commit}" 2> /dev/null; then
  echo "lent-check-run: the lender holds no commit $base to choose the tests by" >&2
  exit 2
fi
echo "lent-check-run: checking $(git rev-parse HEAD) against $base" >&2
pnpm install --frozen-lockfile > /dev/null 2>&1 || pnpm install --frozen-lockfile
pnpm typecheck
pnpm knip
reports=$(mktemp -d)
trap 'rm -rf "$reports"' EXIT

# How many process files a run of many tests runs at once: what the
# shell names, or one for each two cores and at least one, as
# scripts/host-run.sh counts them and vitest.config.ts caps.
cores=$(nproc 2> /dev/null || echo 2)
half=$((cores / 2))
workers=$((half > 0 ? half : 1))
chosen="one for each two of $cores cores"
# Only a whole number above none is a count. Anything else the shell
# names is left unread, since the count joins the words that start
# vitest, where a second word would run in vitest's place.
if [[ ${PI_HOST_WORKERS:-} =~ ^[1-9][0-9]*$ ]]; then
  workers=$PI_HOST_WORKERS
  chosen="as its shell names"
fi
echo "lent-check-run: a first run's process files run $workers at once, $chosen, which vitest.config.ts caps" >&2
# `many` alone sets the count a run carries, so one of that name in the
# shell reaches no run.
unset at_once

# Runs vitest's unit and process lanes on WORDS, its report to REPORT.
# Only a run `many` starts carries PI_HOST_WORKERS, and with it the
# process lane runs its files side by side in a group of its own,
# apart from the unit lane's (vitest.config.ts). Every other run goes
# without, whatever the shell set, and runs the process lane a file at
# a time: what failed is judged as it always ran, and at BASE a config
# from before that group has vitest refuse the two lanes together with
# a count and run no test, as it did for every gate run from a shell
# that had it set on 5 December.
tests() {
  local report=$1
  shift
  env -u PI_HOST_WORKERS ${at_once:+"PI_HOST_WORKERS=$at_once"} \
    pnpm exec vitest run --project unit --project process --passWithNoTests \
    --reporter=default --reporter=json --outputFile.json="$report" "$@"
}

# Runs WORDS, a command, its tests given the count of process files to
# run at once. For a judging's first run alone, of all it reaches, and
# never for a run that is judged beside one at BASE, which goes
# without: the two would differ in more than the commit. One worker
# took a change that reached every test 51 min 45 s on 192 cores on
# 9 December, where the same head's two lanes run apart took 676 s on
# 88.
many() {
  local at_once=$workers
  "$@"
}

# Runs at the head the test files `failed` names, after WORDS, its
# report to REPORT, keeping what it was asked for in $reports/asked.
rerun() {
  local report=$1
  shift
  printf '%s\n' "${failed[@]}" > "$reports/asked"
  tests "$report" "$@" "${failed[@]}" || true
}

# Runs at BASE the test files `failed` names, after WORDS; a base that
# can't install or run excuses nothing, which a report it never wrote
# says.
rerun_at_base() {
  rm -f "$reports/base.json"
  (
    cd "$at_base" &&
      pnpm install --frozen-lockfile > /dev/null 2>&1 &&
      tests "$reports/base.json" "$@" "${failed[@]}"
  ) > /dev/null 2>&1 || true
}

# The test files REPORT names as failing, into `failed`, with each file
# the run was asked for that it doesn't hold as ended; a report that
# isn't there, or a reader that fails, ends the check.
failed_in() {
  node scripts/lent-check-failed.ts files "$@" > "$reports/failed"
  mapfile -t failed < "$reports/failed"
}

# The test files of the failures REPORT holds that BASE's report doesn't,
# into `failed`. The reader answers 0 for none and 3 for some; any other
# exit, as a REPORT that isn't there or a crash's 1 gives, ends the
# check, as it would otherwise read as holding none.
new_in() {
  local said=0
  node scripts/lent-check-failed.ts new "$1" "$reports/base.json" \
    "$at_base" "$reports/asked" > "$reports/new" || said=$?
  if ((said != 0 && said != 3)); then
    echo "lent-check-run: the failures' reader ended $said" >&2
    exit 1
  fi
  mapfile -t failed < <(sed 's/ > .*//' "$reports/new" | sort -u)
}

at_base="$reports/base"

# Checks BASE out beside the reports, once. A clone, not an archive, so
# a test that reads the checkout's git fails at the base only as it
# would at the head.
base_checkout() {
  if [[ ! -d $at_base ]]; then
    git clone -q --no-checkout . "$at_base"
    git -C "$at_base" checkout -q --detach "$base"
  fi
}

# Runs at BASE the tests WORDS reach there, counting its errors outside
# any test with the head's own counter into $reports/base.errors. Since
# `--changed` reaches nothing at BASE itself, it runs every test there
# instead. A base that can't install or run writes no count, which
# excuses nothing.
errors_at_base() {
  local counter=$PWD/scripts/lent-check-errors.ts
  if [[ ${1:-} == --changed ]]; then shift 2; fi
  rm -f "$reports/base.errors"
  base_checkout
  (
    cd "$at_base" &&
      pnpm install --frozen-lockfile > /dev/null 2>&1 &&
      LENT_CHECK_ERRORS=$reports/base.errors tests "$reports/base-errors.json" \
        --reporter="$counter" "$@"
  ) > /dev/null 2>&1 || true
}

# Runs WORDS' tests at the head, its report to REPORT and the count of
# its errors outside any test to ERRORS.
everything() {
  local report=$1 errors=$2
  shift 2
  rm -f "$errors"
  LENT_CHECK_ERRORS=$errors tests "$report" \
    --reporter=./scripts/lent-check-errors.ts "$@"
}

# The count of errors outside any test that ERRORS holds; a run that
# wrote none, as one cut short does, counts as one.
unhandled() {
  if [[ -s $1 ]]; then cat "$1"; else echo 1; fi
}

# The test files ERRORS' errors came from, into `from`, each once; none
# where vitest named no file for one of them, or a run wrote no list.
errors_from() {
  from=()
  if [[ ! -s $1.from ]] || grep -qxF '?' "$1.from"; then return 0; fi
  mapfile -t from < <(sort -u "$1.from")
}

# Runs WORDS' tests at the head, its reports named for NAME, and ends the
# check on a failure that runs again, at BASE and alone as the opening
# says, and still fails only here, or on errors outside any test that a
# run of every test raises again.
judge() {
  local name=$1 errors
  shift
  many everything "$reports/$name.json" "$reports/$name.errors" "$@" && return
  # A vitest that failed having started no test file checked nothing. It
  # is never judged beside the base, which fails the same way and would
  # excuse it: on 5 December five such runs read as passed.
  if node scripts/lent-check-failed.ts none "$reports/$name.json"; then
    echo "lent-check-run: vitest failed before it ran any test, so nothing was checked; what it said is above" >&2
    exit 1
  fi
  errors=$(unhandled "$reports/$name.errors")
  failed_in "$reports/$name.json"
  if ((${#failed[@]} == 0 && errors == 0)); then
    echo "lent-check-run: vitest failed with no test file failing" >&2
    exit 1
  fi
  if ((${#failed[@]} > 0)); then judge_files "$name"; fi
  if ((errors > 0)); then
    local asked=("$@")
    errors_from "$reports/$name.errors"
    if ((${#from[@]} > 0)); then
      echo "lent-check-run: $errors errors came outside any test, from ${#from[@]} test files, which run again alone" >&2
      asked=(--no-file-parallelism "${from[@]}")
    else
      echo "lent-check-run: $errors errors came outside any test, from no file vitest names, so every test runs again" >&2
    fi
    everything "$reports/$name-errors.json" "$reports/$name-errors.errors" "${asked[@]}" || true
    errors=$(unhandled "$reports/$name-errors.errors")
    if ((errors > 0)); then
      echo "lent-check-run: $errors errors came outside any test again, so the same tests run at $base" >&2
      errors_at_base "${asked[@]}"
      if [[ -s $reports/base.errors ]] && (($(< "$reports/base.errors") > 0)); then
        echo "lent-check-run: $base raises errors outside any test as well, so they count against neither" >&2
      else
        echo "lent-check-run: $base raises none of them" >&2
        exit 1
      fi
    fi
  fi
  echo "lent-check-run: nothing fails here that passes at $base" >&2
}

# Judges the test files `failed` names after NAME's first run, as the
# opening says, ending the check on a failure only this commit has.
judge_files() {
  local name=$1
  echo "lent-check-run: running again the ${#failed[@]} test files that failed" >&2
  rerun "$reports/$name-again.json"
  failed_in "$reports/$name-again.json" "$reports/asked"
  ((${#failed[@]} > 0)) || return 0
  echo "lent-check-run: running the ${#failed[@]} that failed again at $base" >&2
  base_checkout
  rerun_at_base
  new_in "$reports/$name-again.json"
  if ((${#failed[@]} > 0)); then
    echo "lent-check-run: running alone the ${#failed[@]} that fail here and not at $base" >&2
    rerun "$reports/$name-alone.json" --no-file-parallelism
    rerun_at_base --no-file-parallelism
    new_in "$reports/$name-alone.json"
    if ((${#failed[@]} > 0)); then
      echo "lent-check-run: running alone once more the ${#failed[@]} that fail alone here and not at $base" >&2
      rerun "$reports/$name-alone-again.json" --no-file-parallelism
      rerun_at_base --no-file-parallelism
      new_in "$reports/$name-alone-again.json"
    fi
    if ((${#failed[@]} > 0)); then
      cat "$reports/new" >&2
      echo "lent-check-run: those fail here alone, twice, and not at $base" >&2
      exit 1
    fi
  fi
}

judge head --changed "$base"
echo "lent-check-run: running every test under tests/package" >&2
judge package tests/package
pnpm load-check
echo "lent-check-run: passed" >&2
