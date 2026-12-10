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
 * A wait first reads every record standing and says any the cell has
 * not read as it now stands, so a change written between a want and
 * its wait, or between two waits, is never lost. Only then does it ask
 * the node to wait, past the highest number standing, which is right
 * whatever became of the node's count: the count is one for every cell
 * and a change always takes the next. What the cell has read is kept
 * for each want by how its record stood (`markOf`), never as one
 * number, since the cell's highest record goes when it lowers that
 * want and the count begins again where a node lost what it held. A
 * record that says nothing yet (a want taken, nothing told) ends no
 * wait: it goes on under the same job until there is word or its time
 * passes.
 *
 * A node can keep the tray and not yet be able to wait on it: its
 * command then ends as where no tray is kept, though a plain read
 * beside it answers (J181AW, 5 December). Such a wait goes on by
 * reading every record again each quarter minute, as its first read
 * does and with nothing asked of the node that a plain read doesn't,
 * until one has changed and has word or its time passes, and says
 * that it read in the node's place. A read that fails among them is
 * a node busy or restarting, and ends the wait only after five
 * running. The next wait asks the node once more, since a node is
 * replaced under a session that lives on, and a node that was only
 * restarting as it was asked would otherwise be read for good.
 *
 * A wait reads the tray's records and nothing of the session that
 * began it, and names its cell by the address it had then, so it
 * outlives a reload that replaces the session's peer. A move carries
 * it as the time it ends at, its cell and what was read, and the
 * process that takes the session up waits on from there. A park and a
 * host's restart carry only a bash call today, so a wait keeps its
 * session awake and is ended by a restart, as a watch of a change's
 * checks is; the node wakes no parked cell yet (J181AW, 5 December).
 *
 * A cell's presence also holds the senses this harness says for its
 * own watches (lib/mesh/sense-watch.ts), each marked as a watch's:
 * a watch on a change's checks, or word of a change read twice. Those
 * are told by their own jobs. So this tool works on the senses the
 * conversation said alone: it lists and waits on those, a record of
 * a watch's sense ends no wait, and a watch's sense is not dropped
 * here. A line a watch holds becomes the conversation's own when it
 * says it, and then outlives the watch.
 */

import type { CarriedWork, Job, JobCarry } from "../../../lib/jobs/index.ts";
import type { Taking } from "../../../lib/jobs/take-up.ts";
import {
	isSenseId,
	SENSES_MOST,
	type Sense,
	senseOf,
} from "../../../lib/mesh/sense.ts";
import {
	type HeldBackSaid,
	hearingHeldBack,
	heldBackWords,
	markOf,
	READ_CHARS,
	type Sensed,
	saysSomething,
	sensedText,
	type Tray,
	type TrayAnswer,
	WAIT_CHARS,
	WAIT_MOST_SECONDS,
	wantOf,
} from "../../../lib/mesh/sensed.ts";
import { count } from "../../../lib/ui/count.ts";
import { type Answer, answer, type Local } from "./local.ts";
import {
	CHANGE_UNITS,
	judged,
	letPass,
	READ_AGAIN_MS,
} from "./sense-judged.ts";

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

/** How each record the cell has read stood then, by its want's id. */
type Seen = Record<string, string>;

/** What one session's tool keeps between its calls. */
export interface SenseState extends HeldBackSaid {
	/** The wait under way, when one is. */
	waiting?: Job;
	/** End the wait under way now, said in the run that ends it. */
	end?: () => void;
	/** The records read so far, so a wait says only what is new. */
	seen?: Seen;
	/**
	 * The ids of the senses the conversation said itself, as its last
	 * call found them: a wait tells of these alone. Unset, as for a wait
	 * a version before this carried in, every record is told.
	 */
	own?: ReadonlySet<string>;
	/**
	 * The ids of the wants whose own answers still wait for the node's
	 * word. A wait under way asks past their records, so a refusal is
	 * said once, at its want, and ends no wait on the others.
	 */
	judging?: Set<string>;
}

/** What a wait runs through: the tray, the session's state and the clock. */
export interface Waiting {
	readonly tray: Tray;
	readonly state: SenseState;
	readonly now?: () => Date;
	/** Let `ms` pass, or less once `signal` fires; a test passes none. */
	readonly pause?: (ms: number, signal: AbortSignal) => Promise<void>;
}

/** What the tool acts through, beside the cell's own peer. */
export interface Sensing extends Waiting {
	/**
	 * Hold a wait as a background job, named by `label` and carried by
	 * `carry` when its session moves; nothing where no job host is loaded.
	 */
	readonly hold?: (label: string, carry: JobCarry) => Job | undefined;
	/**
	 * Whether a watch of this harness still goes by the sense with this
	 * id; nothing where no watcher is asked, and none does.
	 */
	readonly watched?: (id: string) => boolean;
	/**
	 * How many seconds a want's answer waits for its node's word on it;
	 * 45 where none is said. A test of something else passes 0.
	 */
	readonly judgedWithin?: number;
}

/** The kind a carried wait is written down as. */
export const SENSE_WAIT_WORK = "mesh-sense-wait";

/** A wait as a move writes it down. */
interface CarriedWait extends CarriedWork {
	readonly kind: typeof SENSE_WAIT_WORK;
	/** When it ends, in milliseconds since the epoch. */
	readonly until: number;
	/** The address of the cell that waits. */
	readonly cell: string;
	/** How each record it had read stood. */
	readonly seen: Seen;
	/** The ids of the senses its conversation said itself. */
	readonly own?: readonly string[];
}

/** How long a wait lasts when the cell names no time. */
const WAIT_SECONDS = 900;

/**
 * The most times one wait asks the tray again after records that said
 * nothing, so a tray that keeps answering can't keep a job for good.
 */
const ASKS_MOST = 64;

/** How long a wait leaves a node that stopped answering before it asks again. */
const AWAY_MS = 60_000;

/** The most times one wait asks again of a node that stopped answering. */
const AWAY_MOST = 5;

/** The most reads one wait makes in a node's place: an hour's, and the failed ones. */
const READS_MOST =
	Math.ceil((WAIT_MOST_SECONDS * 1000) / READ_AGAIN_MS) + AWAY_MOST + 1;

/** What a wait that read in its node's place says beside what it came to. */
const READ_INSTEAD =
	" This machine's node keeps the tray and can't wait on it yet, so the tray was read every quarter minute in its place.";

/** The most wants a carried wait's record of what was read may name. */
const SEEN_MOST = 64;

/** What a cell does while no tray answers on its machine. */
const LOOK_YOURSELF =
	"Until one does, no word of it will come: read what it names yourself, as review_see checks with watch does for a change's checks.";

const refused = (text: string) => answer(`⊘ ${text}`);

const clock = (waiting: Waiting) => (waiting.now ?? (() => new Date()))();

/** The senses among `senses` the conversation said itself, not a watch. */
function ownOf(senses: readonly Sense[]): Sense[] {
	return senses.filter((one) => one.watch !== true);
}

/** Keep which senses are the conversation's own, as the cell now stands. */
function keepOwn(at: Local, state: SenseState): void {
	state.own = new Set(ownOf(at.peer.senses).map((one) => one.id));
}

/** The records among `records` of senses the conversation said itself. */
function ofOwn(state: SenseState, records: readonly Sensed[]): Sensed[] {
	const { own, judging } = state;
	return records.filter(
		(one) =>
			(own === undefined || own.has(one.want)) &&
			judging?.has(one.want) !== true,
	);
}

/** What is said of the senses a cell holds for this harness's own watches. */
function watchesHeld(
	senses: readonly Sense[],
	how = "each told by its own job",
): string {
	const watches = senses.length - ownOf(senses).length;
	return watches > 0
		? ` This harness holds ${count(watches, "more sense")} for watches of its own, ${how}.`
		: "";
}

/** Each sense the conversation holds, for an answer that names them. */
function held(senses: readonly Sense[]): string {
	const own = ownOf(senses);
	return `${
		own.length > 0
			? `This cell holds: ${own.map((one) => `${one.id} (${one.said})`).join("; ")}.`
			: "This cell wants word of nothing."
	}${watchesHeld(senses)}`;
}

/** The records among `records` the cell hasn't read as they now stand. */
function unseen(state: SenseState, records: readonly Sensed[]): Sensed[] {
	const seen = state.seen ?? {};
	return records.filter((one) => seen[one.want] !== markOf(one));
}

/** Keep `records` as read; `whole` when they are every record standing. */
function see(
	state: SenseState,
	records: readonly Sensed[],
	whole: boolean,
): void {
	const seen: Seen = whole ? {} : { ...state.seen };
	for (const one of records) seen[one.want] = markOf(one);
	state.seen = seen;
}

/** What is said of lines of the tray this harness couldn't read. */
function passedOver(passed: number): string {
	return passed > 0
		? ` ${count(passed, "line")} of the tray ${passed === 1 ? "wasn't" : "weren't"} readable by this harness and ${passed === 1 ? "was" : "were"} passed over; a newer node may say more than this version reads.`
		: "";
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
	const line = params.said.trim().split(/\s+/u).join(" ");
	const watched = at.peer.senses.find(
		(one) => one.watch === true && one.said === line,
	);
	// A line a watch of this harness holds is taken as the conversation's
	// own under the id it has, so it stands once that watch ends.
	const made =
		watched === undefined
			? senseOf(params.said, clock(sensing), at.peer.senses)
			: {
					id: watched.id,
					kind: watched.kind,
					since: watched.since,
					said: line,
				};
	if (typeof made === "string") {
		// At the cap, some of what stands may be none the tool drops.
		const full = at.peer.senses.length >= SENSES_MOST;
		return refused(
			`Not wanted: ${made}.${full ? watchesHeld(at.peer.senses, "which this tool doesn't drop: each goes as its watch ends") : ""}`,
		);
	}
	at.peer.sense(made);
	keepOwn(at, sensing.state);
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
	if (watched !== undefined) {
		// The node took it when its watch said it, and a wait under way
		// has asked past its record: said now, so no word of it is lost.
		const stood = tray.records.filter((one) => one.want === made.id);
		see(sensing.state, stood, true);
		return answer(
			`${said} A watch of this harness already held it, so it is this conversation's own from now and stands when that watch ends. As it stands:\n${sensedText([made], stood, READ_CHARS)}\nAction wait hands this session the word when it changes.`,
			{ sense: made, records: stood },
		);
	}
	// Its record is this answer's to say until the answer is made: a
	// wait under way wakes on the same record, and asks past it.
	sensing.state.judging ??= new Set();
	const { judging } = sensing.state;
	judging.add(made.id);
	try {
		const { record, unwaited } = await judged(sensing, made.id, tray, signal);
		if (record !== undefined && record.state !== "taken") {
			// Said here, at the want, and lowered: refused or ended, it is
			// told nothing more and would only count against what the cell
			// may hold.
			at.peer.unsense(made.id);
			keepOwn(at, sensing.state);
			const why = record.why ? `: ${record.why}` : "";
			const units = made.said.startsWith("changes/") ? ` ${CHANGE_UNITS}` : "";
			return refused(
				record.state === "refused"
					? `Not taken: the node refused ${made.said}${why}. Nothing is wanted of it now.${units}`
					: `Not taken: the node has ended ${made.said}${why}, so it says no more of it. Nothing is wanted of it now.`,
			);
		}
		if (record !== undefined) {
			return answer(
				`${said} The node took it. Action wait hands this session the word when it changes, so look at nothing meanwhile.`,
				{ sense: made, records: [record] },
			);
		}
		const judgedNot =
			unwaited === undefined
				? "The node hasn't yet said whether it takes it, which action read shows"
				: `The node's word on it wasn't waited for (${unwaited}), so whether it takes it is what action read shows`;
		return answer(
			`${said} ${judgedNot}: a refusal would come as the first word of a wait. Action wait hands this session the word when it changes.`,
			{ sense: made },
		);
	} finally {
		judging.delete(made.id);
	}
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
	if (named.watch === true) {
		return refused(
			`${named.id} (${named.said}) is held by a watch this harness runs for the session, and goes as that watch ends; where the watch runs as a job, stopping the job ends it. ${held(senses)}`,
		);
	}
	// A watch may go by a line the conversation holds: one it joined, or
	// one the conversation took from it. Lowered, that watch would hear
	// nothing more and not know, so the sense is given back to it.
	const handed = sensing.watched?.(named.id) === true;
	if (handed) at.peer.sense({ ...named, watch: true });
	else at.peer.unsense(named.id);
	const { state } = sensing;
	keepOwn(at, state);
	if (state.seen) Reflect.deleteProperty(state.seen, named.id);
	// The node says no last word of a want its cell lowered, so a wait
	// left on nothing would run out its time and take a turn to say so.
	// Ended now, its end is said in this run instead.
	const ended = ownOf(at.peer.senses).length === 0 && underWay(state);
	if (ended) state.end?.();
	return answer(
		`Dropped ${named.id}: ${named.said}.${handed ? " A watch of this harness still goes by it, so it stands as that watch's until the watch ends." : ""} ${held(at.peer.senses)}${ended ? ` The wait under way as ${ended.id} ends with it.` : ""}`,
		{ dropped: named, ...(handed ? { handed: true } : {}) },
	);
}

async function read(
	at: Local,
	sensing: Sensing,
	signal: AbortSignal | undefined,
): Promise<Answer> {
	const senses = ownOf(at.peer.senses);
	const watches = watchesHeld(at.peer.senses);
	const beside = watches ? `\n\n${watches.trim()}` : "";
	if (senses.length === 0) {
		return answer(`${sensedText(senses, [], READ_CHARS)}${beside}`);
	}
	const tray = await sensing.tray.read(undefined, signal);
	if ("unanswered" in tray) {
		return answer(
			`${sensedText(senses, [], READ_CHARS)}\n\nThe tray wasn't read: ${tray.unanswered}.${tray.noTray ? ` ${LOOK_YOURSELF}` : ""}${beside}`,
			{ senses },
		);
	}
	const records = ofOwn(sensing.state, tray.records);
	see(sensing.state, records, true);
	const passed = passedOver(tray.passed ?? 0);
	return answer(
		`${sensedText(senses, records, READ_CHARS)}${passed ? `\n\n${passed.trim()}` : ""}${heldBackWords(tray, sensing.state)}${beside}`,
		{ senses, records },
	);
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
	cell: string,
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
						cell,
						seen: { ...state.seen },
						...(state.own ? { own: [...state.own] } : {}),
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
		summary: `The wait for word of what this cell wants ended unread: ${tray.unanswered}.${tray.noTray ? ` ${LOOK_YOURSELF}` : " Its senses still stand; read them with mesh_sense read."}`,
		failed: true,
	};
}

/** What a wait says of the records that have word, as outside data. */
function wordOf(records: readonly Sensed[], passed: number): Outcome {
	return {
		summary: `Word of ${count(records.length, "sense")} this cell wanted:\n${sensedText(records.map(wantOf), records, WAIT_CHARS)}${passedOver(passed)}`,
	};
}

/** What a wait says when its time passed with nothing to say. */
function noWord(seconds: number, passed: number): Outcome {
	return {
		summary: `No word in ${seconds} seconds of what this cell wants. Its senses still stand: wait again with mesh_sense, or carry on.${passedOver(passed)}`,
	};
}

/** What a wait under way runs by: its clock, its pause and its stop. */
interface Running {
	/** The seconds left of it. */
	readonly left: () => number;
	/** The seconds it was asked for. */
	readonly seconds: number;
	readonly pause: (ms: number, signal: AbortSignal) => Promise<void>;
	readonly signal: AbortSignal;
}

/**
 * Wait by reading, from a read `first` that answered beside a wait
 * the node refused: every record standing, a quarter minute apart,
 * saying the first the cell has not read as it now stands, until the
 * time passes. A read that fails is read again a minute on.
 */
async function wordByReading(
	waiting: Waiting,
	first: TrayAnswer,
	by: Running,
): Promise<Outcome | undefined> {
	const { tray, state } = waiting;
	const told = (outcome: Outcome): Outcome => ({
		...outcome,
		summary: `${outcome.summary}${READ_INSTEAD}`,
	});
	let read = first;
	let failed = 0;
	let passed = 0;
	for (let reads = 0; reads < READS_MOST; reads++) {
		if ("unanswered" in read) {
			failed++;
			if (failed > AWAY_MOST || by.left() < 1) return unread(read);
		} else {
			failed = 0;
			passed = read.passed ?? 0;
			const records = ofOwn(state, read.records);
			const fresh = unseen(state, records).filter(saysSomething);
			see(state, records, true);
			if (fresh.length > 0) return told(wordOf(fresh, passed));
			if (by.left() < 1) break;
		}
		await by.pause(
			Math.min(failed > 0 ? AWAY_MS : READ_AGAIN_MS, by.left() * 1000),
			by.signal,
		);
		if (by.signal.aborted) return undefined;
		read = await tray.read(undefined, by.signal);
		if (by.signal.aborted) return undefined;
	}
	return told(noWord(by.seconds, passed));
}

/**
 * Wait until `until` for word of what the cell wants, as the tray's
 * records say it, asking again past each record that said nothing;
 * nothing once `signal` fired.
 */
async function wordBy(
	waiting: Waiting,
	until: number,
	signal: AbortSignal,
): Promise<Outcome | undefined> {
	const { tray, state } = waiting;
	const pause = waiting.pause ?? letPass;
	const left = () => Math.ceil((until - clock(waiting).getTime()) / 1000);
	const seconds = Math.max(1, left());
	const standing = await tray.read(undefined, signal);
	if (signal.aborted) return undefined;
	if ("unanswered" in standing) return unread(standing);
	let passed = standing.passed ?? 0;
	const stood = ofOwn(state, standing.records);
	const fresh = unseen(state, stood).filter(saysSomething);
	see(state, stood, true);
	if (fresh.length > 0) return wordOf(fresh, passed);
	if (stood.length > 0 && stood.every((one) => one.state !== "taken")) {
		// Refused or ended, a want is told nothing more.
		return {
			summary: `Nothing this cell wants word of can change any more, so nothing is waited on: drop each, and say anew what is still wanted.\n${sensedText(stood.map(wantOf), stood, WAIT_CHARS)}`,
		};
	}
	let after = standing.last ?? 0;
	let away = 0;
	// Asks answered with records that say nothing of the cell's wants
	// are counted; one answered only with watches' records is not, since
	// those move as often as their changes do, and the wait's time and
	// the tray's own numbers bound it all the same.
	let spent = 0;
	while (spent < ASKS_MOST) {
		const changed = await tray.wait(
			Math.min(Math.max(1, left()), WAIT_MOST_SECONDS),
			after,
			signal,
		);
		if (signal.aborted) return undefined;
		if ("unanswered" in changed && changed.noTray) {
			// A wait refused beside a read that answers is a node that keeps
			// the tray and can't wait on it yet, not one that keeps none.
			const read = await tray.read(undefined, signal);
			if (signal.aborted) return undefined;
			if (!("unanswered" in read)) {
				return wordByReading(waiting, read, { left, seconds, pause, signal });
			}
		}
		if ("unanswered" in changed) {
			// A node restarting answers nothing for a moment; that is no
			// reason to tell a cell its machine keeps no tray.
			if (changed.noTray && away < AWAY_MOST && left() * 1000 > AWAY_MS) {
				away++;
				await pause(AWAY_MS, signal);
				if (signal.aborted) return undefined;
				continue;
			}
			return unread(changed);
		}
		passed += changed.passed ?? 0;
		// A record of a watch's sense is that watch's to tell: asked past.
		const records = ofOwn(state, changed.records);
		if (records.length > 0 || changed.records.length === 0) spent++;
		see(state, records, false);
		const word = records.filter(saysSomething);
		if (word.length > 0) return wordOf(word, passed);
		// Nothing printed is the time passing, as the tray's command says.
		if (changed.last === undefined) return noWord(seconds, passed);
		if (changed.last <= after) {
			return {
				summary: `The wait ended on records the tray had already been asked past (${after}), so it can't be waited on as it stands. This cell's senses still stand; read them with mesh_sense read.`,
				failed: true,
			};
		}
		after = changed.last;
		if (left() < 1) return noWord(seconds, passed);
	}
	return {
		summary: `The tray answered ${ASKS_MOST} times with records that say nothing of what this cell wants, so the wait ended. Its senses still stand; read them with mesh_sense read.`,
		failed: true,
	};
}

/**
 * Wait under `job` until `until`, saying what the wait came to as the
 * job's result; nothing is said of a wait its job stopped, or one a
 * move handed on.
 */
function arm(waiting: Waiting, job: Job, until: number): Armed {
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
		job.finish({ summary: "The wait ended: its cell lowered what it wanted." });
	};
	const heard = hearingHeldBack(waiting.tray, waiting.state);
	wordBy({ ...waiting, tray: heard.tray }, until, signal)
		.catch(
			(error: unknown): Outcome => ({
				summary: `The wait for word of what this cell wants ended unread: ${error instanceof Error ? error.message : String(error)}.`,
				failed: true,
			}),
		)
		.then((outcome) => {
			const quiet = signal.aborted;
			over();
			if (!quiet && outcome) job.finish(heard.told(outcome));
		});
	return armed;
}

function wait(at: Local, params: SenseParams, sensing: Sensing): Answer {
	const senses = ownOf(at.peer.senses);
	if (senses.length === 0) {
		return answer(
			`This cell wants word of nothing from outside, so there is nothing to wait on. If it wanted something before this session started again, that didn't come with it: say it again with action want.${watchesHeld(at.peer.senses)}`,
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
		carryOf(until, at.peer.signature, state, () => armed),
	);
	if (job === undefined) {
		return answer(
			"Nothing can hold a wait here, since no job host is loaded; read the tray again later with action read.",
		);
	}
	armed = arm(sensing, job, until);
	return answer(
		`Waiting up to ${seconds} seconds for word of ${count(senses.length, "sense")}, as ${job.id}. It arrives as a message of its own the moment one changes, or when the time passes; carry on, and look at nothing meanwhile.`,
		{ job: job.id },
	);
}

/** The senses a carried wait says were its conversation's own, if it says. */
function ownIn(value: unknown): ReadonlySet<string> | undefined {
	if (!Array.isArray(value)) return undefined;
	const own = value
		.slice(0, SEEN_MOST)
		.filter((id): id is string => typeof id === "string" && isSenseId(id));
	// A wait is begun only on a sense of its conversation's, so a list
	// naming none readable is a spoiled one: every record is told, rather
	// than a wait that could tell of nothing.
	return own.length > 0 ? new Set(own) : undefined;
}

/** What a carried wait says was read, each entry a want's id and a mark. */
function seenIn(value: unknown): Seen {
	if (typeof value !== "object" || value === null) return {};
	const seen: Seen = {};
	for (const [id, mark] of Object.entries(value).slice(0, SEEN_MOST)) {
		if (isSenseId(id) && typeof mark === "string") seen[id] = mark;
	}
	return seen;
}

/** The cell a carried wait names as its own, or nothing when it names none. */
export function carriedCell(work: CarriedWork): string | undefined {
	return work.kind === SENSE_WAIT_WORK &&
		typeof work.cell === "string" &&
		work.cell !== ""
		? work.cell
		: undefined;
}

/**
 * Wait on, here, for the word a move carried a wait for, under the job
 * id it had and to the time it was to end, or the longest a wait may
 * last from now where the time written is later, from what it had read;
 * nothing when the work is not a wait this version can read.
 */
export function takeUpWait(
	work: CarriedWork,
	waiting: Waiting,
): Taking | undefined {
	const cell = carriedCell(work);
	if (
		cell === undefined ||
		typeof work.until !== "number" ||
		!Number.isFinite(work.until)
	) {
		return undefined;
	}
	const until = Math.min(
		work.until,
		clock(waiting).getTime() + WAIT_MOST_SECONDS * 1000,
	);
	// What the wait itself had read, not what this process last kept for
	// whichever session it ran before.
	waiting.state.seen = seenIn(work.seen);
	waiting.state.own = ownIn(work.own);
	let armed: Armed | undefined;
	return {
		carry: carryOf(until, cell, waiting.state, () => armed),
		start: (job) => {
			armed = arm(waiting, job, until);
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
	keepOwn(at, sensing.state);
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
