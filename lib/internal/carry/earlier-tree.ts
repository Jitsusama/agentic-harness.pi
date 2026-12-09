/**
 * The tree a session left in a room's shared trees when it was carried
 * on, as its arrival back finds it ([`room-tree.ts`](room-tree.ts)).
 *
 * A tree an arrival made stays where it stands once its session is
 * carried on: it is a repository of its own, whose branches lie nowhere
 * else, so nothing lets it go. A carry back with work since then found
 * it behind what was carried and was refused, after the session had
 * ended where it left. Writing the carried work into it would run git
 * outside any fence in a tree every fenced command on the room can
 * write, hooks and settings included. So it is put aside instead: the
 * carried tree is made as any is, where no fenced command writes, and
 * the earlier one is renamed whole into the room's folder for trees put
 * aside, as the carried one is renamed into its place. Nothing in it is
 * read to decide that, written or removed, whatever it holds: it is
 * most often left with the changes it was carried away with, and what
 * it holds beyond the carried tree is still there to be read.
 *
 * Only the arriving session's own tree is put aside, since moving a
 * tree from under another session would cost that session its place:
 * one the work broker's records say a carry made
 * ([`arrival-holds.ts`](arrival-holds.ts)) and that session alone
 * holds, with nothing on the machine working in it, by `/proc` and the
 * hosts' rosters, and with no pi here running that session by now: one
 * that arrived an hour ago works in its tree between commands with no
 * process standing in it, and an arrival of its carry started again
 * would else move the tree from under it. One folder may be filed under two keys, and spelled
 * by its links or as they lead, so every record of the folder is
 * read: one must say a carry made it, and none may name another
 * session. Any other stays, and the arrival is refused as before,
 * saying which of those it failed.
 *
 * Only the folder that was judged is left put aside. A fenced command
 * on the room can put another folder, or a link above it, at the
 * place between the look and the rename, so the folder judged is
 * known by the disk's own number for it and the time it was made,
 * and what the rename moved is looked at again: anything else is
 * moved back by the place's name, and nothing is put aside. That
 * much is best effort. A folder that isn't the one judged is moved
 * for the length of two renames; where the place's name leads
 * elsewhere by the second, it goes there, and where the second
 * fails it stays in the folder for trees put aside. Each is said,
 * and the second on the tree's line too (`earlier`), so the session
 * is steered to it. A disk that keeps no time of making tells a
 * folder made since, under a number the judged one had, from none.
 *
 * What it doesn't do: remove a tree put aside, ever, so each return
 * with work since costs the room one more checkout's files until
 * someone takes them out, and one put aside carries no name of whose
 * it was beyond its place and time; see a process that works in the
 * tree from another pid namespace, or one that enters it between the
 * look and the rename, which then works on in the tree put aside; put
 * aside a tree the records don't name, as one the room's node seated a
 * session in is; or tell an older carried tree from a newer one that
 * stands there, so a session carried back with less than it left has
 * the tree with more put aside, kept whole.
 */

import { lstatSync, mkdirSync, renameSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { workingIn } from "../../core/internal/quest/workspace.ts";
import { createTreeMemory } from "../../core/work/memory.ts";
import { FROM_MACHINE, sessionAddress } from "../../mesh/address.ts";
import { giveSteer } from "../../mesh/steer.ts";
import { CARRIED } from "../work-records.ts";
import { followed } from "./arrival-holds.ts";
import { checkoutSaid } from "./last-copy.ts";
import { messageOf } from "./message.ts";
import { PI_CARRY } from "./ordered.ts";

/** What works in a folder: processes by pid, hosted conversations by session. */
export type Working = (folder: string) => readonly (number | string)[];

/** Whose arrival asks, and where the work broker's records of trees lie. */
interface Asking {
	readonly records: string;
	readonly session: string;
}

/**
 * Why the tree the records name `named`, standing at `at`, isn't the
 * arriving session's own to put aside; nothing where it is: a carry
 * made it, that session alone holds it, no pi here `runs` the session
 * and nothing works in it. Every record of the folder is read, however it spells it: one
 * session's work tool may file it as its links lead and another's as
 * a done file names it.
 */
export function notOwnEarlier(
	{ records, session }: Asking,
	named: string,
	at: string,
	working: Working = workingIn,
	runs: () => boolean = () => false,
): string | undefined {
	let held: ReturnType<ReturnType<typeof createTreeMemory>["recall"]>;
	try {
		held = createTreeMemory(records, { sessions: () => [session] }).recall();
	} catch (error) {
		return `the work tool's records couldn't be read: ${messageOf(error)}`;
	}
	const real = followed(at);
	const trees = held.filter(
		(one) =>
			one.path === named || one.path === at || followed(one.path) === real,
	);
	if (trees.length === 0) return "the work tool's records name no tree there";
	if (!trees.some((tree) => tree.providerId === CARRIED)) {
		return "the work tool's records don't say a carry made it";
	}
	const alone = (sessions: unknown) =>
		Array.isArray(sessions) && sessions.length === 1 && sessions[0] === session;
	if (!trees.every((tree) => alone(tree.sessions))) {
		return "the work tool's records don't say this session alone holds it";
	}
	if (runs()) {
		return "a pi on this machine runs this session by now, so the tree is the one it works in";
	}
	const there = working(at).map((one) =>
		typeof one === "number" ? `process ${one}` : `session ${one}`,
	);
	if (there.length === 0) return undefined;
	return `${there.join(" and ")} ${there.length === 1 ? "works" : "work"} in it`;
}

/** Whether `path` is a folder, not a link to one. */
function isFolder(path: string): boolean {
	try {
		return lstatSync(path).isDirectory();
	} catch {
		return false;
	}
}

/**
 * Why no tree is put aside in the room's folder for that at `aside`:
 * it, or the folder it lies in, is no folder of its own, so a link
 * there would send the rename wherever it leads; or it can't be made.
 * Nothing where it stands ready.
 */
export function asideUnready(aside: string): string | undefined {
	for (const level of [dirname(aside), aside]) {
		try {
			mkdirSync(level);
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
				return `The room's folder for trees put aside couldn't be made at ${level}: ${messageOf(error)}`;
			}
		}
		if (!isFolder(level)) {
			return `The room's folder for trees put aside lies past a link at ${level}, which would send what an arrival writes wherever it leads, so no tree is put aside through it.`;
		}
	}
	return undefined;
}

/**
 * Which folder stands at `path`, by the disk's own number for it and
 * the time it was made, or nothing where none can be looked at: what
 * a folder judged is known again by, whatever name it has since. The
 * number alone is given again to a folder made once the first is
 * removed.
 */
export function standsAs(path: string): string | undefined {
	try {
		const found = lstatSync(path, { bigint: true });
		return found.isDirectory()
			? `${found.dev}:${found.ino}:${found.birthtimeNs}`
			: undefined;
	} catch {
		// Nothing there can be looked at, so nothing there was judged.
		return undefined;
	}
}

/** How a folder that wasn't the one judged is refused, once it is put back. */
export const NOT_JUDGED =
	"What stood there when it came to be put aside isn't the tree judged this session's own, so it was put back and nothing is put aside.";

/** Why a tree wasn't put aside, and where what was moved lies where it didn't go back. */
interface NotAside {
	readonly refused: string;
	/** Where the folder moved still lies, in the folder for trees put aside. */
	readonly lies?: string;
}

/**
 * Renames the tree at `path` whole into `aside`, under its place
 * within `trees` and the time `at`; answers where it lies now, or why
 * it couldn't be moved, which leaves it where it stood. A name already
 * taken there by a folder that holds anything refuses the rename.
 * What was moved is looked at again: where it isn't the folder
 * `judged` ({@link standsAs}), as where another took the place since,
 * it goes back by the place's name and nothing is put aside. The
 * place is looked at once more then: where the folder isn't what
 * stands there, as where a link above it moved between the two
 * renames, that is said; and where it couldn't go back, the answer
 * names where it `lies`.
 */
export function putAside(
	path: string,
	trees: string,
	aside: string,
	at: number,
	judged: string,
): { readonly at: string } | NotAside {
	const name = relative(trees, path).split(sep).join("+");
	const kept = join(aside, `${name}.earlier-${at}`);
	try {
		renameSync(path, kept);
	} catch (error) {
		return {
			refused: `The tree this session left there before couldn't be put aside at ${kept}: ${messageOf(error)}`,
		};
	}
	const moved = standsAs(kept);
	if (moved === judged) return { at: kept };
	try {
		renameSync(kept, path);
	} catch (error) {
		return {
			refused: `What stood there when it came to be put aside isn't the tree judged this session's own, and it couldn't be put back, so it lies at ${kept}: ${messageOf(error)}`,
			lies: kept,
		};
	}
	if (moved !== undefined && standsAs(path) === moved) {
		return { refused: NOT_JUDGED };
	}
	return {
		refused: `What stood there when it came to be put aside isn't the tree judged this session's own. It was moved back by the name of its place, ${path}, which led elsewhere by then, so it lies wherever that name led and not where it stood.`,
	};
}

/**
 * Puts the tree kept at `kept` back at `path`, where the carried one
 * couldn't take its place; answers where it is left where it couldn't
 * be, or nothing.
 */
export function putBack(kept: string, path: string): string | undefined {
	try {
		renameSync(kept, path);
		return undefined;
	} catch (error) {
		return `${keptAt(kept)}, since it couldn't be put back: ${messageOf(error)}`;
	}
}

/** What is said of a tree put aside that stays there. */
export function keptAt(kept: string): string {
	return `the tree this session left there before is kept whole at ${kept}`;
}

/** A line an arrival said, as far as it says a tree was put aside. */
interface Said {
	readonly kind: string;
	/** A tree's place. */
	readonly path?: string;
	/** How making the carried tree there went. */
	readonly did?: string;
	/** Where the tree that stood there before is kept. */
	readonly earlier?: string;
}

/**
 * Tells the arriving session, through its own steer inbox under `root`,
 * where each tree it left here before is kept, by the lines its
 * arrival `said`, as the machine's pi-carry rather than the person:
 * what it left there beyond what it was carried with is nowhere else.
 * One whose carried tree was refused once it was put aside is said
 * too, with its place left empty. A place is a done file's word and
 * a folder's name, so each is said in quotes, on one line and
 * bounded. Answers the steer's file name, or nothing where no line
 * says a tree was put aside.
 */
export function tellEarlier(
	root: string,
	session: string,
	said: readonly Said[],
): string | undefined {
	const aside = said.flatMap(({ kind, path, did, earlier }) =>
		kind === "tree" && path !== undefined && earlier !== undefined
			? [
					`the one that stood at ${checkoutSaid(path)} is kept at ${checkoutSaid(earlier)}, ${
						did === "refused"
							? "and the carried one couldn't be put in its place"
							: "with the carried one in its place"
					}`,
				]
			: [],
	);
	if (aside.length === 0) return undefined;
	const each = aside.join("; ");
	return giveSteer(root, sessionAddress(session), {
		text: `This session was carried back to a machine it had left a tree on. Each tree that still stood at its place there was put aside whole for the carried one: ${each}. The carried trees hold what this session was carried with; anything else it wants from one put aside is read there. Nothing removes a tree put aside.`,
		from: FROM_MACHINE,
		by: PI_CARRY,
		at: new Date().toISOString(),
	});
}
