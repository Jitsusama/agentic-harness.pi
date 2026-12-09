/**
 * How the machine's node says the sessions trees were cut for stand,
 * and which trees that keeps beyond what this machine's own signs keep.
 *
 * A session carried to another machine is on no mesh of this one, so a
 * day after it left nothing here named it live and the sweep took its
 * trees, though it worked on elsewhere and might come back to them. The
 * node keeps how each session stands, and its reader of the tree
 * records says it a record at a time. What is read of that here only
 * ever keeps a tree: one whose session the node says runs, is parked or
 * was carried, and one it says nothing of where a handover on this
 * machine still marks that session as having left alive. A session the
 * node says nothing of and nothing marks is judged as it was before,
 * since every session that ended before the node's record of ends began
 * reads so for good, and keeping those would keep a machine's whole
 * backlog.
 */

/** How the node says one session stands. */
export type Standing = "runs" | "parked" | "carried" | "ended" | "unknown";

/** Why the node's word keeps a tree. */
export type NodeKeep = "runs" | "parked" | "carried" | "marked";

/** What a node's reader said of the sessions the records name. */
export interface NodeStands {
	/** How each session it answered for stands, by session id. */
	stands: ReadonlyMap<string, Standing>;
	/**
	 * Why a reader wasn't read, where one wasn't. The sessions it would
	 * have answered for are judged as without it: a failed read keeps no
	 * more and no less than before.
	 */
	unread?: string;
}

/**
 * What the node's word did in one asking, counted over the trees this
 * machine's own signs didn't already keep.
 */
export interface NodeTally {
	/** Trees kept for a session the node says runs. */
	runs: number;
	/** Trees kept for a session the node says is parked. */
	parked: number;
	/** Trees kept for a session the node says was carried away. */
	carried: number;
	/**
	 * Trees kept for a session the node says nothing of that a handover
	 * here marks as having left alive.
	 */
	marked: number;
	/**
	 * Trees whose every session the node says nothing of and nothing
	 * marks, which are judged as they were before.
	 */
	unknownAsBefore: number;
	/** Why a reader wasn't read, as {@link NodeStands.unread} says. */
	unread?: string;
}

/** How each session stands, as the reader's answer says. Not read yet. */
export function standingsIn(
	_answer: string,
): Map<string, Standing> | undefined {
	return undefined;
}

/** Several readers' answers as one. Not joined yet. */
export function standingsTogether(
	_answers: readonly ReadonlyMap<string, Standing>[],
): Map<string, Standing> {
	return new Map();
}

/** Why the node's word keeps a tree. It keeps none yet. */
export function nodeKeepOf(
	_sessions: readonly string[],
	_stands: ReadonlyMap<string, Standing>,
	_marked: ReadonlySet<string>,
): NodeKeep | undefined {
	return undefined;
}
