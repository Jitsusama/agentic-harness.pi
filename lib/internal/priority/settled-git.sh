# What a git pi queued in a repository on a cloud room runs as once its
# turn comes (queued-exec.ts). On a room a sandboxed command can write
# such a repository's own settings, so the guard read them when the git
# was asked for and gave it arguments that put aside each program they
# named (own-settings.ts). That may be hours before it runs, and a
# command can name another program in between: a filter, a driver, a
# remote's pack program, which those arguments say nothing of.
#
# So the settings are read again here, and git runs only where what a
# sandboxed command can write of them, the repository's and a tree's
# scopes, is as it was read: the same print, made as own-settings.ts's
# printOf makes it. A reading that fails, or a shell without the tools
# to make the print, refuses too. Only a setting written in the instant
# between this look and git's own is left open.
#
# $1 is the git folder the settings are read from, $2 the print they
# had; the rest is the command to run.
set -u -o pipefail
folder=$1
print=$2
shift 2
now=$(git --no-pager -c core.fsmonitor=false --git-dir="$folder" \
	config --list --show-scope -z 2>/dev/null |
	LC_ALL=C sed -z -n '/^\(local\|worktree\)$/{p;n;p;d};n' |
	sha256sum) || now=
if [ "${now%% *}" != "$print" ]; then
	printf '%s\n' "$folder's settings aren't as they were when this git was queued, or couldn't be read, so git won't run as it was told then: on a cloud room a sandboxed command can write them. Nothing ran. Ask again, and it runs by the settings as they stand." >&2
	exit 126
fi
exec "$@"
