/**
 * The cgroup a fenced command sees: its own alone, read-only. The rest
 * of the tree, every other session's scope, service and quest slice
 * with its name, process count and memory, stays out, though the
 * whole tree was once bound read-only (ISXEG8 48215227, 30 November).
 *
 * The cgroup is known only as the command starts: pi's spawner moves a
 * shell into the jobs service, and a queue's turn moves it again into
 * the slice its turn names (`../priority/turn.ts`), each outside the
 * fence. So the shell reads its own from `/proc/self/cgroup` just
 * before bubblewrap runs and hands it these words, after the fence's
 * own: an empty tmpfs over `/sys/fs/cgroup`, the command's cgroup bound
 * back read-only at its own path, and the tmpfs made read-only, so a
 * command still reads where it stands (its memory, its limits, its
 * pressure) and moves no process and changes no limit. A program that
 * reads its limits from `/proc/self/cgroup`, as node and Go do, finds
 * its own there; an ancestor's figures are gone, which they read past.
 *
 * What stays visible is what shares the command's cgroup: the jobs
 * service holds every session's unqueued commands, so its process
 * count and memory are the machine's agents' together, though a pid
 * outside the command's namespace reads as 0. A machine with no
 * cgroup tree, a shell that can't read its own, or one in the tree's
 * root binds none of it, leaving the whole tree read-only beneath, as
 * the fence laid it before. A process moved after the fence starts,
 * as `jobs-broker run` moves one, finds its new cgroup missing rather
 * than another's.
 */

/** Where the cgroup tree is mounted. */
const CGROUPS = "/sys/fs/cgroup";

/** What opens cgroup v2's line in `/proc/self/cgroup`, before the path. */
const UNIFIED = "0::";

/** The shell array holding the words, set by {@link OWN_CGROUP_READ}. */
const WORDS = "__pi_cg";

/**
 * Shell text, for bash, that sets `__pi_cg` to bubblewrap's words for
 * the shell's own cgroup, read from its `0::` line, or to none where
 * the tree or the line is missing, or names the root or a path that
 * climbs (`..`), which would bind more than its own back over the
 * tmpfs. Run as the line before bubblewrap's.
 */
export const OWN_CGROUP_READ = [
	`${WORDS}=(); __pi_own=`,
	`if [ -r /proc/self/cgroup ]; then while IFS= read -r __pi_line; do case $__pi_line in ${UNIFIED}/*) __pi_own=\${__pi_line#${UNIFIED}};; esac; done < /proc/self/cgroup; fi`,
	"case $__pi_own in /|*/..|*/../*) __pi_own=;; esac",
	`if [ -n "$__pi_own" ] && [ -d "${CGROUPS}$__pi_own" ]; then ${WORDS}=(--tmpfs ${CGROUPS} --ro-bind "${CGROUPS}$__pi_own" "${CGROUPS}$__pi_own" --remount-ro ${CGROUPS}); fi`,
	"unset __pi_own __pi_line",
].join("\n");

/** The words {@link OWN_CGROUP_READ} set, as bubblewrap's line takes them. */
export const OWN_CGROUP_ARGS = `"\${${WORDS}[@]}"`;

/** The most words {@link OWN_CGROUP_ARGS} hands bubblewrap. */
export const OWN_CGROUP_WORDS = 7;

/** How many words {@link OWN_CGROUP_READ} set, as shell arithmetic. */
export const OWN_CGROUP_COUNT = `\${#${WORDS}[@]}`;
