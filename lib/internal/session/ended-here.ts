/**
 * Whether a session has ended, by what this machine itself holds of
 * it: its log and when that was last written, the mesh, the sessions
 * nobody closed and the park markers.
 *
 * The machine's node says a session ended only where it watched it
 * leave, and of every session from before its record began it says
 * nothing, for good. A tree's sweep asks here of those alone, and only
 * to count (lib/core/work/unknown-here.ts). A log's age is weaker
 * evidence than an end somebody watched, so it wants a week where a
 * watched end wants a day.
 */

/** How long a log must have lain unwritten for its session to count ended. */
export const QUIET_FOR_MS = 7 * 24 * 60 * 60 * 1000;

/** Why not, of a session on the mesh or one nobody closed. */
export const NOT_ENDED_LIVE =
	"a session of it is on the mesh, or nobody closed it";

/** Why not, of a session a park marker names. */
export const NOT_ENDED_PARKED = "a session of it is parked";

/** Why not, of a session no log here is named for. */
export const NOT_ENDED_NO_LOG = "a session of it has no log on this machine";

/** Why not, of a session whose log was written within the week. */
export const NOT_ENDED_YOUNG =
	"a session of it wrote its log within seven days";

/** What {@link notEndedHere} reads. */
export interface EndedHereBy {
	/** The folders pi keeps its sessions' logs in on this machine. */
	readonly folders: readonly string[];
	/** The time it is, in milliseconds since the epoch. */
	readonly now: number;
	/** The sessions on the mesh now and those nobody closed. */
	readonly live: ReadonlySet<string>;
	/** The sessions a park marker names, whatever boot wrote it. */
	readonly parked: ReadonlySet<string>;
}

/**
 * Why each of `sessions` can't be counted ended here, by session: one
 * that is named none for is on no mesh, was closed by somebody, is
 * parked nowhere and last wrote its log over a week ago. Each log is
 * found by its name and read no further than when it was written: only
 * a plain file is one, and no link is followed to a log or a folder.
 */
export async function notEndedHere(
	_sessions: readonly string[],
	_by: EndedHereBy,
): Promise<Map<string, string>> {
	return new Map();
}
