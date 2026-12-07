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
import {
	type RunProgram,
	runProgram,
	type Sprouting,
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
	// machine (lib/mesh/sprout.ts), so no other start is given one.
	const name =
		seat.worker && params.machine?.trim()
			? params.name?.trim() || (seat.name ?? freshName)()
			: undefined;
	const sprouting: Sprouting = {
		words: params.words,
		...(params.folder !== undefined ? { folder: params.folder } : {}),
		...(params.machine !== undefined ? { on: params.machine } : {}),
		...(address ? { from: address } : {}),
		...(name ? { once: name } : {}),
		...(seat.worker ? { worker: true } : {}),
	};
	const named = name ? { name } : {};
	const answered = await sprout(sprouting, cwd, run, signal);
	if (!answered.ok) {
		const again = name
			? ` To ask again, call mesh_sprout with the same words, folder and machine, and name: "${name}".`
			: "";
		return answered.mayLand
			? answer(`The sprout may have started; ${answered.reason}.${again}`, {
					mayLand: true,
					...named,
				})
			: answer(`⊘ Nothing was sprouted: ${answered.reason}`, {});
	}
	if ("sprouted" in answered) {
		const { machine, held } = answered.sprouted;
		return answer(
			`Sprouted on ${machine}, held there as ${held}: a lane of its own starts on the work, begun from this session's cell as its node has it. It runs in no window, and nothing here opens it: it is reached over the mesh once it joins, like any peer.`,
			{ sprouted: answered.sprouted, ...named },
		);
	}
	const { machine, folder, attach } = answered.started;
	const tied = address
		? ` A quest it makes, it asks to tie to this cell, ${address}, on the map as it starts; one it joins, this start doesn't tie. Until the map shows the tie, it isn't there.`
		: "";
	return answer(
		`Sprouted on ${machine} in ${folder}: a session of its own makes its quest, or joins a live one already holding the work, and starts on it.${tied} It runs in no window; Go To on it in the launcher's Agents opens it, or join it from a terminal with: ${attach.join(" ")}`,
		{ started: answered.started },
	);
}
