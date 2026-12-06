/**
 * Saying a session's leases to its node over the worker link.
 *
 * On a room the node keeps the mesh's store, and a session there says
 * what it holds on the connection that holds its presence
 * (`{"Leases": {"leases": [...]}}`, answered `{"Ok": "Leased"}`): the
 * node writes the session's lease file, and removes it wherever it lets
 * the presence go. So the list is said again after every presence that
 * opens a connection, an empty one included, and whenever it changes.
 *
 * The link pulls the list rather than being handed it, so what is said
 * is always what the session holds now: one ask is in flight at a time,
 * and a list that changed while one was is said once its answer comes.
 * A list equal to the one the node last answered for on this connection
 * is not said again.
 *
 * The node keeps a connection's leases at most sixty times a minute and
 * refuses the next with how long to wait, so asks are spaced, and a
 * refusal that names a wait is waited out. A node from before the ask
 * answers that it is no ask of the worker socket: it is asked no more
 * on that connection, and nothing is told but to the session's board
 * ({@link LeaseSayerOptions.untaken}), which writes its file itself
 * where such a node would otherwise leave its leases kept nowhere.
 *
 * Any other refusal is tried again before it is told. The node judges
 * each ask by the session's presence as it finds it that moment, and a
 * seat started again was refused once in its first seconds ("the
 * presence of S here isn't this node's own") and then kept nothing at
 * its node until a lease of its own changed (KP0L6A, 5 December). So
 * after a refusal the sayer has the link say the session's presence
 * again, {@link SAID_AGAIN_FIRST_MS} later and twice as long after each
 * further refusal, and says the list again once the node has taken it:
 * an idle session publishes nothing by itself, so waiting for its next
 * presence would wait for its next run. A presence the node takes
 * sooner says nothing again, so a busy session doesn't spend its tries
 * in its first seconds. A list is said again {@link SAID_AGAIN_MOST}
 * times at most; refused that often it is told to the session, once,
 * and said no more until it changes. A list the node keeps on a later
 * try is never told as refused. Nothing is read from a refusal's words
 * but the two sentences above. Where the folder is the session's own
 * account's, its own write of its file stands either way, which it
 * makes as before (`lease.ts`): the node's is one more, of the same
 * list. Where the node keeps the folder the session writes none
 * (`worker-held-leases.ts`), so a list refused to the end is held by
 * the session alone, which it is told.
 *
 * What is said is what the session holds in memory, never the file read
 * back: the node writes that file too, and takes it away as the
 * connection closes wherever it still holds the list the node last kept
 * (mycelium's `let_go_own_leases`), the session's own write of the same
 * list included. Read back, a dropped connection had the session say it
 * held nothing. For the same reason a session leaves what it still
 * holds in its log as its runtime ends ({@link LEASES_KEPT}), and its
 * next start, a reload's or a start-again's, holds that again where the
 * file is gone. Not kept so: a log rolling over into a fresh one, and a
 * process that dies without ending its session.
 */

import {
	type Board,
	holdingFrom,
	type Lease,
	type OwnLeases,
	ownLeases,
} from "./lease.ts";

/** How far apart two asks are said, under the node's sixty a minute. */
export const LEASES_SPACED_MS = 1100;

/**
 * How many times a list the node refused is said again, each once the
 * node has taken the session's presence again: with the waits between
 * them, fourteen seconds in all, and few enough that a list the node
 * will never keep (a full disk) costs three asks.
 */
export const SAID_AGAIN_MOST = 3;

/**
 * How long after a refusal the presence is said again, for the list to
 * follow it; twice as long after each further refusal of that list.
 */
export const SAID_AGAIN_FIRST_MS = 2_000;

/** What the sayer needs of the link it speaks through. */
export interface LeaseSayerOptions {
	/** What the session holds now; nothing before it is known. */
	readonly leases: () => readonly unknown[] | undefined;
	/**
	 * Write the ask on the connection that holds the presence; false
	 * where none does now.
	 */
	readonly ask: (leases: readonly unknown[]) => boolean;
	/**
	 * Say the session's presence again on that connection, whose answer
	 * comes back as {@link LeaseSayer.present}; nothing where none holds.
	 */
	readonly present: () => void;
	/** Tell the session the node refused its leases, and why. */
	readonly refused: (why: string) => void;
	/** Tell the session its node is one from before the ask, and keeps no list. */
	readonly untaken?: () => void;
	/** How far apart asks are said; tests shorten it. */
	readonly spacedMs?: number;
	/** The wait after a list's first refusal; tests shorten it. */
	readonly againMs?: number;
}

/** Says a session's leases to its node as they change. */
export interface LeaseSayer {
	/** The node took the presence that opens a connection. */
	opened(): void;
	/** The node took the session's presence again on the open connection. */
	present(): void;
	/** What the session holds may have changed. */
	changed(): void;
	/** The node answered the ask in flight. */
	answered(reply: { ok: true } | { ok: false; why: string }): void;
	/**
	 * Whether the connection's node takes the ask, as far as it has
	 * answered: not one from before it, until the connection is gone.
	 */
	takes(): boolean;
	/** The connection is gone, an ask in flight with it. */
	dropped(): void;
	/** Say no more. */
	close(): void;
}

/** The longest a refusal's wait is taken at its word: the node's minute. */
const LONGEST_WAIT_MS = 60_000;

/**
 * A refusal's wait in milliseconds, where it is the node's own sentence
 * of its pace: a reason that only quotes such words, as one naming what
 * a lease says might, is no wait, and none is longer than the minute
 * the node counts by.
 */
function waitIn(why: string): number | undefined {
	const named =
		/^a connection's leases are kept at most \d+ times a minute, so say them again in (\d+) s$/.exec(
			why,
		)?.[1];
	return named === undefined
		? undefined
		: Math.min(Number(named) * 1000, LONGEST_WAIT_MS);
}

/** Whether the node is one from before the ask. */
function fromBefore(why: string): boolean {
	return why.startsWith("not an ask of the worker socket");
}

/** Starts saying a session's leases through `options.ask`. */
export function createLeaseSayer(options: LeaseSayerOptions): LeaseSayer {
	const spaced = options.spacedMs ?? LEASES_SPACED_MS;
	const firstAgain = options.againMs ?? SAID_AGAIN_FIRST_MS;
	let open = false;
	let closed = false;
	// Whether this connection's node knows the ask at all.
	let knows = true;
	// The list in flight, and the one last answered for, as said.
	let asking: string | undefined;
	let settled: string | undefined;
	let askedAt = 0;
	let again: ReturnType<typeof setTimeout> | undefined;
	// The list the node last refused, how often it was said again, the
	// wait until the presence is said for it, and whether that wait has
	// ended. Its end is the timer's own word, never a time read off the
	// clock beside it: a timer set late in a busy turn of the loop fires
	// a millisecond before the clock reaches what it was set for, and a
	// presence the node then takes within that millisecond would be read
	// as too early, with no timer left to say it again, so the list would
	// never be said and its refusal never told.
	let refused: string | undefined;
	let saidAgain = 0;
	let waited = false;
	let retry: ReturnType<typeof setTimeout> | undefined;

	const dropRetry = () => {
		clearTimeout(retry);
		retry = undefined;
		waited = false;
	};

	const forgetRefusal = () => {
		refused = undefined;
		saidAgain = 0;
		dropRetry();
	};

	/** Has the presence said again, for the refused list to follow it. */
	const presentLater = () => {
		const ms = firstAgain * 2 ** saidAgain;
		retry = setTimeout(() => {
			retry = undefined;
			waited = true;
			options.present();
		}, ms);
		retry.unref?.();
	};

	const wait = (ms: number) => {
		clearTimeout(again);
		again = setTimeout(() => {
			again = undefined;
			say();
		}, ms);
		again.unref?.();
	};

	const say = () => {
		if (closed || !open || !knows) return;
		if (asking !== undefined || again !== undefined) return;
		const leases = options.leases();
		if (leases === undefined) return;
		const said = JSON.stringify(leases);
		if (said === settled) return;
		const early = askedAt + spaced - Date.now();
		if (early > 0) return wait(early);
		if (!options.ask(leases)) return;
		asking = said;
		askedAt = Date.now();
	};

	return {
		opened() {
			open = true;
			say();
		},
		present() {
			// Only the list the node last answered for by refusing it: one
			// already said again, or changed and answered since, is not.
			if (refused === undefined || refused !== settled) return;
			if (saidAgain >= SAID_AGAIN_MOST || !waited) return;
			saidAgain++;
			settled = undefined;
			say();
		},
		changed: say,
		answered(reply) {
			const said = asking;
			asking = undefined;
			if (said === undefined) return;
			const ms = reply.ok ? undefined : waitIn(reply.why);
			if (ms !== undefined) return wait(ms);
			if (!reply.ok && fromBefore(reply.why)) {
				knows = false;
				options.untaken?.();
				return;
			}
			settled = said;
			if (reply.ok) {
				forgetRefusal();
			} else {
				if (refused !== said) saidAgain = 0;
				refused = said;
				dropRetry();
				// Told only once every try is spent, so a list the node
				// keeps on a later one is never told as refused.
				if (saidAgain >= SAID_AGAIN_MOST) options.refused(reply.why);
				else presentLater();
			}
			say();
		},
		takes: () => knows,
		dropped() {
			// The next connection's node may be another, and holds nothing.
			open = false;
			knows = true;
			asking = undefined;
			settled = undefined;
			forgetRefusal();
			clearTimeout(again);
			again = undefined;
		},
		close() {
			closed = true;
			dropRetry();
			clearTimeout(again);
			again = undefined;
		},
	};
}

/**
 * `board` with each hold of `own`'s session told through `changed`,
 * so the link says the session's leases to its node as they change.
 */
export function saidAsHeld(
	board: Board,
	own: () => string | undefined,
	changed: () => void,
): Board {
	return {
		...board,
		hold(holding) {
			board.hold(holding);
			if (holding.session === own()) changed();
		},
	};
}

/** The log entry a session leaves of what it still holds as its runtime ends. */
export const LEASES_KEPT = "mesh-leases-kept";

/**
 * The leases the newest {@link LEASES_KEPT} entry among `entries` says
 * `session` held, those that read; none where no entry says.
 */
export function keptIn(
	entries: readonly unknown[],
	session: string,
): readonly Lease[] | undefined {
	for (let at = entries.length - 1; at >= 0; at--) {
		const entry = entries.at(at);
		if (!isKept(entry)) continue;
		return holdingFrom({ session, leases: leasesOf(entry.data) })?.leases;
	}
	return undefined;
}

function isKept(entry: unknown): entry is { data?: unknown } {
	return (
		typeof entry === "object" &&
		entry !== null &&
		"type" in entry &&
		entry.type === "custom" &&
		"customType" in entry &&
		entry.customType === LEASES_KEPT
	);
}

function leasesOf(data: unknown): unknown {
	return typeof data === "object" && data !== null && "leases" in data
		? data.leases
		: undefined;
}

/**
 * The leases of `session` as it starts again where a node keeps its
 * file: what `board` holds for it, or, where that holds nothing since
 * the node took the file away with the session's last connection, what
 * its log says it `kept`. Held from its log alone, they are held
 * again, which says them to its node.
 */
export function heldAgain(
	board: Board,
	session: string,
	kept: readonly Lease[] | undefined,
): OwnLeases {
	const before: Board = {
		...board,
		of: (asked) =>
			board.of(asked) ??
			(asked === session && kept ? { session, leases: [...kept] } : undefined),
	};
	const own = ownLeases(before, session);
	if (own.leases.length > 0 && !board.of(session)) {
		board.hold({ session, leases: own.leases });
	}
	return own;
}
