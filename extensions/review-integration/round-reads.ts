/**
 * The trees a round's own asks took, given back as its call ends.
 *
 * A round reads a snapshot pinned to the commit under review, and the
 * session that asked holds it, as it holds any tree it asked for.
 * Nothing gave one back before the session ended, so a session that
 * ran rounds all day held a tree for every head it had asked about,
 * and a sweep keeps what a live session holds.
 *
 * The call that runs a round now notes each tree its asks took, and
 * gives each back as it ends, however it ends. The call is the round:
 * one handed to a job after a minute runs on inside the same call, and
 * ends when its reviewers have. A started round is the exception,
 * since its call answers at once and its reviewers read on, so its
 * tree stays held as before.
 *
 * Only a tree the round itself took is given back, and only once
 * nothing else of the session wants it:
 *
 * - One the session held before the round asked stays, since the
 *   session asked for it by another road and still stands in it.
 * - One a second round of the session reads stays until the last of
 *   them ends.
 * - One asked for again while the round read, by anything but a round,
 *   stays: its last use is no longer the round's.
 * - Where what the session holds can't be read, the tree counts as
 *   held before, and stays.
 *
 * Giving back is the broker's release, so a snapshot another session
 * shares stays on disk for it. The round after cuts its tree again,
 * a judge over a council included: the cost is one cut, against a tree
 * held for the rest of the session.
 *
 * What is noted lives in the conversation's own slot, so two rounds
 * loaded by two copies of this module count the same readers. Which
 * call an ask belongs to travels with the call, since the tree is
 * asked for many frames below the one place every call ends.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import type { AgentToolResult } from "@earendil-works/pi-coding-agent";
import { sessionSlot } from "../../lib/core/session/index.ts";
import type {
	HeldTree,
	TreeBroker,
	TreeRequest,
} from "../../lib/core/work/index.ts";

/** How the session's rounds stand in one tree, by its path. */
interface Reading {
	/** The rounds of this session reading it now. */
	readers: number;
	/** Whether a round's ask took it, the session not holding it before. */
	readonly took: boolean;
	/** When a round last asked for it, as the broker dated that ask. */
	usedAt: number | undefined;
}

/** One tree a call's round read, and the broker that holds it. */
interface Read {
	readonly path: string;
	readonly broker: TreeBroker;
}

/** One call: the trees its rounds read, and the conversation's readings. */
interface Call {
	readonly reads: Read[];
	readonly readings: Map<string, Reading>;
}

const READINGS = "agentic-harness.review.round-reads.v1";

/** The call an ask is made inside, where one gives its trees back. */
const calls = new AsyncLocalStorage<Call>();

/** What this session holds, by path, or nothing where it can't be read. */
async function heldBefore(
	broker: TreeBroker,
): Promise<ReadonlySet<string> | undefined> {
	try {
		return await broker.heldHere(broker.held());
	} catch {
		// Unread: the tree is taken as the session's own, and stays.
		return undefined;
	}
}

/**
 * A tree for a round to read, asked of `broker`, and noted for the
 * call it is asked inside, where there is one, to give back at its end.
 */
export async function ensuredForRound(
	broker: TreeBroker,
	request: TreeRequest,
): Promise<HeldTree> {
	const call = calls.getStore();
	if (call === undefined) return broker.ensure(request);
	const before = await heldBefore(broker);
	const held = await broker.ensure(request);
	const reading = call.readings.get(held.path);
	call.readings.set(held.path, {
		readers: (reading?.readers ?? 0) + 1,
		took: reading?.took ?? (before !== undefined && !before.has(held.path)),
		usedAt: held.usedAt,
	});
	call.reads.push({ path: held.path, broker });
	return held;
}

/** Why `path` couldn't be given back, and how to by hand. */
function unreturned(path: string, why: string): string {
	return `The snapshot this round read, ${path}, couldn't be given back (${why}), so this session still holds it; the work tool's release with tree set to that path gives it back.`;
}

/**
 * Give back `read`'s tree if this was its last round and a round took
 * it; answers a line to say where it couldn't be.
 */
async function giveBack(call: Call, read: Read): Promise<string | undefined> {
	const reading = call.readings.get(read.path);
	if (reading === undefined) return undefined;
	reading.readers -= 1;
	if (reading.readers > 0) return undefined;
	call.readings.delete(read.path);
	if (!reading.took) return undefined;
	try {
		const held = read.broker.held().find((tree) => tree.path === read.path);
		// Gone already, or asked for again by another road since.
		if (held === undefined || held.usedAt !== reading.usedAt) return undefined;
		const outcome = await read.broker.release(held);
		return outcome.kind === "no-provider"
			? unreturned(
					read.path,
					`no provider named ${outcome.wanted} is loaded to remove it`,
				)
			: undefined;
	} catch (error) {
		return unreturned(
			read.path,
			error instanceof Error ? error.message : String(error),
		);
	}
}

/** Give back every tree `call` read, answering what couldn't be. */
async function giveBackAll(call: Call): Promise<string[]> {
	const said: string[] = [];
	for (const read of call.reads) {
		const line = await giveBack(call, read);
		if (line !== undefined) said.push(line);
	}
	return said;
}

/**
 * What `run` answers, with each tree its rounds took given back as it
 * ends, thrown or not, and a line for each that couldn't be. `keeps`
 * says its round reads on after the call, so nothing is given back.
 */
export async function answerGivingBack(
	keeps: boolean,
	run: () => Promise<AgentToolResult<unknown>>,
): Promise<AgentToolResult<unknown>> {
	if (keeps) return run();
	const call: Call = {
		reads: [],
		readings: sessionSlot(READINGS, undefined, () => new Map()),
	};
	let answer: AgentToolResult<unknown>;
	try {
		answer = await calls.run(call, run);
	} catch (error) {
		await giveBackAll(call);
		throw error;
	}
	const said = await giveBackAll(call);
	if (said.length === 0) return answer;
	return {
		...answer,
		content: [
			...answer.content,
			...said.map((text) => ({ type: "text" as const, text })),
		],
	};
}
