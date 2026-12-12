#!/usr/bin/env bash
# The harness's merge gate. review_offer merge runs it with the head's full
# commit, from a checkout of the harness with its dependencies installed,
# as the `review.merge.gates` entry for github:Jitsusama/agentic-harness.pi:
#
#   bash ~/.local/share/pi-packages/github.com/Jitsusama/agentic-harness.pi/current/scripts/merge-gate.sh
#
# First it runs Biome's check (what `pnpm lint` runs) over every file the
# head changes, read from that very commit, so formatting and lint are
# judged here at merge whatever machine the change was written on. On
# 15 November #1620 came from the work Mac, whose security software stops
# Biome while its wrapper exits 0, so its lint passed without running and
# main failed `pnpm lint` for every branch cut from it. Only the change's
# own files count, so a fault already on main refuses nothing new.
#
# Next it holds the counts that only fall: long files and crowded folders
# that don't say why, linter suppressions, and lines that name what
# builds on the package. Their package rules ran
# only under a whole pnpm test, since nothing imports them, so by
# 23 November 35 long files and 5 crowded folders sat past an empty list
# with no change refused. Here main's copy of each rule judges the tree
# the merge would make, and each of its lists may only shrink against
# main's, so a head can't loosen a rule or raise its own list to pass, and
# a line main took off since the branch was cut stays off. Then it hands
# the commit to lent-check-gate.sh beside it, which runs the type check,
# knip, changed tests and load check at that commit, and that to
# host-gate.sh, which runs the whole of test:host for anything pi hosts
# run. A refusal says what clears it.
#
# All of that runs on a cloud room. On any other machine, the desktop and
# a Mac among them, it judges nothing itself: gate-there.sh has a room run
# main's copy of this gate on the commit and its answer is the gate's,
# so no machine a person works at checks, builds or borrows a builder
# for a merge.
set -euo pipefail

sha=${1:?Name the commit to merge: merge-gate.sh SHA}
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# Before anything this machine's bash or checkout is asked for, since a
# room's are what judge it.
# shellcheck source=gate-room.sh
source "$here/gate-room.sh"
if ! gate_on_room; then
  exec bash "$here/gate-there.sh" "$sha"
fi

# The changed files are read whole with mapfile -d, which came in bash 4.4;
# macOS's own bash is 3.2, and there it would fail on the first list.
if ((BASH_VERSINFO[0] < 4 || (BASH_VERSINFO[0] == 4 && BASH_VERSINFO[1] < 4))); then
  echo "merge-gate: bash $BASH_VERSION can't read the changed files whole, which needs bash 4.4." >&2
  echo "Run it with a newer bash, as the dev shell's, then merge again." >&2
  exit 1
fi

# shellcheck source=gate-objects.sh
source "$here/gate-objects.sh"
# The package's top is where its tools are installed, so where the gate
# reads the package from a folder (GATE_FOLDER) it goes there, from
# wherever in the checkout it was started. The folder must be the
# checkout's own still: every read of the checkout after this, origin's
# address first, is asked from there, and a repository begun in the
# folder would answer them in the checkout's place.
if [[ -n $GATE_FOLDER ]]; then
  if ! top=$(git rev-parse --show-toplevel 2> /dev/null) || ! cd "$top/$GATE_FOLDER" 2> /dev/null ||
    [[ $(git rev-parse --show-toplevel 2> /dev/null) != "$top" ]]; then
    echo "merge-gate: $PWD is in no checkout that holds the folder $GATE_FOLDER as its own, where the package and its installed tools are, so $sha can't be judged from it." >&2
    echo "Run it from a checkout of the branch rebased on origin/main." >&2
    exit 1
  fi
fi
biome="$PWD/node_modules/.bin/biome"
vitest="$PWD/node_modules/.bin/vitest"
# The rules whose counts only fall, each with its shrink-only list and how
# the rule reads the list's lines: whole, a path each, or a path and its
# count.
code=tests/package/code
rules=(
  "$code/every-long-file-says-why.test.ts $code/long-files-waiting.txt whole"
  "$code/linters-stay-on.test.ts $code/suppressions-waiting.txt counted"
  "$code/names-stay-out.test.ts $code/names-waiting.txt counted"
)
counts=()
for each in "${rules[@]}"; do
  read -r rule _ <<< "$each"
  counts+=("$rule")
done
# What the rules import of the package's own, judged as they are.
helpers=(tests/package/code/package-files.ts)
# Biome finds no nested config in a copy whose path passes through some
# folders, wherever on the path they sit: .git, .cache, .turbo and more
# (found by trying Biome 2.5.15, 27 November). There it judges every file
# by the root config alone, which pnpm lint in the checkout doesn't. A pi
# session's TMPDIR is under ~/.cache, and a state folder could be too, so
# the place the copies go is tried with one only a nested config faults,
# rather than against a list Biome may grow, and the gate refuses where
# Biome reads none.
# Biome fails for more than a fault (a config it can't load, a crash), and
# where it processes no file at all the real runs below, which pass on
# unmatched files, would judge nothing. So the place must show both: a
# file the root config faults is named as faulted, and so is one only
# lib/'s config faults. Each run is the real runs' own, flags and all.
# A Biome that faults not even the root's file judges nothing anywhere,
# so it's told apart.
faults() {
  local said
  if said=$(cd "$1" && "$biome" check --vcs-enabled=false --no-errors-on-unmatched \
    --colors=off -- "$2" 2>&1); then
    return 1
  fi
  [[ $said == *"$2"* ]]
}
reads_nested() {
  local probe=$1/probe read=1
  mkdir -p "$probe/lib"
  printf '{ "formatter": { "indentStyle": "tab" } }\n' > "$probe/biome.jsonc"
  printf '{ "root": false, "formatter": { "indentStyle": "space" } }\n' \
    > "$probe/lib/biome.jsonc"
  printf 'export function spaced(): number {\n  return 1;\n}\n' > "$probe/spaced.ts"
  printf 'export function tabbed(): number {\n\treturn 1;\n}\n' > "$probe/lib/tabbed.ts"
  if ! faults "$probe" spaced.ts; then
    read=2
  elif faults "$probe" lib/tabbed.ts; then
    read=0
  fi
  rm -rf "$probe"
  return "$read"
}
# The copies are made beside the gate's object store, not under TMPDIR:
# a session's TMPDIR is its quest's, which every fenced session on that
# quest can write, so one could change a file or the rules' config
# between the gate writing it and Biome or vitest reading it. The trap is
# set before the first copy, so an interrupt mid-probe leaves none behind.
scratch=""
trap 'rm -rf "$scratch"' EXIT
# What mkdir or mktemp says goes out with the refusal, since a full disk
# or a missing folder is cleared another way than the fence is. It goes
# through shown, the room's name too, since XDG_STATE_HOME may hold any
# character.
room=$gate_home/scratch
if ! made=$( (umask 077 && mkdir -p "$room") 2>&1) ||
  ! made=$(mktemp -d "$room/merge-gate.XXXXXX" 2>&1); then
  {
    echo "$made"
    echo "merge-gate: no folder could be made under $room, so nothing can be copied out to judge."
    echo "Run it where pi's state folder can be written, outside the agent fence, as review_offer merge does."
  } | shown >&2
  exit 1
fi
scratch=$made
# A checkout with no Biome is refused below, saying so.
if [[ -x $biome ]]; then
  probed=0
  reads_nested "$scratch" || probed=$?
  if [[ $probed == 2 ]]; then
    echo "merge-gate: Biome faulted not even a file it should in a copy under $room, so it can't be trusted to judge any." >&2
    echo "Check that $biome runs here, as security software can stop it while it exits 0, then merge again." >&2
    exit 1
  elif [[ $probed != 0 ]]; then
    echo "merge-gate: Biome judges no file by its nested config in a copy under $room, so it can't judge files as pnpm lint would." >&2
    echo "Set XDG_STATE_HOME to a folder outside any .git or .cache folder and outside every folder the agent fence lets sessions write, then merge again." >&2
    echo "It moves where host-gate finds the hosts' runtime link and the runs nix-offload kept too, so set PI_HOST_RUNTIME to the link the hosts run from, and run scripts/host-test-there.sh under the same XDG_STATE_HOME." >&2
    exit 1
  fi
fi

# GIT_ATTR_SOURCE, which keeps the tree's attributes out of what's judged
# below, came in git 2.42, and an older git would ignore it unsaid. It is
# asked before gate_objects, whose own floor is 2.36, so an older git is
# told the newer git this gate needs, before anything is fetched.
version=$(git --version)
if [[ ! $version =~ ^git\ version\ ([0-9]+)\.([0-9]+) ]]; then
  echo "merge-gate: can't read which git this is from \"$version\"." >&2
  exit 1
fi
if ((10#${BASH_REMATCH[1]} < 2 || (10#${BASH_REMATCH[1]} == 2 && 10#${BASH_REMATCH[2]} < 42))); then
  echo "merge-gate: $version can't keep attributes out of what it judges, which needs git 2.42." >&2
  echo "Merge from a machine with a newer git." >&2
  exit 1
fi

gate_objects merge-gate "$sha"
# The commit as it was named, for a command a refusal prints, and as a
# line says it: with the folder's own commit after it where the gate
# reads the package from a folder.
asked=$sha
sha+=$(gate_as)
# What's judged is read and merged in a repository of the gate's own, made
# from no template and borrowing the gate's hashed objects, so nothing the
# checkout or the person set can shape it. A merge driver, even one named
# for git's own text merge, replaces the built-in merge wherever it's set,
# and no setting turns the checkout's info/attributes off, so pinning each
# setting would always leave one more. Here no config but the new
# repository's is read, the global and system files shut out, and every
# GIT_ variable the gate was given (a config, a graft file, a replace base,
# a folder) unset rather than a named few, as gate-objects.sh says. Only
# commits are named, by their ids, and no ref, replacement or graft is
# there, so every commit's contents are read here. Parents are read from
# the commits, never a commit-graph, since a graph is never checked
# against the commits it names. The rules run under the same, so none of
# their own git reaches the checkout.
judging="$scratch/judging"
clean git init -q --template= "$judging"
echo "$gate_store/objects" > "$judging/.git/objects/info/alternates"

# The files judged come from an index of the gate's own, not git archive,
# which leaves out whatever .gitattributes marks export-ignore and so would
# hide those files from every check here. It holds the head's files for
# Biome, then the merge's for the counts. No attributes are read, the tree's
# or the person's, so none (an encoding, a filter) changes a file from the
# blob code-health reads, and a link is written as a file holding its
# target, so none reaches outside the copy.
empty_tree=4b825dc642cb6eb9a060e54bf8d69288fbee4904
unattributed() {
  clean GIT_ATTR_SOURCE=$empty_tree GIT_ATTR_NOSYSTEM=1 \
    GIT_INDEX_FILE="${index:-$judging/.git/index}" \
    git -C "$judging" -c core.attributesFile=/dev/null -c core.commitGraph=false "$@"
}
gate_index() {
  index="$scratch/index" unattributed -c core.symlinks=false "$@"
}
# Main's tree, so the run by main's config reads main's own plugins.
main_index() {
  index="$scratch/main-index" unattributed -c core.symlinks=false "$@"
}
gate_index read-tree "$head_id"
base=$(unattributed merge-base "$main_id" "$head_id")

# The Biome this checkout installed must be the one the head pins, or it
# could pass what the pinned one faults. The version is the head's to
# write, so it's compared as written, since one that differs from the
# installed version only by a control or bidi character is still another
# version, and printed only through shown.
pinned=$(unattributed cat-file blob "$head_id:package.json" |
  jq -r '.devDependencies["@biomejs/biome"] // empty')
if [[ ! -x $biome ]]; then
  echo "merge-gate: $PWD has no Biome installed, so $sha's formatting and lint can't be judged." >&2
  echo "Run pnpm install --frozen-lockfile in that checkout, then merge again." >&2
  exit 1
fi
installed=$("$biome" --version | awk '{print $NF}')
if [[ $installed != "$pinned" ]]; then
  echo "merge-gate: $PWD has Biome $installed installed, but $sha pins $(shown <<< "${pinned:-none}")." >&2
  echo "Check out $asked there and run pnpm install --frozen-lockfile, then merge again." >&2
  exit 1
fi

# What Biome reads, of what the change adds or modifies. The diff is its
# own step, so a diff that fails stops the gate rather than passing as a
# change that touches nothing. Paths are read whole with -z, since git
# quotes an odd name without it, and a quoted name is one checkout-index
# can't find.
unattributed diff -z --name-only --diff-filter=d "$base" "$head_id" -- \
  '*.ts' '*.mts' '*.cts' '*.tsx' '*.js' '*.mjs' '*.cjs' '*.jsx' \
  '*.json' '*.jsonc' '*.css' > "$scratch/changed-files"
mapfile -d '' -t files < "$scratch/changed-files"
# Biome's config is any biome.json or biome.jsonc, at the root or nested in
# a folder, where it rules that folder's files, and at the root a
# .biome.json or .biome.jsonc where neither plain name is. A pathspec's *
# crosses folders, so these name every such file at any depth, and only
# those; a dotted one nested, which Biome doesn't read, goes out unread.
config_names=(biome.json biome.jsonc .biome.json .biome.jsonc
  '*/biome.json' '*/biome.jsonc' '*/.biome.json' '*/.biome.jsonc')
# Whether main holds a root config, by any name Biome reads, so a run by
# main's configs judges by main's rules rather than Biome's defaults.
main_configured() {
  local name
  for name in biome.json biome.jsonc .biome.json .biome.jsonc; do
    if unattributed cat-file -e "$main_id:$name" 2> /dev/null; then return 0; fi
  done
  return 1
}
# Whether Biome's output ($1) faults one of the files after it, on a line
# that opens with the file's path as Biome's diagnostics do: "path:line"
# or "path lint". A path quoted inside a config error's frame is indented,
# so it doesn't count. Each file is matched whole as a prefix, since a
# path may hold a space or a colon of its own.
names_any() {
  local said=$1 line file
  shift
  while IFS= read -r line; do
    for file in "$@"; do
      if [[ $line == "$file:"* || $line == "$file "* ]]; then return 0; fi
    done
  done <<< "$said"
  return 1
}
is_config() {
  [[ ${1##*/} == biome.json || ${1##*/} == biome.jsonc ||
    ${1##*/} == .biome.json || ${1##*/} == .biome.jsonc ]]
}
# Whether Biome's output ($1) faults one of the configs after it by a rule
# lint:fix mends: its formatting, a lint or an assist. A config that won't
# load is named by its absolute path, under deserialize, so it never
# matches here.
config_faulted() {
  local said=$1 line file
  shift
  while IFS= read -r line; do
    for file in "$@"; do
      if [[ $line == "$file format "* || $line == "$file:"*" lint/"* ||
        $line == "$file:"*" assist/"* ]]; then return 0; fi
    done
  done <<< "$said"
  return 1
}
# Whether the change touches a config, one it removes included, since
# removing a nested config loosens its folder as surely as editing it. A
# GritQL plugin counts too: a config loads its rules, so editing one
# loosens lint as surely as editing the config that names it.
unattributed diff -z --name-only "$base" "$head_id" -- "${config_names[@]}" '*.grit' \
  > "$scratch/changed-configs"
config_changed=0
if [[ -s $scratch/changed-configs ]]; then config_changed=1; fi
# The changed files that aren't configs, which a plugin-only change leaves
# empty, and the configs the run checks.
others=()
configs=()
for file in ${files[@]+"${files[@]}"}; do
  if is_config "$file"; then configs+=("$file"); else others+=("$file"); fi
done
gate_index ls-files -z -- "${config_names[@]}" > "$scratch/head-configs"
mapfile -d '' -t head_configs < "$scratch/head-configs"
# A change to a config or a plugin has Biome load every config the head
# holds, and so every plugin they name, by checking each config too: a
# plugin is no file it judges, so a plugin that won't compile would
# otherwise pass unloaded, and fail every lint after it on main.
judged=(${files[@]+"${files[@]}"})
# Whether $1 is among the paths after it, each compared whole.
among() {
  local want=$1 path
  shift
  for path in "$@"; do
    if [[ $path == "$want" ]]; then return 0; fi
  done
  return 1
}
if [[ $config_changed == 1 ]]; then
  for file in ${head_configs[@]+"${head_configs[@]}"}; do
    if ! among "$file" ${configs[@]+"${configs[@]}"}; then
      judged+=("$file")
      configs+=("$file")
    fi
  done
fi
# Biome's output is matched to the files it judges a line at a time, so a
# name holding a newline would match no line, and a fault in it would
# read as a run that couldn't judge. Such a name is refused here instead,
# quoted as printf %q quotes it, so its newline shows as \n, not a break.
for file in ${judged[@]+"${judged[@]}"}; do
  if [[ $file == *$'\n'* ]]; then
    echo "merge-gate: $sha has Biome judge a file whose name holds a newline, which its output can't be matched to:" >&2
    printf '  %q\n' "$file" | shown >&2
    echo "Rename it without the newline in a checkout of the branch, push, and merge the new head." >&2
    exit 1
  fi
done
if [[ ${#judged[@]} -gt 0 ]]; then
  tree="$scratch/changed"
  mkdir "$tree"
  # Every config the head holds goes out, so its run reads each folder's as
  # pnpm lint at the head would. Each goes out once: named again as a
  # changed file, checkout-index would find the copy it just wrote and
  # refuse the whole checkout.
  gate_index checkout-index --prefix="$tree/" -- \
    ${head_configs[@]+"${head_configs[@]}"} ${others[@]+"${others[@]}"}
  # Biome loads a config's GritQL plugins before it judges anything, so
  # they go out too, changed or not; none is among the files above. A file
  # a config extends by another name doesn't go out yet, so a config that
  # extends one fails to load here, and says so.
  gate_index ls-files -z -- '*.grit' > "$scratch/grits"
  mapfile -d '' -t plugins < "$scratch/grits"
  if [[ ${#plugins[@]} -gt 0 ]]; then
    gate_index checkout-index --prefix="$tree/" -- "${plugins[@]}"
  fi
  set +e
  # The paths follow --, so a file named like an option is read as a file.
  said=$(cd "$tree" && "$biome" check --vcs-enabled=false --no-errors-on-unmatched --colors=off \
    -- "${judged[@]}" 2>&1)
  checked=$?
  set -e
  if [[ $checked != 0 ]]; then
    shown <<< "$said" >&2
    # Biome fails the same way where the head's config or a plugin won't
    # load, which lint:fix can't mend, and names the config as it says
    # why; so only a file that isn't a config, named, or a config's own
    # formatting or lint, is a fault lint:fix can mend.
    if names_any "$said" ${others[@]+"${others[@]}"} ||
      config_faulted "$said" ${configs[@]+"${configs[@]}"}; then
      echo "merge-gate: Biome faults ${#judged[@]} file(s) at $sha, as pnpm lint would." >&2
      echo "Run pnpm lint:fix in a checkout of the branch, commit what it changes, push, and merge the new head." >&2
    else
      echo "merge-gate: Biome couldn't judge the ${#judged[@]} file(s) at $sha by its own config and plugins; above says why." >&2
      echo "Fix what it names in a checkout of the branch, run pnpm lint, push, and merge the new head." >&2
    fi
    exit 1
  fi
  echo "merge-gate: Biome passes the ${#judged[@]} file(s) it judges at $sha"

  # A head judges itself by its own config, as pnpm lint at the head would,
  # so a change that loosens a rule passes its own check. It may mean to,
  # so it isn't refused, but the files main's config would fault are
  # named, for whoever merges to see what the change lets through. Main's
  # own config is read, not the merge-base's, so a rule main tightened
  # since the cut counts and one it loosened isn't blamed on the change.
  # Every config there is main's, nested ones too, and none of the head's,
  # so a config the head adds or edits in a folder can't stand in for
  # main's there.
  if [[ $config_changed == 1 && ${#others[@]} -gt 0 ]] && main_configured; then
    before="$scratch/before"
    mkdir "$before"
    gate_index checkout-index --prefix="$before/" -- "${others[@]}"
    # Main's configs and main's plugins, which its configs load as the
    # head's load its own, go out through an index of main's tree.
    main_index read-tree "$main_id"
    main_index ls-files -z -- "${config_names[@]}" > "$scratch/main-configs"
    mapfile -d '' -t main_configs < "$scratch/main-configs"
    main_index checkout-index --prefix="$before/" -- "${main_configs[@]}"
    main_index ls-files -z -- '*.grit' > "$scratch/main-grits"
    mapfile -d '' -t main_plugins < "$scratch/main-grits"
    if [[ ${#main_plugins[@]} -gt 0 ]]; then
      main_index checkout-index --prefix="$before/" -- "${main_plugins[@]}"
    fi
    if ! (cd "$before" && "$biome" check --vcs-enabled=false --no-errors-on-unmatched \
      --colors=off -- "${others[@]}" > "$scratch/before.said" 2>&1); then
      # Biome fails the same way when it can't load the config at all, so
      # only a run that faults a changed file is called a loosening.
      if names_any "$(< "$scratch/before.said")" "${others[@]}"; then
        echo "merge-gate: $sha changes Biome's config, and main's config faults what it lets through:" >&2
        shown < "$scratch/before.said" >&2
        echo "merge-gate: so the change loosens a rule for these files, or main tightened one since the cut; that passes, said here." >&2
      else
        echo "merge-gate: $sha changes Biome's config, and Biome couldn't judge its files by main's config:" >&2
        shown < "$scratch/before.said" >&2
        echo "merge-gate: so what the change lets through goes unnamed; that passes, said here." >&2
      fi
    fi
  fi
fi
# A change to the config or a plugin alone leaves every file the gate
# judges as main has it, and main's config passes those, so nothing it
# lets through can be named yet: a later change brings that, and passes by
# the rule this one loosened. So the config it changes is named, for
# whoever merges. pnpm lint judges more kinds of file than the gate does,
# so the notice speaks only for the gate's.
if [[ $config_changed == 1 && ${#others[@]} -eq 0 ]]; then
  mapfile -d '' -t configs_changed < "$scratch/changed-configs"
  echo "merge-gate: $sha changes Biome's config or plugins, which load, and no file the gate judges, so nothing a rule it loosens lets through can be named yet; that passes, said here:" >&2
  # printf %q escapes control characters but not the bidi ones, so the
  # names go through shown too.
  printf '  %q\n' "${configs_changed[@]}" | shown >&2
fi

if [[ ! -x $vitest ]]; then
  echo "merge-gate: $PWD has no vitest installed, so $sha's counts can't be judged." >&2
  echo "Run pnpm install --frozen-lockfile in that checkout, then merge again." >&2
  exit 1
fi

# A head's own packages would stand before the checkout's, and the rules
# would import its vitest rather than the one installed. A Mac's disk
# takes Node_Modules for node_modules, so any case is refused. Paths are
# read whole with -z, since a name git quotes opens with a quote, which
# would hide a node_modules folder at the root.
unattributed ls-tree -r -z --name-only "$head_id" > "$scratch/tracked"
if grep -qizE '(^|/)node_modules(/|$)' "$scratch/tracked"; then
  echo "merge-gate: $sha tracks files under a node_modules folder, which would stand before the installed packages." >&2
  echo "Remove them from the branch, push, and merge the new head." >&2
  exit 1
fi

# The counts judge what lands, the merge of main and the head, rather than
# the head as it was cut. On 24 November #2114 took a line off the long
# list, and every head cut before it still listed that line, so the gate
# refused four with nothing of their own raised. The merge drops the line
# main took off, and it keeps whatever main fixed since, so a head can't
# bring back a count main lowered. Attributes or a driver would shape the
# merge (a list merged as a union keeps a line main took off), so none is
# read, as for the index.
set +e
merged=$(unattributed merge-tree --write-tree --name-only --no-messages "$main_id" "$head_id" \
  2> "$scratch/merging")
merging=$?
set -e
if [[ $merging == 1 ]]; then
  # Past the tree's id, each file that conflicts, quoted as git quotes it.
  if [[ $merged == *$'\n'* ]]; then shown <<< "${merged#*$'\n'}" >&2; fi
  echo "merge-gate: $sha doesn't merge cleanly with main, so what it would land can't be judged." >&2
  echo "Rebase the branch on origin/main, push, and merge the new head." >&2
  exit 1
elif [[ $merging != 0 ]]; then
  shown < "$scratch/merging" >&2
  echo "merge-gate: git can't write the tree $sha's merge with main would make; above says why." >&2
  exit 1
fi
gate_index read-tree "${merged%%$'\n'*}"

# That tree whole, its rules swapped for main's, so nothing of the head's
# decides how it's judged. Only a rule main doesn't have yet, as when it
# first comes in, is the head's own; one neither has refuses.
whole="$scratch/whole"
gate_index checkout-index -a --prefix="$whole/"
for rule in "${counts[@]}" "${helpers[@]}"; do
  if unattributed cat-file -e "$main_id:$rule" 2> /dev/null; then
    rm -rf "${whole:?}/$rule"
    # A link the head put where one of the rule's folders was is a file
    # here, which gives way to the folder.
    at=$(dirname "$rule")
    while [[ $at != . ]]; do
      if [[ -e $whole/$at && ! -d $whole/$at ]]; then rm -f "${whole:?}/$at"; fi
      at=$(dirname "$at")
    done
    mkdir -p "$(dirname "$whole/$rule")"
    unattributed cat-file blob "$main_id:$rule" > "$whole/$rule"
  elif [[ ! -f $whole/$rule ]]; then
    echo "merge-gate: neither main nor $sha has $rule, so the count it holds can't be judged." >&2
    echo "Rebase the branch on origin/main, push, and merge the new head." >&2
    exit 1
  fi
done

# Each list's lines against main's, read as its rule reads them, trimmed
# and past comments: a whole line as one path, or "path count". A line main
# lacks, or a count above main's, raises the list, and a counted line that
# isn't a path and a count above 0 is refused as it stands. A list whose
# rule main doesn't have yet, as when it first comes in, is the head's;
# once main has the rule, a list main lacks is an empty one.
raised=""
for each in "${rules[@]}"; do
  read -r rule list shape <<< "$each"
  main_list=""
  if unattributed cat-file -e "$main_id:$list" 2> /dev/null; then
    main_list=$(unattributed cat-file blob "$main_id:$list")
  elif ! unattributed cat-file -e "$main_id:$rule" 2> /dev/null; then
    continue
  fi
  head_list=""
  if [[ -f $whole/$list ]]; then head_list=$(< "$whole/$list"); fi
  raised+=$(awk -v list="$list" -v paths="$([[ $shape == whole ]] && echo 1 || echo 0)" '
    { sub(/^[[:space:]]+/, ""); sub(/[[:space:]]+$/, "") }
    /^#/ || $0 == "" { next }
    paths { key = $0; n = 1 }
    !paths { key = $1; n = NF > 1 ? $2 : 1 }
    FNR == NR { main[key] = n; next }
    !paths && (NF != 2 || $2 !~ /^[1-9][0-9]*$/) {
      print list ": \"" $0 "\" is not a path and a count above 0"
      next
    }
    n + 0 > main[key] + 0 { print list ": " key " " n ", main has " main[key] + 0 }
  ' <(echo "$main_list") <(echo "$head_list"))$'\n'
done
raised=$(sed '/^$/d' <<< "$raised")
if [[ -n $raised ]]; then
  shown <<< "$raised" >&2
  echo "merge-gate: $sha raises a list that only shrinks, above main's." >&2
  echo "Fix the code the line names rather than listing it, push, and merge the new head." >&2
  exit 1
fi

# The rules run under a config written here rather than the head's, with
# the checkout's packages, and import nothing but vitest and node's own.
# Each walks the whole tree, which takes past vitest's 5 seconds on a busy
# machine, so a test may take five minutes before it counts as failed.
ln -s "$PWD/node_modules" "$whole/node_modules"
config="$scratch/counts.config.mjs"
{
  echo "export default { cacheDir: '$scratch/cache', test: { include: ["
  printf "'%s'," "${counts[@]}"
  echo "], testTimeout: 300000 } };"
} > "$config"
set +e
said=$(clean "$vitest" run --config "$config" --root "$whole" --color=false 2>&1)
counted=$?
set -e
if [[ $counted != 0 ]]; then
  shown <<< "$said" >&2
  echo "merge-gate: main's count rules refuse $sha merged with main, or couldn't run on it; above says which." >&2
  echo "Do what it says in a checkout of the branch rebased on origin/main, run pnpm exec vitest run ${counts[*]}, push, and merge the new head." >&2
  echo "Where main alone fails them, main is fixed first." >&2
  exit 1
fi
echo "merge-gate: no count that only falls has risen at $sha"

# exec replaces this shell, so its EXIT trap would never run: the head's
# copy goes first. The next gate is given the commit judged here, not the
# name it was asked by, so a branch that moves in between can't have it
# read another head.
rm -rf "$scratch"
trap - EXIT
exec bash "$here/lent-check-gate.sh" "$asked_id"
