/**
 * The leases and the trees that keep a session where it is, each as a
 * reason an ordered carry of it can't go.
 */

import { spawnExec } from "../../../lib/core/exec/index.ts";
import { createGitRebaser } from "../../../lib/core/work/rebase.ts";
import { messageOf } from "../../../lib/internal/carry/message.ts";
import { roomRefusesOrdered } from "../../../lib/internal/carry/room-takes.ts";
import { treesHeldByNow } from "../../../lib/internal/work-records.ts";
import {
	type Board,
	isCurrent,
	type Lease,
	RUN_KINDS,
} from "../../../lib/mesh/lease.ts";
import type { OrderedCarry } from "../../../lib/mesh/steer-who.ts";

/** What holding a lease is said as: its kind and what it claims. */
function leaseSaid(lease: Lease): string {
	return `${lease.kind} on ${lease.subject}`;
}

/**
 * The current leases `session` holds, and those its hands hold for it,
 * as a reason it can't go; nothing when it holds none. A run's own
 * leases (a change, an answer) count only once `runEnded`, since the run
 * ending gives them up.
 */
export function leasesHolding(
	board: Board,
	session: string,
	runEnded: boolean,
	at: number = Date.now(),
): string | undefined {
	const hands = board
		.all()
		.filter((holding) => holding.handOf === session)
		.sort((one, other) => one.session.localeCompare(other.session));
	const held = [board.of(session), ...hands]
		.flatMap((holding) => holding?.leases ?? [])
		.filter(
			(lease) =>
				isCurrent(lease, at) && (runEnded || !RUN_KINDS.has(lease.kind)),
		);
	if (held.length === 0) return undefined;
	const count = held.length === 1 ? "a lease" : `${held.length} leases`;
	return `it holds ${count} (${held.map(leaseSaid).join("; ")})`;
}

/**
 * What the trees `session` holds keep it here for: a rebase halted
 * part-way in one, and one the room it is `going` to wouldn't take, by
 * its name or by the room's own word, where the carry wouldn't leave
 * that tree here; or, when the trees it holds can't be read for now,
 * that: a carry that can't see a tree mustn't leave it behind unasked.
 */
export async function treesHolding(
	session: string,
	going: Pick<OrderedCarry, "to" | "takes"> | undefined,
): Promise<readonly (string | undefined)[]> {
	let trees: string[];
	try {
		trees = await treesHeldByNow(session);
	} catch (error) {
		return [`the trees it holds can't be told: ${messageOf(error)}`];
	}
	return [
		await rebaseHalted(trees),
		going && (await roomRefusesOrdered(going, trees, spawnExec())),
	];
}

/** The first of `trees` with a rebase halted part-way, said. */
async function rebaseHalted(
	trees: readonly string[],
): Promise<string | undefined> {
	const rebaser = createGitRebaser({ exec: spawnExec() });
	for (const tree of trees) {
		if (await rebaser.halted(tree).catch(() => false)) {
			return `a rebase is halted part-way in ${tree}`;
		}
	}
	return undefined;
}
