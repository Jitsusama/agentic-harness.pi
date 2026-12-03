# What a git pi queued to carry on or end a halted rebase runs as once
# its turn comes (queued-exec.ts), where the git folder is one a
# sandboxed command writes. The guard read what the rebase kept when
# the git was asked for (halted-git.ts), which may be hours before it
# runs: a World rebase waits its turn in the machine's queue, and a
# command can write a step that runs a program, or a strategy, in
# between (council 000016 on #2688, F19).
#
# So what is kept is read again here, and git runs only where it is as
# it was read: no stash kept, and for a git that carries the rebase on
# no patch series, strategy or list of other branches, the person's
# own signing or none, and the steps with the print they had. A reading
# that fails, or a shell without the tools to make the print, refuses
# too. Only a file written in the instant between this look and git's
# own is left open.
#
# $1 is the git folder; $2 the print its steps had, `none` where no
# rebase was kept, or `-` for a git that ends the rebase, which runs no
# step; the rest is the command to run.
set -u -o pipefail
folder=$1
print=$2
shift 2
refuse() {
	printf '%s\n' "What $folder keeps of a halted rebase isn't as it was when this git was queued: $1. A sandboxed command may have written it while this git waited its turn, so git won't carry on from it outside the sandbox. Nothing ran. Look at what the rebase keeps there and ask again, or give the rebase up from inside the sandbox." >&2
	exit 126
}
there() { [ -e "$1" ] || [ -L "$1" ]; }
kept=$folder/rebase-merge
for name in rebase-merge/autostash rebase-apply/autostash; do
	if there "$folder/$name"; then refuse "it keeps a stash to bring back ($name)"; fi
done
[ "$print" = - ] && exec "$@"
for name in rebase-apply rebase-merge/strategy rebase-merge/strategy_opts rebase-merge/update-refs; do
	if there "$folder/$name"; then refuse "it keeps $name"; fi
done
if [ "$print" = none ]; then
	if there "$kept"; then refuse "a rebase is part-way through there now"; fi
	exec "$@"
fi
if there "$kept/gpg_sign_opt"; then
	signs=
	if [ -f "$kept/gpg_sign_opt" ] && [ ! -L "$kept/gpg_sign_opt" ]; then
		# As bytes: read as characters, a space would go with od's own.
		signs=$(head -c 8 -- "$kept/gpg_sign_opt" | od -An -tx1 | tr -d ' \n') || signs=
	fi
	case $signs in
	2d530a | 2d53) ;;
	*) refuse "it names a key of its own to sign with" ;;
	esac
fi
# A fifo there would hold this shell for as long as nothing wrote it.
if ! [ -f "$kept/git-rebase-todo" ] || [ -L "$kept/git-rebase-todo" ]; then
	refuse "its steps are no plain file"
fi
# A Mac has the second by default, and the first only where one was installed.
now=$({ sha256sum 2>/dev/null || shasum -a 256; } <"$kept/git-rebase-todo") || now=
[ "${now%% *}" = "$print" ] || refuse "its steps have changed"
exec "$@"
