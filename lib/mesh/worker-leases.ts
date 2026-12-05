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
 * on that connection, and nothing is told. Any other refusal is told
 * once, and that list is not said again. Either way the session's own
 * write of its file stands, which it makes as before
 * (`lease.ts`): the node's is one more, of the same list.
 */

import type { Board } from "./lease.ts";

/** How far apart two asks are said, under the node's sixty a minute. */
export const LEASES_SPACED_MS = 1100;

/** What the sayer needs of the link it speaks through. */
export interface LeaseSayerOptions {
	/** What the session holds now; nothing before it is known. */
	readonly leases: () => readonly unknown[] | undefined;
	/**
	 * Write the ask on the connection that holds the presence; false
	 * where none does now.
	 */
	readonly ask: (leases: readonly unknown[]) => boolean;
	/** Tell the session the node refused its leases, and why. */
	readonly refused: (why: string) => void;
	/** How far apart asks are said; tests shorten it. */
	readonly spacedMs?: number;
}

/** Says a session's leases to its node as they change. */
export interface LeaseSayer {
	/** The node took the presence that opens a connection. */
	opened(): void;
	/** What the session holds may have changed. */
	changed(): void;
	/** The node answered the ask in flight. */
	answered(reply: { ok: true } | { ok: false; why: string }): void;
	/** The connection is gone, an ask in flight with it. */
	dropped(): void;
	/** Say no more. */
	close(): void;
}

/** A refusal's wait, as the node names it, in milliseconds. */
function waitIn(why: string): number | undefined {
	const named = /say them again in (\d+) s\b/.exec(why)?.[1];
	return named === undefined ? undefined : Number(named) * 1000;
}

/** Whether the node is one from before the ask. */
function fromBefore(why: string): boolean {
	return why.startsWith("not an ask of the worker socket");
}

/** Starts saying a session's leases through `options.ask`. */
export function createLeaseSayer(options: LeaseSayerOptions): LeaseSayer {
	const spaced = options.spacedMs ?? LEASES_SPACED_MS;
	let open = false;
	let closed = false;
	// Whether this connection's node knows the ask at all.
	let knows = true;
	// The list in flight, and the one last answered for, as said.
	let asking: string | undefined;
	let settled: string | undefined;
	let askedAt = 0;
	let again: ReturnType<typeof setTimeout> | undefined;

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
		changed: say,
		answered(reply) {
			const said = asking;
			asking = undefined;
			if (said === undefined) return;
			const ms = reply.ok ? undefined : waitIn(reply.why);
			if (ms !== undefined) return wait(ms);
			if (!reply.ok && fromBefore(reply.why)) {
				knows = false;
				return;
			}
			settled = said;
			if (!reply.ok) options.refused(reply.why);
			say();
		},
		dropped() {
			// The next connection's node may be another, and holds nothing.
			open = false;
			knows = true;
			asking = undefined;
			settled = undefined;
			clearTimeout(again);
			again = undefined;
		},
		close() {
			closed = true;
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

/**
 * What `session` holds on `board` as its node is told it: nothing
 * before the session is known, nor for a hand, whose leases the node
 * takes no word of.
 */
export function leasesToSay(
	board: Board,
	session: string | undefined,
): readonly unknown[] | undefined {
	if (session === undefined) return undefined;
	const holding = board.of(session);
	if (holding?.handOf !== undefined) return undefined;
	return holding?.leases ?? [];
}
