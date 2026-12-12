# What the history guard puts before a git command that throws work
# away (aside.ts): it is handed that command's own words, as the shell
# made them, keeps what the command would lose under a ref of its own,
# and says the command that brings it back. The git command runs after
# it only where this ends well, so where the copy can't be kept nothing
# is thrown away.
#
# A reset, a checkout, a restore or a forced switch loses what tracked
# files hold uncommitted, in every file or the ones it names: all of it
# is kept as a stash commit no stash list names, so nothing can drop or
# pop it by accident, or, where the index is left unmerged or there is
# no commit yet and no stash can be made, as a commit of the tracked
# files as they stand. A forced branch delete loses each branch's tip:
# those are kept as they are.
#
# Kept under refs/kept-aside/, one folder per run, where no push, fetch
# or prune reaches and no sweep of unreachable objects takes them.
# Untracked files a reset or checkout would overwrite are not kept.
#
# A forced clean loses untracked files, which no ref holds: those are
# moved, laid out as they were, into kept-aside/ in the repository's
# own folder, one folder per run, where no clean or checkout reaches.
set -u
[ "${1-}" = git ] || exit 0
verb=${2-}
shift 2 2>/dev/null || exit 0
# Outside a repository git says so itself, and there is nothing to keep.
git rev-parse --git-dir >/dev/null 2>&1 || exit 0
# One folder per run. A second and a process number can both repeat,
# inside a sandbox that numbers its own, so chance is added, and a ref
# is written only where none stands (the empty old value below).
stamp=$(date -u +%Y%m%dT%H%M%SZ)-$$-$RANDOM
asked="git $verb${*:+ $*}"

failed() {
	printf '%s\n' "Not run: \`$asked\` throws away $1, and the copy the history guard keeps first couldn't be made ($2). Nothing was thrown away. Mend that and send it again." >&2
	exit 1
}

# A copy needs a keeper's name on it. Where git knows none, one is
# given for this copy alone; no setting is written.
if git var GIT_COMMITTER_IDENT >/dev/null 2>&1; then
	named() { git "$@"; }
else
	named() {
		git -c user.useConfigOnly=false -c user.name='kept aside' \
			-c user.email=kept-aside@localhost "$@"
	}
fi

# The tracked files git was told to assume unchanged, each ended by a
# NUL. A stash never looks at one, and a reset overwrites it. The
# shell reads only those, since read one by one every tracked file of
# a large repository takes seconds.
flagged() {
	local one
	git ls-files -v -z | grep -z '^[[:lower:]] ' |
		while IFS= read -r -d '' one; do
			printf '%s\0' "${one#? }"
		done
}

# The tracked files as they stand, as a commit on what is checked out,
# for where no stash can be made or a stash would miss a flagged file.
# Says nothing where they hold no change. It is run in a substitution,
# whose own shell the trap ends with: by then this function has
# returned, so the copy's name is that shell's own and not a local,
# which the trap would find unset and leave the copy behind.
standing() {
	local index tree head
	index=$(git rev-parse --git-path index) || return 1
	scratch=$(mktemp "${TMPDIR:-/tmp}/kept-aside.XXXXXX") || return 1
	trap 'rm -f "$scratch"' EXIT
	if [ -f "$index" ]; then
		cp "$index" "$scratch" || return 1
		# In the copy alone, so every file is read as it stands.
		flagged | GIT_INDEX_FILE=$scratch git update-index --no-assume-unchanged -z --stdin || return 1
	else
		rm -f "$scratch"
	fi
	# What git says where these fail is left to be read: it is the reason.
	GIT_INDEX_FILE=$scratch git add -u >/dev/null || return 1
	tree=$(GIT_INDEX_FILE=$scratch git write-tree) || return 1
	if head=$(git rev-parse -q --verify 'HEAD^{commit}' 2>/dev/null); then
		[ "$tree" != "$(git rev-parse "$head^{tree}")" ] || return 0
		named commit-tree --no-gpg-sign -p "$head" \
			-m "Set aside before $asked" "$tree"
	else
		[ "$tree" != "$(git hash-object -t tree /dev/null)" ] || return 0
		named commit-tree --no-gpg-sign -m "Set aside before $asked" "$tree"
	fi
}

keep_work() {
	local kept back more one why ref what="the uncommitted work in tracked files"
	ref=refs/kept-aside/$stamp/work
	if ! flagged | grep -qz . &&
		kept=$(named stash create "Set aside before $asked" 2>/dev/null); then
		back="git stash apply $ref"
		more="What was staged comes back staged with: git stash apply --index $ref"
	else
		kept=$(standing) || failed "$what" "git could write neither a stash nor a commit of it"
		back="git checkout $ref -- :/"
		more="That puts every tracked file back as it stood then."
	fi
	# Said for both, since a stash is not applied over a file that has
	# changed again, and a command that named one file lost only that.
	one="One file alone comes back with: git checkout $ref -- FILE"
	[ -n "$kept" ] || return 0
	why=$(git update-ref "$ref" "$kept" "" 2>&1) ||
		failed "$what" "$ref couldn't be written: ${why//$'\n'/ }"
	printf '%s\n' "Set aside first: $what, as $ref." "To bring it back: $back" "$more" "$one"
}

keep_branches() {
	local name full tip ref why
	for name in "$@"; do
		case $name in
		-*) continue ;;
		*@\{*)
			# A branch checked out before, as git names one (@{-1}): the
			# copy is kept under the name git reads it as, or nothing runs.
			full=$(git rev-parse -q --verify --symbolic-full-name "$name" 2>/dev/null) || full=
			case $full in
			refs/heads/*) name=${full#refs/heads/} ;;
			*) failed "the commits only branch $name holds" "which branch $name names here can't be told" ;;
			esac
			;;
		esac
		# A name that is no branch here git refuses itself, with nothing
		# lost, and a remote's branch comes back with a fetch.
		tip=$(git rev-parse -q --verify "refs/heads/$name^{commit}" 2>/dev/null) || continue
		ref=refs/kept-aside/$stamp/branch/$name
		# Named twice in the one command, it is kept once.
		[ "$(git rev-parse -q --verify "$ref" 2>/dev/null)" != "$tip" ] || continue
		why=$(git update-ref "$ref" "$tip" "" 2>&1) ||
			failed "the commits only branch $name holds" "$ref couldn't be written: ${why//$'\n'/ }"
		printf 'Set aside first: branch %s at %s, as %s.\nTo bring it back: git branch %q %s\n' \
			"$name" "$tip" "$ref" "$name" "$tip"
	done
}

# Whether `$1` is the long word `$2` or that word cut short, as git
# takes one while it is still only that word's.
cut_short() {
	case $2 in "$1"*) return 0 ;; esac
	return 1
}

# What a forced clean would remove is what git lists in a dry run
# given the same words, so the judgement of what goes stays git's.
# Every name is read before any is moved, so where one can't be
# followed nothing has moved. A clean that is itself a dry run moves
# nothing, and neither does one with no force, which git refuses,
# unless git's own setting lets a clean go with none.
#
# An ignore file is copied and left for the clean to remove: moved, it
# would stop ignoring, and the clean would remove what it ignored with
# no copy kept. The folder is the repository's own, which outlasts a
# worktree, or the worktree's own entry where that one can't be
# written, as inside a fence. Only its owner can read it, and it is
# named before the first move, so a step stopped part way has said
# where the files are.
keep_untracked() {
	local what="untracked files" words=() names=() how=() arg rest one flags
	local dry=0 value=0 paths=0 listed line path base held= here why sofar
	local with= moved=0 forced=0
	for arg in "$@"; do
		if [ "$paths" = 1 ] || [ "$value" = 1 ]; then
			words+=("$arg")
			value=0
			continue
		fi
		case $arg in
		-- | --end-of-options) paths=1 && words+=("$arg") ;;
		--*=*) words+=("$arg") ;;
		--no-d*) cut_short "$arg" --no-dry-run && dry=0 || words+=("$arg") ;;
		--d*) cut_short "$arg" --dry-run && dry=1 || words+=("$arg") ;;
		# Asked nothing and told nothing, the dry run lists every path.
		--i*) cut_short "$arg" --interactive || words+=("$arg") ;;
		--q*) cut_short "$arg" --quiet || words+=("$arg") ;;
		--f*)
			cut_short "$arg" --force && forced=1
			words+=("$arg")
			;;
		--e*)
			cut_short "$arg" --exclude && value=1
			words+=("$arg")
			;;
		--*) words+=("$arg") ;;
		-?*)
			# Letter by letter, since what follows an e is a name to
			# leave out and no flag, whatever letters it holds.
			flags=- rest=${arg#-}
			while [ -n "$rest" ]; do
				one=${rest%"${rest#?}"} rest=${rest#?}
				case $one in
				n) dry=1 ;;
				i | q) ;;
				f) forced=1 flags+=f ;;
				e)
					flags+=e$rest
					[ -n "$rest" ] || value=1
					rest=
					;;
				*) flags+=$one ;;
				esac
			done
			[ "$flags" = - ] || words+=("$flags")
			;;
		*) words+=("$arg") ;;
		esac
	done
	[ "$dry" = 0 ] || return 0
	# With no force git removes nothing, unless its own setting says
	# a clean needs none.
	[ "$forced" = 1 ] ||
		[ "$(git config --type=bool clean.requireForce 2>/dev/null)" = false ] ||
		return 0
	# Pointed at a tree this folder is not in, git lists that tree's
	# names, and one of the same name here would be moved in its place.
	[ "$(git rev-parse --is-inside-work-tree 2>/dev/null)" = true ] ||
		failed "$what" "this folder is not in the tree git would clean; none was moved, so run it from inside that tree"
	listed=$(LC_ALL=C git -c core.quotePath=false clean -n ${words[@]+"${words[@]}"} 2>&1) ||
		failed "$what" "git couldn't list what it would remove: ${listed//$'\n'/ }"
	while IFS= read -r line; do
		case $line in
		'Would remove '*) path=${line#Would remove } path=${path%/} ;;
		*) continue ;;
		esac
		case $path in
		'"'*) failed "$what" "git writes one name in quotes, $path, which can't be read back for certain; none was moved, so move that one by hand or name the others after --" ;;
		'' | /* | .. | ../* | */.. | */../*) failed "$what" "$path lies outside this folder; none was moved, so run it from the top of the repository" ;;
		esac
		names+=("$path")
	done <<<"$listed"
	[ "${#names[@]}" -gt 0 ] || return 0
	base=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null) && [ -d "$base" ] ||
		failed "$what" "where the repository keeps its own files couldn't be told"
	for one in "$base" "$(git rev-parse --path-format=absolute --git-dir 2>/dev/null)"; do
		[ -n "$one" ] || continue
		why=$( (umask 077 && mkdir -p -- "$one/kept-aside/$stamp") 2>&1) || continue
		held=$one/kept-aside/$stamp
		break
	done
	[ -n "$held" ] || failed "$what" "no folder to keep them in could be made: ${why//$'\n'/ }"
	[ "$held" = "$base/kept-aside/$stamp" ] ||
		with=" It is in this worktree's own entry, and goes when this worktree is removed."
	here=$(pwd -P) || failed "$what" "this folder couldn't be named"
	[ "${#names[@]}" = 1 ] && one=path || one=paths
	printf 'Moving %s untracked %s aside, into %s.\n' "${#names[@]}" "$one" "$held"
	for path in "${names[@]}"; do
		case ${path##*/} in
		.gitignore) how=(cp -a --) ;;
		*) how=(mv --) ;;
		esac
		why=$({ mkdir -p -- "$(dirname -- "$held/$path")" && "${how[@]}" "$path" "$held/$path"; } 2>&1) || {
			# What a move across disks left half written, so the way back
			# said next writes no cut-off copy over the file still here.
			rm -rf -- "${held:?}/$path"
			sofar=
			[ "$moved" = 0 ] || sofar=$(printf '; the %s moved before it come back with: cp -a %q/. %q/' "$moved" "$held" "$here")
			failed "$what" "$path couldn't be moved to $held: ${why//$'\n'/ }$sofar"
		}
		moved=$((moved + 1))
	done
	printf 'Set aside first: %s untracked %s, moved to %s.\n' "$moved" "$one" "$held"
	printf 'To bring them back: cp -a %q/. %q/\n' "$held" "$here"
	printf '%s\n' "That writes over a file of the same name made since. The copy stays until that folder is removed.$with"
}

case $verb in
reset | checkout | restore | switch) keep_work ;;
branch) keep_branches "$@" ;;
clean) keep_untracked "$@" ;;
esac
exit 0
