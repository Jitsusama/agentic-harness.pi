/**
 * mesh_end: ending a session of this orchestration, and its process.
 *
 * Before it is ended, a session on this machine whose process is known
 * to run is asked once, as a pivot, to write its necromass line for the
 * next cell on its quest (lib/internal/quest/sessions/necromass.ts),
 * unless its log already ends on one. The end waits for the line about
 * two minutes at most, reading only what the log gains, then goes ahead
 * with or without it. The call stopped meanwhile ends nothing, and who
 * may end the session is read again once the wait is over.
 */

import { statSync } from "node:fs";
import { endSession } from "../../../lib/core/session/index.ts";
import { sessionsDir } from "../../../lib/internal/paths.ts";
import {
	type TickedOwner,
	tickedStanding,
} from "../../../lib/internal/process-ticks.ts";
import {
	logEndsOnOwnWords,
	logIsNotPlain,
	logSaysOwnWords,
	ownWordsAsk,
	waitForOwnWords,
} from "../../../lib/internal/quest/sessions/necromass.ts";
import { indexSessionFiles } from "../../../lib/internal/quest/sessions/session-liveness.ts";
import { askWake } from "../../../lib/internal/session/park.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { endTarget, selfEndTarget } from "../../../lib/mesh/end.ts";
import { groupNamed, homeOf } from "../../../lib/mesh/group.ts";
import { closeThroughHost, hostedHere } from "../../../lib/mesh/host-close.ts";
import { heldOnce } from "../../../lib/mesh/liveness.ts";
import { senderIdentity } from "../../../lib/mesh/message.ts";
import { type Answer, answer, type EndProcess, type Local } from "./local.ts";

/**
 * Runs what is given once this session's turn has ended, never inside
 * it: a conversation closed from its own tool call would have its host
 * wait on a turn that waits on the close.
 */
export type AfterTurn = (run: () => Promise<unknown>) => void;

export async function end(
	at: Local,
	params: { peer: string },
	signal?: AbortSignal,
	afterTurn?: AfterTurn,
): Promise<Answer> {
	const home = groupNamed(params.peer);
	const address = home?.startsWith("@") ? home.slice(1) : params.peer.trim();
	if (afterTurn && isSelf(at, address)) return endSelf(at, address, afterTurn);
	const targetNow = () =>
		endTarget(
			at.peer.orchestrates,
			at.peer.session,
			address,
			at.presences.all(),
		);
	const asked = targetNow();
	if ("refused" in asked) return answer(`Nothing ended: ${asked.refused}.`);
	// A parked session has no process to end, only a holder to wake it.
	if (wokenToEnd(at, asked.session)) {
		return answer(
			`${address} was parked, so nothing was signalled; it was woken instead. It ends itself within about four minutes and the turn its necromass line takes if its quest has ended; otherwise it carries on, and nothing is kept to end it later, so call mesh_end again once it runs.`,
		);
	}
	const by = `mesh_end from ${at.peer.signature}`;
	const own = await ownWordsFirst(at, asked, by, signal);
	const wasAsked = ASKED.has(own);
	// A session told it is being ended is told it isn't, once it won't be.
	const left = (said: string) => {
		if (wasAsked) carryOn(at, asked.session, by);
		return answer(said);
	};
	if (signal?.aborted)
		return left(
			`Nothing ended: the call was stopped while it waited for ${address}'s necromass line, so ${address} carries on.`,
		);
	// Who may end it is read again, as the wait gave it time to change.
	const target = wasAsked ? targetNow() : asked;
	if ("refused" in target)
		return left(
			`Nothing ended: ${target.refused}, as it stood once its necromass line was waited for.`,
		);
	// The address read again may name another session by now, one never
	// asked for its line and never meant to be ended.
	if (target.session !== asked.session)
		return left(
			`Nothing ended: ${address} now names another session than the one asked for its necromass line, so neither was ended. To end the one asked, call mesh_end on its own address, ${sessionAddress(asked.session)}, never on ${address}.`,
		);
	const ended = await (at.endProcess ?? endByOwner)(target.owner, by);
	if (ended === "gone") {
		if (await resuming(at, target.owner))
			return answer(
				`${address} is resuming as its host starts again, so nothing was signalled and nothing is kept to end it later; it carries on once back, so call mesh_end again once it runs.`,
			);
		return answer(`${address} had already ended; nothing was signalled.`);
	}
	if (ended === "unsure") {
		if (target.owner.session)
			return left(
				`Nothing ended: ${address}'s host did not confirm the close through its host control socket (unreachable, refused, or no longer the host its presence names), so it was left alone; a shared host is never signalled.`,
			);
		return left(
			`Nothing ended: this machine can't tell whether pid ${target.owner.pid} is still ${address}'s pi, so it was left alone.`,
		);
	}
	if (target.owner.session)
		return answer(
			`Asked ${address}'s host to close only that conversation.${OWN_WORDS_SAID[own]}`,
		);
	return answer(
		`Asked ${address}'s pi (pid ${target.owner.pid}) to quit; its window closes with it.${OWN_WORDS_SAID[own]}`,
	);
}

/** Whether `address` names the session calling. */
function isSelf(at: Local, address: string): boolean {
	return at.presences
		.all()
		.some(
			(one) =>
				one.session === at.peer.session && one.addresses.includes(address),
		);
}

/**
 * End this session's own conversation in its host, through the close
 * mesh_end sends any session, once this turn is over. It asks itself for
 * no necromass line: the turn it is in writes one, as the answer says.
 */
function endSelf(at: Local, address: string, afterTurn: AfterTurn): Answer {
	const target = selfEndTarget(at.peer.session, address, at.presences.all());
	if ("refused" in target) return answer(`Nothing ended: ${target.refused}.`);
	const by = `mesh_end from ${at.peer.signature}, of itself`;
	afterTurn(() => (at.endProcess ?? endByOwner)(target.owner, by));
	return answer(
		"This conversation closes in its host once this turn ends, as a close mesh_end sends would close it; nothing is signalled. Nothing asks it for its necromass line, so write one in this turn if its quest goes on, then end the turn.",
	);
}

/** What became of a session's necromass line before it was ended. */
type OwnWordsFirst =
	| "kept"
	| "written"
	| "unwritten"
	| "unread"
	| "unplain"
	| "unsent"
	| "unasked";

/** The outcomes of an ask that was sent and waited on. */
const ASKED: ReadonlySet<OwnWordsFirst> = new Set<OwnWordsFirst>([
	"written",
	"unwritten",
	"unplain",
]);

const OWN_WORDS_SAID: Record<OwnWordsFirst, string> = {
	kept: " Its log already held its necromass line.",
	written: " It wrote its necromass line first.",
	unwritten:
		" It was asked for its necromass line and wrote none in time, so it ended without one.",
	unread:
		" Its log isn't on this machine, so it wasn't asked for its necromass line.",
	unplain:
		" It was asked for its necromass line, but its log isn't a plain file, so whether it wrote one couldn't be read here.",
	unsent: " Its necromass ask couldn't be sent, so it ended without one.",
	unasked: "",
};

/**
 * Ask the session for its necromass line, unless its log holds one, and
 * wait for it, reading only what the log gains after the ask. A session
 * whose process isn't known to run is asked nothing, since nothing
 * would answer and it may well not be ended.
 */
async function ownWordsFirst(
	at: Local,
	target: { session: string; owner: TickedOwner },
	by: string,
	signal?: AbortSignal,
): Promise<OwnWordsFirst> {
	const logOf =
		at.ownWords?.logOf ??
		((one: string) => indexSessionFiles(sessionsDir()).get(one));
	const log = logOf(target.session);
	if (!log) return "unread";
	if (logEndsOnOwnWords(log)) return "kept";
	if ((await tickedStanding(target.owner)) !== "running") return "unasked";
	let from = 0;
	try {
		from = statSync(log).size;
	} catch {
		// A log gone since it was found is read whole; it gains nothing.
	}
	let sent: ReturnType<Local["transport"]["send"]>;
	try {
		sent = at.transport.send({
			from: at.peer.signature,
			// Its own address, never one that may change hands while it is waited on.
			to: [homeOf(sessionAddress(target.session))],
			intent: "pivot",
			text: ownWordsAsk(by),
			...senderIdentity(),
		});
	} catch {
		// The ask is a courtesy: one that can't be sent never stops the end.
		return "unsent";
	}
	try {
		at.sent(sent);
	} catch {
		// The ask went; only this peer's own record of it failed, which
		// is no reason to end the session without waiting for its line.
	}
	const written = await waitForOwnWords({
		said: () => logSaysOwnWords(log, from),
		...(signal ? { signal } : {}),
		...(at.ownWords?.waitMs === undefined
			? {}
			: { waitMs: at.ownWords.waitMs }),
		...(at.ownWords?.lookMs === undefined
			? {}
			: { lookMs: at.ownWords.lookMs }),
	});
	if (written) return "written";
	// A line written through a link is never read here, though the sweep
	// that keeps it may follow one, so the session is still asked.
	return logIsNotPlain(log) ? "unplain" : "unwritten";
}

/** Tell a session asked for its line that it is not being ended after all. */
function carryOn(at: Local, session: string, by: string): void {
	try {
		at.sent(
			at.transport.send({
				from: at.peer.signature,
				// The session asked, by the address only it has.
				to: [homeOf(sessionAddress(session))],
				intent: "pivot",
				text: `Disregard the ask to end: ${by} did not end this session, so carry on with your work.`,
				...senderIdentity(),
			}),
		);
	} catch {
		// Unsent, the session ends its turn after its line and waits, as asked.
	}
}

/**
 * Whether a hosted conversation that reads gone is one its host is
 * bringing back as it starts again, as mesh_groups would say.
 */
function resuming(at: Local, owner: TickedOwner): Promise<boolean> {
	if (owner.host === undefined || owner.session === undefined)
		return Promise.resolve(false);
	return (at.heldAsk ?? heldOnce())(owner.session, owner.host, owner.startedAt);
}

/** Whether a parked session was woken for mesh_end, rather than ended. */
function wokenToEnd(at: Local, session: string): boolean {
	const wake = at.wakeParked ?? ((one, why) => askWake(one, why));
	try {
		return wake(session, `mesh-end-${at.peer.signature}`);
	} catch {
		// A holder that can't be asked leaves it to be ended as a process.
		return false;
	}
}

/**
 * Close a hosted conversation, here or through its host's control
 * socket, or signal a plain pi only while its recorded process identity
 * still matches.
 */
const endByOwner: EndProcess = async (owner, by) => {
	const standing = await tickedStanding(owner);
	if (standing === "gone") return "gone";
	if (standing === "unknown") return "unsure";
	if (owner.session !== undefined && !hostedHere(owner))
		return closeThroughHost(owner, by);
	try {
		await endSession(owner, `closed, asked by ${by}`);
		return "ended";
	} catch {
		// A failed local close is not known to have landed, and a hosted
		// owner must never be mistaken for a process safe to signal.
		return owner.session ? "unsure" : "gone";
	}
};
