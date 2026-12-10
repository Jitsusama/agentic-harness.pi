/**
 * How long the files of a carry are given to cross to the machine they
 * are for, as both ends count it: the arrival that waits for them, and
 * the machine they left, which says until then that the session's
 * arrival may still be under way.
 *
 * Both count by the bytes still to come, at the slowest a file is taken
 * to cross. Each end once counted by the clock as well, twenty minutes
 * on the machine a session left and four hours where it arrives, sized
 * while a carry's file was held to 64 MiB: by the one rate on record a
 * file of 150 MiB crosses in half an hour, past the first, and at the
 * slowest one of 512 MiB crosses in eight and a half, past the second.
 * So a longer log gets a longer wait, and a share that stopped is
 * waited on as long as one that is slow: a file lands whole or not at
 * all, so nothing tells the two apart.
 */

import { ARRIVAL_WAIT_MS } from "./carried-join.ts";
import {
	doneFileOf,
	type Handover,
	handoverOf,
	readHandover,
	sizeIn,
} from "./handover.ts";

const MIB = 1024 * 1024;

/**
 * How long the files a done file names are given from when the last of
 * them came, before the bytes still to come are counted in.
 */
const STILL_WAIT_MS = 5 * 60_000;

/**
 * The slowest a file is taken to cross, a MiB a minute, as the time a
 * byte still to come is given. On 7 December a room took a hub's 31 MB
 * session file at under 5 MB a minute, another record crossing beside
 * it, and its arrival gave up at ten minutes with the file on its way.
 */
const SLOWEST_MS_A_BYTE = 60_000 / MIB;

/**
 * The longest an arrival waits for files that could all have crossed
 * in less: ones that keep coming, each a little before its time is up.
 */
const LONGEST_WAIT_MS = 4 * 60 * 60_000;

/**
 * The most bytes one shared folder holds, which is the most a carry's
 * files can be: a done file lies where a fenced command writes, and
 * its sizes are its own word.
 */
const MOST_SHARED_BYTES = 4096 * MIB;

/**
 * How long `bytes` are given to cross, at the slowest: no longer than
 * the most a shared folder holds would be, whatever is claimed.
 */
export function crossingTakes(bytes: number): number {
	return Math.min(bytes, MOST_SHARED_BYTES) * SLOWEST_MS_A_BYTE;
}

/** Each file `handover` names beside it: its session's and its trees'. */
export function namedIn(handover: Handover): string[] {
	return [
		...(handover.sessionFile === undefined ? [] : [handover.sessionFile]),
		...handover.trees.flatMap((tree) => [
			...(tree.bundle === undefined ? [] : [tree.bundle]),
			...(tree.patch === undefined ? [] : [tree.patch]),
		]),
	];
}

/**
 * The bytes `handover` says the files `names` hold, or nothing where
 * it sizes none of them.
 */
export function owedFor(
	handover: Handover,
	names: readonly string[],
): number | undefined {
	const sizes = names.flatMap((name) => {
		const size = sizeIn(handover, name);
		return size === undefined ? [] : [size];
	});
	return sizes.length === 0
		? undefined
		: sizes.reduce((sum, size) => sum + size, 0);
}

/** Where an arrival's wait for the files its done file names stands. */
export interface Waited {
	/** When it began to wait, in epoch milliseconds. */
	readonly start: number;
	/** When its done file was first read, or a file it names last came. */
	readonly came: number;
	/** The least it waits from its start, whatever it lacks. */
	readonly least: number;
	/** The bytes still to come, none where its done file sizes none. */
	readonly owed: number;
	/** The most bytes it lacked at any look so far. */
	readonly most: number;
}

/**
 * When an arrival gives up on the files its done file names, and
 * whether that is the longest it waits rather than the time the bytes
 * still to come were given. The longest is {@link LONGEST_WAIT_MS}, or
 * the time all it lacked at first was given where that is longer: a
 * file as large as a share takes is given its whole crossing, and
 * files that keep coming are waited on no longer than that.
 */
export function waitsUntil(waited: Waited): {
	readonly until: number;
	readonly longest: boolean;
} {
	const { start, came, least, owed, most } = waited;
	const lacking = Math.max(
		start + least,
		came + STILL_WAIT_MS + crossingTakes(owed),
	);
	const cap =
		start + Math.max(LONGEST_WAIT_MS, STILL_WAIT_MS + crossingTakes(most));
	return { until: Math.min(cap, lacking), longest: cap < lacking };
}

/**
 * The bytes the newest carry of `session` from `here` sent, by the
 * done file it left in a handover of one of `quests`, or nothing where
 * none of them sizes a file: an older harness's, or one set aside.
 */
export function sentFrom(
	workspaces: string,
	here: string,
	session: string,
	quests: readonly string[],
): number | undefined {
	const sent = quests.flatMap((quest) => {
		const handover = readHandover(
			doneFileOf(handoverOf(workspaces, quest, here), session),
		);
		const bytes =
			handover === undefined ? undefined : owedFor(handover, namedIn(handover));
		return bytes === undefined ? [] : [bytes];
	});
	return sent.length === 0 ? undefined : Math.max(...sent);
}

/**
 * How long the machine `here` follows the arrival of a `session` it
 * carried for `quests`: {@link ARRIVAL_WAIT_MS}, and the time what the
 * carry sent is given to cross, so the wait here ends no sooner than
 * the one where it arrives. Until then a start here is told its
 * arrival may still be under way; after it, only that nothing says
 * where it runs, which reads as leave to open it here beside a copy
 * still on its way. The cost is a carry that died saying nothing being
 * followed that much longer.
 */
export function followedFor(
	workspaces: string,
	here: string,
	session: string,
	quests: readonly string[],
): number {
	const sent = sentFrom(workspaces, here, session, quests);
	return ARRIVAL_WAIT_MS + crossingTakes(sent ?? 0);
}
