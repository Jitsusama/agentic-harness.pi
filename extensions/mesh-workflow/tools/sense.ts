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
 * A wait always asks from a record number: the highest it has read, or
 * nothing read yet, which is every record standing. Asked from now on
 * instead, a change written between a want and its wait, or between
 * two waits, was never said. The number is the node's one count, which
 * begins again only where the node lost what it held, so a tray whose
 * highest is below the one kept is read from its beginning. A record
 * that says nothing yet (a want taken, nothing told) ends no wait: the
 * wait goes on under the same job until there is word or its time
 * passes.
 *
 * A move carries a wait as the time it ends at and the last record
 * read, and the process that takes the session up waits on from there.
 * A park and a host's restart carry only a bash call today, so a wait
 * keeps its session awake and is ended by a restart, as a watch of a
 * change's checks is; the node wakes no parked cell yet (J181AW,
 * 5 December).
 */

import type { CarriedWork, Job, JobCarry } from "../../../lib/jobs/index.ts";
import type { Taking } from "../../../lib/jobs/take-up.ts";
import { type Sense, senseOf } from "../../../lib/mesh/sense.ts";
import {
	READ_CHARS,
	type Sensed,
	sensedText,
	type Tray,
	type TrayAnswer,
	WAIT_CHARS,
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
	/** The session these were kept for; another's are not this one's. */
	session?: string;
	/** The wait under way, when one is. */
	waiting?: Job;
	/** End the wait under way, nothing said of it. */
	end?: () => void;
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
	 * The cell's senses as they stand whenever asked, through a reload
	 * that replaces its peer; the calling peer's where none is given.
	 */
	readonly senses?: () => readonly Sense[];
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

/**
 * The most times one wait asks the tray again after records that said
 * nothing, so a tray that keeps answering can't keep a job for good.
 */
const ASKS_MOST = 64;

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

/** Keep the highest record number an answer carried as the last read. */
function readTo(state: SenseState, tray: TrayAnswer): void {
	if ("unanswered" in tray || tray.last === undefined) return;
	state.after = Math.max(state.after ?? 0, tray.last);
}

/**
 * Read from the tray's beginning where its count began again: its
 * highest number is below the one kept, or it holds nothing at all, in
 * which case nothing read from the beginning would be said twice.
 */
function fromWhereItStands(state: SenseState, tray: TrayAnswer): void {
	if ("unanswered" in tray) return;
	if (tray.last === undefined || tray.last < (state.after ?? 0)) {
		state.after = 0;
	}
}

/** Whether a wait of this session's is still under way. */
function underWay(state: SenseState): Job | undefined {
	return state.waiting !== undefined && !state.waiting.signal.aborted
		? state.waiting
		: undefined;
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
	if ("unanswered" in tray) {
		// Whether anything senses for it is what the cell most needs said:
		// told that word will come, it stops looking.
		return answer(
			tray.noTray
				? `${said} It stands in this cell's presence, but nothing on this machine senses for it yet: ${tray.unanswered}. ${LOOK_YOURSELF}`
				: `${said} It stands in this cell's presence, but the tray wasn't read: ${tray.unanswered}. So whether anything senses for it isn't known: read it with action read before leaving off looking yourself.`,
			{ sense: made, tray: false },
		);
	}
	return answer(
		`${said} The node's receptor takes or refuses it within seconds, which action read shows. Action wait hands this session the word when it changes, so look at nothing meanwhile.`,
		{ sense: made },
	);
}

function drop(at: Local, params: SenseParams, sensing: Sensing): Answer {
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
	// The node says no last word of a want its cell lowered, so a wait
	// left on nothing would only run out its time.
	const ended = at.peer.senses.length === 0 && underWay(sensing.state);
	if (ended) sensing.state.end?.();
	return answer(
		`Dropped ${named.id}: ${named.said}. ${held(at.peer.senses)}${ended ? ` The wait under way as ${ended.id} ended with it.` : ""}`,
		{ dropped: named },
	);
}

async function read(
	at: Local,
	sensing: Sensing,
	signal: AbortSignal | undefined,
): Promise<Answer> {
	const senses = at.peer.senses;
	if (senses.length === 0) return answer(sensedText(senses, [], READ_CHARS));
	const tray = await sensing.tray.read(undefined, signal);
	if ("unanswered" in tray) {
		return answer(
			`${sensedText(senses, [], READ_CHARS)}\n\nThe tray wasn't read: ${tray.unanswered}.${tray.noTray ? ` ${LOOK_YOURSELF}` : ""}`,
			{ senses },
		);
	}
	fromWhereItStands(sensing.state, tray);
	readTo(sensing.state, tray);
	return answer(sensedText(senses, tray.records, READ_CHARS), {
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

/** What a wait says as its job's result. */
type Outcome = { summary: string; failed?: true };

/** What a wait says when the tray gave no answer to read. */
function unread(tray: {
	readonly unanswered: string;
	readonly noTray?: true;
}): Outcome {
	return {
		summary: `The wait for word of this cell's senses ended unread: ${tray.unanswered}.${tray.noTray ? ` ${LOOK_YOURSELF}` : " They still stand; read them with mesh_sense read."}`,
		failed: true,
	};
}

/**
 * The senses a tray's records have word of: one whose record tells of
 * a unit, or was refused or ended. A want only taken says nothing yet.
 */
function wordOf(
	senses: readonly Sense[],
	records: readonly Sensed[],
): readonly Sense[] {
	return senses.filter((one) =>
		records.some(
			(record) =>
				record.want === one.id &&
				(record.state !== "taken" || record.told.length > 0),
		),
	);
}

/** What a wait says when its time passed with nothing to say. */
function noWord(senses: readonly Sense[], seconds: number): Outcome {
	return {
		summary:
			senses.length > 0
				? `No word in ${seconds} seconds of this cell's ${count(senses.length, "sense")}. They still stand: wait again with mesh_sense, or carry on.`
				: `No word in ${seconds} seconds, and this cell now wants word of nothing.`,
	};
}

/**
 * Wait until `until` for word of what `senses` names, asking the tray
 * again past each record that said nothing; nothing once `signal` fired.
 */
async function wordBy(
	senses: () => readonly Sense[],
	waiting: Waiting,
	until: number,
	signal: AbortSignal,
): Promise<Outcome | undefined> {
	const { tray, state } = waiting;
	const left = () => Math.ceil((until - clock(waiting).getTime()) / 1000);
	const seconds = Math.max(1, left());
	const standing = await tray.read(undefined, signal);
	if (signal.aborted) return undefined;
	if ("unanswered" in standing) return unread(standing);
	fromWhereItStands(state, standing);
	for (let asked = 0; asked < ASKS_MOST; asked++) {
		const from = state.after ?? 0;
		const changed = await tray.wait(
			Math.min(Math.max(1, left()), WAIT_MOST_SECONDS),
			from,
			signal,
		);
		if (signal.aborted) return undefined;
		if ("unanswered" in changed) return unread(changed);
		readTo(state, changed);
		const word = wordOf(senses(), changed.records);
		if (word.length > 0) {
			return {
				summary: `Word of ${count(word.length, "sense")} this cell wanted:\n${sensedText(word, changed.records, WAIT_CHARS)}`,
			};
		}
		// Nothing printed is the time passing, as the tray's command says.
		if (changed.last === undefined) return noWord(senses(), seconds);
		if ((state.after ?? 0) <= from) {
			return {
				summary: `The wait ended on records the tray had already been asked past (${from}), so it can't be waited on as it stands. This cell's senses still stand; read them with mesh_sense read.`,
				failed: true,
			};
		}
		if (left() < 1) return noWord(senses(), seconds);
	}
	return {
		summary: `The tray answered ${ASKS_MOST} times with records that say nothing of this cell's senses, so the wait ended. They still stand; read them with mesh_sense read.`,
		failed: true,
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
	const signal = AbortSignal.any([job.signal, handedOn.signal]);
	const over = () => {
		ended = true;
		if (waiting.state.waiting === job) {
			waiting.state.waiting = undefined;
			waiting.state.end = undefined;
		}
	};
	const armed: Armed = {
		ended: () => ended,
		stop: () => {
			handedOn.abort();
			over();
		},
	};
	waiting.state.waiting = job;
	waiting.state.end = () => {
		armed.stop();
		// Finished and taken back, so the job goes and nothing is said; a
		// result already on its way says only this.
		job.finish({ summary: "The wait ended: its cell lowered what it wanted." });
		job.withdraw();
	};
	wordBy(senses, waiting, until, signal)
		.catch(
			(error: unknown): Outcome => ({
				summary: `The wait for word of this cell's senses ended unread: ${error instanceof Error ? error.message : String(error)}.`,
				failed: true,
			}),
		)
		.then((outcome) => {
			const quiet = signal.aborted;
			over();
			if (!quiet && outcome) job.finish(outcome);
		});
	return armed;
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
	const already = underWay(state);
	if (already !== undefined) {
		return answer(
			`A wait is already under way as ${already.id}; its word arrives as a message of its own.`,
			{ job: already.id },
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
	armed = arm(sensing.senses ?? (() => at.peer.senses), sensing, job, until);
	return answer(
		`Waiting up to ${seconds} seconds for word of ${count(senses.length, "sense")}, as ${job.id}. It arrives as a message of its own the moment one changes, or when the time passes; carry on, and look at nothing meanwhile.`,
		{ job: job.id },
	);
}

/**
 * Wait on, here, for the word a move carried a wait for, under the job
 * id it had and to the time it was to end, or the longest a wait may
 * last from now where the time written is later; nothing when the work
 * is not a wait this version can read.
 */
export function takeUpWait(
	work: CarriedWork,
	senses: () => readonly Sense[],
	waiting: Waiting,
): Taking | undefined {
	if (
		work.kind !== SENSE_WAIT_WORK ||
		typeof work.until !== "number" ||
		!Number.isFinite(work.until)
	) {
		return undefined;
	}
	const until = Math.min(
		work.until,
		clock(waiting).getTime() + WAIT_MOST_SECONDS * 1000,
	);
	if (
		typeof work.after === "number" &&
		Number.isSafeInteger(work.after) &&
		work.after >= 0
	) {
		waiting.state.after = Math.max(waiting.state.after ?? 0, work.after);
	}
	let armed: Armed | undefined;
	return {
		carry: carryOf(until, waiting.state, () => armed),
		start: (job) => {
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
	const { state } = sensing;
	// On plain pi one process keeps one state through every session it
	// runs, and a record number read for the last is not this one's.
	if (state.session !== at.peer.session) {
		if (state.session !== undefined) state.after = undefined;
		state.session = at.peer.session;
	}
	switch (params.action) {
		case "want":
			return want(at, params, sensing, signal);
		case "drop":
			return drop(at, params, sensing);
		case "read":
			return read(at, sensing, signal);
		case "wait":
			return wait(at, params, sensing);
	}
}
