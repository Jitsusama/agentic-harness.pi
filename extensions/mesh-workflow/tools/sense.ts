/**
 * mesh_sense: a cell saying what it wants word of from outside the
 * machine, dropping it, reading what the node's receptors sensed for
 * it, and waiting for word without looking again and again.
 *
 * What it wants is said in its presence (lib/mesh/sense.ts), which the
 * node reads; what was sensed is read from the node's tray
 * (lib/mesh/sensed.ts). A receptor's word starts no turn by itself
 * (HBZALA's ruling R6), so a cell that wants to be told asks to wait:
 * the wait runs as a background job, and the record that changed is
 * said as that job's own result.
 *
 * Waiting on word from outside is how a cell rests while its change is
 * in CI or review, so a wait never holds its session where it is: a
 * move carries it as the time it ends at and the last record read, and
 * the process that takes the session up waits on from there.
 */

import type { CarriedWork, Job, JobCarry } from "../../../lib/jobs/index.ts";
import type { Taking } from "../../../lib/jobs/take-up.ts";
import { type Sense, senseOf } from "../../../lib/mesh/sense.ts";
import {
	lastSeq,
	sensedText,
	type Tray,
	type TrayAnswer,
	WAIT_MOST_SECONDS,
} from "../../../lib/mesh/sensed.ts";
import { count } from "../../../lib/ui/count.ts";
import { type Answer, answer, type Local } from "./local.ts";

/** What mesh_sense is called with. */
export interface SenseParams {
	readonly action: "want" | "drop" | "read" | "wait";
	/** For want: the unit and its terms. For drop: the same, in place of an id. */
	readonly said?: string;
	/** For drop: the sense's id. */
	readonly id?: string;
	/** For wait: how long to wait for word. */
	readonly seconds?: number;
}

/** What one session's tool keeps between its calls. */
export interface SenseState {
	/** The wait under way, when one is. */
	waiting?: Job;
	/** The highest record number read, so a wait asks only for what is newer. */
	after?: number;
}

/** What a wait runs through: the tray, the session's state and the clock. */
export interface Waiting {
	readonly tray: Tray;
	readonly state: SenseState;
	readonly now?: () => Date;
}

/** What the tool acts through, beside the cell's own peer. */
export interface Sensing extends Waiting {
	/**
	 * Hold a wait as a background job, named by `label` and carried by
	 * `carry` when its session moves; nothing where no job host is loaded.
	 */
	readonly hold?: (label: string, carry: JobCarry) => Job | undefined;
}

/** The kind a carried wait is written down as. */
export const SENSE_WAIT_WORK = "mesh-sense-wait";

/** A wait as a move writes it down. */
interface CarriedWait extends CarriedWork {
	readonly kind: typeof SENSE_WAIT_WORK;
	/** When it ends, in milliseconds since the epoch. */
	readonly until: number;
	/** The highest record number read before it. */
	readonly after?: number;
}

/** How long a wait lasts when the cell names no time. */
const WAIT_SECONDS = 900;

/** What a cell does while no tray answers on its machine. */
const LOOK_YOURSELF =
	"Until one does, no word of it will come: read what it names yourself, as review_see checks with watch does for a change's checks.";

const refused = (text: string) => answer(`⊘ ${text}`);

const clock = (waiting: Waiting) => (waiting.now ?? (() => new Date()))();

/** Each sense held, for an answer that names them. */
function held(senses: readonly Sense[]): string {
	return senses.length > 0
		? `This cell holds: ${senses.map((one) => `${one.id} (${one.said})`).join("; ")}.`
		: "This cell wants word of nothing.";
}

/** Keep the highest record number among `records` as the last read. */
function readTo(state: SenseState, answer: TrayAnswer): void {
	if ("unanswered" in answer) return;
	const last = lastSeq(answer.records);
	if (last !== undefined) state.after = Math.max(state.after ?? 0, last);
}

async function want(
	at: Local,
	params: SenseParams,
	sensing: Sensing,
	signal: AbortSignal | undefined,
): Promise<Answer> {
	if (params.said === undefined || params.said.trim() === "") {
		return refused(
			"Say what is wanted as a unit and its terms, such as changes/HOST/OWNER/NAME/NUMBER on=checks,state.",
		);
	}
	const made = senseOf(params.said, clock(sensing), at.peer.senses);
	if (typeof made === "string") return refused(`Not wanted: ${made}.`);
	at.peer.sense(made);
	const tray = await sensing.tray.read(undefined, signal);
	const said = `Wanted as ${made.id}: ${made.said}.`;
	if ("noTray" in tray && tray.noTray) {
		return answer(
			`${said} It stands in this cell's presence, but nothing on this machine senses for it yet: ${tray.unanswered}. ${LOOK_YOURSELF}`,
			{ sense: made, tray: false },
		);
	}
	return answer(
		`${said} The node's receptor takes or refuses it within seconds, which action read shows. Action wait hands this session the word when it changes, so look at nothing meanwhile.`,
		{ sense: made },
	);
}

function drop(at: Local, params: SenseParams): Answer {
	const senses = at.peer.senses;
	const line = params.said?.trim().split(/\s+/u).join(" ");
	const named = senses.find(
		(one) => one.id === params.id || (line !== undefined && one.said === line),
	);
	if (named === undefined) {
		return refused(
			`No sense of this cell goes by ${params.id ?? params.said ?? "nothing named"}. ${held(senses)}`,
		);
	}
	at.peer.unsense(named.id);
	return answer(`Dropped ${named.id}: ${named.said}. ${held(at.peer.senses)}`, {
		dropped: named,
	});
}

async function read(
	at: Local,
	sensing: Sensing,
	signal: AbortSignal | undefined,
): Promise<Answer> {
	const senses = at.peer.senses;
	if (senses.length === 0) return answer(sensedText(senses, []));
	const tray = await sensing.tray.read(undefined, signal);
	if ("unanswered" in tray) {
		return answer(
			`${sensedText(senses, [])}\n\nThe tray wasn't read: ${tray.unanswered}.${tray.noTray ? ` ${LOOK_YOURSELF}` : ""}`,
			{ senses },
		);
	}
	readTo(sensing.state, tray);
	return answer(sensedText(senses, tray.records), {
		senses,
		records: tray.records,
	});
}

/** A wait under way, which a move can stop without saying anything. */
interface Armed {
	readonly ended: () => boolean;
	/** Stop it here, its job saying nothing: it has been handed on. */
	readonly stop: () => void;
}

/** What a move carries of a wait ending at `until`, or nothing once it ended. */
function carryOf(
	until: number,
	state: SenseState,
	under: () => Armed | undefined,
): JobCarry {
	return {
		what: () =>
			under()?.ended()
				? undefined
				: ({
						kind: SENSE_WAIT_WORK,
						until,
						...(state.after === undefined ? {} : { after: state.after }),
					} satisfies CarriedWait),
		handed: () => under()?.stop(),
	};
}

/** What a wait that ended says, by what the tray answered. */
function outcomeOf(
	tray: TrayAnswer,
	senses: readonly Sense[],
	seconds: number,
): { summary: string; failed?: true } {
	if ("unanswered" in tray) {
		return {
			summary: `The wait for word of this cell's senses ended unread: ${tray.unanswered}.${tray.noTray ? ` ${LOOK_YOURSELF}` : " They still stand; read them with mesh_sense read."}`,
			failed: true,
		};
	}
	const changed = senses.filter((one) =>
		tray.records.some((record) => record.want === one.id),
	);
	if (changed.length === 0) {
		return {
			summary: `No word in ${seconds} seconds of this cell's ${count(senses.length, "sense")}. They still stand: wait again with mesh_sense, or carry on.`,
		};
	}
	return {
		summary: `Word of ${count(changed.length, "sense")} this cell wanted:\n${sensedText(changed, tray.records)}`,
	};
}

/**
 * Wait under `job` until `until` for word of what `senses` names then,
 * saying what the wait came to as the job's result; nothing is said of
 * a wait its job stopped, or one a move handed on.
 */
function arm(
	senses: () => readonly Sense[],
	waiting: Waiting,
	job: Job,
	until: number,
): Armed {
	let ended = false;
	const handedOn = new AbortController();
	const seconds = Math.max(
		1,
		Math.ceil((until - clock(waiting).getTime()) / 1000),
	);
	const over = () => {
		ended = true;
		if (waiting.state.waiting === job) waiting.state.waiting = undefined;
	};
	waiting.tray
		.wait(
			seconds,
			waiting.state.after,
			AbortSignal.any([job.signal, handedOn.signal]),
		)
		.catch(
			(error: unknown): TrayAnswer => ({
				unanswered: error instanceof Error ? error.message : String(error),
			}),
		)
		.then((tray) => {
			const quiet = job.signal.aborted || handedOn.signal.aborted;
			over();
			if (quiet) return;
			readTo(waiting.state, tray);
			job.finish(outcomeOf(tray, senses(), seconds));
		});
	return {
		ended: () => ended,
		stop: () => {
			handedOn.abort();
			over();
		},
	};
}

function wait(at: Local, params: SenseParams, sensing: Sensing): Answer {
	const senses = at.peer.senses;
	if (senses.length === 0) {
		return answer(
			"This cell wants word of nothing from outside, so there is nothing to wait on. Say what it wants with action want.",
		);
	}
	const seconds = Math.floor(params.seconds ?? WAIT_SECONDS);
	if (!(seconds >= 1 && seconds <= WAIT_MOST_SECONDS)) {
		return refused(
			`A wait lasts 1 to ${WAIT_MOST_SECONDS} seconds; wait again when one ends with no word.`,
		);
	}
	const { state } = sensing;
	if (state.waiting !== undefined) {
		return answer(
			`A wait is already under way as ${state.waiting.id}; its word arrives as a message of its own.`,
			{ job: state.waiting.id },
		);
	}
	const until = clock(sensing).getTime() + seconds * 1000;
	let armed: Armed | undefined;
	const job = sensing.hold?.(
		`word of ${count(senses.length, "sense")}`,
		carryOf(until, state, () => armed),
	);
	if (job === undefined) {
		return answer(
			"Nothing can hold a wait here, since no job host is loaded; read the tray again later with action read.",
		);
	}
	state.waiting = job;
	armed = arm(() => at.peer.senses, sensing, job, until);
	return answer(
		`Waiting up to ${seconds} seconds for word of ${count(senses.length, "sense")}, as ${job.id}. It arrives as a message of its own the moment one changes, or when the time passes; carry on, and look at nothing meanwhile.`,
		{ job: job.id },
	);
}

/**
 * Wait on, here, for the word a move carried a wait for, under the job
 * id it had and to the time it was to end; nothing when the work is not
 * a wait this version can read.
 */
export function takeUpWait(
	work: CarriedWork,
	senses: () => readonly Sense[],
	waiting: Waiting,
): Taking | undefined {
	if (work.kind !== SENSE_WAIT_WORK || typeof work.until !== "number") {
		return undefined;
	}
	const { until } = work;
	if (typeof work.after === "number") {
		waiting.state.after = Math.max(waiting.state.after ?? 0, work.after);
	}
	let armed: Armed | undefined;
	return {
		carry: carryOf(until, waiting.state, () => armed),
		start: (job) => {
			waiting.state.waiting = job;
			armed = arm(senses, waiting, job, until);
		},
	};
}

/** What mesh_sense does with `params`, for the cell at `at`. */
export async function sense(
	at: Local,
	params: SenseParams,
	sensing: Sensing,
	signal?: AbortSignal,
): Promise<Answer> {
	switch (params.action) {
		case "want":
			return want(at, params, sensing, signal);
		case "drop":
			return drop(at, params);
		case "read":
			return read(at, sensing, signal);
		case "wait":
			return wait(at, params, sensing);
	}
}
