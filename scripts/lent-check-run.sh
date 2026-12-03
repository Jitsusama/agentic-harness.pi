#!/usr/bin/env bash
# Runs a change's check where `nix-offload there --run` checked its commit
# out, on a lent builder, as scripts/lent-check-words.sh's words start it:
# the type check, knip, the tests the change reaches since BASE, as
# `pnpm check`'s `vitest run --changed` picks them, and the load check.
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
pnpm exec vitest run --changed "$base" --project unit --project process --passWithNoTests
pnpm load-check
echo "lent-check-run: passed" >&2
