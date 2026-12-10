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
 * Only a tree the rounds alone asked for is given back, and only once
 * nothing else of the session wants it. The broker counts what this
 * process's asks made of each tree (`asks`), and the rounds count
 * their own, so a tree stays wherever the two differ:
 *
 * - One that stood before the round asked stays. Where an earlier
 *   process of the session's left its record, no ask here cut it;
 *   where this process asked by another road, it answered an ask the
 *   rounds didn't make.
 * - One a second round of the session reads stays until the last of
 *   them ends.
 * - One asked for again while a round read it, or the session was sent
 *   to by path, by anything but a round, stays: it answered more asks
 *   than the rounds made.
 * - One left while any ask of the session is under way stays, since
 *   that ask may be handed it as the round lets go.
 *
 * Counted rather than dated: the broker's own list carries no date,
 * and two asks may share a millisecond. Keeping a tree too long is
 * what happened before; letting one go under a reader breaks it.
 *
 * Giving back is the broker's release, so a snapshot another session
 * shares stays on disk for it, and it runs outside the call's own
 * signal, so a round that was stopped gives its tree back all the
 * same. The answer waits on it. The round after cuts its tree again,
 * a judge over a council included: the cost is one cut, against a tree
 * held for the rest of the session.
 *
 * What is noted lives in the conversation's own slot, by broker, so
 * two rounds loaded by two copies of this module count the same
 * readers. Which call an ask belongs to travels with the call, since
 * the tree is asked for many frames below the one place every call
 * ends.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import type { AgentToolResult } from "@earendil-works/pi-coding-agent";
import { withCallSignal } from "../../lib/core/exec/index.ts";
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
	/** How many asks of the rounds' it answered, to hold against the broker's count. */
	asks: number;
}

/** A broker's trees as the session's rounds read them, by path. */
type Readings = Map<string, Reading>;

/** One tree a call's round read, and the broker that holds it. */
interface Read {
	readonly path: string;
	readonly broker: TreeBroker;
}

/** One call: the trees its rounds read, and the conversation's readings. */
interface Call {
	readonly reads: Read[];
	readonly readings: WeakMap<TreeBroker, Readings>;
}

const READINGS = "agentic-harness.review.round-reads.v2";

/** The call an ask is made inside, where one gives its trees back. */
const calls = new AsyncLocalStorage<Call>();

/** What `call`'s conversation notes of `broker`'s trees. */
function readingsOf(call: Call, broker: TreeBroker): Readings {
	const noted = call.readings.get(broker);
	if (noted !== undefined) return noted;
	const fresh: Readings = new Map();
	call.readings.set(broker, fresh);
	return fresh;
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
	const held = await broker.ensure(request);
	const readings = readingsOf(call, broker);
	const reading = readings.get(held.path);
	readings.set(held.path, {
		readers: (reading?.readers ?? 0) + 1,
		asks: (reading?.asks ?? 0) + 1,
	});
	call.reads.push({ path: held.path, broker });
	return held;
}

/** Why `path` couldn't be given back, and how to by hand. */
function unreturned(path: string, why: string): string {
	return `The snapshot this round read, ${path}, couldn't be given back (${why}), so this session still holds it; the work tool's release with tree set to that path gives it back.`;
}

/**
 * Give back `read`'s tree if this was its last round, an ask cut it
 * and the rounds made every ask it answered since; answers a line to
 * say where it couldn't be.
 */
async function giveBack(call: Call, read: Read): Promise<string | undefined> {
	const readings = readingsOf(call, read.broker);
	const reading = readings.get(read.path);
	if (reading === undefined) return undefined;
	reading.readers -= 1;
	if (reading.readers > 0) return undefined;
	readings.delete(read.path);
	try {
		const held = read.broker.held().find((tree) => tree.path === read.path);
		if (held === undefined) return undefined;
		// Judged and let go with nothing awaited between, so no ask of
		// the session's slips in after the count is read.
		const said = read.broker.asks(read.path);
		const theirs = said.cut && said.answered === reading.asks;
		if (!theirs || said.underWay > 0) return undefined;
		const outcome = await withCallSignal(undefined, () =>
			read.broker.release(held),
		);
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
		readings: sessionSlot(READINGS, undefined, () => new WeakMap()),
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
	// Said in the answer's last text, after a blank line: a card shows
	// one part, and a job's summary joins parts with nothing between.
	const content = [...answer.content];
	const last = content.length - 1;
	const ending = content[last];
	const lines = said.join("\n\n");
	if (ending?.type === "text") {
		content[last] = { ...ending, text: `${ending.text}\n\n${lines}` };
	} else content.push({ type: "text" as const, text: lines });
	return { ...answer, content };
}
