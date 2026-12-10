/**
 * Which recorded trees something is still working in, whatever their
 * records' owners say.
 *
 * An owner names a process, and a session outlives its process: after a
 * restart a resumed session runs in a new one and goes on using its
 * trees by path. Its record then names only the old process, which
 * reads as ended. The sweep took trees from sessions still using them
 * that way until it asked this, and on 10 November `work reclaim`, which
 * didn't, would have taken 59 clean snapshots in one checkout that two
 * running sessions still named (E000B57C). Anything that takes a tree
 * because its owners have ended asks this first.
 */

import { existsSync, realpathSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import type { HeldTree, TreeBroker } from "./broker.ts";
import {
	type NodeStands,
	type NodeTally,
	nodeKeepOf,
	type Standing,
} from "./node-stands.ts";
import { readPlain } from "./plain-file.ts";

/** What tells a tree is in use beyond its record's owners. */
export interface UseSigns {
	/**
	 * The pi sessions running now, by session id. A tree a running
	 * session holds is kept, whichever process that session now runs in.
	 */
	liveSessions?(): Promise<ReadonlySet<string>>;
	/**
	 * The working folders of every process running now. Read without
	 * holding the event loop where it can be, since a shared host's other
	 * conversations wait on it: on 14 November reading them all at once
	 * held it 469 ms.
	 */
	standingIn?(): readonly string[] | Promise<readonly string[]>;
	/**
	 * Which of `paths`, each a real path, a process running now works in
	 * or holds a file open in, or a live session's folder lies in. Read
	 * afresh at each asking, just before trees a session still open holds
	 * are taken, since a census from the start of a sweep is minutes old
	 * by then; and asked only of those, since reading every process's
	 * descriptors is a walk of thousands. Nothing when the machine can't
	 * say, as when a reading fails or can't be shown whole, and then
	 * nothing is taken.
	 */
	busyAmong?(
		paths: readonly string[],
	): Promise<ReadonlySet<string> | undefined>;
	/**
	 * The working folders of every session that may work in one, wherever
	 * it runs. A hosted conversation's folder is no process's: on 11
	 * November a sweep took one while its host held it open.
	 */
	sessionFolders?(): Promise<readonly string[]>;
	/**
	 * When this boot began, in milliseconds since the epoch. A tree whose
	 * record names no session is kept once its git has moved since then,
	 * since a session that resumed in a new process may be working in it.
	 */
	bootedAt?: number;
	/**
	 * How the machine's node says the sessions the records name stand
	 * (node-stands.ts). Asked only of trees nothing above keeps, and it
	 * only ever keeps one: where it can't be read the trees are judged as
	 * without it.
	 */
	nodeStands?(): Promise<NodeStands>;
	/**
	 * Why each of `sessions` can't be counted ended by what this machine
	 * itself holds of it, by session: its log and when it was last
	 * written, the mesh, the sessions nobody closed and the park markers.
	 * Asked only of the sessions of a claimed tree no node says anything
	 * of, by a run that may put work aside, and only to count what going
	 * by it would do (unknown-here.ts): no tree goes by it.
	 */
	notEndedHere?(
		sessions: readonly string[],
	): Promise<ReadonlyMap<string, string>>;
	/**
	 * The sessions a handover on this machine marks as having left alive,
	 * by session id. Asked only where the node says nothing of a session.
	 */
	leftAlive?(): Promise<ReadonlySet<string>>;
	/**
	 * Why `session` may have left this machine alive with nothing here
	 * to show it, or nothing where what `quests`, the quests that list
	 * its tree, hold of a carry was read and shows none of it. Asked,
	 * afresh each time, only of a tree the node says `lesser`
	 * (node-frees.ts); without it such a tree is kept.
	 */
	leftUnseen?(session: string, quests: readonly string[]): string | undefined;
	/**
	 * One look at what this machine holds of carries, answering as
	 * {@link UseSigns.leftUnseen} does for any number of sessions without
	 * reading again: for the first pass over every tree, never for a
	 * tree about to go. Without it each session is asked afresh.
	 */
	unseenLook?(): (
		session: string,
		quests: readonly string[],
	) => string | undefined;
}

/** The sessions a tree's record names, where it names them soundly. */
function sessionsOf(tree: HeldTree): string[] {
	return Array.isArray(tree.sessions)
		? tree.sessions.filter((one): one is string => typeof one === "string")
		: [];
}

/**
 * The trees something is working in: one a running session holds, one a
 * running process or a live session stands in, one with no session
 * named whose git has moved since this boot began, and one the node's
 * word of its session keeps ({@link inUseWithNode}). Where a tree
 * nothing here keeps is among them the node's reader is asked, which
 * may take as long as it is given, so nothing calls this under a
 * record's lock: what is asked there is {@link treesInUseHere}.
 */
export async function treesInUse(
	signs: UseSigns,
	trees: readonly HeldTree[],
): Promise<HeldTree[]> {
	return (await inUseWithNode(signs, trees)).trees;
}

/** Why a sign that threw couldn't be read, in a line. */
function unreadFor(error: unknown): string {
	const why = error instanceof Error ? error.message : String(error);
	return `the node's word couldn't be asked for: ${why.split("\n")[0]?.slice(0, 160)}`;
}

/**
 * The trees something is working in, as {@link treesInUse} names them,
 * in the order given, and of those the ones only the node's word keeps,
 * beside a count of what that word did where a node was asked. The node
 * is asked only where a tree is left that nothing here keeps, and a
 * sign that fails is one that wasn't read: it keeps nothing more, and
 * the count says why.
 */
export async function inUseWithNode(
	signs: UseSigns,
	trees: readonly HeldTree[],
): Promise<{
	trees: HeldTree[];
	byNode: HeldTree[];
	node?: NodeTally;
	/** What the node said, for what a claimed tree is spent by. */
	said?: Pick<NodeStands, "answers" | "unfreed" | "blind" | "whole">;
}> {
	const here = new Set(await treesInUseHere(signs, trees));
	const rest = trees.filter((tree) => !here.has(tree));
	if (signs.nodeStands === undefined || rest.length === 0) {
		return { trees: trees.filter((tree) => here.has(tree)), byNode: [] };
	}
	const said: NodeStands = await signs.nodeStands().catch((error: unknown) => ({
		stands: new Map<string, Standing>(),
		unread: unreadFor(error),
		// A word not read frees nothing, and the line says so.
		unfreed: unreadFor(error),
	}));
	const node: NodeTally = {
		runs: 0,
		parked: 0,
		carried: 0,
		marked: 0,
		unknownAsBefore: 0,
		...(said.unread === undefined ? {} : { unread: said.unread }),
	};
	// Read once, and only where a session reads as one the node says
	// nothing of: a machine with no such session lists no handover.
	let marked: ReadonlySet<string> | undefined;
	const kept = new Set<HeldTree>();
	for (const tree of rest) {
		const sessions = sessionsOf(tree);
		const unknown = sessions.filter(
			(one) => said.stands.get(one) === "unknown",
		);
		if (unknown.length > 0 && marked === undefined) {
			marked = await (
				signs.leftAlive?.() ?? Promise.resolve(new Set<string>())
			).catch((error: unknown) => {
				node.unread ??= unreadFor(error);
				return new Set<string>();
			});
		}
		const why = nodeKeepOf(sessions, said.stands, marked ?? new Set());
		if (why !== undefined) {
			node[why] += 1;
			kept.add(tree);
		} else if (sessions.length > 0 && unknown.length === sessions.length) {
			node.unknownAsBefore += 1;
		}
	}
	return {
		trees: trees.filter((tree) => here.has(tree) || kept.has(tree)),
		byNode: rest.filter((tree) => kept.has(tree)),
		node,
		said: {
			...(said.answers === undefined ? {} : { answers: said.answers }),
			...(said.unfreed === undefined ? {} : { unfreed: said.unfreed }),
			...(said.blind === undefined ? {} : { blind: said.blind }),
			...(said.whole === undefined ? {} : { whole: said.whole }),
		},
	};
}

/**
 * The trees this machine's own signs say something is working in, read
 * afresh and asking no node: what a take asks again under its record's
 * lock, where a session that took the tree up since runs on this
 * machine and so shows in these.
 */
export async function treesInUseHere(
	signs: UseSigns,
	trees: readonly HeldTree[],
): Promise<HeldTree[]> {
	const live = (await signs.liveSessions?.()) ?? new Set<string>();
	const standing = [
		...((await signs.standingIn?.()) ?? []),
		...((await signs.sessionFolders?.()) ?? []),
	].map(resolvedPath);
	return trees.filter((tree) => {
		const sessions = Array.isArray(tree.sessions) ? tree.sessions : [];
		if (sessions.some((one) => live.has(one))) return true;
		const path = resolvedPath(tree.path);
		if (standing.some((one) => one === path || one.startsWith(`${path}/`))) {
			return true;
		}
		return (
			sessions.length === 0 &&
			signs.bootedAt !== undefined &&
			gitMovedSince(tree.path, signs.bootedAt)
		);
	});
}

/**
 * The recorded trees a survey keeps as held: those a running owner
 * holds and those something still works in, leaving out the ones no
 * record attributes, which it keeps and says apart.
 */
export async function treesToKeep(
	broker: Pick<TreeBroker, "held" | "stillHeld" | "unattributed">,
	signs: UseSigns,
): Promise<string[]> {
	const unattributed = new Set(broker.unattributed().map((one) => one.path));
	const attributed = (trees: readonly HeldTree[]) =>
		trees.filter((one) => !unattributed.has(one.path));
	const kept = [
		...attributed(await broker.stillHeld()),
		...(await treesInUse(signs, attributed(broker.held()))),
	].map((one) => one.path);
	return [...new Set(kept)];
}

/** A path with its links resolved, as git reports one. */
export function resolvedPath(path: string): string {
	try {
		return realpathSync(path);
	} catch {
		// Gone from disk: its own name is still the best one for it.
		return path;
	}
}

/** What git rewrites in a tree's own git folder as it is used. */
const MOVES_WITH_USE = ["HEAD", "index", join("logs", "HEAD")] as const;

/**
 * Whether a tree's git has moved since `since`: a checkout, a commit, a
 * fetch into it or a status that refreshed its index. A tree whose
 * checkout is a `src` folder inside it is read there.
 */
function gitMovedSince(path: string, since: number): boolean {
	return gitMovedAt(path) > since;
}

/**
 * When a tree's git last moved, in milliseconds since the epoch, as
 * {@link gitMovedSince} reads it, or 0 for a tree with no git to say.
 */
export function gitMovedAt(path: string): number {
	const checkout = existsSync(join(path, ".git")) ? path : join(path, "src");
	const gitDir = gitDirOf(checkout);
	if (gitDir === undefined) return 0;
	return Math.max(
		0,
		...MOVES_WITH_USE.map((one) => {
			try {
				return statSync(join(gitDir, one)).mtimeMs;
			} catch {
				// Not every tree has each of these; one missing says nothing.
				return 0;
			}
		}),
	);
}

/**
 * Whether nothing has moved a tree's HEAD since `since`: no checkout,
 * commit, reset or rebase. The index is left out, since a status from
 * anybody, the sweep's own included, rewrites it without any work
 * being done. A tree whose git can't be found says it has moved, so
 * nothing is taken on a guess.
 */
export function headStillSince(path: string, since: number): boolean {
	const checkout = existsSync(join(path, ".git")) ? path : join(path, "src");
	const gitDir = gitDirOf(checkout);
	if (gitDir === undefined) return false;
	return ["HEAD", join("logs", "HEAD")].every((one) => {
		try {
			return statSync(join(gitDir, one)).mtimeMs <= since;
		} catch {
			// A tree with no reflog has only its HEAD to say when it moved.
			return one !== "HEAD";
		}
	});
}

/**
 * Whether a tree has sat still since `since`: its HEAD and reflog, as
 * {@link headStillSince} reads them, or, with no git to say, the tree's
 * folder and its `src` folder, which change as anything is added to or
 * taken from them.
 */
export function treeStillSince(path: string, since: number): boolean {
	const checkout = existsSync(join(path, ".git")) ? path : join(path, "src");
	if (gitDirOf(checkout) !== undefined) return headStillSince(path, since);
	return [path, checkout].every((one) => {
		try {
			return statSync(one).mtimeMs <= since;
		} catch {
			// A folder that isn't there has nothing in it to have moved.
			return true;
		}
	});
}

/**
 * When a tree last moved, in milliseconds since the epoch, by what
 * {@link treeStillSince} reads: its HEAD and reflog, or, with no git
 * to say, its folder and its `src` folder. 0 where none can be read.
 */
export function treeMovedAt(path: string): number {
	const checkout = existsSync(join(path, ".git")) ? path : join(path, "src");
	const gitDir = gitDirOf(checkout);
	const read =
		gitDir === undefined
			? [path, checkout]
			: ["HEAD", join("logs", "HEAD")].map((one) => join(gitDir, one));
	return Math.max(
		0,
		...read.map((one) => {
			try {
				return statSync(one).mtimeMs;
			} catch {
				// Not there: it says nothing of when the tree moved.
				return 0;
			}
		}),
	);
}

/** The git folder of a checkout, whether `.git` is one or points at one. */
function gitDirOf(checkout: string): string | undefined {
	const dotGit = join(checkout, ".git");
	try {
		if (statSync(dotGit).isDirectory()) return dotGit;
		const said = /^gitdir: (.+)$/m.exec(readPlain(dotGit) ?? "")?.[1];
		return said === undefined ? undefined : resolve(checkout, said.trim());
	} catch {
		// No checkout here, so there is no git to have moved.
		return undefined;
	}
}
