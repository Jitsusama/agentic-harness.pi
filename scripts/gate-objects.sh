# shellcheck shell=bash
# What the merge gates judge, read only from objects git hashed as they
# came in. merge-gate.sh, lent-check-gate.sh and host-gate.sh source it,
# and gate_objects sets main_id and head_id, each found whole in
# gate_store, and asked_id, the commit it was asked to judge; gate_as
# is what a gate's lines say after that commit's name.
#
# Git never rehashes an object it reads, so a loose object a strict
# session writes into the checkout's object folder under a commit's id
# says whatever it likes (ISXEG8, 27 November): a head made to hold
# main's tree and name main as its parent reads as no change at all, and
# both gates passed it. A fetch is the one read git checks, since
# index-pack hashes every object it takes in. So the gates keep a store
# of their own under pi's state folder, which the fence keeps read-only to
# every session, fetch into it what they judge, and read only from it.
# An object forged in the checkout then hashes to another id, the fetch
# says the commit wasn't sent, and the head is fetched from origin
# instead, or refused where origin doesn't have it.
#
# Main's id is asked of origin itself rather than read from the checkout's
# refs/remotes/origin/main, which a session can write between the gate's
# fetch and its read, and fetched by that id into the store.
#
# Each fetch writes a ref of the store's own, refs/gate/commits/<id>,
# which no session can write. A fetch updates a ref only once everything
# under it is there, so a ref names a commit held whole, never one a fetch
# cut short left half-made. A ref is named by its commit, never shared as
# "main", so two gates at once, on two mains, never move or lock each
# other's. The refs are also what a later fetch offers origin as had, so
# each brings only what's new rather than the whole history again, and
# what gc keeps.

# The folder of origin's repository that holds the package, with no
# slash at either end, or nothing while the package is the repository's
# top, as it is. Where it names one, gate_objects stands that folder in
# for the repository (gate_folder, below), so every gate reads, merges
# and checks out the package as its top, as where the two are one, and
# gate-there.sh names the folder to the room it asks. It is a word here
# rather than a variable a gate is given, so nothing in a gate's
# environment moves what it judges. The address gate-there.sh sends a
# room (its GATE_ORIGIN) is that repository's, so the two turn together.
GATE_FOLDER=

gate_home=${XDG_STATE_HOME:-$HOME/.local/state}/pi/agentic-harness.pi/merge-gate
gate_store=$gate_home/objects.git

# Every GIT_ variable the gate was given (a config, a graft file, a
# replace base, an object folder or its alternates) is unset for what
# reads the store, rather than a named few, since each could reach it.
# Bash's own list of the names, since compgen is missing from a bash
# built without completion, and the sweep would then shut out nothing.
inherited=()
for name in "${!GIT_@}"; do inherited+=(-u "$name"); done
unset name

# Git with none of that and no config but the repository's, and only the
# variables given before the command.
clean() {
  env ${inherited[@]+"${inherited[@]}"} GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 \
    GIT_NO_REPLACE_OBJECTS=1 "$@"
}

# Text a head chose (its file names, and what Biome, vitest or git say of
# them) as it may reach the terminal: every control character but a tab
# and a newline goes, escape included, so none can move the cursor,
# retitle the window or hide a line before it. The C1 controls go too, as
# a terminal may take U+009B for an escape and a bracket, and so do the
# bidi characters, the formatting ones and the implicit marks (U+200E,
# U+200F and U+061C), which can show a name's text reversed and hide what
# it says. What's said is UTF-8, so those are matched as their bytes,
# which no other character's encoding holds. Taking one out can join the
# bytes either side of it into another, as \302 then \302\200 then \233
# leaves \302\233, so each line is gone over again while any is left. A
# line nesting them deeper than eight passes take out is withheld whole,
# so a long one costs eight passes over it, not one for each level.
shown() {
  LC_ALL=C tr -d '\000-\010\013-\037\177' |
    LC_ALL=C awk '{
      for (passes = 0; passes < 8; passes++) {
        if (!gsub(/\302[\200-\237]|\342\200[\216\217\252-\256]|\342\201[\246-\251]|\330\234/, "")) break
      }
      if (/\302[\200-\237]|\342\200[\216\217\252-\256]|\342\201[\246-\251]|\330\234/) {
        $0 = "(a line nesting control or bidi characters too deep to show)"
      }
      print
    }'
}

# Git on the gate's own store, which holds no replacement or graft, and
# no ref but those its own fetches write.
stored() { clean git --git-dir="$gate_store" -c core.hooksPath=/dev/null "$@"; }

# Git asking origin, as the person signs in: their own config and the
# variables that sign in or reach the network stay, and every other GIT_
# variable goes, since one naming an object folder or its alternates
# would take objects from there unhashed.
signing_in() {
  local unset=() name
  for name in "${!GIT_@}"; do
    case $name in
      GIT_ASKPASS | GIT_SSH | GIT_SSH_COMMAND | GIT_SSH_VARIANT | GIT_TERMINAL_PROMPT | \
        GIT_CONFIG_GLOBAL | GIT_HTTP_* | GIT_PROXY_* | GIT_SSL_* | GIT_CURL_*) ;;
      *) unset+=(-u "$name") ;;
    esac
  done
  env ${unset[@]+"${unset[@]}"} GIT_NO_REPLACE_OBJECTS=1 \
    git --git-dir="$gate_store" -c core.hooksPath=/dev/null "$@"
}

# Fetches `id` into the store's ref `ref` from `from`, a URL or a
# repository's path, by the git that runs it. An id that isn't a ref's
# tip is sent by any upload-pack speaking protocol v2, git's default since
# 2.26 and GitHub's. From a URL the server's own upload-pack runs, since
# over SSH one the gate named would be the command the server runs, which
# GitHub refuses. From a path, the upload-pack runs here, in that
# repository, and would walk its grafts, replacements and commit-graph,
# sending a head's forged parents' objects rather than its own; git clears
# the variables that turn them off for it, so its command names them.
# With a fifth word, `again`, it asks for everything under `id` as a fresh
# clone would, rather than tell the server what the store has, since a
# store that lost objects still names the commits above them. It's a word
# rather than a variable so nothing in the gate's environment turns it on.
fetched() {
  local by=$1 from=$2 id=$3 ref=$4 again=${5:-} own=()
  # Only an absolute path is a repository here: a URL such as
  # git@github.com:o/r.git reads as a relative path too, and a folder a
  # session made under that name in the checkout would have the gate name
  # its own upload-pack to the server.
  if [[ $from == /* && -d $from ]]; then
    own=("--upload-pack=env GIT_GRAFT_FILE=/dev/null GIT_NO_REPLACE_OBJECTS=1 git -c core.commitGraph=false upload-pack")
  fi
  "$by" -c protocol.version=2 fetch -q --no-tags --no-write-fetch-head ${again:+--refetch} \
    ${own[@]+"${own[@]}"} \
    "$from" "+$id:$ref"
}

# Whether the store's ref `ref` names commit `id`, which only a fetch that
# brought everything under it writes.
holds() {
  local id=$1 ref=$2 named
  named=$(stored rev-parse --verify --quiet "$ref^{commit}") && [[ $named == "$id" ]]
}

# Whether the store is a repository git can read.
made() { stored rev-parse --git-dir > /dev/null 2>&1; }

# Whether every tree and file under commit `id` is in the store. A ref is
# written only by a fetch that brought them all, but a store can lose
# objects after, and one held without them is fetched again rather than
# judged from what's left.
whole() {
  local id=$1 listed checked
  listed=$(stored ls-tree -r --full-tree --format='%(objecttype) %(objectname)' "$id" 2> /dev/null) ||
    return 1
  checked=$(awk '$1 == "blob" { print $2 }' <<< "$listed" | stored cat-file --batch-check) ||
    return 1
  ! grep -q ' missing$' <<< "$checked"
}

# Whether the store is made once another gate's init, which this one's
# lost the race to, has had time to finish: about two seconds. Only a
# store folder that's there is waited for, since an init that lost a race
# lost it to one that had made the folder, and an init that failed with
# no folder made, as in a folder that can't be written, is refused at
# once.
made_by_another() {
  local _
  [[ -d $gate_store ]] || return 1
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    made && return 0
    sleep 0.2
  done
  return 1
}

# A commit of the gate's own making that holds `tree`, on `parent` or on
# nothing. Who made it and when are fixed, so the same tree on the same
# parent is the same commit whichever gate makes it, and a gate handed
# the commit asked judges the very one the gate before it did. `clean`
# reads no config but the store's, so nothing signs it, and it is given
# no ref: gc may take it, and the next gate makes it again.
folded() {
  local tree=$1 parent=${2:-}
  clean GIT_AUTHOR_NAME=merge-gate GIT_AUTHOR_EMAIL=merge-gate@localhost \
    GIT_AUTHOR_DATE='@0 +0000' GIT_COMMITTER_NAME=merge-gate \
    GIT_COMMITTER_EMAIL=merge-gate@localhost GIT_COMMITTER_DATE='@0 +0000' \
    git --git-dir="$gate_store" -c core.hooksPath=/dev/null commit-tree \
    ${parent:+-p "$parent"} -m "$GATE_FOLDER, as a repository's top" "$tree"
}

# The tree GATE_FOLDER names in `id`, a commit or a tree, or nothing
# where it holds no such folder. The entry's own kind is read, never
# the kind of the object its id names: a submodule's entry gives
# whatever id its writer likes, a tree's among them, and git checks none
# of it, so a head holding the folder as a submodule at main's own
# folder tree would read as the package unchanged. A link or a file
# there, or part-way down to it, is no folder either.
folder_of() {
  local id=$1 entry
  entry=$(stored ls-tree --format='%(objectmode) %(objectname)' "$id" -- "$GATE_FOLDER") &&
    [[ $entry =~ ^040000\ [0-9a-f]+$ ]] && echo "${entry#* }"
}

# The tree two commits merge to, on the first line git says, as
# merge-gate.sh merges for its counts: no attributes or driver shape it.
# It ends 1 where the two conflict, having still said a tree, and past 1
# where git couldn't merge them, saying why.
merged_of() {
  clean GIT_ATTR_SOURCE=4b825dc642cb6eb9a060e54bf8d69288fbee4904 GIT_ATTR_NOSYSTEM=1 \
    git --git-dir="$gate_store" -c core.hooksPath=/dev/null -c core.attributesFile=/dev/null \
    -c core.commitGraph=false merge-tree --write-tree --no-messages "$1" "$2"
}

# Refuses, as `gate`, a head whose package lands other than as the gate
# judges it. What merges is the whole repository, where git follows a
# file across the folder's edge: a head that edits a file beside the
# folder, which main has since moved into it, lands that edit in the
# package, and the folder's own commits `made_main` and `made_head`
# show none of it. So the folder in the merge of main and the commit
# asked must be the very tree the two made commits merge to. Rebased on
# main the head holds main's moves, and the two are one. A merge that
# conflicts only beside the folder still says the folder's tree. Made
# commits that conflict where the whole repository's merge does too
# are left to the gates as a head that conflicts with no folder named
# is: merge-gate.sh refuses it in its own words, and the two after it,
# which merge nothing, judge the head alone. Made commits that conflict
# where the repository's merge is clean land other than as judged, as
# where main changed a file the head moved out of the folder.
lands_as_judged() {
  local gate=$1 made_main=$2 made_head=$3 judged lands="" ended=0 landed=0
  judged=$(merged_of "$made_main" "$made_head") || ended=$?
  if ((ended <= 1)); then
    lands=$(merged_of "$main_id" "$head_id") || landed=$?
    if ((landed > 1)); then ended=$landed; fi
  fi
  if ((ended > 1)); then
    echo "$gate: git couldn't merge $asked_id with main to see what lands under $GATE_FOLDER (it ended $ended); above says why." >&2
    if [[ $ended == 129 ]]; then
      echo "That merge needs git 2.38: merge from a machine with a newer git." >&2
    fi
    exit 1
  fi
  [[ $ended != 1 || $landed != 1 ]] || return 0
  if [[ $ended == 1 || $(folder_of "${lands%%$'\n'*}") != "${judged%%$'\n'*}" ]]; then
    echo "$gate: $asked_id merges with main to another $GATE_FOLDER than its own changes there make, as where a file crossed the folder's edge on one side and changed on the other, so what would land can't be judged." >&2
    echo "Rebase the branch on origin/main, push, and merge the new head." >&2
    exit 1
  fi
}

# What `id` holds beside GATE_FOLDER, at each folder on the way down to
# it, that reaches into the package wherever the whole repository is
# checked out, a line each: `twin NAME` for a name that differs from the
# folder's only by case, which a Mac's disk writes into the folder
# itself; `modules NAME` for a node_modules folder, in any case, where
# node looks for what the package's own install lacks; and `attributes`
# with the entry of each .gitattributes, whose patterns git applies to
# every file beneath it.
beside_folder() {
  local id=$1 at="" part rows
  local -a parts
  IFS=/ read -ra parts <<< "$GATE_FOLDER"
  for part in "${parts[@]}"; do
    rows=$(stored -c core.quotePath=false ls-tree "$id" ${at:+-- "$at/"}) || return 1
    awk -F'\t' -v at="$at" -v part="$part" '
      {
        name = at == "" ? $2 : substr($2, length(at) + 2)
        low = tolower(name)
      }
      low == ".gitattributes" { print "attributes " $0 }
      low == "node_modules" { print "modules " name }
      low == tolower(part) && name != part { print "twin " name }
    ' <<< "$rows"
    at=${at:+$at/}$part
  done
}

# Refuses, as `gate`, a head that holds beside the folder what reaches
# into it (beside_folder), none of which the folder's own commits show,
# so a head the gate read as changing nothing could change what the
# package is wherever the repository is checked out. A name like the
# folder's and a node_modules above it are refused outright, as
# merge-gate.sh refuses a tracked node_modules in the package; a
# .gitattributes above it is refused where the head changed it since
# `cut`, the commit it was cut from main at, since main's own is the
# repository's to judge.
reaches_in() {
  local gate=$1 cut=$2 beside was named
  beside=$(beside_folder "$head_id")
  was=$(beside_folder "$cut")
  if named=$(grep -m 1 -E '^(twin|modules) ' <<< "$beside"); then
    echo "$gate: $asked_id holds ${named#* } beside or above $GATE_FOLDER, which a checkout of the repository takes into the package: a Mac's disk writes a name that differs only by case into the folder itself, and node looks in a node_modules above it. The gate judges the folder alone, so what would land can't be judged." >&2
    echo "Take it out of the branch, push, and merge the new head." >&2
    exit 1
  fi
  if [[ $(grep '^attributes ' <<< "$beside") != "$(grep '^attributes ' <<< "$was")" ]]; then
    echo "$gate: $asked_id changes a .gitattributes above $GATE_FOLDER, which git applies to the package's files wherever the repository is checked out. The gate judges the folder alone, so what would land can't be judged." >&2
    echo "Land that change apart, by the repository's own gate, then rebase the branch on origin/main, push, and merge the new head." >&2
    exit 1
  fi
}

# Stands the package's folder in for the repository, as `gate`: main_id
# and head_id become commits made here that hold only GATE_FOLDER's
# tree, as their top, each on one made the same way of the commit the
# two were cut from. So what a gate reads as changed, merges and checks
# out is the package alone, a head that moves nothing under the folder
# changes nothing, and a main that moved only outside it is the same
# main. They are made in the store and stay there: none is named by a
# ref, pushed or signed, and a checkout is cut from one by its id
# (gate-here.sh). A main with no such folder is the gate's word naming
# nothing, and a head or the commit it was cut from with none, as a
# branch cut before the package came into the repository, is the
# branch's to mend; each is refused, saying which, as is a head that
# holds beside the folder what reaches into it (reaches_in) and one
# whose package would land other than as those commits merge
# (lands_as_judged).
gate_folder() {
  local gate=$1 cut of_cut of_main of_head
  if ! of_main=$(folder_of "$main_id"); then
    echo "$gate: main's $main_id holds no folder $GATE_FOLDER, which the gate reads the package from (GATE_FOLDER in its gate-objects.sh), so nothing can be judged against it." >&2
    echo "That is the gate's to mend, not the branch's: no head merges until the word names the package's folder on main, the head that mends it among them, which its owner merges past the gate." >&2
    exit 1
  fi
  if ! of_head=$(folder_of "$head_id"); then
    echo "$gate: $asked_id holds no folder $GATE_FOLDER, where the package is on main, so nothing of it can be judged." >&2
    echo "Rebase the branch on origin/main, push, and merge the new head." >&2
    exit 1
  fi
  if ! cut=$(stored -c core.commitGraph=false merge-base "$main_id" "$head_id"); then
    echo "$gate: $asked_id shares no commit with main, so what it changes under $GATE_FOLDER can't be told." >&2
    echo "Rebase the branch on origin/main, push, and merge the new head." >&2
    exit 1
  fi
  if ! of_cut=$(folder_of "$cut"); then
    echo "$gate: $asked_id was cut from main at $cut, which holds no folder $GATE_FOLDER, so what it changes there can't be told." >&2
    echo "Rebase the branch on origin/main, push, and merge the new head." >&2
    exit 1
  fi
  reaches_in "$gate" "$cut"
  cut=$(folded "$of_cut")
  of_main=$(folded "$of_main" "$cut")
  of_head=$(folded "$of_head" "$cut")
  lands_as_judged "$gate" "$of_main" "$of_head"
  main_id=$of_main
  head_id=$of_head
}

# What a gate's line says after the name of the commit it was asked,
# once gate_objects has run: the folder's own commit, where that is
# what was judged, and nothing where the commit asked was.
gate_as() {
  [[ $asked_id == "$head_id" ]] || echo " (the folder $GATE_FOLDER as $head_id)"
}

# Sets main_id to origin's main and head_id to the commit `sha` names,
# both whole in the store, or refuses, saying why, as `gate`. asked_id
# is that commit as origin's repository holds it, which a gate hands the
# next and names a run by. Where GATE_FOLDER names a folder, main_id and
# head_id are then the folder's own commits (gate_folder), which gate_as
# says for a gate's lines: each gate adds it to the name it says the
# commit by, which with no folder named adds nothing.
gate_objects() {
  local gate=$1 sha=$2 url bare listed line checkout said= version
  # whole() lists a tree by `ls-tree --format`, and a store that lost
  # objects is mended by `fetch --refetch`, both from git 2.36; an older
  # git would fail them as a fetch that couldn't bring main whole.
  version=$(git --version)
  if [[ ! $version =~ ^git\ version\ ([0-9]+)\.([0-9]+) ]] ||
    ((10#${BASH_REMATCH[1]} < 2 || (10#${BASH_REMATCH[1]} == 2 && 10#${BASH_REMATCH[2]} < 36))); then
    shown <<< "$gate: $version can't check that what it judges is whole, which needs git 2.36." >&2
    echo "Merge from a machine with a newer git." >&2
    exit 1
  fi
  # The store is made only where it isn't yet, since git init rewrites its
  # config under config.lock, and two gates at once would refuse each
  # other. A store a first run left half-made is mended by making it
  # again, and an init that fails because another gate was making it at
  # the same moment is judged by whether the store is there once that
  # gate's init has had time to finish. What the init said is shown only
  # when the store isn't there after, so a run that lost the race and
  # passes prints no error.
  if ! (umask 077 && mkdir -p "$gate_home") ||
    ! { made || said=$(clean git init -q --bare --template= "$gate_store" 2>&1) || made_by_another; }; then
    shown <<< "$said" >&2
    echo "$gate: can't keep the objects it judges in $gate_home, so none can be read as hashed." >&2
    echo "Run it where pi's state folder can be written, outside the agent fence, as review_offer merge does." >&2
    exit 1
  fi
  # The checkout's own config names origin, which the fence keeps from a
  # session.
  url=$(git remote get-url origin)
  # What the gate prints of it, without a sign-in an https URL may hold.
  bare=$url
  if [[ $url =~ ^([A-Za-z][A-Za-z0-9+.-]*://)[^/]*@(.*)$ ]]; then
    bare=${BASH_REMATCH[1]}${BASH_REMATCH[2]}
  fi
  # ls-remote matches its pattern as a path's tail, so a ref such as
  # refs/heads/x/refs/heads/main is listed too, and only the line naming
  # refs/heads/main itself is main.
  main_id=
  if listed=$(signing_in ls-remote "$url" refs/heads/main); then
    while IFS= read -r line; do
      if [[ $line =~ ^([0-9a-f]{40}|[0-9a-f]{64})[[:space:]]refs/heads/main$ ]]; then
        main_id=${BASH_REMATCH[1]}
      fi
    done <<< "$listed"
  fi
  if [[ -z $main_id ]]; then
    echo "$gate: origin ($bare) didn't name its main, so nothing can be judged against it." >&2
    exit 1
  fi
  # A main an earlier gate fetched whole is held already, so origin is
  # asked only for its name. A fetch that fails because another gate is
  # writing the same ref at once still leaves it whole, so the ref, not
  # the fetch, decides. Whatever is held is then checked for every tree
  # and file, and fetched again whole when some are lost: a new main is
  # fetched against the commits the store names, so a file an older main
  # lost and the new one shares would never be sent otherwise.
  said=
  if ! holds "$main_id" "refs/gate/commits/$main_id"; then
    said=$(fetched signing_in "$url" "$main_id" "refs/gate/commits/$main_id" 2>&1) || true
  fi
  if ! { holds "$main_id" "refs/gate/commits/$main_id" && whole "$main_id"; }; then
    said+=$'\n'$(fetched signing_in "$url" "$main_id" "refs/gate/commits/$main_id" again 2>&1) ||
      true
    if ! { holds "$main_id" "refs/gate/commits/$main_id" && whole "$main_id"; }; then
      shown <<< "$said" >&2
      echo "$gate: main's $main_id couldn't be fetched whole from origin, so nothing can be judged against it." >&2
      exit 1
    fi
  fi

  # A full id is taken as it stands, and anything else is named in the
  # checkout, past its replacements; either way the store's copy is what
  # counts, and the id is only what it must hash to.
  if [[ $sha =~ ^([0-9a-f]{40}|[0-9a-f]{64})$ ]]; then
    head_id=$sha
  elif ! head_id=$(git --no-replace-objects rev-parse --verify --quiet "$sha^{commit}"); then
    echo "$gate: $sha names no commit here." >&2
    exit 1
  fi
  local held=refs/gate/commits/$head_id
  if ! holds "$head_id" "$held"; then
    # The checkout first, since the head may be nowhere else yet, then
    # origin, which has it where the checkout's copy is forged. What each
    # says is kept, so a fetch that failed for want of a sign-in or the
    # network says so, beside the forgery the refusal names.
    checkout=$(git rev-parse --path-format=absolute --git-common-dir)
    said=$(fetched stored "$checkout" "$head_id" "$held" 2>&1) ||
      said+=$'\n'$(fetched signing_in "$url" "$head_id" "$held" 2>&1) || true
    if ! holds "$head_id" "$held"; then
      shown <<< "$said" >&2
      echo "$gate: $sha couldn't be fetched whole, from this checkout or from origin, so what it holds can't be read as hashed." >&2
      echo "A forged object in the checkout does this. Push the branch, so origin holds the head, and merge again." >&2
      exit 1
    fi
  fi
  head_id=$(stored rev-parse --verify "$head_id^{commit}")
  asked_id=$head_id
  if [[ -n $GATE_FOLDER ]]; then gate_folder "$gate"; fi
}
