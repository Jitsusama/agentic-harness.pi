# What the history guard puts before a git command that throws work
# away (aside.ts): it is handed that command's own words, as the shell
# made them, keeps what the command would lose under a ref of its own,
# and says the command that brings it back. The git command runs after
# it only where this ends well, so where the copy can't be kept nothing
# is thrown away.
#
# A reset or a checkout loses what tracked files hold uncommitted: that
# is kept as a stash commit no stash list names, so nothing can drop or
# pop it by accident, or, where the index is left unmerged or there is
# no commit yet and no stash can be made, as a commit of the tracked
# files as they stand. A forced branch delete loses each branch's tip:
# those are kept as they are.
#
# Kept under refs/kept-aside/, one folder per run, where no push, fetch
# or prune reaches and no sweep of unreachable objects takes them.
# Untracked files a reset or checkout would overwrite are not kept.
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
# whose own shell the trap ends with.
standing() {
	local index scratch tree head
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
	local kept back more why ref what="the uncommitted work in tracked files"
	ref=refs/kept-aside/$stamp/work
	if ! flagged | grep -qz . &&
		kept=$(named stash create "Set aside before $asked" 2>/dev/null); then
		back="git stash apply $ref"
		more="What was staged comes back staged with: git stash apply --index $ref"
	else
		kept=$(standing) || failed "$what" "git could write neither a stash nor a commit of it"
		back="git checkout $ref -- :/"
		more="That puts every tracked file back as it stood then; name one file in place of :/ for that file alone."
	fi
	[ -n "$kept" ] || return 0
	why=$(git update-ref "$ref" "$kept" "" 2>&1) ||
		failed "$what" "$ref couldn't be written: ${why//$'\n'/ }"
	printf '%s\n' "Set aside first: $what, as $ref." "To bring it back: $back" "$more"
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

case $verb in
reset | checkout) keep_work ;;
branch) keep_branches "$@" ;;
esac
exit 0
