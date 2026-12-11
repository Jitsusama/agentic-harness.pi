/**
 * A session started with no person.
 *
 * Some starts have nobody behind them: a lane a program began, a run
 * nobody watches. What such a session asks of the person waits for
 * good: a want in a launcher nobody reads for it, a look, a wait, a
 * bell, a panel at a terminal nobody is at. So its node vouches at
 * the start that it has no person (`unattended` in what it answers
 * of the start, lib/mesh/started-own.ts), and every road to the
 * person reads that here and refuses, saying to decide from what the
 * session has or to end.
 *
 * Read from the node and from nothing else: no variable, flag or
 * word of the session's own, since a session that could say so would
 * silence its own asks. A session with no node to ask, as one at a
 * desk, has a person, as has one whose node says nothing of it.
 *
 * This file keeps what was learnt and asks through what it is
 * handed, so the programs that read a want reach no asking code.
 *
 * Asked once for a session, as it starts, and kept for its life: the
 * node says the same of a hold however often it is asked. Until the
 * answer is in a road reads that a person may be there, so the
 * asking is awaited before a run begins
 * (extensions/away-workflow/no-person.ts).
 *
 * Not held: a session under a host is never asked and always has a
 * person, since the hold its process runs in is the host's, and the
 * node's answer would be of every conversation there at once.
 */

import { hosted, sessionSlot } from "../../core/session/index.ts";
import { workerSocket } from "../../mesh/worker-socket.ts";

/** What every road to the person answers in such a session. */
export const NO_PERSON = "no person here: decide from what you have or end";

/** What a refused `what` says: that nobody is reached, and what to do. */
export function noPersonSaid(what: string): string {
	return `Not ${what}: ${NO_PERSON}. This session's node says it was started with no person, so nothing it asks, shows, keeps waiting or rings reaches one.`;
}

/** What an approval gate over `title` answers where there is no person. */
export function noPersonGate(title: string): string {
	return noPersonSaid(`done (${title})`);
}

/** What a road that does `what` answers where there is no person, or nothing. */
export function noPersonRefusal(what: string): string | undefined {
	return noPersonHere() ? noPersonSaid(what) : undefined;
}

/** What a session has learnt of its start. */
interface Learnt {
	/** The asking, once begun. */
	asking?: Promise<boolean>;
	/** Whether the node said the start has no person. */
	none: boolean;
}

/** The process's own, since only a session that is its process asks. */
function learnt(): Learnt {
	return sessionSlot<Learnt>("pi:no-person", undefined, () => ({
		none: false,
	}));
}

/**
 * Ask this session's node, once, whether its start has no person:
 * at the worker socket `env` names, and of nobody where it names
 * none. Answers what the node said, which {@link noPersonHere} reads
 * from then on; an asking that fails is a start like any other.
 */
export function learnNoPerson(
	env: NodeJS.ProcessEnv,
	ask: (socket: string) => Promise<boolean | undefined>,
): Promise<boolean> {
	if (hosted()) return Promise.resolve(false);
	const kept = learnt();
	if (kept.asking) return kept.asking;
	const socket = workerSocket(env);
	if (!socket) return Promise.resolve(false);
	kept.asking = Promise.resolve()
		.then(() => ask(socket))
		.then(
			(none) => {
				kept.none = none === true;
				return kept.none;
			},
			() => false,
		);
	return kept.asking;
}

/** Whether this session was started with no person, once learnt. */
export function noPersonHere(): boolean {
	return !hosted() && learnt().none;
}

/** Forget what was learnt, for a test. */
export function forgetNoPerson(): void {
	if (hosted()) return;
	const kept = learnt();
	delete kept.asking;
	kept.none = false;
}
