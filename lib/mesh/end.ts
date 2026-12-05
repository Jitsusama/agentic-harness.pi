/**
 * Who may end whom.
 *
 * Joel, 4 November: "make sure we are closing any pi processes and/or
 * kitty windows that are no longer needed". A session ends itself once
 * its quest has ended (quest-workflow's ends-with-quest.ts); this is
 * for the rest, a session its orchestrator knows is done with, as the
 * 19 it ended by hand that day. Like a pivot, ending keeps its
 * authority only on the way down: the session playing an
 * orchestrator's role ends a session whose quest it orchestrates, on
 * this machine, and nobody else ends one at all. The process is the one
 * the session's presence names, judged by its start, so a pid the
 * kernel has since handed to something else is never signalled.
 */

import type { TickedOwner } from "../internal/process-ticks.ts";
import type { Presence } from "./presence.ts";

/** The session to end and the process holding it, or why it may not be. */
export type EndTarget =
	| {
			readonly address: string;
			readonly session: string;
			readonly owner: TickedOwner;
	  }
	| { readonly refused: string };

/**
 * The conversation the session running as `self`, by `address`, may
 * end of its own, among those `present`: only one a pi host holds, so
 * the host closes it and nothing is signalled. WCJQSG, 1 December
 * [babe4600]: the missing door for a session with no orchestrator, and
 * a hub may tell a copy forked from it, in words, to end itself. A pi of
 * its own is left to its window or its holder, as it is today.
 */
export function selfEndTarget(
	self: string,
	address: string,
	present: readonly Pick<
		Presence,
		"addresses" | "session" | "owner" | "machine" | "hosted"
	>[],
): EndTarget {
	const one = present.find((each) => each.session === self);
	// One whose presence doesn't read here may be in a host, so it is not
	// told it runs as a pi of its own (round 000014 on #2803, F1).
	if (!one) {
		return {
			refused:
				"this session's presence doesn't read here, so whether it runs in a pi host is not known and there is nothing to close; its window or its holder ends it, or it ends itself once its quest is concluded or retired",
		};
	}
	if (!one.hosted) {
		return {
			refused:
				"that is this session, and it runs as a pi of its own rather than in a pi host, so its window or its holder ends it, or it ends itself once its quest is concluded or retired",
		};
	}
	if (!one.owner) {
		return {
			refused:
				"this session's presence names no host process, so there is nothing to close",
		};
	}
	return {
		address,
		session: one.session,
		owner: {
			...one.owner,
			host: one.hosted.host,
			session: one.hosted.conversation,
		},
	};
}

/**
 * The session the orchestrator heading `orchestrates`, running as
 * `self`, may end by `address`, among those `present`.
 */
export function endTarget(
	orchestrates: string | undefined,
	self: string,
	address: string,
	present: readonly Pick<
		Presence,
		"addresses" | "session" | "orchestratedBy" | "owner" | "machine" | "hosted"
	>[],
): EndTarget {
	if (orchestrates === undefined) {
		return {
			refused:
				"only an orchestrator ends a session, and this session plays no orchestrator's role. A session ends itself once its quest is concluded or retired",
		};
	}
	const one = present.find((each) => each.addresses.includes(address));
	if (!one) {
		return {
			refused: `no session on the mesh goes by ${address}; mesh_groups lists who does`,
		};
	}
	if (one.session === self) {
		return {
			refused:
				"that is this session; conclude its quest and it ends itself once nothing is left in it",
		};
	}
	if (one.orchestratedBy !== orchestrates) {
		return {
			refused: `${address} is not in this orchestration, ${orchestrates}, so it is its own orchestrator's to end`,
		};
	}
	if (one.machine !== undefined) {
		return {
			refused: `${address} runs on ${one.machine}, and only its own machine can judge and end its process`,
		};
	}
	if (!one.owner) {
		return {
			refused: `${address}'s presence names no process, so there is nothing here to end`,
		};
	}
	return {
		address,
		session: one.session,
		owner: one.hosted
			? {
					...one.owner,
					host: one.hosted.host,
					session: one.hosted.conversation,
				}
			: one.owner,
	};
}
