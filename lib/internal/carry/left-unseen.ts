/**
 * Whether a session may have left this machine alive with its node
 * never seeing it go, as far as the carries this machine holds say.
 *
 * A node says a tree's record `lesser` where a session of it ended by
 * its own word alone, with the leaving unwatched. What such an end may
 * hide is a session a carry started elsewhere, of which the node heard
 * nothing since. A carry from this machine leaves a done file named
 * for the session in its quest's handover here, and a start mark
 * beside it once the session started where it went. So a tree said
 * lesser may go only where the quests that list it each hold a
 * handover here that can be read, and no quest's handover here holds
 * a file named for the session.
 *
 * It is read afresh at each ask and keeps on any doubt. It is needed
 * and is no proof: a handover cleared away and made again before the
 * end was noted shows no carry of a session that left alive. A quest
 * that never carried holds no handover here, which can't be told from
 * one cleared away, so its lesser trees are kept.
 */

import { lstatSync, readdirSync } from "node:fs";
import { handoverOf } from "./handover.ts";

/** A session's or a quest's id as one file name: no path, no flag. */
const PLAIN_NAME = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/;

/** What {@link leftUnseen} is asked. */
export interface UnseenAsked {
	/** Where the quests' scratch folders are. */
	readonly workspaces: string;
	/** This machine's name, as its handovers are filed under. */
	readonly here: string;
	/** The session whose end the node didn't watch. */
	readonly session: string;
	/** The ids of the quests that list the session's tree. */
	readonly quests: readonly string[];
}

/** One look at the handovers, asked of each session. */
export type UnseenLook = (
	session: string,
	quests: readonly string[],
) => string | undefined;

/** A look that reads at each ask, until one look reads once. */
export function unseenLook(workspaces: string, here: string): UnseenLook {
	return (session, quests) => leftUnseen({ workspaces, here, session, quests });
}

/** The names in a handover folder, or why it can't be listed. */
function listed(dir: string): string[] | NodeJS.ErrnoException {
	try {
		// A link planted for a reader to follow holds nothing of a carry's.
		if (!lstatSync(dir).isDirectory()) {
			return Object.assign(new Error("not a folder of its own"), {
				code: "ENOTFOLDER",
			});
		}
		return readdirSync(dir);
	} catch (error) {
		return error as NodeJS.ErrnoException;
	}
}

/** Whether a failed listing says only that nothing is there. */
function absent(error: NodeJS.ErrnoException): boolean {
	return error.code === "ENOENT" || error.code === "ENOTDIR";
}

/**
 * Why `session` may have left this machine alive unseen, or nothing
 * where every quest that lists its tree holds a handover here that
 * reads, and no quest's handover here names the session.
 */
export function leftUnseen(asked: UnseenAsked): string | undefined {
	const { workspaces, here, session, quests } = asked;
	if (!PLAIN_NAME.test(session)) return "its session's id is no file's name";
	if (quests.length === 0) return "no quest is known to list it";
	for (const quest of quests) {
		if (
			!PLAIN_NAME.test(quest) ||
			!Array.isArray(listed(handoverOf(workspaces, quest, here)))
		) {
			return "a quest that lists it holds no handover here that reads";
		}
	}
	let every: string[];
	try {
		every = readdirSync(workspaces);
	} catch {
		return "the quests' scratch folders can't be listed";
	}
	for (const quest of every) {
		const names = listed(handoverOf(workspaces, quest, here));
		if (!Array.isArray(names)) {
			if (absent(names)) continue;
			return "a quest's handover here can't be read";
		}
		if (
			names.some((name) => name === session || name.startsWith(`${session}.`))
		)
			return "a handover here names the session";
	}
	return undefined;
}
