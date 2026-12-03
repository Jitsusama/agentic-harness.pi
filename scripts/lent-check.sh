#!/usr/bin/env bash
# Runs a change's check on a lent builder for the commit checked out where
# it is run, so the merge gate (scripts/lent-check-gate.sh) can let that
# commit merge: the type check, knip, the tests the change reaches and the
# load check, which the gate ran none of before. A change whose last
# commit came after its author's `pnpm check` merged with those unrun at
# its head, as #2310 did on 27 November (CGFUHT, 3 December).
#
#   scripts/lent-check.sh
#
# The change's tests are chosen by what changed since the commit it was
# cut from, its merge base with origin's main, fetched here first so the
# gate, which reads main afresh, works out the same one. A branch rebased
# since has another base, and so asks for a run again.
#
# It goes through `nix-offload there --run` with the words
# scripts/lent-check-words.sh makes, which sends the commit alone (it
# refuses uncommitted changes) and the system's bash, and runs
# scripts/lent-check-run.sh there. nix-offload keeps the pass itself,
# through its keeper, which the gate reads: nothing here writes a record,
# so none can be forged. Inside the agent fence the call can't reach a
# builder from in here, since the fence hides the builders' key, but the
# same call typed alone is let out: so there this prints it to run, and
# exits 75, as when nothing ran.
set -euo pipefail

root=$(git rev-parse --show-toplevel)
cd "$root"
rev=$(git rev-parse HEAD)
# What nix-offload says when it ran nothing.
NOTHING_RAN=75
# The builders' key, which the fence empties, as host-test-there.sh reads it.
key=$HOME/.local/state/nix-offload/store_ed25519

if [[ -n $(git status --porcelain --untracked-files=no) ]]; then
  echo "lent-check: $root has uncommitted changes, and only $rev would run; commit them first" >&2
  exit 2
fi
git fetch -q --no-tags origin main
base=$(git merge-base FETCH_HEAD "$rev")

# shellcheck source=lent-check-words.sh
source "$(dirname "${BASH_SOURCE[0]}")/lent-check-words.sh"
lent_check_words "$base"

if [[ ! -s $key ]]; then
  echo "lent-check: inside the agent fence, this can't reach a builder; run this, alone, as its own command:" >&2
  echo "cd $root && nix-offload there ${words[*]}"
  exit "$NOTHING_RAN"
fi

echo "lent-check: the check at $rev against $base"
set +e
nix-offload there "${words[@]}"
status=$?
set -e
if [[ $status == "$NOTHING_RAN" ]]; then
  echo "lent-check: nothing ran at $rev, as when no lender stands; an outage of nix-offload's lenders holds every harness merge until 80ECO2 mends it" >&2
else
  echo "lent-check: the check at $rev against $base exited $status"
fi
exit "$status"
