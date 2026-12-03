# What a git pi queued runs as once its turn comes (queued-exec.ts),
# where sandboxed commands write parts of its git folder. Git writes
# to whatever stands at some names there, following a link: a commit
# wrote its message over the file a link at COMMIT_EDITMSG led to
# (planted-links.ts). The guard found no link there when the git was
# asked for, which may be hours before it runs: a World rebase waits
# its turn in the machine's queue, and a command can make one in
# between.
#
# So those parts are looked through again here, in the order given,
# the tree's own last, and git runs only where no link or named pipe
# stands in them (a pipe holds git at its read until a command lets it
# go, long past this look) and each could be looked through: git
# opens a file by its name, which a folder nobody can list still
# allows (85PKB2's lab on #2693). Only a link made in the instant
# between this look and git's own opening of the file is left open.
#
# $1 is how many folders follow it; the rest is the command to run.
set -u
count=$1
shift
# $1 is what was found, $2 what ends it.
refuse() {
	printf '%s\n' "$1, in a git folder sandboxed commands write, which wasn't so when this git was queued. Git follows a link there as it writes, and waits at a pipe it reads, so it won't run outside the sandbox. Nothing ran. $2 and ask again." >&2
	exit 126
}
# A count that is no number would end the looks before the first, and
# git would run unlooked (council 000020 on #2693, F70). Only a count
# the shell reads one way is taken: none with a leading zero, which
# its sums read as octal, or longer than pi ever gives.
case $count in
0 | [1-9] | [1-9][0-9]) ;;
*)
	printf '%s\n' "This git was queued to run only where no link stands in the git folders sandboxed commands write, but with no count of them ($count), so none was looked through and it won't run outside the sandbox. Nothing ran. That is a fault of pi's own: ask again, and say so if it repeats." >&2
	exit 126
	;;
esac
while [ "$count" -gt 0 ]; do
	folder=$1
	shift
	count=$((count - 1))
	# A folder that isn't there holds none; one that is a link is found
	# as one.
	if ! [ -e "$folder" ] && ! [ -L "$folder" ]; then continue; fi
	# Tried twice: a file that goes while find walks, as a lock does,
	# fails one walk and not the next. A folder its owner can't both
	# list and enter is found too: GNU find fails on one, and BSD find,
	# as on a Mac, passes over what it holds and ends well (67FEB45D's
	# run on a Mac, 3 December).
	found=$(find "$folder" \( -type l -o -type p -o \( -type d ! -perm -500 \) \) 2>/dev/null) ||
		found=$(find "$folder" \( -type l -o -type p -o \( -type d ! -perm -500 \) \) 2>/dev/null) ||
		refuse "$folder couldn't be looked through for a link" "Let it and each folder in it be listed"
	if [ -n "$found" ]; then
		first=${found%%
*}
		# A name holding a line's end is cut short, and is then neither.
		if [ -L "$first" ]; then
			what="a link"
		elif [ -p "$first" ]; then
			what="a named pipe"
		elif [ -d "$first" ]; then
			refuse "$folder couldn't be looked through for a link" "Let it and each folder in it be listed"
		else
			what="a link or a named pipe"
		fi
		# Its name is a sandboxed command's to choose, and a model reads
		# this: one that isn't plain isn't said.
		case $first in
		*[!A-Za-z0-9_.@+/-]*) first="Something in $folder whose name isn't plain enough to say" ;;
		esac
		refuse "$first is $what" "Remove it"
	fi
done
exec "$@"
