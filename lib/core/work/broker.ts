/**
 * Handing out trees and taking them back.
 *
 * The broker is the piece that made three tree contracts look like
 * three problems. Each one held its own trees, keyed them its own
 * way, and reimplemented the same two questions: does one of these
 * already answer the request, and who serves this repo. Both
 * questions now have one answer each, in `tree.ts` and
 * `provider.ts`, so what is left here is genuinely just custody.
 */

import type { Owner } from "../process/index.ts";
import {
	type AskCount,
	countedAsks,
	createAskCount,
	type ReleaseIfOnly,
	type TreeAsks,
	type UncountedBroker,
} from "./asks.ts";
import {
	endTwinsRemoval,
	GOING_WAIT_MS,
	type GoingMark,
	waitWhileGoing,
} from "./going.ts";
import { TreeGoing, TreeHalfGone, type TreeMemory } from "./memory.ts";
import { chooseTreeProvider, type TreeProviderInfo } from "./provider.ts";
import { StuckAside } from "./stranded.ts";
import {
	satisfies,
	type TreeIdentity,
	type TreeRequest,
	treeIdentity,
} from "./tree.ts";

/** A tree the broker is holding on somebody's behalf. */
export interface HeldTree {
	/** What this tree is, which is what makes it reusable. */
	identity: TreeIdentity;
	/** Absolute path to the working directory. */
	path: string;
	/**
	 * Who cut it. Recorded because the chosen provider can change
	 * between cutting and releasing, since registration is
	 * dynamic, and a tree has to go back to whoever made it.
	 */
	providerId: string;
	/**
	 * The sessions holding it, which is a list because a snapshot is
	 * shareable and two of them can want the same commit at once.
	 *
	 * One field would mean the second session to take a shared tree
	 * erased the first, and the first is still working in it: a single
	 * owner is only correct for a tree nobody may share, and the
	 * shareable kind is the kind this leaks most of.
	 *
	 * Optional because a record written before this existed has none,
	 * and because a machine that will not report a start time gives
	 * half an identity, which is worse than none: a pid alone reads as
	 * whoever holds that number next. Absent means "nobody can say",
	 * which every reader here treats as still held.
	 */
	owners?: Owner[];
	/**
	 * The pi sessions holding it, by session id, which outlives the
	 * process: a session resumed after a restart runs in a new process
	 * and still holds the trees its last one cut. Absent from a record
	 * written before this existed, or by a broker that knows no session.
	 */
	sessions?: string[];
	/**
	 * When a session last asked for it, cut or reused, in milliseconds
	 * since the epoch. A snapshot is read, which leaves no mark on a disk
	 * that keeps no access times, so this is how the sweep tells one a
	 * live session still uses from one it pinned hours ago and left.
	 * Absent from a record written before this existed, and carried stale
	 * by a session on such code, which keeps the fields it read; the
	 * record's own file, rewritten on every ask, dates those.
	 */
	usedAt?: number;
	/**
	 * A sweep removing it. While the sweep that wrote it runs, no session
	 * may take the tree up: one asking waits for the record to go and cuts
	 * the tree afresh, so a shareable tree is never handed out
	 * mid-removal. Absent from every record nobody is removing, and from
	 * one put back after a removal failed.
	 */
	going?: GoingMark;
	/**
	 * What whoever put the tree in place without cutting it says of how
	 * it came, kept for that writer: nothing here reads what it says,
	 * though a listing reads that it is there, to tell a session's own
	 * carried tree from an earlier session's. Its
	 * writer changes it under the record's lock
	 * (`rememberHeldByUs`'s `how.arrived`), and every other write of the
	 * record keeps what the disk says of it then, never a caller's copy
	 * read before the lock, which would write an older word back over a
	 * newer. Absent from every record nothing wrote one on.
	 */
	arrived?: unknown;
}

/**
 * How one call on a tree may be stopped.
 *
 * Optional on every call, so a provider written before this existed
 * still satisfies the contract: it just cannot be stopped, which is
 * where every provider stood until now.
 */
export interface TreeCallOptions {
	/** The caller giving up. A provider stops whatever it started. */
	signal?: AbortSignal;
}

/**
 * How the sweep asks of a tree whose sessions it holds ended for good:
 * what may stop the call, and that word. A provider that would do more
 * for a tree nobody will come back to, as put its uncommitted work
 * aside to free it, does so only at a release told so, of a tree its
 * judging was told so of too.
 */
export interface TreeEndedOptions extends TreeCallOptions {
	/**
	 * That every session the tree was cut for ended on this machine for
	 * good, held to what the sweep puts the work of a tree of its own
	 * aside by: the machine's nodes, each asked as a word that may cost
	 * a tree its work must be and answering whole, say every record of
	 * the tree free, each session's leaving watched, and those are the
	 * sessions this machine's records of the tree name, read as the
	 * call is made. Only a sweep that paces its removals says it.
	 *
	 * Said at a judging, nothing holds the tree yet and the nodes were
	 * asked as the run began, so a provider changes nothing in the tree
	 * on it: it may only answer that the tree is spent where it would
	 * free it at its release.
	 *
	 * Said at a release, the records were read again, nothing this
	 * machine can read showed a session or a process in the tree a
	 * moment before, and the sweep has since marked the tree as going,
	 * which refuses it to every session that asks for it. What it can't
	 * show is a session that came back to the tree by its path in that
	 * moment, or one the nodes heard of only after they were asked.
	 *
	 * Left unsaid of a snapshot a live session holds and left unasked,
	 * and of a stopped removal being finished, which is released as it
	 * was before this word: a provider that would rather have the tree
	 * judged again says the tree stands ({@link saysTreeStands}).
	 */
	ended?: boolean;
}

/**
 * Whether a release failed saying its tree stands: an error with
 * `treeStands` set true, as a provider throws where the tree is whole
 * as a tree still, nothing of it removed by this release or by any
 * before it, as where what it meant to do first, putting the tree's
 * work aside, couldn't be done. A provider that can't know what an
 * earlier release of the tree took must not say it of a removal it is
 * finishing. Read off the error itself, since a provider loaded from
 * another install shares no class with this one.
 */
export function saysTreeStands(error: unknown): boolean {
	return (
		error instanceof Error && "treeStands" in error && error.treeStands === true
	);
}

/** Something that can cut a tree and take it back. */
export interface TreeProvider extends TreeProviderInfo {
	/**
	 * Cut a tree for this request. The broker has already decided
	 * that no held tree answers it, so a provider does not need to
	 * dedupe.
	 */
	ensure(
		request: TreeRequest,
		options?: TreeCallOptions,
	): Promise<{ path: string }>;
	/**
	 * Give up whatever backs this tree. Providers decide whether
	 * that means deleting it, leaving it, or nothing at all. One that
	 * throws leaves a sweep's removal stopped, to be finished by this
	 * release again before anybody has the tree, unless the error says
	 * the tree stands ({@link saysTreeStands}): then the sweep keeps
	 * the tree as it stood, its records naming whom they named before
	 * the removal began, and judges it again on its next run. Only a
	 * sweep reads that word; a session finishing a stopped removal as
	 * it asks for the tree is refused as by any failure.
	 */
	release(held: HeldTree, options?: TreeEndedOptions): Promise<void>;
	/**
	 * Whether its release finds a tree by its folder, so one that failed
	 * once the folder is gone can never finish: git's `worktree remove`
	 * fails on a folder that went. A removal of such a tree that failed
	 * with its folder gone is forgotten as finished. Without it, the
	 * removal stays stopped and is released again before anybody takes
	 * the tree up, since a release may undo more than the folder, as
	 * World's resets a tree's processes and datastores, and may finish
	 * without one.
	 */
	readonly releaseNeedsFolder?: boolean;
	/**
	 * Why a tree must stay, or nothing when releasing it loses nothing
	 * its repository can't give back: no uncommitted change or new file,
	 * and its commit held by a branch or a remote. It judges the tree,
	 * never who holds it: the sweep asks it of one whose sessions ended,
	 * saying so, and of a snapshot left unasked. One without it keeps
	 * every tree.
	 */
	whyKept?(
		held: HeldTree,
		options?: TreeEndedOptions,
	): Promise<string | undefined>;
}

/**
 * What became of a release.
 *
 * A discriminated answer rather than nothing, because the interesting case is
 * the one that used to be silent: no provider registered under the id the tree
 * was cut by, so there is nothing to remove it through. That used to drop the
 * record and return, and the tool said "Released" about a directory still on
 * disk and still tracked by git, now with no record pointing at it. Reporting
 * success for doing nothing is the one outcome nobody can detect.
 */
export type ReleaseOutcome =
	| {
			kind: "released";
			/**
			 * How many other sessions are still standing in it, when the
			 * directory was therefore left where it is.
			 *
			 * Absent means it was taken down. A caller that tells somebody
			 * the tree is gone would otherwise be wrong for a shared
			 * snapshot, which is the kind two sessions hold at once.
			 */
			kept?: number;
	  }
	/** Nothing here can remove it, so it is still there and still recorded. */
	| {
			kind: "no-provider";
			/** Who cut it, which is who is missing. */
			wanted: string;
			/** Who is registered, so a mismatch reads as a correction. */
			registered: readonly string[];
			path: string;
	  };

/** Custody of the trees a session is using. */
export interface TreeBroker {
	/** Get a tree for this request, reusing one where possible. */
	ensure(request: TreeRequest, options?: TreeCallOptions): Promise<HeldTree>;
	/** Hand a tree back to the provider that cut it, and say what happened. */
	release(held: HeldTree, options?: TreeCallOptions): Promise<ReleaseOutcome>;
	/**
	 * Give a tree back by `move`, which takes its folder out of the way
	 * without its provider, as for one git won't run in, so its provider
	 * can't remove it. Held as a release is, but judged under the tree's
	 * record lock, so a session joining it as it moves is seen: while
	 * another session holds it, only our share goes and nothing moves;
	 * a move that throws keeps the record and our hold, except one that
	 * throws StuckAside, whose tree has left its path: both go, and the
	 * StuckAside is thrown, whatever fails after it.
	 */
	setAside(
		held: HeldTree,
		move: (path: string) => void,
	): Promise<ReleaseOutcome>;
	/**
	 * Every tree held, this session's first and then any left behind by an
	 * earlier one.
	 *
	 * A tree outlives the process that cut it, so "held" cannot mean "cut by
	 * me". It used to, and the result was every verb refusing on a tree that
	 * plainly existed, with commits inside it and no way back to them.
	 */
	held(): readonly HeldTree[];
	/**
	 * Every record filed, one for each key, so a folder filed under two
	 * keys answers twice where `held` answers it once, by this session's
	 * own record: for a caller asking whose a folder is before it takes
	 * it away. None where nothing is written down.
	 */
	filed(): readonly HeldTree[];
	/**
	 * Those a running session would miss, which is a narrower set.
	 *
	 * `held` answers what is reachable, and that has to include a dead
	 * session's trees: finding them is the whole reason the record
	 * exists. This answers what is claimed, which is the only question
	 * worth asking before taking a directory away, and the two were
	 * the same set for as long as nothing recorded who cut anything.
	 * Every tree ever cut therefore read as claimed, so nothing was
	 * ever reclaimable: 59 records and 649MB on the machine where
	 * this was found.
	 */
	stillHeld(): Promise<readonly HeldTree[]>;
	/** Those held only because nothing recorded who cut them. */
	unattributed(): readonly HeldTree[];
	/** Whether this session is the one that cut a tree, for a listing to say so. */
	cutHere(path: string): boolean;
	/**
	 * The paths of those trees this session holds: the ones it cut or
	 * took up, and the ones whose records name it, as a session resumed
	 * after a restart holds its own though this process cut none.
	 */
	heldHere(trees: readonly HeldTree[]): Promise<ReadonlySet<string>>;
	/**
	 * Hold, undated, each of those trees whose record already names this
	 * session, and answer their paths: what a listing asks of its own, in
	 * one reading of the records. The rest, a record that lacks this
	 * session or is being removed, `used` holds one at a time.
	 */
	heldAlready(trees: readonly HeldTree[]): Promise<ReadonlySet<string>>;
	/**
	 * Date a use of a tree this session is sent to without asking for
	 * it, as attaching a change that names a held snapshot does, and hold
	 * it as asking would. A sweep takes a snapshot left unused four hours
	 * while its session stays open, judged by when it was last asked
	 * for, and a reader sent to one by path leaves no other sign. Cheaper
	 * than `ensure`, since it asks no provider and never cuts. Answers
	 * whether it still stands: a sweep may have taken it meanwhile.
	 * With `how.asked` false, as a listing names a tree, it holds the tree
	 * without dating a use.
	 */
	used(held: HeldTree, how?: { asked?: boolean }): Promise<boolean>;
	/** What the session's own asks made of the tree at `path` (asks.ts). */
	asks(path: string): TreeAsks;
	/** Give back a tree only one asker's asks were made of (asks.ts). */
	releaseIfOnly: ReleaseIfOnly;
}

/** What a broker needs beyond its providers. */
export interface BrokerDeps {
	providers: readonly TreeProvider[] | (() => readonly TreeProvider[]);
	/**
	 * Where to write down what was cut, so the next session can find it.
	 *
	 * Optional because a caller with no interest in outliving itself, which
	 * means every test, should not have to supply a directory to get a broker.
	 */
	memory?: TreeMemory;
	/**
	 * Told of a tree asked for again whose record or folder had gone,
	 * just before it is cut afresh, so the cut can be said where a
	 * sweep's taking is.
	 */
	recut?(was: HeldTree): void;
	/**
	 * Whether a tree's folder still stands. A sweep may take a tree this
	 * session cut once it is left unused, and tells no broker, so this
	 * session's own list is checked against the disk before it answers.
	 * Without it every tree on the list is taken to stand, which is what
	 * a broker over made-up paths in a test needs.
	 */
	stands?(path: string): boolean;
	/**
	 * How long to wait for a sweep to finish removing a tree asked for
	 * meanwhile, in milliseconds, before saying so; {@link GOING_WAIT_MS}
	 * when absent. Removing a World tree can take minutes.
	 */
	goingWaitMs?: number;
	/**
	 * The session's count of its asks, where its broker may be made
	 * again while a call of the older one runs on; its own otherwise.
	 */
	count?: AskCount;
}

/**
 * Hold the trees a session is using.
 *
 * Refuses rather than guessing when the provider choice is not
 * clear. Cutting a tree from a provider nobody chose is the failure
 * this is built to avoid: it succeeds, so nothing draws attention
 * to it, and the tree is merely wrong rather than missing.
 *
 * The roster may be a function rather than an array, and usually
 * should be. Providers arrive over the bus from other packages, and
 * load order between extensions is not something either one
 * chooses, so a broker that snapshotted its roster at construction
 * would be permanently blind to whichever provider happened to load
 * second. An array stays accepted for a caller that genuinely has a
 * fixed set, such as a test.
 */
export function createTreeBroker(
	said: readonly TreeProvider[] | (() => readonly TreeProvider[]) | BrokerDeps,
): TreeBroker {
	const deps: BrokerDeps =
		Array.isArray(said) || typeof said === "function"
			? { providers: said as BrokerDeps["providers"] }
			: (said as BrokerDeps);
	const { providers, memory } = deps;
	const trees: HeldTree[] = [];
	const count = deps.count ?? createAskCount();
	const roster = (): readonly TreeProvider[] =>
		typeof providers === "function" ? providers() : providers;

	/**
	 * This session's trees, then remembered ones it does not already hold.
	 *
	 * Ordered that way deliberately: a tree cut here is the one the caller just
	 * asked about, and deduping by path keeps a remembered copy of it from
	 * appearing twice under two names for the same directory.
	 */
	/**
	 * Takes off this session's list each tree whose folder has gone, and
	 * says which. A sweep takes a snapshot this session left unused for
	 * hours without telling its broker, and the list answering for it
	 * named a gone folder as cut, so attaching a change again sent its
	 * readers to a missing directory.
	 */
	const fallen: HeldTree[] = [];
	const forgetFallen = (): void => {
		const stands = deps.stands;
		if (stands === undefined) return;
		for (const tree of trees.filter((one) => !stands(one.path))) {
			trees.splice(trees.indexOf(tree), 1);
			fallen.push(tree);
			count.forget(tree.path);
		}
	};
	/**
	 * Give `held` back by `take`, which takes the folder away: our share
	 * only, while another session holds it too, else the folder and then
	 * its record.
	 */
	const giveBack = async (
		held: HeldTree,
		take: () => Promise<void>,
	): Promise<ReleaseOutcome> => {
		const at = trees.findIndex((tree) => tree.path === held.path);
		const ours = at >= 0 ? trees.splice(at, 1) : [];
		try {
			// Giving up our share of a shared tree is not taking it away.
			// A snapshot can be held by two sessions, and once this change
			// started writing that down, releasing had to read it: taking
			// the directory while somebody else is standing in it is the
			// failure this whole change is about, arriving through the one
			// door that always could remove a tree. Judged by the memory under
			// the record's lock, which marks the tree going before the take, so
			// a session asking for it meanwhile waits rather than joining a
			// tree about to go.
			//
			// Forgotten only once the provider has taken the tree. A release
			// refused, failed or cut off leaves the tree on disk and in git,
			// and the record is all that names it: forgetting first left two
			// clean World trees no release could reach, after a script's time
			// limit stopped git part-way (2AF2DH, 10 November). A tree left
			// half-removed stays named too, so a second release finishes it,
			// and a cut that finds its record asks the provider whether it
			// still stands. A record that couldn't be read keeps our hold too.
			const kept =
				memory === undefined
					? await take().then(() => 0)
					: await memory.releaseHeldAlone(held.path, take);
			count.forget(held.path);
			return kept > 0 ? { kind: "released", kept } : { kind: "released" };
		} catch (error) {
			trees.push(...ours);
			throw error;
		}
	};

	/**
	 * Set `held` aside by `move`, judged under its record's lock, so a
	 * session joining it while it moves is seen and the tree left to it.
	 * Our hold stays whenever the record or the move throws before the
	 * tree has moved, and goes once it has, whatever follows. A move that
	 * throws {@link StuckAside} has moved the tree, so its record is
	 * forgotten under the lock as a finished move's is, and the error
	 * then thrown: kept, the hold and the record would name whatever
	 * stands at the old path now.
	 */
	const moveAside = async (
		held: HeldTree,
		move: (path: string) => void,
	): Promise<ReleaseOutcome> => {
		const at = trees.findIndex((tree) => tree.path === held.path);
		const ours = at >= 0 ? trees.splice(at, 1) : [];
		let moved = false;
		let stuck: StuckAside | undefined;
		const take = async (): Promise<void> => {
			try {
				move(held.path);
			} catch (error) {
				if (!(error instanceof StuckAside)) throw error;
				stuck = error;
			}
			moved = true;
		};
		try {
			const kept =
				memory === undefined
					? await take().then(() => 0)
					: await memory.whileHeldAlone(held.path, take);
			count.forget(held.path);
			if (stuck !== undefined) throw stuck;
			return kept > 0 ? { kind: "released", kept } : { kind: "released" };
		} catch (error) {
			// A tree already moved is no longer where our hold says it is.
			if (moved) count.forget(held.path);
			else trees.push(...ours);
			// Where the tree stands is what an answer must carry, so a stuck
			// move is said even when forgetting its record fails after it.
			throw stuck ?? error;
		}
	};
	/** The tree of ours that fell and this request asks for again, said once. */
	const askedAgain = (request: TreeRequest): HeldTree | undefined => {
		forgetFallen();
		const at = fallen.findIndex((tree) => satisfies(tree.identity, request));
		return at >= 0 ? fallen.splice(at, 1)[0] : undefined;
	};

	const everything = (): readonly HeldTree[] => {
		forgetFallen();
		const mine = new Set(trees.map((tree) => tree.path));
		const earlier = (memory?.recall() ?? []).filter(
			(tree) => !mine.has(tree.path),
		);
		return [...trees, ...earlier];
	};

	const unqueued: UncountedBroker = {
		unattributed() {
			// Never this session's. Ours were stamped as they were cut, so
			// anything unattributable came from a record on disk.
			const mine = new Set(trees.map((tree) => tree.path));
			return (memory?.unattributed() ?? []).filter(
				(tree) => !mine.has(tree.path),
			);
		},

		async stillHeld() {
			const mine = new Set(trees.map((tree) => tree.path));
			// Ours are held by definition, whatever a record says: this
			// process is running, since it is the one asking.
			const earlier = (await memory?.heldNow())?.filter(
				(tree) => !mine.has(tree.path),
			);
			return [...trees, ...(earlier ?? [])];
		},

		async ensure(request, options) {
			// Searches remembered trees too, so a second session reuses what the
			// first cut instead of cutting a second tree for the same thing.
			//
			// A record is not the directory, which is this module's own rule
			// and was broken here. Returning on a record alone meant the
			// provider was never asked about any tree already written down,
			// so a tree standing somewhere other than where it was asked to
			// stand stayed there for good: a World snapshot left on main by
			// an older version of its provider could never be pinned,
			// because the code that pins it was unreachable for exactly the
			// trees that needed it. The provider is asked either way, and
			// every provider treats already-there as the ordinary case,
			// which is what makes `ensure` mean what the word says.
			// Said only once it is cut afresh, since a tree caught mid-move
			// by a sweep that put it back is found again below.
			let again = askedAgain(request);
			const waitMs = deps.goingWaitMs ?? GOING_WAIT_MS;
			const wait = { until: Date.now() + waitMs, ms: waitMs };
			let reusable: HeldTree | undefined;
			// The tree last waited for while a sweep removed it, cut afresh
			// below when its record went meanwhile.
			let waitedFor: HeldTree | undefined;
			// Every check below is made again after a wait, on the record as it
			// stands then, since the removal may have failed and another session
			// taken the tree up meanwhile.
			for (;;) {
				reusable = everything().find((tree) =>
					satisfies(tree.identity, request),
				);
				if (reusable === undefined) break;
				// Given back by itself just now: found again once it has gone.
				const leaving = count.leaving(reusable.path);
				if (leaving !== undefined) {
					await leaving;
					continue;
				}
				if (memory === undefined) break;
				if ((await memory.goingState(reusable)) === "going") {
					waitedFor = reusable;
					await waitWhileGoing(memory, reusable, wait, options?.signal);
					continue;
				}
				// A worktree is one session's at a time: what is uncommitted in
				// it is that session's work, and a second session writing there
				// loses it. Reusing on identity alone once handed one stream
				// another's half-done change. A snapshot is shareable by design,
				// and a tree whose holders have all stopped is free to take.
				const found = reusable;
				const ours = trees.some((tree) => tree.path === found.path);
				if (!found.identity.shareable && !ours) {
					const others = await memory.otherHolders(found.path);
					if (others.length > 0) {
						const pids = others.map((owner) => `pid ${owner.pid}`).join(", ");
						throw new Error(
							`${found.path} is the worktree for this branch, and another running session (${pids}) is working in it. A worktree is one session's at a time, so name a different branch for this work.`,
						);
					}
				}
				// Taking a tree is holding it, however it was obtained. A
				// reused tree still carries whoever cut it, and that session
				// is usually gone: without this, the tree this session is
				// working in reads as nobody's, and reclaiming it is exactly
				// the thing that must never happen. Held before its provider is
				// asked, so a sweep judging it after reads it held, and a sweep
				// that began removing it since refuses the hold: no provider is
				// asked to find a tree as it is removed, and none is handed out
				// gone.
				try {
					await memory.rememberHeldByUs(found);
					break;
				} catch (error) {
					if (error instanceof TreeHalfGone) {
						// A sweep stopped partway, or its removal failed: what stands
						// may be half undone, and a provider that treats already-there
						// as ready would hand it out. So the removal is finished
						// first, and the tree cut afresh.
						const by = roster().find(
							(provider) => provider.id === found.providerId,
						);
						if (by === undefined) {
							throw new Error(
								`${found.path} was left part-removed by a sweep that stopped, and ${found.providerId}, which could finish removing it, isn't loaded here`,
							);
						}
						try {
							await memory.finishGoing(
								found,
								() => by.release(found, options),
								undefined,
								by,
							);
							waitedFor = found;
							continue;
						} catch (finishing) {
							// Another session finishes the removal now, or holds its
							// lock: waited for as any removal is, rather than refused.
							if (!(finishing instanceof TreeGoing)) throw finishing;
						}
					} else if (!(error instanceof TreeGoing)) throw error;
				}
				waitedFor = found;
				await waitWhileGoing(memory, found, wait, options?.signal, true);
			}
			if (reusable === undefined && waitedFor !== undefined) again = waitedFor;
			if (reusable && again !== reusable) {
				const found = reusable;
				// Ours already when this process cut it, or when its record, read
				// before the hold above, named this session: after a reload or a
				// host resuming the conversation, the list here starts empty.
				const named = (await memory?.heldByUs([found])) ?? new Set<string>();
				const ours =
					trees.some((tree) => tree.path === found.path) ||
					named.has(found.path);
				const by = roster().find(
					(provider) => provider.id === found.providerId,
				);
				// Nothing to ask when whoever cut it is not loaded. The
				// directory is still there and still the right one to hand
				// back; only the check goes missing, which is where this
				// stood for every tree until now.
				let answer: Awaited<ReturnType<TreeProvider["ensure"]>> | undefined;
				try {
					answer = await by?.ensure(request, options);
				} catch (error) {
					// The hold above names this session on a tree it never got,
					// which would refuse every other session the worktree.
					if (!ours) await memory?.forgetUsAsHolder(found.path);
					throw error;
				}
				// Where the provider says the tree is now wins over the record.
				// World's provider once handed back a tree's container and now
				// hands back the checkout inside it, and a record from before
				// kept every later status, record and release running git in
				// the container, where it is not a repository (2026-10-26).
				const taken =
					answer !== undefined && answer.path !== found.path
						? { ...found, path: answer.path }
						: found;
				// Held locally as well, since our own list is what makes this
				// session's answer true whatever the record on disk says.
				const mine = trees.findIndex((tree) => tree.path === found.path);
				if (mine >= 0) trees.splice(mine, 1, taken);
				else if (!trees.some((tree) => tree.path === taken.path)) {
					trees.push(taken);
				}
				if (taken !== found) await memory?.rememberHeldByUs(taken);
				// A sweep may have taken the tree before the hold above was
				// written, since it judges under the record's lock and only
				// then did we date our ask. That holds for a tree this session
				// cut as much as another's, since one left unused is taken while
				// its session stays open. The record goes with the folder, so a
				// tree whose record memory no longer recalls was taken, and is
				// cut afresh below rather than handed back gone.
				const gone =
					memory !== undefined &&
					!memory
						.recall()
						.some((tree) => tree.identity.key === taken.identity.key);
				if (!gone) {
					count.answered(taken.path, false);
					return taken;
				}
				again = taken;
				count.forget(taken.path);
				const stale = trees.findIndex((tree) => tree.path === taken.path);
				if (stale >= 0) trees.splice(stale, 1);
			}

			if (again) deps.recut?.(again);
			const choice = chooseTreeProvider(roster(), request.repo);
			if (choice.kind === "none") {
				throw new Error(
					`No provider serves ${request.repo.key}, so there is nowhere to cut a tree from.`,
				);
			}
			if (choice.kind === "ambiguous") {
				const names = choice.providers.map((p) => p.id).join(" and ");
				throw new Error(
					`Both ${names} are configured to serve ${request.repo.key}, so which cuts the tree would be arbitrary. Leave one of them out.`,
				);
			}

			for (;;) {
				const { path } = await choice.provider.ensure(request, options);
				// One handed back where a tree is held under another key stood.
				const stood = everything().some((tree) => tree.path === path);
				const held: HeldTree = {
					identity: treeIdentity(request),
					path,
					providerId: choice.provider.id,
				};
				trees.push(held);
				// Awaited, though it costs a `ps` on the way out of every cut.
				// Left running in the background it is a write that may not
				// have happened when the caller gets the tree, and a one-shot
				// session can be gone by then: the record exists precisely so
				// the next session finds the tree, so losing the race loses
				// the tree, which is the fault this whole module was written
				// for. A few milliseconds against cutting a worktree is not a
				// cost worth that.
				try {
					await memory?.rememberHeldByUs(held);
					count.answered(held.path, !stood);
					return held;
				} catch (error) {
					if (
						memory === undefined ||
						!(error instanceof TreeGoing || error instanceof TreeHalfGone)
					) {
						throw error;
					}
					// The provider handed back a path a twin record under another
					// key names, as World files one tree under two, and a sweep
					// marked that twin: the tree isn't this session's while it is
					// removed, so it leaves the list, and the removal is waited
					// out or finished as the loop above does for a record of its
					// own, before the tree is cut afresh.
					const at = trees.indexOf(held);
					if (at >= 0) trees.splice(at, 1);
					await endTwinsRemoval(memory, roster(), held, error, wait, options);
				}
			}
		},

		async release(held, options) {
			const all = roster();
			const owner = all.find((provider) => provider.id === held.providerId);

			// Nothing to release through, so nothing is released. The record
			// stays, because it is the only pointer at a directory that is still
			// there: dropping it is how a tree becomes garbage nothing can name.
			// A tree that keeps appearing in a listing is recoverable once the
			// provider loads; one nobody has a record of is not.
			if (!owner) {
				return {
					kind: "no-provider",
					wanted: held.providerId,
					registered: all.map((provider) => provider.id),
					path: held.path,
				};
			}

			return await giveBack(held, () => owner.release(held, options));
		},

		setAside: (held, move) => moveAside(held, move),

		held: () => everything(),

		filed: () => memory?.recall() ?? [],

		cutHere: (path) => trees.some((tree) => tree.path === path),

		asks: (path) => count.of(path),

		async heldHere(asked) {
			const named = (await memory?.heldByUs(asked)) ?? new Set<string>();
			const mine = new Set(trees.map((tree) => tree.path));
			return new Set(
				asked
					.map((tree) => tree.path)
					.filter((path) => mine.has(path) || named.has(path)),
			);
		},

		async heldAlready(asked) {
			if (memory === undefined) return new Set();
			const named = await memory.namingUs(asked);
			// Once a path: a tree filed under two keys is one tree to release.
			const mine = new Set(trees.map((tree) => tree.path));
			for (const tree of asked) {
				if (!named.has(tree.path) || mine.has(tree.path)) continue;
				mine.add(tree.path);
				trees.push(tree);
			}
			return named;
		},

		async used(held, how) {
			if (!trees.some((tree) => tree.path === held.path)) trees.push(held);
			// A dated use is an ask of this process's, as `ensure` is.
			const dated = how?.asked !== false;
			if (memory === undefined) {
				if (dated) count.answered(held.path, false);
				return true;
			}
			await memory.rememberHeldByUs(held, undefined, how);
			// Written under the record's lock, as a sweep judges, so a tree
			// taken before that write has no record the memory recalls, the
			// same test `ensure` makes of a reused tree.
			const stands = memory
				.recall()
				.some((tree) => tree.identity.key === held.identity.key);
			if (stands) {
				if (dated) count.answered(held.path, false);
				return true;
			}
			count.forget(held.path);
			const gone = trees.findIndex((tree) => tree.path === held.path);
			if (gone >= 0) trees.splice(gone, 1);
			// Fallen as a gone folder is, so asking for it again says the
			// tree was cut afresh rather than recutting it without a word.
			fallen.push(held);
			return false;
		},
	};

	return countedAsks(unqueued, count);
}
