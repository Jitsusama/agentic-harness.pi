/**
 * Finding where a carried session arrived, so the window it left can
 * join it there: the node's row for the same session on the machine it
 * was carried to, with the words that join it from this machine, as a
 * room's lane is joined over its provider's ssh (scripts/carried-join.ts).
 *
 * A carry writes its done file and closes; mycelium starts the session
 * on the other machine after, which may wait on its quest's share, so
 * the row is looked for again and again, each wait longer than the
 * last, up to {@link ARRIVAL_WAIT_MS}. A row on another machine than
 * the one it went to is a stale copy of this end's and never joined;
 * nor is a row with no words, as one not yet held there.
 */

import type { NodeSession } from "../../mesh/node.ts";
import { count } from "../../ui/count.ts";

/** How long a carried session may take to arrive before the window gives up. */
export const ARRIVAL_WAIT_MS = 20 * 60_000;

/** The first wait between looks; each after is twice the last. */
const FIRST_PAUSE_MS = 1000;

/** The longest wait between looks. */
const LONGEST_PAUSE_MS = 15_000;

/** What looking for a carried session's arrival needs. */
export interface ArrivalLooking {
	/** Every session the node holds, or nothing where it didn't answer. */
	readonly sessions: () => Promise<readonly NodeSession[] | undefined>;
	/** Say one line in the window. */
	readonly say: (line: string) => void;
	/** Now, in epoch milliseconds. */
	readonly now: () => number;
	/** Wait `ms` before looking again. */
	readonly pause: (ms: number) => Promise<void>;
}

/** Where looking for an arrival came to: its words, or why it gave up. */
export type Arrival =
	| { readonly attach: readonly string[] }
	| { readonly gaveUp: string };

/**
 * Looks for `session` arrived on `to` until it has words to join it by,
 * saying once that the window waits for it, and giving up, saying why,
 * after `waitMs`.
 */
export async function arrivalOf(
	looking: ArrivalLooking,
	session: string,
	to: string,
	waitMs: number = ARRIVAL_WAIT_MS,
): Promise<Arrival> {
	const began = looking.now();
	let pause = FIRST_PAUSE_MS;
	let said = false;
	for (;;) {
		const rows = await looking.sessions();
		const there = rows?.find(
			(row) =>
				row.id === session &&
				row.machine !== undefined &&
				sameMachine(row.machine, to) &&
				row.attach !== undefined,
		);
		if (there?.attach !== undefined) return { attach: there.attach };
		if (looking.now() - began >= waitMs) {
			const minutes = Math.max(1, Math.round(waitMs / 60_000));
			return {
				gaveUp: `It hadn't arrived on ${to} after ${count(minutes, "minute")}, so this window can't join it; \`mycelium sessions\` says where it is.`,
			};
		}
		if (!said) {
			said = true;
			looking.say(
				`Carried to ${to}; this window joins it there once it arrives.`,
			);
		}
		await looking.pause(pause);
		pause = Math.min(pause * 2, LONGEST_PAUSE_MS);
	}
}

/**
 * Whether two names name one machine: mycelium may say `kestrel.local`
 * where a carry was asked for `kestrel`, so each is read by its name
 * before the first dot, in any case.
 */
export function sameMachine(one: string, other: string): boolean {
	const short = (name: string) => name.split(".")[0]?.toLowerCase() ?? "";
	return short(one) !== "" && short(one) === short(other);
}
