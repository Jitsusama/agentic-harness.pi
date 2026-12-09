/**
 * Whether a session may have left this machine alive with its node
 * never seeing it go, as far as the carries this machine holds say.
 *
 * A node says a tree's record `lesser` where a session of it ended by
 * its own word alone, with the leaving unwatched. What such an end may
 * hide is a session a carry started elsewhere, of which the node heard
 * nothing since. A carry from this machine stages beside the quests'
 * scratch folders, then leaves a done file named for the session in
 * its quest's handover here, which stays, under that name or one set
 * aside, once the session is back. So a tree said lesser may go only
 * where no carry is staged on this machine, the quests that list the
 * tree each hold a handover here that can be read, and no quest's
 * handover here holds a file named for the session.
 *
 * It keeps on any doubt: a link anywhere between a scratch folder and
 * its handover, a folder that can't be listed, a staging left behind.
 * It is needed and is no proof, and these it can't see:
 *
 * - A handover cleared away and made again before the end was noted.
 *   A quest that never carried holds no handover here, which can't be
 *   told from one cleared away, so its lesser trees are kept.
 * - A done file taken out by a command of its quest, whose scratch a
 *   fenced command may write: the folder still reads and names nobody.
 * - A quest sealed here while its session runs elsewhere, whose
 *   scratch, the handover with it, is gone.
 * - A session about to be carried, between one carry's end and the
 *   next one's staging.
 *
 * A session that left and came back keeps its tree for as long as its
 * done file stands, which errs toward keeping.
 */

import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CARRY_STAGING } from "../sandbox/quest-folders.ts";
import { HANDOVER } from "./handover.ts";
import { STAGING } from "./stage.ts";

/** A session's or a quest's id as one file name: no path, no flag. */
const PLAIN_NAME = /^[A-Za-z0-9_][A-Za-z0-9_-]*$/;

/** Why a session may have left alive unseen, by one look at the carries here. */
export type UnseenLook = (
	session: string,
	quests: readonly string[],
) => string | undefined;

/**
 * What a path is, a link at its end not followed: `unread` for a link,
 * as a command may plant for a reader to follow, and for one that
 * can't be asked, which may hide a folder that is there.
 */
function kindOf(path: string): "folder" | "other" | "absent" | "unread" {
	try {
		const found = lstatSync(path);
		if (found.isSymbolicLink()) return "unread";
		return found.isDirectory() ? "folder" : "other";
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		return code === "ENOENT" || code === "ENOTDIR" ? "absent" : "unread";
	}
}

/**
 * The names `quest`'s handover for `here` holds, `absent` where the
 * quest holds none, and `unread` where a step toward it is a link or
 * no folder, or can't be listed.
 */
function handoverNames(
	workspaces: string,
	quest: string,
	here: string,
): string[] | "absent" | "unread" {
	const scratch = join(workspaces, quest);
	const first = kindOf(scratch);
	// A file beside the scratch folders is no quest's.
	if (first === "absent" || first === "other") return "absent";
	if (first === "unread") return "unread";
	for (const step of [join(scratch, HANDOVER), join(scratch, HANDOVER, here)]) {
		const kind = kindOf(step);
		if (kind === "absent") return "absent";
		if (kind !== "folder") return "unread";
	}
	try {
		return readdirSync(join(scratch, HANDOVER, here));
	} catch {
		return "unread";
	}
}

/**
 * Whether a carry is staged beside the scratch folders in
 * `workspaces`, under way or left unfinished; a staging that can't be
 * listed counts as one.
 */
function staged(workspaces: string): boolean {
	const root = join(workspaces, CARRY_STAGING);
	const kind = kindOf(root);
	if (kind === "absent") return false;
	if (kind !== "folder") return true;
	try {
		return readdirSync(root).some((quest) => {
			const folder = join(root, quest);
			if (kindOf(folder) !== "folder") return true;
			return readdirSync(folder).some((name) => name.startsWith(STAGING));
		});
	} catch {
		return true;
	}
}

/**
 * One look at the carries this machine, `here`, holds in `workspaces`,
 * to weigh any number of sessions by: every folder is read as this is
 * called and none again, so a look is good for one pass and no longer.
 * It says why a session may have left alive unseen, or nothing where
 * no carry is staged here, every quest that lists the session's tree
 * holds a handover here that reads, and no quest's handover here names
 * the session.
 */
export function unseenLook(workspaces: string, here: string): UnseenLook {
	let every: string[];
	try {
		every = readdirSync(workspaces);
	} catch {
		return () => "the quests' scratch folders can't be listed";
	}
	if (staged(workspaces)) {
		return () => "a carry from this machine is under way or left unfinished";
	}
	const handovers = new Map(
		every.map((quest) => [quest, handoverNames(workspaces, quest, here)]),
	);
	const unread = [...handovers.values()].includes("unread");
	return (session, quests) => {
		if (!PLAIN_NAME.test(session)) return "its session's id is no file's name";
		if (quests.length === 0) return "no quest is known to list it";
		if (quests.some((quest) => !Array.isArray(handovers.get(quest)))) {
			return "a quest that lists it holds no handover here that reads";
		}
		if (unread) return "a quest's handover here can't be read";
		for (const names of handovers.values()) {
			if (
				Array.isArray(names) &&
				names.some((name) => name === session || name.startsWith(`${session}.`))
			) {
				return "a handover here names the session";
			}
		}
		return undefined;
	};
}
