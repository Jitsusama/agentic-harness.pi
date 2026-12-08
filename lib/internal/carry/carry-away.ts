/**
 * Carrying a session's work away: each tree it holds, then its own file,
 * then the done file saying what was carried, into its quest's handover.
 *
 * Both ends of a carry come here: a session told to carry (the steer act,
 * mesh-workflow's carrying.ts), and `pi-carry` for the sessions no pi
 * runs and the trees no session holds (rest.ts).
 *
 * A tree goes as its origin, its branch and the commit it stood at, with
 * a bundle of the commits no remote has and a patch of what was never
 * committed. One on no branch is skipped and named, its files left where
 * they are on this machine: a snapshot is cut again there when it is
 * wanted. Refusing them closed live sessions and failed whole carries on
 * 23 November, for 2, 11 and 87 such trees, and judging each one clean
 * took seconds a tree in World. One gone from this machine, whose record
 * outlived it, is skipped too, as is a snapshot the work tool pinned
 * whose checkout is gone, which git reads no tree in
 * ({@link carryTreeAway}); one that can't be read, or any other that
 * git can't read as a tree, is refused. Any other tree that can't go is
 * refused and named, and the rest still goes, unless the carry is asked
 * to go whole: a session carrying itself is, since the node closes it
 * once its done file is written, and a tree left behind would lose its
 * session. Whole or not, no carry places anything where placing would
 * take out the last copy of a snapshot's work ({@link lastCopyOf}).
 *
 * A session file larger than the largest a mycelium share carries goes
 * gzipped, named with `.gz`, which arriving unzips; any other goes as
 * it is, so a machine whose harness can't unzip still takes it. One
 * still larger once gzipped is refused, saying so, and no done file is
 * written for it.
 *
 * Everything a carry writes is staged in the quest scratch's tmp/, which
 * the share never reads, and renamed into the handover only once the
 * carry stands: the share sends what it finds there at once, so a carry
 * refused after writing a tree's patch would have sent that tree's
 * uncommitted work anyway, and one session carrying again would have
 * written over the bundle its own done file still names. What a placed
 * file replaces waits in the staging folder until the done file is
 * written, and goes back where that fails (stage.ts).
 */

import { createHash } from "node:crypto";
import {
	copyFileSync,
	createReadStream,
	createWriteStream,
	realpathSync,
	rmSync,
	statSync,
} from "node:fs";
import { basename, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { constants, createGzip } from "node:zlib";
import type { Exec } from "../../core/exec/index.ts";
import { bundleTree, neededFrom } from "../../core/work/carry.ts";
import { codesShown, cutMiddle } from "../../mesh/one-line.ts";
import type { FenceKind } from "../../mesh/presence.ts";
import { patchChanges } from "./changes.ts";
import {
	doneFileOf,
	type HandedTree,
	type Handover,
	readHandover,
	SHARE_LARGEST_FILE,
	sizesIn,
	underHome,
	withinHome,
	writeHandover,
} from "./handover.ts";
import type { CarriedNote } from "./notes.ts";
import { sparseOf } from "./sparse.ts";
import { handoverMade, type Stage, staged } from "./stage.ts";
import { goneCheckoutOf, headOf, standing } from "./stays-here.ts";
import { type Stopwatch, stopwatch } from "./timings.ts";

/** What is carried, and where. */
export interface Carrying {
	readonly exec: Exec;
	/** The handover folder: `handover/<this machine>/` in the quest's scratch. */
	readonly into: string;
	/** This machine's home, which paths are written within. */
	readonly home: string;
	readonly quest: string;
	/** The session, or for trees no session held, the quest under its own id. */
	readonly session: {
		readonly id: string;
		readonly cwd: string;
		readonly title?: string;
		/** Its file; none for trees no session held. */
		readonly file?: string;
	};
	/** The trees it holds, by their folders here. */
	readonly trees: readonly string[];
	/**
	 * Those of them the work tool pinned as snapshots, as its records say
	 * (work-records.ts's `snapshotsAmong`): one git reads no tree in,
	 * its checkout gone, stays here, said with why, where any other tree
	 * would be refused.
	 */
	readonly pinned?: readonly string[];
	/** The fence its commands ran under; unknown for sessions no pi runs. */
	readonly fence?: FenceKind;
	/** Its quest's remembered facts. */
	readonly notes?: readonly CarriedNote[];
	/** The largest session file that goes as it is; `SHARE_LARGEST_FILE` unless a test names one. */
	readonly largestFile?: number;
	/**
	 * A time its done file says none before (handover.ts's `at`), as
	 * an ordered carry hands its order's: it says the clock's as it is
	 * written, or this where the clock stands before it.
	 */
	readonly notBefore?: Date;
	/**
	 * Carry all or nothing: when any tree is refused, put nothing in the
	 * handover and throw naming each, so the session stays where it is
	 * with all its work. A session carrying itself asks this; `pi-carry`
	 * carries what it can.
	 */
	readonly whole?: boolean;
	/**
	 * Times the carry's steps: its session file, each tree and its done
	 * file, a refused tree said to have failed. A carry no one times keeps
	 * a stopwatch of its own that nothing reads.
	 */
	readonly watch?: Stopwatch;
}

/**
 * A carry a refused tree kept here: one asked to go whole, or any that
 * would take out the last copy of a snapshot's work (`lastCopyOf`).
 */
export class CarryNotWhole extends Error {
	readonly trees: readonly TreeCarried[];

	constructor(trees: readonly TreeCarried[]) {
		const refused = trees.flatMap((one) =>
			one.kind === "refused" ? [`${one.path}: ${one.why}`] : [],
		);
		super(
			`${refused.length === 1 ? "a tree" : `${refused.length} trees`} can't go, so nothing was carried:\n${refused.join("\n")}`,
		);
		this.name = "CarryNotWhole";
		this.trees = trees;
	}
}

/** What a gzipped session file's name ends in. */
export const ZIPPED = ".gz";

/** What became of one tree. */
export type TreeCarried =
	| {
			readonly kind: "carried";
			readonly path: string;
			readonly tree: HandedTree;
	  }
	| { readonly kind: "skipped"; readonly path: string; readonly why: string }
	| { readonly kind: "refused"; readonly path: string; readonly why: string };

/** What carrying a session away did: its done file, and each tree. */
export interface CarriedAway {
	readonly file: string;
	readonly handover: Handover;
	readonly trees: readonly TreeCarried[];
}

/**
 * Carries the session's trees and file into its handover folder, and
 * writes its done file last.
 */
export async function carryAway(carrying: Carrying): Promise<CarriedAway> {
	handoverMade(carrying.into);
	return staged(carrying.into, carrying.session.id, (stage) =>
		carryAll(carrying, stage),
	);
}

/**
 * carryAway's work, staged in `stage`, throwing CarryNotWhole when a
 * whole carry can't go.
 */
async function carryAll(
	carrying: Carrying,
	stage: Stage,
): Promise<CarriedAway> {
	const { exec, into, home, session } = carrying;
	const watch = carrying.watch ?? stopwatch(Date);
	// The file first, so one refused takes no tree's time.
	const largest = carrying.largestFile ?? SHARE_LARGEST_FILE;
	const { file } = session;
	const pins = pinsOf(carrying.pinned ?? [], into, home, session.id);
	// Said before anything is staged, which could change none of it: a
	// carry held so is tried again and again until a person acts.
	const held = lastCopyOf(pins, [], carrying.trees);
	if (held !== undefined) throw new CarryNotWhole([held]);
	const sessionFile =
		file === undefined
			? undefined
			: await watch.step("session", () =>
					copyBeside(file, stage.folder, largest),
				);
	const trees = await stageTrees(
		exec,
		carrying.trees,
		stage.folder,
		home,
		session.id,
		largest,
		watch,
		pins,
	);
	if (carrying.whole && trees.some((one) => one.kind === "refused")) {
		throw new CarryNotWhole(trees);
	}
	// Whole or not: placing would take the earlier done file out, where
	// a tree this carry tried was refused for it.
	const last = lastCopyOf(pins, trees);
	if (last !== undefined) {
		throw new CarryNotWhole(trees.includes(last) ? trees : [...trees, last]);
	}
	const said: Handover = {
		session: session.id,
		quest: carrying.quest,
		cwd: withinHome(session.cwd, home),
		...(session.title ? { title: session.title } : {}),
		...(sessionFile === undefined ? {} : { sessionFile }),
		trees: trees.flatMap((one) => (one.kind === "carried" ? [one.tree] : [])),
		...(carrying.fence === undefined ? {} : { fence: carrying.fence }),
		...(carrying.notes === undefined || carrying.notes.length === 0
			? {}
			: { notes: carrying.notes }),
		// Sized where they are staged, before placing moves them.
		...sizesIn(stage.folder, [
			...(sessionFile === undefined ? [] : [sessionFile]),
			...filesOf(trees),
		]),
	};
	let handover = said;
	return {
		// Placing is the done step's, so its time and any failure land there.
		file: await watch.step("done", () => {
			// An earlier done file of this session goes aside first, so the
			// share never finds it naming a bundle this carry replaced, and
			// with it what it names, so none this carry doesn't name again is
			// left behind.
			stage.place(filesOf(trees), earlierOf(into, home, session.id));
			if (sessionFile !== undefined) {
				// Each form drops the other an earlier carry left.
				stage.place(
					[sessionFile],
					[
						sessionFile.endsWith(ZIPPED)
							? sessionFile.slice(0, -ZIPPED.length)
							: `${sessionFile}${ZIPPED}`,
					],
				);
			}
			const written = { ...said, at: writtenAt(carrying.notBefore) };
			handover = written;
			return stage.placeLast((folder) => writeHandover(folder, written));
		}),
		handover,
		trees,
	};
}

/**
 * The done file of `owner`'s earlier carry into `into`, if any, and
 * each file it names there that such a carry writes: its session file,
 * and each tree's bundle and patch under that tree's name for `owner`.
 * Any other name it holds is left alone, since the files it would move
 * aside, and so delete, could be another carry's.
 */
function earlierOf(into: string, home: string, owner: string): string[] {
	const done = doneFileOf(into, owner);
	const earlier = readHandover(done);
	const file = earlier?.sessionFile;
	return [
		basename(done),
		...(file !== undefined && plain(file) && /\.jsonl(\.gz)?$/.test(file)
			? [file]
			: []),
		...(earlier?.trees ?? []).flatMap((tree) => {
			const name = nameFor(underHome(tree.path, home), owner);
			return [`${name}.bundle`, `${name}.patch`].filter(
				(own) => own === tree.bundle || own === tree.patch,
			);
		}),
	];
}

/**
 * The snapshots the work tool pinned, as one owner's carry weighs
 * leaving each here, and what that owner's earlier carry holds.
 */
interface Pins {
	/** Whether the work tool pinned the tree at `path` as a snapshot. */
	readonly pinned: (path: string) => boolean;
	/** The owner's earlier done file, which says where its work lies. */
	readonly done: string;
	/**
	 * The trees that done file names a bundle or a patch of. Read once,
	 * where first asked: only a carry with a snapshot among its pins
	 * asks, and one whose done file can't be read is told of none.
	 */
	readonly worked: () => readonly string[];
}

/**
 * `pinned` as a carry of `owner`'s into `into` weighs them. A carry
 * takes its owner's earlier done file out with what it names, and no
 * other's: so only that file's bundle or patch of a snapshot can go
 * with this carry, and where the snapshot's checkout has gone since,
 * that may be the last copy of its work on this machine.
 */
function pinsOf(
	pinned: readonly string[],
	into: string,
	home: string,
	owner: string,
): Pins {
	const all = new Set(pinned);
	const done = doneFileOf(into, owner);
	let worked: readonly string[] | undefined;
	return {
		pinned: (path) => all.has(path),
		done,
		worked: () => {
			if (all.size === 0) return [];
			worked ??= (readHandover(done)?.trees ?? []).flatMap((tree) =>
				tree.bundle === undefined && tree.patch === undefined
					? []
					: [underHome(tree.path, home)],
			);
			return worked;
		},
	};
}

/** The most of a gone checkout's path said: it is read from the tree. */
const MOST_CHECKOUT_SAID = 240;

/** A gone checkout's path as it is said: on one line, and bounded. */
const checkoutSaid = (gone: string) =>
	codesShown(cutMiddle(gone, MOST_CHECKOUT_SAID));

/**
 * What ends a carry being kept here for a snapshot's last copy, said
 * after the done file that names its work. The work tool's release
 * runs git in the tree, which reads none there, so it never lets such
 * a snapshot go, and the why first sent whoever followed it back to
 * the same refusal. With its folder gone the snapshot is weighed no
 * more, and the next carry takes the earlier work out as it does any
 * tree's its owner no longer holds.
 */
const WAY_ON =
	"Once that carry has arrived, or its work is fetched from what it left beside that file, remove the snapshot's folder by hand, since the work tool can't release one whose checkout is gone, and carry again.";

/**
 * The snapshot a carry must not place for: one its owner's earlier
 * done file names work of, pinned still, whose checkout is gone.
 * Placing takes that done file out with the bundle or patch it names,
 * whichever carry tried the tree, or none: the quest's follows a
 * session's that left the tree here, and a session that let it go
 * names it no more. Asked before staging with the trees `yetToTry`,
 * which are passed over, and after it with the `trees` staged, none
 * left to try. Answers the tree as it was refused, or refused here
 * with why. A snapshot git could carry has a checkout that stands.
 */
function lastCopyOf(
	pins: Pins,
	trees: readonly TreeCarried[],
	yetToTry: readonly string[] = [],
): TreeCarried | undefined {
	for (const path of pins.worked()) {
		if (!pins.pinned(path) || yetToTry.includes(path)) continue;
		const gone = goneCheckoutOf(path);
		if (gone === undefined) continue;
		const tried = trees.find((one) => one.path === path);
		if (tried?.kind === "refused") return tried;
		return {
			kind: "refused",
			path,
			why: `${codesShown(pins.done)} names work of ${codesShown(path)} from an earlier carry, a snapshot whose checkout, ${checkoutSaid(gone)}, is gone since, so this carry would take what may be the last copy of that work on this machine out with it. ${WAY_ON}`,
		};
	}
	return undefined;
}

/** Whether `name` is a plain file name, holding no folder. */
function plain(name: string): boolean {
	return name !== "" && name === basename(name) && !name.startsWith(".");
}

/** The bundles and patches of the trees carried. */
function filesOf(trees: readonly TreeCarried[]): string[] {
	return trees.flatMap((one) =>
		one.kind === "carried"
			? [one.tree.bundle, one.tree.patch].filter(
					(name): name is string => name !== undefined,
				)
			: [],
	);
}

/**
 * A carried tree whose bundle or patch the share would refuse, refused
 * here instead, with both taken out of the staging folder `into`, so
 * nothing closes for a carry the share then fails.
 */
function withinShare(
	one: TreeCarried,
	into: string,
	largest: number,
): TreeCarried {
	if (one.kind !== "carried") return one;
	for (const name of [one.tree.bundle, one.tree.patch]) {
		if (name === undefined) continue;
		const size = statSync(join(into, name)).size;
		if (size > largest) {
			for (const left of [one.tree.bundle, one.tree.patch]) {
				if (left !== undefined) rmSync(join(into, left), { force: true });
			}
			return {
				kind: "refused",
				path: one.path,
				why: `Its ${name} is ${sized(size)}, over the ${sized(largest)} the share carries.`,
			};
		}
	}
	return one;
}

/** What carrying a quest's own trees did: each tree, and its done file. */
export interface QuestTreesCarried {
	readonly trees: readonly TreeCarried[];
	readonly file?: string;
}

/**
 * When a done file being written says it was: the clock's time, or
 * `notBefore` where that is a time and the clock stands before it.
 */
function writtenAt(notBefore?: Date): string {
	const now = Date.now();
	const least = notBefore?.getTime() ?? now;
	return new Date(least > now ? least : now).toISOString();
}

/**
 * Carries each tree at `paths` into `into` under `quest`'s own done
 * file, says what became of each, and writes that done file last, as a
 * session's carry does: the quest's earlier done file and what it names
 * go aside first, and come back where writing fails. Where no tree goes,
 * no done file is written, since one of no trees and no session would
 * start nothing there, and the earlier one goes with what it names: it
 * would name trees this carry skipped or left to a session's own carry,
 * which would then arrive twice. Where any tree is refused, though, the
 * carry isn't whole and nothing is placed: the earlier one stays as it
 * was, so a passing error never takes the last good carry with it, and
 * no tree after it is staged: each other tree is answered as held back
 * with it, since its bundle goes with the staging. A bundle or patch
 * larger than `largest` refuses its tree, since the share would refuse
 * it. One of `pinned`, the trees the work tool pinned as snapshots,
 * stays here, skipped with why, where the checkout it was cut from is
 * gone, since nothing of it could go and one such snapshot kept every
 * other tree of a quest here on 8 December ({@link carryTreeAway});
 * unless the quest's earlier done file names a bundle or a patch of
 * it, and then nothing is placed whether this carry tried the tree or
 * a session's before it did ({@link lastCopyOf}).
 * `watch` times each tree and the done file, as a session's carry
 * does; where no done file is written, it times taking the earlier one
 * out as a place step of its own.
 */
export async function carryQuestTrees(
	exec: Exec,
	paths: readonly string[],
	into: string,
	home: string,
	quest: string,
	largest = SHARE_LARGEST_FILE,
	watch: Stopwatch = stopwatch(Date),
	pinned: readonly string[] = [],
): Promise<QuestTreesCarried> {
	handoverMade(into);
	const pins = pinsOf(pinned, into, home, quest);
	return staged(into, quest, async (stage) => {
		// One no tree here names, as where a session's carry left it before
		// this: said before anything is staged, which could change none of
		// it, so no tree was tried and each is held back.
		const last = lastCopyOf(pins, [], paths);
		if (last !== undefined) {
			// A carry held is one that failed, to whoever reads its timing.
			watch.fail("tree");
			return { trees: [...heldBackWith(last.path, paths, []), last] };
		}
		const trees = await stageTrees(
			exec,
			paths,
			stage.folder,
			home,
			quest,
			largest,
			watch,
			pins,
			true,
		);
		const refused = trees.find((one) => one.kind === "refused");
		if (refused !== undefined) {
			return { trees: heldBackWith(refused.path, paths, trees) };
		}
		const handed = trees.flatMap((one) =>
			one.kind === "carried" ? [one.tree] : [],
		);
		const earlier = earlierOf(into, home, quest);
		if (handed.length === 0) {
			// No done file is written, so placing is a step of its own, and a
			// failure there is never blamed on the last tree.
			await watch.step("place", () => stage.place(filesOf(trees), earlier));
			return { trees };
		}
		// Sized where they are staged, before placing moves them.
		const sizes = sizesIn(stage.folder, filesOf(trees));
		// Placing is the done step's, so its time and any failure land there.
		const file = await watch.step("done", () => {
			stage.place(filesOf(trees), earlier);
			return stage.placeLast((folder) =>
				writeHandover(folder, {
					session: quest,
					quest,
					cwd: "~",
					trees: handed,
					at: writtenAt(),
					...sizes,
				}),
			);
		});
		return { trees, file };
	});
}

/**
 * Each tree at `paths` carried into the staging folder `stage`, each
 * timed on `watch`, which hears of every one refused; one of `pinned`,
 * the snapshots the work tool pinned, stays here where its checkout is
 * gone ({@link carryTreeAway}).
 */
async function stageTrees(
	exec: Exec,
	paths: readonly string[],
	stage: string,
	home: string,
	owner: string,
	largest: number,
	watch: Stopwatch,
	pins: Pins,
	untilRefused = false,
): Promise<TreeCarried[]> {
	const trees: TreeCarried[] = [];
	for (const path of paths) {
		const within = await watch.step("tree", async () =>
			withinShare(
				await carryTreeAway(
					exec,
					path,
					stage,
					home,
					owner,
					pins.pinned(path) ? pins : undefined,
				),
				stage,
				largest,
			),
		);
		trees.push(within);
		if (within.kind !== "refused") continue;
		watch.fail("tree");
		if (untilRefused) break;
	}
	return trees;
}

/**
 * Each of `paths` as a quest's carry refused for `refused` answers it:
 * that one with its own why, one skipped (gone, or on no branch) with
 * its own, since it would never have gone, and every other held back
 * with it, whether it was staged or not yet tried. Where the carry is
 * held before any is staged, each is held back.
 */
function heldBackWith(
	refused: string,
	paths: readonly string[],
	staged: readonly TreeCarried[],
): TreeCarried[] {
	return paths.map(
		(path) =>
			staged.find((one) => one.kind !== "carried" && one.path === path) ?? {
				kind: "refused",
				path,
				why: `held back, since ${refused} was refused and a quest's own trees go together; its earlier carry stays as it was`,
			},
	);
}

/**
 * How git ends when it ran and gave up of itself, as on a folder it
 * reads no tree in: and on any other fatal error, so it says only that
 * git ran, never why it gave up.
 */
const GIT_GAVE_UP = 128;

/**
 * One tree, carried into `into` or named with why not.
 *
 * A tree git reads as no tree is refused, since what it holds can't be
 * told; but one the work tool `pinned` as a snapshot stays here
 * instead. A snapshot is a worktree of the checkout it was cut from,
 * cut to be read at a commit: with that checkout gone git reads no
 * tree in it, so nothing of it could be carried by anyone, and refused
 * it kept a session, or every other tree of its quest, here (8
 * December: one such snapshot, six trees held back with it). That the
 * checkout is gone is read from the disk (`goneCheckoutOf`), since git
 * gives up the same way for a config it can't parse or a folder it
 * doesn't trust, where the snapshot may hold work; the why names the
 * checkout, since one renamed or not mounted reads the same. And git
 * must have run and given up: one that was stopped or never started
 * ends otherwise, and is refused whatever the tree, so a carry stopped
 * part-way never reads as whole. A snapshot git can read is carried or
 * refused as any tree, since one put on a branch may hold commits
 * nothing else has; and one its owner's earlier done file names work
 * of is refused, saying which and what ends it, since this carry would
 * take that done file out and its bundle with it.
 */
async function carryTreeAway(
	exec: Exec,
	path: string,
	into: string,
	home: string,
	owner: string,
	pins: Pins | undefined,
): Promise<TreeCarried> {
	const ask = async (...args: string[]) => {
		const said = await exec("git", ["-C", path, ...args]);
		return said.code === 0 ? said.stdout.trim() : undefined;
	};
	const no = (why: string): TreeCarried => ({ kind: "refused", path, why });
	// A record outlives a tree removed by hand: 16 of 18 refused at once.
	// Only a path that isn't there is gone; one that can't be told is refused.
	const stood = standing(path);
	if (stood.kind === "gone") {
		return {
			kind: "skipped",
			path,
			why: "It is gone from this machine, so there is nothing of it to carry.",
		};
	}
	if (stood.kind === "unread") {
		return no(`It can't be read here: ${stood.why}`);
	}
	// git -C walks up, so a folder inside another tree would be read as
	// that tree; and a git that never started answers nothing at all.
	const asked = await exec("git", ["-C", path, "rev-parse", "--show-toplevel"]);
	if (asked.code !== 0) {
		const gone =
			pins !== undefined && asked.code === GIT_GAVE_UP
				? goneCheckoutOf(path)
				: undefined;
		if (gone === undefined) return no("git couldn't read it as a tree.");
		const checkout = checkoutSaid(gone);
		if (pins?.worked().includes(path)) {
			return no(
				`git couldn't read it as a tree: the checkout it was cut from, ${checkout}, is gone. It is refused rather than left here, since ${codesShown(pins.done)} names work of it from an earlier carry, which may be the last copy on this machine. ${WAY_ON}`,
			);
		}
		return {
			kind: "skipped",
			path,
			why: `The work tool pinned it as a snapshot and the checkout it was cut from, ${checkout}, is gone, so git reads no tree in it and there is nothing of it to carry: its folder stays here as it is, and one is cut again there when it is wanted.`,
		};
	}
	const top = asked.stdout.trim();
	if (realpathSync(top) !== realpathSync(path)) {
		return no(`It lies inside another tree, ${top}, not a tree of its own.`);
	}
	const on = await headOf(exec, path);
	if (on.kind === "none") {
		return {
			kind: "skipped",
			path,
			why: "It is on no branch, so it isn't carried: a snapshot is cut again there when it is wanted, and anything changed in it stays here.",
		};
	}
	if (on.kind === "unread") {
		return no(`git couldn't read its branch: ${on.why}`);
	}
	const origin = await ask("config", "--get", "remote.origin.url");
	if (origin === undefined) {
		return no(
			"It has no origin, so the other machine has nowhere to clone it from.",
		);
	}
	// Before anything is written, so a refused tree leaves nothing behind.
	const sparse = await sparseOf(ask);
	if (sparse !== undefined && "why" in sparse) return no(sparse.why);
	const name = nameFor(path, owner);
	const bundled = await bundleTree(exec, path, into, name);
	if (bundled.kind === "refused") return no(bundled.reason);
	const head =
		bundled.kind === "bundled"
			? bundled.carried.head
			: await ask("rev-parse", "HEAD");
	if (head === undefined) return no("git couldn't say what HEAD is.");
	const patched = await patchChanges(exec, path, into, name);
	if (patched.kind === "refused") return no(patched.reason);
	const tree: HandedTree = {
		path: withinHome(path, home),
		origin,
		branch:
			bundled.kind === "bundled" ? bundled.carried.branch : bundled.branch,
		head,
		...(bundled.kind === "bundled" ? { bundle: bundled.carried.bundle } : {}),
		// With nothing to bundle, the head itself is what a remote holds.
		needs:
			bundled.kind === "bundled"
				? bundled.carried.needs
				: [await neededFrom(exec, path, head)],
		...(patched.kind === "patched" ? { patch: patched.patch } : {}),
		...(sparse === undefined ? {} : { sparse }),
	};
	return { kind: "carried", path, tree };
}

/**
 * What a tree's files are named in the handover: its folder's name, for
 * a person reading the folder, and a short hash of its whole path and
 * its `owner`, the session or quest whose done file names them. So two
 * trees of one name never share one, and nor do two sessions of one
 * quest carrying one tree: the handover is the quest's, and a carry
 * writing over another session's bundle would leave that session's done
 * file naming bytes it never carried. The hash is 64 bits, since a
 * clash would put one tree's bundle under another's name and nothing
 * checks for one.
 */
export function nameFor(path: string, owner: string): string {
	const readable = basename(path)
		.replace(/[^A-Za-z0-9._-]/g, "-")
		.replace(/^[.-]+/, "");
	const hash = createHash("sha256")
		.update(`${owner}\0${path}`)
		.digest("hex")
		.slice(0, 16);
	return `${readable || "tree"}-${hash}`;
}

/**
 * Copies a session's file into the staging folder `stage`, answering its
 * name there: gzipped when it is larger than `largest`, so the share
 * takes it, and gzipped too when it grew past `largest` while copied. A
 * gzip still over `largest` is refused, since the share would refuse it
 * too.
 */
async function copyBeside(
	file: string,
	stage: string,
	largest: number,
): Promise<string> {
	const name = basename(file);
	const size = statSync(file).size;
	if (size <= largest) {
		copyFileSync(file, join(stage, name));
		if (statSync(join(stage, name)).size <= largest) return name;
		// It grew while copied: no copy over what the share takes stays.
		rmSync(join(stage, name), { force: true });
	}
	const zipped = `${name}${ZIPPED}`;
	await pipeline(
		createReadStream(file),
		createGzip({ level: constants.Z_BEST_COMPRESSION }),
		createWriteStream(join(stage, zipped)),
	);
	const gzipped = statSync(join(stage, zipped)).size;
	if (gzipped > largest) {
		throw new Error(
			`its file ${name} is ${mib(size)} MiB, and ${mib(gzipped)} MiB gzipped, still over the ${mib(largest)} MiB the share carries, so it stays here until the share takes larger files`,
		);
	}
	return zipped;
}

/** `bytes` in MiB, to one place. */
function mib(bytes: number): string {
	return (bytes / (1024 * 1024)).toFixed(1);
}

/** `bytes` in MiB, or in bytes when under one. */
function sized(bytes: number): string {
	return bytes < 1024 * 1024 ? `${bytes} bytes` : `${mib(bytes)} MiB`;
}
