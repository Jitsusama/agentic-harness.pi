/**
 * mesh_sprout: new work fed in from inside pi, started by the node as a
 * cell of its own and tied to this one, as the launcher's Start New
 * Work and `mycelium sprout` start it.
 *
 * From a seat a worker's account runs it begins a lane instead, below
 * the seat's own hold or on a machine beside its own, the latter asked
 * under a name so that asking again joins it.
 */

import { randomBytes } from "node:crypto";
import type { NodeStarted } from "../../../lib/mesh/node.ts";
import {
	type Lane,
	type RunProgram,
	runProgram,
	type SproutAnswer,
	type Sprouting,
	shapedAsName,
	sprout,
} from "../../../lib/mesh/sprout.ts";
import { type Answer, answer } from "./local.ts";

/** What mesh_sprout is called with. */
export interface SproutParams {
	readonly words: string;
	readonly folder?: string;
	readonly machine?: string;
	/** The name an earlier answer said to ask again under. */
	readonly name?: string;
}

/** Where the session asking sits, as far as a sprout must know. */
export interface Seat {
	/** It reaches its node through the worker socket, as a room's seat does. */
	readonly worker: boolean;
	/** A name for one start, when the call brings none. */
	readonly name?: () => string;
}

/** A person's own machine, whose sessions ask the node itself. */
const AT_THE_NODE: Seat = { worker: false };

/** How many random bytes tell one start's name from another's. */
const NAME_BYTES = 4;

/** A name no other start has, shaped as mycelium shapes its own. */
function freshName(): string {
	return `sprout-${Date.now()}-${randomBytes(NAME_BYTES).toString("hex")}`;
}

/**
 * Sprouts what `params` asks from `cwd`, tied to the cell at `address`
 * when this session is on the mesh, answering where it started and how
 * to reach it, or why nothing started. From a worker's `seat` a start
 * on a machine beside it is asked under a name, the call's or a fresh
 * one, which the answer gives back wherever asking again may be wanted.
 * A call that brings a name where none is taken, or one out of shape,
 * starts nothing.
 */
export async function sproutFrom(
	params: SproutParams,
	cwd: string,
	address: string | undefined,
	run: RunProgram = runProgram,
	signal?: AbortSignal,
	seat: Seat = AT_THE_NODE,
): Promise<Answer> {
	// Mycelium takes a name only for a worker's start beside its own
	// machine (lib/mesh/sprout.ts), and drops one given anywhere else
	// without a word, so no other start is given one.
	const takesName = seat.worker && Boolean(params.machine?.trim());
	const given = params.name?.trim();
	const refused = nameRefused(given, takesName);
	if (refused) return answer(`⊘ Nothing was sprouted: ${refused}`, {});
	const name = takesName ? given || (seat.name ?? freshName)() : undefined;
	const sprouting: Sprouting = {
		words: params.words,
		...(params.folder !== undefined ? { folder: params.folder } : {}),
		...(params.machine !== undefined ? { on: params.machine } : {}),
		...(address ? { from: address } : {}),
		...(name ? { once: name } : {}),
		// A name the call brought is an earlier answer's: an ask again.
		...(name && given ? { again: true } : {}),
		...(seat.worker ? { worker: true } : {}),
	};
	const answered = await sprout(sprouting, cwd, run, signal);
	if (!answered.ok) return unstarted(answered, Boolean(name && given));
	if ("sprouted" in answered) return began(answered.sprouted, name);
	// A worker's ask names no cell to tie to, and its seat has no launcher.
	return started(answered.started, seat.worker ? undefined : address, seat);
}

/**
 * Why a call that brings the name `given` starts nothing, if it does:
 * begun unnamed, a start would read as safe to ask again under a name
 * mycelium never had, and a name is a model's words, said on to
 * mycelium and back into the conversation.
 */
function nameRefused(
	given: string | undefined,
	takesName: boolean,
): string | undefined {
	if (!given) return undefined;
	if (!takesName) {
		return "this start takes no name, which only one on a machine beside a worker's session's own does, so leave name out";
	}
	return shapedAsName(given)
		? undefined
		: "a name is the one an earlier answer gave, a letter or digit and then letters, digits, dots, dashes or underscores, 64 in all at most, so give it as it was written";
}

/**
 * What a sprout that didn't begin, or may have, says: why, and the name
 * it was asked under wherever mycelium ran under one, since only an ask
 * under that name is sure to begin no second lane. One that was itself
 * an ask `again` and may still have started is told no way to ask a
 * third time, which would be answered the same.
 */
function unstarted(
	answered: Extract<SproutAnswer, { ok: false }>,
	again: boolean,
): Answer {
	const under = "under" in answered ? answered.under : undefined;
	const named = under ? { name: under } : {};
	const how = `call mesh_sprout with the same words, folder and machine, and name: "${under}"`;
	if (answered.mayLand) {
		const next = under && !again ? ` To ask again, ${how}.` : "";
		return answer(`The sprout may have started; ${answered.reason}.${next}`, {
			mayLand: true,
			...named,
		});
	}
	const retry = under
		? `. If you ask again, ${how}, so a lane this ask did begin is joined and none begun twice.`
		: "";
	return answer(`⊘ Nothing was sprouted: ${answered.reason}${retry}`, named);
}

/**
 * What the `lane` a sprout was answered with says. Asked under `name`,
 * on a machine beside a worker's session's own, the answer waited for
 * the lane's session, so it began. Asked under none it came before the
 * lane's program stood, and one that exited in the second it was asked
 * was answered the same: such a start is said to be asked, no more.
 */
function began(lane: Lane, name: string | undefined): Answer {
	const reached =
		"It runs in no window, and nothing here opens it: it is reached over the mesh once it joins, like any peer.";
	const at = `on ${lane.machine}, held there as ${lane.held}`;
	if (!name) {
		return answer(
			`Asked ${at}: its node took the ask to begin a lane of its own from this session's cell, and answered before the lane's program stood, so this says it was asked, not that it runs. The node tells this session in a finding if it ends at once. ${reached}`,
			{ sprouted: lane },
		);
	}
	return answer(
		`Sprouted ${at}: a lane of its own starts on the work, begun from this session's cell as its node has it. ${reached}`,
		{ sprouted: lane, name },
	);
}

/**
 * What a session the node `cell` started says: where, the cell at
 * `address` it asks to tie to when one was named, and how to reach it,
 * through the launcher only from a seat that has one.
 */
function started(
	cell: NodeStarted,
	address: string | undefined,
	seat: Seat,
): Answer {
	const { machine, folder, attach } = cell;
	const tied = address
		? ` A quest it makes, it asks to tie to this cell, ${address}, on the map as it starts; one it joins, this start doesn't tie. Until the map shows the tie, it isn't there.`
		: "";
	const reach = seat.worker
		? "join it"
		: "Go To on it in the launcher's Agents opens it, or join it";
	return answer(
		`Sprouted on ${machine} in ${folder}: a session of its own makes its quest, or joins a live one already holding the work, and starts on it.${tied} It runs in no window; ${reach} from a terminal with: ${attach.join(" ")}`,
		{ started: cell },
	);
}
