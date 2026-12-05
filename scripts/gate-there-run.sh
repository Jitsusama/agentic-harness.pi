#!/usr/bin/env bash
# What a cloud room runs to judge a commit for a machine that is none.
# gate-there.sh sends this file's text there as the program of a
# `bash -c`, with origin's address and the commit as its two words, so a
# room needs no harness of its own to run it:
#
#   bash scripts/gate-there-run.sh URL SHA
#
# In a folder of its own under /tmp it checks the commit out from URL,
# installs its dependencies, as the checkout review_offer merge runs the
# gate in has them, and runs merge-gate.sh on it. The gate that runs is
# main's, laid out apart from the checkout, never the commit's own: a
# head that rewrote the gate would otherwise pass itself. The gate
# fetches the commit again into its own store, by its id, and judges
# only that. A commit origin doesn't hold can't be judged, so the branch
# is pushed first.
#
# The folder goes as this ends, however it ends. Under /tmp, since the
# tests the gate runs open Unix sockets under their temporary folder,
# and a longer path passes what a socket's may be.
set -euo pipefail

url=${1:?gate-there-run.sh URL SHA}
sha=${2:?gate-there-run.sh URL SHA}

# node, pnpm and gcc as a room's kit has them, else nixpkgs' own with
# its git, as gate-here.sh takes them for a run on a room. It starts
# itself again among them as it was started: from its text, as
# gate-there.sh sends it, or from its file.
if [[ -z ${GATE_THERE_INSIDE:-} ]] &&
  ! { command -v node > /dev/null && command -v pnpm > /dev/null && command -v gcc > /dev/null; }; then
  again=(bash "$0")
  if [[ -n ${BASH_EXECUTION_STRING:-} ]]; then
    again=(bash -c "$BASH_EXECUTION_STRING" "$0")
  fi
  GATE_THERE_INSIDE=1 exec nix shell --option tarball-ttl 86400 \
    nixpkgs#nodejs_24 nixpkgs#pnpm nixpkgs#gcc nixpkgs#git -c "${again[@]}" "$url" "$sha"
fi

echo "gate-there-run: judging $sha on $(hostname 2> /dev/null || echo a machine with no name)"
tree=$(mktemp -d /tmp/gate-there.XXXXXX)
# A test can leave a folder it took its own write bit from.
trap 'chmod -R u+w "$tree" 2> /dev/null || true; rm -rf "$tree"' EXIT
git init -q "$tree/head"
cd "$tree/head"
git remote add origin "$url"
if ! git fetch -q --no-tags origin main; then
  echo "gate-there-run: $url gave no main to take the gate from, so nothing judged $sha." >&2
  exit 1
fi
main=$(git rev-parse FETCH_HEAD)
if ! git fetch -q --no-tags origin "$sha"; then
  echo "gate-there-run: $url holds no commit $sha, so nothing judged it. Push its branch, then ask again." >&2
  exit 1
fi
git checkout -q --detach "$sha"
mkdir "$tree/gate"
git archive "$main" scripts | tar -x -C "$tree/gate"
if ! pnpm install --frozen-lockfile > "$tree/install.log" 2>&1; then
  tail -n 20 "$tree/install.log" >&2
  echo "gate-there-run: the dependencies of $sha didn't install, so nothing judged it." >&2
  exit 1
fi
# The gate keeps its store and its checkouts under pi's state folder,
# which the fence the node runs this in keeps read-only: the first run
# asked from optimus ended there, on 5 December. So its state is this
# run's own, in the folder that goes with it; nothing of it is read by
# a later run, since a room keeps no pass.
#
# GATE_THERE_JUDGING is said to the gate, so one that finds itself on no
# room after all refuses rather than asks for a room again, and again
# from there.
XDG_STATE_HOME="$tree/state" GATE_THERE_JUDGING=1 \
  bash "$tree/gate/scripts/merge-gate.sh" "$sha"
