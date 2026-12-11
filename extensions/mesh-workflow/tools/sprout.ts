/**
 * mesh_sprout: new work fed in from inside pi, started by the node as a
 * cell of its own and tied to this one, as the launcher's Start New
 * Work and `mycelium sprout` start it.
 *
 * From a seat a worker's account runs it begins a lane instead, below
 * the seat's own hold or on a machine beside its own, the latter asked
 * under a name so that asking again joins it.
 */

import type { SessionRef } from "../../../lib/core/session/index.ts";
import type { NodeStarted } from "../../../lib/mesh/node.ts";
import {
	freshName,
	type Lane,
	type RunProgram,
	runProgram,
	type SproutAnswer,
	type Sprouting,
	shapedAsName,
	sprout,
} from "../../../lib/mesh/sprout.ts";
import {
	type TypedClaim,
	typedClaimFor,
} from "../../../lib/mesh/typed-claim.ts";
import { workerSocket } from "../../../lib/mesh/worker-socket.ts";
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
	/**
	 * What the session says of the line its person typed, where the run
	 * this call is made in follows one (lib/mesh/typed-claim.ts).
	 */
	readonly typed?: TypedClaim;
}

/**
 * Where `session` sits as it calls: whether it reaches its node
 * through the worker socket, and what it says of its person's typed
 * line, read as the call is made (lib/mesh/typed-claim.ts).
 */
export function seatOf(session: SessionRef): Seat {
	const typed = typedClaimFor(session);
	return {
		worker: workerSocket() !== undefined,
		...(typed === undefined ? {} : { typed }),
	};
}

/** A person's own machine, whose sessions ask the node itself. */
const AT_THE_NODE: Seat = { worker: false };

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
		...(seat.worker ? { worker: true } : {}),
		...(seat.typed !== undefined ? { typed: seat.typed } : {}),
	};
	// A node weighs how new a machine's kit is only for work that needs a
	// cloud machine, so a start it places says the need. A worker's start
	// is pinned to its own machine or the one beside it, and placed by
	// nothing.
	const placed = !seat.worker && !params.machine?.trim();
	const first = await sprout(
		placed ? { ...sprouting, needs: [CLOUD] } : sprouting,
		cwd,
		run,
		signal,
	);
	// Where no cloud machine takes it, it is asked again as plain work:
	// nothing the caller asked for is refused for a need it never named.
	const fell = placed ? fallenBack(first) : undefined;
	const answered =
		fell === undefined ? first : await sprout(sprouting, cwd, run, signal);
	if (!answered.ok) {
		return unstarted(
			fell === undefined
				? answered
				: { ...answered, reason: `${answered.reason}. ${fell.first}` },
		);
	}
	// Said where the claim never left, or nobody knows why its seat waits.
	const whole = (said: Answer): Answer =>
		answered.unclaimed ? saying(said, UNCLAIMED) : said;
	if ("sprouted" in answered) return whole(began(answered.sprouted, name));
	// A worker's ask names no cell to tie to, and its seat has no launcher.
	const said = started(
		answered.started,
		seat.worker ? undefined : address,
		seat,
	);
	return whole(
		fell === undefined
			? said
			: saying(said, fell.landed(answered.started.machine)),
	);
}

/** What a start says whose claim of a typed line this machine's mycelium took none of. */
const UNCLAIMED =
	"This machine's mycelium is from before a start could say which review its person typed for, so that went unsaid: a review seat this starts waits for a line typed in its own window.";

/** The need a start the node places says, in the node's word. */
const CLOUD = "cloud";

/** How clap says a program takes no `--need`, as an older mycelium's sprout does. */
const TAKES_NO_NEED = /unexpected argument '--need/u;

/** What an ask for a cloud machine that fell back to plain work says. */
interface Fell {
	/** Of the first ask, where the second starts nothing either. */
	readonly first: string;
	/** Of where it starts, once the second lands on `machine`. */
	readonly landed: (machine: string) => string;
}

/**
 * What to say of `first`, the answer to an ask for a cloud machine,
 * where it is asked again as plain work, or nothing where it stands as
 * the answer. It is asked again only where the node itself refused, so
 * nothing began and a node ruled, or where this machine's mycelium
 * takes no need on a sprout, which it says before it asks anything. An
 * ask that may have started is never asked twice, and neither is one
 * that failed in mycelium's own words or answered what this harness
 * can't read: no node said no cloud machine took it, so saying so
 * would be a guess.
 */
function fallenBack(first: SproutAnswer): Fell | undefined {
	if (first.ok || first.mayLand) return undefined;
	if (first.nothingStarted && !first.unreached) {
		const why = first.reason;
		return {
			first: `Asked first for a cloud machine, the node said: ${why}`,
			// A spawn's answer says the same words, which a count reads.
			landed: (machine) =>
				`No cloud machine took it (${why}), so it starts as plain work on ${machine}.`,
		};
	}
	if (!TAKES_NO_NEED.test(first.reason)) return undefined;
	return {
		first:
			"Asked first for a cloud machine, which this machine's mycelium takes no need for",
		landed: (machine) =>
			`This machine's mycelium takes no need on a sprout, so it was asked as plain work and starts on ${machine}.`,
	};
}

/** A start's answer with `more` said after it. */
function saying(said: Answer, more: string): Answer {
	return {
		...said,
		content: said.content.map((part) => ({
			...part,
			text: `${part.text} ${more}`,
		})),
	};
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
		: "a name is the one an earlier answer gave, of letters, digits, dots and dashes alone, so give it as it was written";
}

/**
 * What a sprout that didn't begin, or may have, says: why, and the name
 * it was asked under wherever mycelium ran under one, since only an ask
 * under that name is sure to begin no second lane.
 */
function unstarted(answered: Extract<SproutAnswer, { ok: false }>): Answer {
	const under = "under" in answered ? answered.under : undefined;
	const named = under ? { name: under } : {};
	const how = `call mesh_sprout with the same words, folder and machine, and name: "${under}"`;
	if (answered.mayLand) {
		const again = under ? ` To ask again, ${how}.` : "";
		return answer(`The sprout may have started; ${answered.reason}.${again}`, {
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
