/**
 * Word of a unit a session keeps reading, in place of its next read.
 *
 * A session waiting on something reads it again and again, since
 * nothing tells it when the thing moves. The machine's node already
 * reads each unit its cells sense, once for all of them, and says what
 * it read in the cell's tray (`sensed.ts`). So a unit a session reads
 * twice is sensed for it here, through the session's watcher
 * (`sense-watch.ts`), and the session is told once, by a background
 * job's result, when there is nothing more to wait for. What that is,
 * how the node's word is read and the words a session is told in are
 * the subject's ({@link WordSubject}): a change's checks coming to
 * rest, a thread gaining a reply.
 *
 * Nothing is promised until the node tells of the unit with something
 * to wait for. A machine with no node, a node that refuses the want or
 * one that never reads the unit tells nothing, and a session told to
 * expect word there would wait on silence. So the job is started, and
 * the session told to expect word, only at the node's own word; a
 * watch that hears none in three minutes lets go in silence.
 *
 * What a node keeps of a unit nobody sensed for a while may be old. So
 * word that a unit rests is told at once only where the node read it
 * since this watch's want; one the node merely still had at rest is
 * told after three minutes in which the node read nothing else of it.
 *
 * A watch ends with its one telling, after two hours with none, or
 * with its job. It is carried to another process and watched on
 * there; a reload's new load watches it again through its own watcher
 * (`rearm`). Either says the sense anew, and the first word of a
 * sense is how the unit stands, whatever the node names in it as
 * changed: so a subject is told which word is a first one and how
 * the watch last knew the unit stood, a move carrying that with the
 * watch where the subject keeps it, and can hold the two against
 * each other. A watch carried to where nothing tells of its unit
 * came with its job, so the session was told to expect word: it is
 * told after three minutes that none will come.
 */

import {
	type CarriedWork,
	type Job,
	type JobCarry,
	type JobHost,
	jobStopOf,
} from "../jobs/index.ts";
import type { Taking } from "../jobs/take-up.ts";
import type { Heard, SenseWatcher } from "./sense-watch.ts";
import type { Sensed } from "./sensed.ts";

/** How long a watch waits for word before it says none came. */
export const WORD_WATCH_MS = 2 * 60 * 60 * 1000;

/**
 * How long a watch whose watcher went is left for another to tell of
 * its unit, as a reload's new load does, before it says nothing does.
 */
export const REARM_MS = 60_000;

/** How often a watch with no watcher looks for one, within that time. */
export const REARM_EVERY_MS = 5_000;

/**
 * How long a watch waits for the node to read its unit with something
 * to wait for before it lets go, and how long a unit the node still
 * had at rest is left before that is told. A receptor reads a unit a
 * cell newly senses within a minute or two.
 */
export const SETTLE_MS = 3 * 60_000;

/** Why a watch ended, for whoever counts the session's reads. */
export type WordEnd =
	/** The session was told, or the watch went with its session. */
	| "told"
	/** Its job was stopped, by the person or the session. */
	| "stopped"
	/** The node told of the unit, and never with something to wait for. */
	| "rest"
	/** The node told nothing of it. */
	| "untold";

/** What a watch runs by. */
export interface WordDeps {
	/** The session's watcher as it stands now. */
	readonly watcher: () => SenseWatcher | undefined;
	readonly jobs: () => JobHost | undefined;
	readonly now: () => number;
	/** Run `fn` in `ms`; answers how to call it off. */
	readonly later: (ms: number, fn: () => void) => () => void;
}

/** A watch as it was when a move wrote it down. */
interface CarriedWord extends CarriedWork {
	readonly unit: string;
	readonly startedAt: number;
	/** How the unit last stood, as its subject keeps it. */
	readonly stood?: unknown;
}

/**
 * What a watch is of, how the node's word of it is read and the words
 * a session is told in. `S` is how it stands, as its reader keeps it.
 */
export interface WordSubject<S> {
	/** The unit the node's receptors tell of. */
	readonly unit: string;
	/** How it is named to the model. */
	readonly label: string;
	/** The sense said to the watcher for it. */
	readonly sense: string;
	/** The kind a carried watch for it is written down as. */
	readonly work: string;
	/** What a watch waits for it to have done, as `came to rest`. */
	readonly rested: string;
	/**
	 * How `record` says it stands, and whether that is news since the
	 * want; nothing where the record tells none of it. `known` says
	 * whether this is the first word of a sense, said afresh or again
	 * by a reload or a move, and how the watch last knew it stood.
	 */
	standIn(
		record: Sensed,
		known: { readonly first: boolean; readonly last: S | undefined },
	): { stand: S; since: boolean } | undefined;
	/**
	 * Whether, standing so, there is nothing to wait for: `since` as
	 * {@link standIn} said it, `promised` whether a job holds the wait.
	 */
	atRest(stand: S, how: { since: boolean; promised: boolean }): boolean;
	/** The one telling, of it standing so with nothing more to wait for. */
	rests(stand: S): string;
	/** How it last stood, as a sentence, or that the node told nothing. */
	lastStood(stand: S | undefined): string;
	/** What a read is told beside its result while job `id` holds the wait. */
	note(id: string, stand: S | undefined): string;
	/**
	 * How a standing is written into a move's record, and read back
	 * from one, which a stranger may have written: nothing where it
	 * can't be read. Left out, a move carries no standing.
	 */
	readonly kept?: {
		as(stand: S): unknown;
		from(value: unknown): S | undefined;
	};
}

/** A watch for word of one unit. */
export interface Word {
	readonly unit: string;
	/**
	 * Settles once it is known whether the session can be told to expect
	 * word, at the node's first word of the unit: true when there is
	 * something to wait for and a job holds the wait, false when it
	 * rests or the watch ended.
	 */
	readonly promised: Promise<boolean>;
	/** What a read of the unit is told beside its result, while word is promised. */
	note(): string | undefined;
	ended(): boolean;
	/** Whether the node told anything of the unit. */
	heard(): boolean;
	/** How it moves on to another process, as its job's carry says. */
	readonly carry: JobCarry;
	/** Watch on through `watcher`, a new load's, in place of the one that went. */
	rearm(watcher: () => SenseWatcher | undefined): void;
}

/** Where a watch begins from: afresh, or as a move carried it. */
interface Begun<S> {
	readonly job?: Job;
	readonly startedAt?: number;
	/** How the unit stood as the watch left where it was. */
	readonly stood?: S;
}

/**
 * Watch for word of `subject`, telling `ended` why once it is over.
 * Answers why not, where no watcher will take it.
 */
export function watchUnitWord<S>(
	subject: WordSubject<S>,
	deps: WordDeps,
	ended: (why: WordEnd) => void,
	begun: Begun<S> = {},
): Word | string {
	const { unit, label } = subject;
	const startedAt = Math.min(begun.startedAt ?? deps.now(), deps.now());
	let job = begun.job;
	let stands: S | undefined = begun.stood;
	let heard = false;
	/** Whether the sense said last has had no word of the unit yet. */
	let first = true;
	let over = false;
	let find = deps.watcher;
	let unsense: (() => void) | undefined;
	let armed = 0;
	/** When the watch lost its watcher, until one tells of the unit again. */
	let lostAt: number | undefined;
	/** Calls off the look for a watcher. */
	let unlook: (() => void) | undefined;
	const calls: (() => void)[] = [];
	let known: (promised: boolean) => void = () => {};
	const promised = new Promise<boolean>((settle) => {
		known = settle;
	});

	const end = (why: WordEnd): void => {
		if (over) return;
		over = true;
		unsense?.();
		unsense = undefined;
		unlook?.();
		for (const off of calls.splice(0)) off();
		known(false);
		ended(why);
	};
	const finish = (summary: string): void => {
		const mine = job;
		end("told");
		mine?.finish({ summary });
	};
	const lastStood = (): string => subject.lastStood(stands);

	const carry: JobCarry = {
		what: () =>
			over
				? undefined
				: ({
						kind: subject.work,
						unit,
						startedAt,
						...(stands === undefined || subject.kept === undefined
							? {}
							: { stood: subject.kept.as(stands) }),
					} satisfies CarriedWord),
		handed: () => end("told"),
	};
	/** Hold the watch as a job, from when word can be promised. */
	const held = (mine: Job): void => {
		job = mine;
		mine.signal.addEventListener(
			"abort",
			() => {
				// Stopped on purpose, it is not started again; gone with
				// its session, there is nothing to remember.
				const by = jobStopOf(mine.signal);
				end(by === "person" || by === "agent" ? "stopped" : "told");
			},
			{ once: true },
		);
		calls.push(
			deps.later(Math.max(0, startedAt + WORD_WATCH_MS - deps.now()), () =>
				finish(
					`No word that ${label} ${subject.rested} in two hours of watching. ${lastStood()} Nothing watches it for this session now.`,
				),
			),
		);
	};
	if (job !== undefined) held(job);

	/** Promise word: hold the wait as a job, where a host will have one. */
	const promiseWord = (): void => {
		if (job === undefined) {
			const host = deps.jobs();
			if (host === undefined) {
				end("untold");
				return;
			}
			held(host.start({ kind: "sense", label: `word of ${label}`, carry }));
		}
		known(true);
	};

	/** Whether the watch still goes by the sense it said `mine`th. */
	const fresh = (mine: number): boolean => !over && mine === armed;

	const heardBy = (mine: number): Heard => ({
		word: (record) => {
			if (!fresh(mine)) return;
			const told = subject.standIn(record, { first, last: stands });
			if (told === undefined) {
				if (record.unread === 0) return;
				if (job === undefined) return end("untold");
				return finish(
					`The machine's node has word of ${label} that can't be read here. Read it yourself; nothing watches it for this session now.`,
				);
			}
			heard = true;
			first = false;
			stands = told.stand;
			// A watcher tells of it, so nothing looks for another.
			lostAt = undefined;
			const how = { since: told.since, promised: job !== undefined };
			if (!subject.atRest(told.stand, how)) return promiseWord();
			if (job === undefined) {
				// Nothing promised of a unit at rest: let go in a while,
				// unless the node reads it running first.
				known(false);
				return;
			}
			if (told.since) return finish(subject.rests(told.stand));
			// At rest as the node still had it, which may be old: told if
			// it rests yet once the node has had time to read it again.
			calls.push(
				deps.later(SETTLE_MS, () => {
					if (
						stands !== undefined &&
						subject.atRest(stands, { since: false, promised: true })
					) {
						finish(subject.rests(stands));
					}
				}),
			);
		},
		lost: () => {
			if (!fresh(mine)) return;
			unsense = undefined;
			// Nothing was promised yet: no node here tells, or it refused,
			// or the watcher went while the unit rested.
			if (job === undefined) return end(heard ? "rest" : "untold");
			leftAlone();
		},
	});

	/**
	 * With no watcher telling of the unit: look for one a while, then
	 * say nothing tells. A watcher that takes the sense and tells nothing
	 * is none, so only word of the unit ends the look.
	 */
	function look(): void {
		if (lostAt === undefined) return;
		if (deps.now() >= lostAt + REARM_MS) {
			finish(
				`Nothing on this machine tells of ${label} any more. ${lastStood()} Read it yourself when it matters.`,
			);
			return;
		}
		if (unsense === undefined) arm();
		unlook = deps.later(REARM_EVERY_MS, look);
	}
	function leftAlone(): void {
		if (lostAt !== undefined) return;
		lostAt = deps.now();
		unlook?.();
		unlook = deps.later(REARM_EVERY_MS, look);
	}

	/** Say the sense through the watcher there is now; why not, where it can't be. */
	function arm(): string | undefined {
		const watcher = find();
		if (watcher === undefined) return "this session has no sense watcher";
		armed += 1;
		first = true;
		const stop = watcher.watch(subject.sense, heardBy(armed));
		if (typeof stop === "string") return stop;
		// Over already, where the watcher said so as it was asked.
		if (over) stop();
		else unsense = stop;
		return undefined;
	}

	const refused = arm();
	if (refused !== undefined) {
		if (job === undefined) return refused;
		// Carried here with word promised: left a while, then said.
		leftAlone();
	}
	if (job === undefined && !over) {
		calls.push(
			deps.later(SETTLE_MS, () => {
				if (job === undefined) end(heard ? "rest" : "untold");
			}),
		);
	}
	if (begun.job !== undefined && !over) {
		// Carried here with word promised: a node that takes the want
		// and never reads the unit would leave the session waiting on
		// silence, so it is told once the node has had its time.
		calls.push(
			deps.later(SETTLE_MS, () => {
				if (heard) return;
				finish(
					`Nothing on this machine has told of ${label} since this session was carried here. ${lastStood()} Read it yourself when it matters.`,
				);
			}),
		);
	}

	return {
		unit,
		promised,
		carry,
		note: () =>
			job === undefined || unsense === undefined || lostAt !== undefined
				? undefined
				: subject.note(job.id, stands),
		ended: () => over,
		heard: () => heard,
		rearm: (watcher) => {
			if (over) return;
			find = watcher;
			unsense?.();
			unsense = undefined;
			if (arm() !== undefined && job !== undefined) leftAlone();
		},
	};
}

/** Whether carried work is a watch of kind `work` this version can read. */
function isCarriedWord(work: CarriedWork, kind: string): work is CarriedWord {
	return (
		work.kind === kind &&
		typeof work.unit === "string" &&
		typeof work.startedAt === "number"
	);
}

/**
 * Watch on, here, for the word a move carried in as work of `kind`,
 * under the job it had and to the two hours it started with; nothing
 * when the work is not a watch this version can read, or names no
 * unit `subjectOf` knows. `held` is given the watch once it runs, and
 * `ended` why once it is over.
 */
export function takeUpUnitWord<S>(
	work: CarriedWork,
	kind: string,
	subjectOf: (unit: string) => WordSubject<S> | undefined,
	deps: WordDeps,
	held: (word: Word) => void,
	ended: (unit: string, why: WordEnd) => void,
): Taking | undefined {
	if (!isCarriedWord(work, kind)) return undefined;
	// Named afresh from its unit, so what a record said it was called
	// is never said to the session.
	const subject = subjectOf(work.unit);
	if (subject === undefined) return undefined;
	let word: Word | undefined;
	let handedOn = false;
	return {
		carry: {
			// Until it runs here, a move hands it on as it was carried.
			what: () => {
				if (handedOn) return undefined;
				return word === undefined ? work : word.carry.what();
			},
			handed: () => {
				handedOn = true;
				word?.carry.handed();
			},
		},
		start: (job) => {
			if (handedOn) return;
			const watching = watchUnitWord(
				subject,
				deps,
				(why) => ended(subject.unit, why),
				{
					job,
					startedAt: work.startedAt,
					stood:
						work.stood === undefined
							? undefined
							: subject.kept?.from(work.stood),
				},
			);
			// With a job in hand a watch is never refused: it says so itself.
			if (typeof watching === "string") return;
			word = watching;
			held(watching);
		},
	};
}
