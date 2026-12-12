#!/usr/bin/env bash
# Judges the commit checked out where it is run as the merge gate will,
# before a merge is asked: Biome and the counts, the type check, knip,
# the tests the change reaches and the load check, and test:host where
# the change touches what pi hosts run.
#
#   bash scripts/lent-check.sh
#
# It is the gate itself, scripts/merge-gate.sh, at this commit, so what
# passes here is what merges. On a cloud room the gate runs its checks
# there; on any other machine it has a room judge the commit, which the
# room takes from origin, so the branch is pushed first
# (scripts/gate-there.sh). It asks no lender and runs no check on a
# machine a person works at.
#
# Until 5 December it sent the commit to a lent builder through
# nix-offload, whose keeper the gate then read, which is the name it
# keeps. Each harness change checked from the desktop asked the lender
# for a builder that way, and one that got none had its checks run on
# the desktop instead (K205V7).
#
# Only the commit is judged, so uncommitted changes are refused rather
# than left out unsaid.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root=$(git rev-parse --show-toplevel)
cd "$root"
rev=$(git rev-parse HEAD)

if [[ -n $(git status --porcelain --untracked-files=no) ]]; then
  echo "lent-check: $root has uncommitted changes, and only $rev would be judged; commit them first" >&2
  exit 2
fi
exec bash "$here/merge-gate.sh" "$rev"
