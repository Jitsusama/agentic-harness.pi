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
refuse() {
	printf '%s\n' "$1, in a git folder sandboxed commands write, which wasn't so when this git was queued. Git follows a link there as it writes, so it won't run outside the sandbox. Nothing ran. Remove the link, or let the folder be read, and ask again." >&2
	exit 126
}
while [ "$count" -gt 0 ]; do
	folder=$1
	shift
	count=$((count - 1))
	# A folder that isn't there holds none; one that is a link is found
	# as one.
	if ! [ -e "$folder" ] && ! [ -L "$folder" ]; then continue; fi
	# Tried twice: a file that goes while find walks, as a lock does,
	# fails one walk and not the next.
	found=$(find "$folder" \( -type l -o -type p \) 2>/dev/null) ||
		found=$(find "$folder" \( -type l -o -type p \) 2>/dev/null) ||
		refuse "$folder couldn't be looked through for a link"
	if [ -n "$found" ]; then refuse "${found%%
*} is a link or a named pipe"; fi
done
exec "$@"
