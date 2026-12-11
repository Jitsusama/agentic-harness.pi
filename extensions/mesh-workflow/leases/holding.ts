/**
 * The leases that keep a session where it is, as a reason an ordered
 * carry of it can't go.
 */

import {
	type Board,
	isCurrent,
	type Lease,
	RUN_KINDS,
} from "../../../lib/mesh/lease.ts";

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
