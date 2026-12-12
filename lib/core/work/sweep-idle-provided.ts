/**
 * Which snapshots another provider cut the sweep takes from the live
 * sessions holding them.
 *
 * The idle rules of `sweep-idle.ts` take a git snapshot a live session
 * left unused four hours, moving it aside. A snapshot another provider
 * cut, as World's are, went only once every session its record named
 * had ended, so a session that stayed open kept every one it ever
 * asked for: on 5 December one session on a Mac held 2,100 of the 2,601
 * recorded there, 1,995 of them unasked for over a day, with the disk
 * 96% full, and on the Linux desktop live sessions held 259.
 *
 * So one nobody has asked for in a day goes too, whoever holds it, when
 * its provider says it loses nothing by going: a snapshot is cut again
 * at its commit by asking for it. It is kept by every rule a git
 * snapshot is kept by, a claim, a process working in it, a use within
 * the day, and by whatever its provider keeps it for. A provider that
 * can't say keeps all of its trees.
 *
 * One its provider keeps stays oldest, so it is remembered as kept at
 * the use it was judged at and passed over while that reads the same,
 * for a week at most, as a kept worktree is (`sweep-idle-kept.ts`):
 * asked again every run, the kept ones would spend each run's time
 * ahead of the ones that could go.
 */

import type { HeldTree, TreeProvider } from "./broker.ts";
import { resolvedPath as resolved } from "./in-use.ts";
import {
	IDLE_TAKES_PER_SWEEP,
	type IdleChoice,
	lastUsed,
} from "./sweep-idle.ts";
import { pinnedCommit } from "./tree.ts";

/**
 * How long a snapshot another provider cut goes unasked for, held by a
 * live session, before the sweep takes it: a day, where a git snapshot
 * waits four hours, since cutting one again costs its provider minutes
 * where git's costs seconds.
 */
export const IDLE_PROVIDED_MS = 24 * 60 * 60 * 1000;

/**
 * The file beside the sweep's lock that keeps which of them their
 * provider kept, each at the use it was judged at.
 */
export const PROVIDED_KEPT = "provided-kept.json";

/** The provider whose trees the idle rules of `sweep-idle.ts` take. */
const GIT_WORKTREE = "git-worktree";

/** A provider's snapshot to take, with the commit it was pinned at. */
export interface IdleProvided {
	tree: HeldTree;
	commit: string;
	/** When it was last used, in milliseconds since the epoch. */
	usedAt: number;
	provider: TreeProvider;
}

/** What choosing them needs beside what choosing git's snapshots does. */
export interface ProvidedChoice extends IdleChoice {
	/**
	 * The providers loaded here; a tree of one that isn't is kept. Asked
	 * only once a tree of another provider is found, so a run with none
	 * loads none for this.
	 */
	providers: () => readonly TreeProvider[];
	/** Hears of each snapshot its provider kept or couldn't judge, and why. */
	kept?: (tree: HeldTree, why: string) => void;
}

/**
 * The snapshots among `held`, which live sessions hold, that a provider
 * other than git's cut, that nothing has used within
 * {@link IDLE_PROVIDED_MS}, and that their provider says lose nothing by
 * going, at most `choice.most` of them, least recently used first. Each
 * folder is given once, however many records name it, dated by the
 * latest use any of them shows, and judged only once the one before it
 * has been dealt with: give it every record of each such folder, a
 * twin whose own sessions have ended among them, or a folder is dated
 * by one record alone. One `choice.verdicts` says its provider kept at
 * the same use is passed over unasked. Throws when there are some to
 * judge and the machine can't say which processes hold them.
 */
export async function* eachIdleProvided(
	held: readonly HeldTree[],
	choice: ProvidedChoice,
): AsyncGenerator<IdleProvided> {
	const since = choice.now - IDLE_PROVIDED_MS;
	const byPath = new Map<
		string,
		{ tree: HeldTree; usedAt: number; path: string; provider: TreeProvider }
	>();
	const unsure = new Set<string>();
	let loaded: readonly TreeProvider[] | undefined;
	for (const tree of held) {
		if (tree.providerId === GIT_WORKTREE) continue;
		const path = resolved(tree.path);
		loaded ??= choice.providers();
		const provider = loaded.find((one) => one.id === tree.providerId);
		// A record no rule here can judge keeps its folder, whatever a twin
		// filed beside it says: one being removed, one naming nobody, one
		// whose provider isn't loaded or can't say whether it is spent.
		if (
			tree.going !== undefined ||
			!Array.isArray(tree.owners) ||
			tree.owners.length === 0 ||
			provider?.whyKept === undefined
		) {
			unsure.add(path);
			continue;
		}
		const usedAt = lastUsed(tree, choice.askedAt(tree.path, tree.identity.key));
		const before = byPath.get(path);
		const pinned = pinnedCommit(tree.identity) !== undefined;
		byPath.set(path, {
			tree: before !== undefined && !pinned ? before.tree : tree,
			usedAt: Math.max(usedAt, before?.usedAt ?? 0),
			path,
			provider,
		});
	}
	const aged = [...byPath.values()]
		.filter(
			({ tree, usedAt, path }) =>
				!unsure.has(path) &&
				pinnedCommit(tree.identity) !== undefined &&
				usedAt <= since,
		)
		.sort((a, b) => a.usedAt - b.usedAt);
	const claimed = choice.claims.map(resolved);
	const unclaimed = aged.filter(({ path }) => {
		const inside = (one: string) => one === path || one.startsWith(`${path}/`);
		return !claimed.some((one) => inside(one) || path.startsWith(`${one}/`));
	});
	if (unclaimed.length === 0) return;
	const busy = await choice.busyAmong?.(unclaimed.map(({ path }) => path));
	if (busy === undefined)
		throw new Error("the machine can't say which processes hold its trees");
	const most = choice.most ?? IDLE_TAKES_PER_SWEEP;
	const floor = Math.min(most, IDLE_TAKES_PER_SWEEP);
	let given = 0;
	for (const [at, { tree, usedAt, path, provider }] of unclaimed.entries()) {
		if (
			given >= most ||
			choice.stopped?.() === true ||
			(given >= floor && choice.spent?.() === true)
		) {
			const left = unclaimed
				.slice(at)
				.filter((one) => !busy.has(one.path)).length;
			if (left > 0) choice.left?.(left);
			return;
		}
		if (busy.has(path) || choice.heldBack?.(tree) === true) continue;
		const commit = pinnedCommit(tree.identity);
		if (commit === undefined) continue;
		// Kept at this use before: nothing but the tree moving, which its
		// use shows, makes its provider answer otherwise.
		const stamp = `unasked since ${usedAt}`;
		if (choice.verdicts?.stands(path, stamp) === true) continue;
		let why: string | undefined;
		try {
			why = await provider.whyKept?.(tree);
		} catch (error) {
			// A provider that couldn't judge it keeps it, as for an ended
			// tree, and is asked again next run.
			const said = error instanceof Error ? error.message : String(error);
			choice.kept?.(tree, `its provider couldn't judge it: ${said}`);
			continue;
		}
		if (why !== undefined) {
			choice.verdicts?.kept(path, stamp);
			choice.kept?.(tree, why);
			continue;
		}
		given += 1;
		yield { tree, commit, usedAt, provider };
	}
}
