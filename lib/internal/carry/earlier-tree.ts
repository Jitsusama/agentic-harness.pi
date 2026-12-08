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
 * hosts' rosters. Any other stays, and the arrival is refused as
 * before, saying which of those it failed.
 *
 * What it doesn't do: remove a tree put aside, ever, so each return
 * with work since costs the room one more checkout's files until
 * someone takes them out; see a process that works in the tree from
 * another pid namespace, or one that enters it between the look and the
 * rename, which then works on in the tree put aside; or put aside a
 * tree the records don't name, as one the room's node seated a session
 * in is.
 */

import { lstatSync, mkdirSync, renameSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { workingIn } from "../../core/internal/quest/workspace.ts";
import { createTreeMemory } from "../../core/work/memory.ts";
import { FROM_MACHINE, sessionAddress } from "../../mesh/address.ts";
import { giveSteer } from "../../mesh/steer.ts";
import { CARRIED } from "./arrival-holds.ts";
import { messageOf } from "./message.ts";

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
 * made it, that session alone holds it, and nothing works in it.
 */
export function notOwnEarlier(
	{ records, session }: Asking,
	named: string,
	at: string,
	working: Working = workingIn,
): string | undefined {
	let held: ReturnType<ReturnType<typeof createTreeMemory>["recall"]>;
	try {
		held = createTreeMemory(records, { sessions: () => [session] }).recall();
	} catch (error) {
		return `the work tool's records couldn't be read: ${messageOf(error)}`;
	}
	const tree = held.find((one) => one.path === named);
	if (tree === undefined) return "the work tool's records name no tree there";
	if (tree.providerId !== CARRIED) {
		return "the work tool's records don't say a carry made it";
	}
	const sessions: unknown = tree.sessions;
	const alone =
		Array.isArray(sessions) && sessions.length === 1 && sessions[0] === session;
	if (!alone) {
		return "the work tool's records don't say this session alone holds it";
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
 * Renames the tree at `path` whole into `aside`, under its place
 * within `trees` and the time `at`; answers where it lies now, or why
 * it couldn't be moved, which leaves it where it stood. A name already
 * taken there by a folder that holds anything refuses the rename.
 */
export function putAside(
	path: string,
	trees: string,
	aside: string,
	at: number,
): { readonly at: string } | { readonly refused: string } {
	const name = relative(trees, path).split(sep).join("+");
	const kept = join(aside, `${name}.earlier-${at}`);
	try {
		renameSync(path, kept);
		return { at: kept };
	} catch (error) {
		return {
			refused: `The tree this session left there before couldn't be put aside at ${kept}: ${messageOf(error)}`,
		};
	}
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
	/** Where the tree that stood there before is kept. */
	readonly earlier?: string;
}

/** The program a machine steer names as its writer here. */
const PI_CARRY = "pi-carry";

/**
 * Tells the arriving session, through its own steer inbox under `root`,
 * where each tree it left here before is kept, by the lines its
 * arrival `said`, as the machine's pi-carry rather than the person:
 * what it left there beyond what it was carried with is nowhere else.
 * Answers the steer's file name, or nothing where no line says a tree
 * was put aside.
 */
export function tellEarlier(
	root: string,
	session: string,
	said: readonly Said[],
): string | undefined {
	const aside = said.flatMap(({ kind, path, earlier }) =>
		kind === "tree" && path !== undefined && earlier !== undefined
			? [`the one that stood at ${path} is kept at ${earlier}`]
			: [],
	);
	if (aside.length === 0) return undefined;
	const each = aside.join(", and ");
	return giveSteer(root, sessionAddress(session), {
		text: `This session was carried back to a machine it had left a tree on. Each tree that still stood at its place there was put aside whole, and the carried one made in its place: ${each}. The carried trees hold what this session was carried with; anything else it wants from one put aside is read there. Nothing removes a tree put aside.`,
		from: FROM_MACHINE,
		by: PI_CARRY,
		at: new Date().toISOString(),
	});
}
