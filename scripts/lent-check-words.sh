# The words that run a change's check on a lent builder, after
# `nix-offload there`, sourced by scripts/lent-check.sh, which runs them,
# and by scripts/lent-check-gate.sh, which takes only a pass nix-offload
# kept for these very words. As scripts/host-test-words.sh's are, every
# word is a plain one and the program is the system's bash by its store
# path, so the agent fence lets the call out from a tree the session
# holds, and a gate working them out again from this machine gets the
# same words, so long as the system's bash hasn't moved.
#
# lent_check_words BASE fills the array `words`: the system's bash,
# copied up by its store folder, then scripts/lent-check-run.sh at the
# commit with BASE, the commit the change was cut from, whose changes
# since are the ones its tests are chosen by. The bash is found as
# host_test_tool finds it, in the account's profile, then the system's,
# or in HOST_TEST_PROFILES's folders in their place, never on PATH.
# shellcheck shell=bash

# shellcheck source=host-test-words.sh
source "$(dirname "${BASH_SOURCE[0]}")/host-test-words.sh"

# Seconds the lender may take: an install, tsc, knip, the tests a change
# reaches and the load check, about 4 to 8 minutes on 3 December. A
# change that reaches every test took 1431 s for its first run alone on
# a lender others shared, and its reruns took it past 2400 s (lent-c18,
# 3 December), so the wall is an hour. It is outside the words the gate
# matches, which begin after `--`.
LENT_CHECK_SECONDS=3600

lent_check_words() {
  local base=${1:?lent_check_words BASE}
  local bash
  bash=$(host_test_tool bash) || { echo "lent-check-words: no bash in the profiles" >&2; return 2; }
  if [[ ! $base =~ ^[0-9a-f]{40}$ ]]; then
    echo "lent-check-words: $base isn't a commit's full id" >&2
    return 2
  fi
  words=(--never-ask --run --copy "$bash" --longest "$LENT_CHECK_SECONDS"
    -- "$bash/bin/bash" scripts/lent-check-run.sh "$base")
  local word
  for word in "${words[@]}"; do
    if [[ ! $word =~ $HOST_TEST_PLAIN ]]; then
      echo "lent-check-words: $word isn't a plain word, which the agent fence won't let out" >&2
      return 2
    fi
  done
}

# The words after `--` that lent_check_words filled, as the `"ran":[...]`
# a line of `nix-offload passed ran` holds for them, as host_test_ran
# says it for test:host's.
lent_check_ran() {
  host_test_ran
}
