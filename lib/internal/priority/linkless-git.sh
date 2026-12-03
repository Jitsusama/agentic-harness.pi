# What a git pi queued runs as once its turn comes (queued-exec.ts),
# where sandboxed commands write parts of its git folder. Git writes
# to whatever stands at some names there, following a link: a commit
# wrote its message over the file a link at COMMIT_EDITMSG led to
# (planted-links.ts). The guard found no link there when the git was
# asked for, which may be hours before it runs: a World rebase waits
# its turn in the machine's queue, and a command can make one in
# between.
#
# So those parts are looked through again here, and git runs only
# where no link stands in them. Only a link made in the instant
# between this look and git's own opening of the file is left open.
#
# $1 is how many folders follow it; the rest is the command to run.
set -u
count=$1
shift
while [ "$count" -gt 0 ]; do
	folder=$1
	shift
	count=$((count - 1))
	# A folder that is a link is found as one, and one that isn't there
	# holds none.
	found=$(find "$folder" -type l 2>/dev/null | head -n 1)
	if [ -n "$found" ]; then
		printf '%s\n' "$found is a link in a git folder sandboxed commands write, which wasn't there when this git was queued. Git follows a link there as it writes, so it won't run outside the sandbox while one stands. Nothing ran. Remove it and ask again." >&2
		exit 126
	fi
done
exec "$@"
