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
 * Asked as a session starts, and what the node answers is kept for
 * the session's life: the node says the same of a hold however often
 * it is asked. Until the answer is in a road reads that a person may
 * be there, so the start waits for it, and each run too
 * (extensions/away-workflow/no-person.ts). A node that gives no
 * answer is asked again by the next to ask, a few times and no more,
 * and is read meanwhile as a start with a person.
 *
 * Not held: a session under a host is never asked and always has a
 * person, since the hold its process runs in is the host's, and the
 * node's answer would be of every conversation there at once.
 */

import { hosted, sessionSlot } from "../../core/session/index.ts";
import { workerSocket } from "../../mesh/worker-socket.ts";
import { isRecord } from "../record.ts";

/** What every road to the person answers in such a session. */
export const NO_PERSON = "no person here: decide from what you have or end";

/** What a refused `what` says: that nobody is reached, and what to do. */
export function noPersonSaid(what: string): string {
	return `Not ${what}: ${NO_PERSON}. This session's node says it was started with no person, so nothing it asks, shows, keeps waiting or rings reaches one. What it can't decide alone, tell your orchestrator, as a finding.`;
}

/**
 * What an approval gate over `title` answers where there is no person.
 * A sentence of its own: the gated call is the person's to yes and
 * never the session's to decide, so it says to take no other way
 * round, and who to tell.
 */
export function noPersonGate(title: string): string {
	return `Not done: ${title} waits on a person's yes, and there is no person here: this session's node says it was started with no person. It is refused and kept for no return, and no other way of doing it is this session's to take. Tell your orchestrator, as a finding, what was left undone, then carry on with what needs no yes, or end.`;
}

/**
 * What a road that does `what` answers where there is no person, or
 * nothing. Nothing too where what was `asked` only takes back what
 * stands, a wait's `done` or a look's `withdraw`: that reaches nobody,
 * and clears what was laid before the node's word was learnt.
 */
export function noPersonRefusal(
	what: string,
	asked?: unknown,
): string | undefined {
	if (isRecord(asked) && (asked.done === true || asked.withdraw === true)) {
		return undefined;
	}
	return noPersonHere() ? noPersonSaid(what) : undefined;
}

/**
 * How many askings may end with no answer before a session stops
 * asking: a node slow once is asked again, and one that is gone for
 * good costs a session's first runs their wait and no later one.
 */
const ASKINGS = 3;

/** What a session has learnt of its start. */
interface Learnt {
	/** The asking, once begun and until it ends with no answer. */
	asking?: Promise<boolean>;
	/** How many askings ended with no answer. */
	unanswered: number;
	/** Whether the node said the start has no person. */
	none: boolean;
}

/** The process's own, since only a session that is its process asks. */
function learnt(): Learnt {
	return sessionSlot<Learnt>("pi:no-person", undefined, () => ({
		none: false,
		unanswered: 0,
	}));
}

/**
 * Ask this session's node whether its start has no person: at the
 * worker socket `env` names, and of nobody where it names none.
 * Answers what the node said, which {@link noPersonHere} reads from
 * then on, and asks no more once it has said. An asking that fails,
 * or that `ask` answers nothing to, is a start like any other for
 * now, and the next to ask asks again.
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
	const asking = Promise.resolve()
		.then(() => ask(socket))
		.catch(() => undefined)
		.then((none) => {
			kept.none = none === true;
			if (none === undefined) {
				kept.unanswered += 1;
				// The next asker asks again, a few times and no more.
				if (kept.unanswered < ASKINGS && kept.asking === asking) {
					delete kept.asking;
				}
			}
			return kept.none;
		});
	kept.asking = asking;
	return asking;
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
	kept.unanswered = 0;
}
