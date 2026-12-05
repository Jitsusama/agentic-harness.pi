/**
 * Word of a change a session keeps reading, in place of its next read.
 *
 * A session waiting on CI or a merge reads the change again and again,
 * since nothing tells it when the change moves. The machine's node
 * already reads each change its cells sense, once for all of them, and
 * says what it read in the cell's tray (`lib/mesh/sensed.ts`). So a
 * change a session reads twice is sensed for it here, through the
 * session's watcher (`lib/mesh/sense-watch.ts`), and the session is
 * told once, by a background job's result, when the change comes to
 * rest: its checks settled, or the change merged, closed or out of the
 * merge queue. The word is written from the node's own fields, with no
 * read of the forge, and from fixed words alone: a field holding
 * anything else is said as unknown, so nothing a stranger wrote
 * crosses.
 *
 * Nothing is promised until the node tells of the change running. A
 * machine with no node, a node that refuses the want or one that never
 * reads the change tells nothing, and a session told to expect word
 * there would wait on silence. So the job is started, and the session
 * told to expect word, only at the node's own word that checks run or
 * a merge queue holds the change; a watch that hears no such word in
 * three minutes lets go in silence.
 *
 * What a node keeps of a change nobody sensed for a while may be old.
 * So word that a change rests is told at once only where the node read
 * it since this watch's want; a change the node merely still had at
 * rest is told after three minutes in which the node read nothing
 * else of it.
 *
 * A watch ends with its one telling, after two hours with none, or
 * with its job. It is carried to another process and watched on
 * there; a reload's new load watches it again through its own watcher
 * (`rearm`).
 */

import {
	type CarriedWork,
	type Job,
	type JobCarry,
	type JobHost,
	jobStopOf,
} from "../../lib/jobs/index.ts";
import type { Taking } from "../../lib/jobs/take-up.ts";
import type { Heard, SenseWatcher } from "../../lib/mesh/sense-watch.ts";
import type { Sensed } from "../../lib/mesh/sensed.ts";
import { changeSense } from "../../lib/mesh/sensed-change.ts";
import { type ChangeRead, readOf } from "./reads.ts";

/** The kind a carried watch for word of a change is written down as. */
export const WORD_WORK = "change-word";

/** How long a watch waits for a change to come to rest before it says so. */
export const WORD_WATCH_MS = 2 * 60 * 60 * 1000;

/**
 * How long a watch whose watcher went is left for another to tell of
 * its change, as a reload's new load does, before it says nothing does.
 */
export const REARM_MS = 60_000;

/** How often a watch with no watcher looks for one, within that time. */
export const REARM_EVERY_MS = 5_000;

/**
 * How long a watch waits for the node to read its change running
 * before it lets go, and how long a change the node still had at rest
 * is left before that is told. A receptor reads a change a cell newly
 * senses within a minute or two (J181AW, ea11cf64).
 */
export const SETTLE_MS = 3 * 60_000;

/** The words a change's checks, state and place in a merge queue are said in. */
const WORDS = {
	checks: new Set(["none", "pending", "passing", "failing"]),
	state: new Set(["open", "merged", "closed"]),
	queue: new Set(["none", "queued", "running", "ejected"]),
} as const;

/** How a change stands, as far as a watch asks, in the node's words. */
export interface Stand {
	readonly checks: string;
	readonly state: string;
	readonly queue: string;
	/** When the node took what it says. */
	readonly at: string;
}

/** One field of what was told, in a word of its own or as unknown. */
function word(
	fields: Readonly<Record<string, readonly string[]>>,
	field: keyof typeof WORDS,
): string {
	const [value, ...more] = fields[field] ?? [];
	return value !== undefined && more.length === 0 && WORDS[field].has(value)
		? value
		: "unknown";
}

/**
 * How `record` says the change at `unit` stands, and whether the node
 * read that since the want: a want newly taken is told how a unit the
 * node already keeps stands with nothing named as changed (J181AW,
 * ea11cf64).
 */
function standIn(
	record: Sensed,
	unit: string,
): { stand: Stand; since: boolean } | undefined {
	const told = record.told.find((one) => one.unit === unit);
	if (told === undefined) return undefined;
	return {
		stand: {
			checks: word(told.fields, "checks"),
			state: word(told.fields, "state"),
			queue: word(told.fields, "queue"),
			at: told.at,
		},
		since: told.changed.length > 0,
	};
}

/**
 * Whether a change that stands so has nothing running on it: it is
 * merged or closed, or its checks have settled and no merge queue holds
 * it. A field in no word known here counts as nothing running: there
 * is nothing this could wait on, so no word is promised of it, and a
 * session waiting is told to read the change itself.
 */
export function atRest(stand: Stand): boolean {
	if (stand.state === "merged" || stand.state === "closed") return true;
	if (stand.checks === "pending") return false;
	return stand.queue !== "queued" && stand.queue !== "running";
}

/** A stand as a session is told it. */
function said(stand: Stand): string {
	return `checks ${stand.checks}, state ${stand.state}, merge queue ${stand.queue}`;
}

/** Why a watch ended, for whoever counts the session's reads. */
export type WordEnd =
	/** The session was told, or the watch went with its session. */
	| "told"
	/** Its job was stopped, by the person or the session. */
	| "stopped"
	/** The node told of the change, and never that it runs. */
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
	readonly kind: typeof WORD_WORK;
	readonly unit: string;
	readonly startedAt: number;
}

/** A watch for word of one change. */
export interface Word {
	readonly unit: string;
	/**
	 * Settles once it is known whether the session can be told to expect
	 * word, at the node's first word of the change: true when it runs
	 * and a job holds the wait, false when it rests or the watch ended.
	 */
	readonly promised: Promise<boolean>;
	/** What a read of the change is told beside its result, while word is promised. */
	note(): string | undefined;
	ended(): boolean;
	/** Whether the node told anything of the change. */
	heard(): boolean;
	/** How it moves on to another process, as its job's carry says. */
	readonly carry: JobCarry;
	/** Watch on through `watcher`, a new load's, in place of the one that went. */
	rearm(watcher: () => SenseWatcher | undefined): void;
}

/** Where a watch begins from: afresh, or as a move carried it. */
interface Begun {
	readonly job?: Job;
	readonly startedAt?: number;
}

/**
 * Watch for word of `read`'s change, telling `ended` why once it is
 * over. Answers why not, where no watcher will take it.
 */
export function watchWord(
	read: ChangeRead,
	deps: WordDeps,
	ended: (why: WordEnd) => void,
	begun: Begun = {},
): Word | string {
	const { unit, label } = read;
	const startedAt = Math.min(begun.startedAt ?? deps.now(), deps.now());
	let job = begun.job;
	let stands: Stand | undefined;
	let heard = false;
	let over = false;
	let find = deps.watcher;
	let unsense: (() => void) | undefined;
	let armed = 0;
	/** When the watch lost its watcher, until one tells of the change again. */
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
	const rests = (stand: Stand): string =>
		`Word of ${label} from the machine's node (${stand.at}): ${said(stand)}. Nothing watches it for this session now: read it once for the rest.`;
	const lastStood = (): string =>
		stands === undefined
			? "The node told nothing of it."
			: `It last stood at ${said(stands)} (${stands.at}).`;

	const carry: JobCarry = {
		what: () =>
			over
				? undefined
				: ({ kind: WORD_WORK, unit, startedAt } satisfies CarriedWord),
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
					`No word that ${label} came to rest in two hours of watching. ${lastStood()} Nothing watches it for this session now.`,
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
			const told = standIn(record, unit);
			if (told === undefined) {
				if (record.unread === 0) return;
				if (job === undefined) return end("untold");
				return finish(
					`The machine's node has word of ${label} that can't be read here. Read it yourself; nothing watches it for this session now.`,
				);
			}
			heard = true;
			stands = told.stand;
			// A watcher tells of it, so nothing looks for another.
			lostAt = undefined;
			if (!atRest(told.stand)) return promiseWord();
			if (job === undefined) {
				// Nothing promised of a change at rest: let go in a while,
				// unless the node reads it running first.
				known(false);
				return;
			}
			if (told.since) return finish(rests(told.stand));
			// At rest as the node still had it, which may be old: told if
			// it rests yet once the node has had time to read it again.
			calls.push(
				deps.later(SETTLE_MS, () => {
					if (stands !== undefined && atRest(stands)) finish(rests(stands));
				}),
			);
		},
		lost: () => {
			if (!fresh(mine)) return;
			unsense = undefined;
			// Nothing was promised yet: no node here tells, or it refused,
			// or the watcher went while the change rested.
			if (job === undefined) return end(heard ? "rest" : "untold");
			leftAlone();
		},
	});

	/**
	 * With no watcher telling of the change: look for one a while, then
	 * say nothing tells. A watcher that takes the sense and tells nothing
	 * is none, so only word of the change ends the look.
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
		const stop = watcher.watch(changeSense(unit), heardBy(armed));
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

	return {
		unit,
		promised,
		carry,
		note: () =>
			job === undefined || unsense === undefined || lostAt !== undefined
				? undefined
				: `[harness] This session has read the state of ${label} more than once in ten minutes. The machine's node now watches it for this session (job ${job.id}): word comes as a message, as a background command's result does, once it comes to rest, with its checks settled or the change merged, closed or out of the merge queue. ${stands === undefined ? "The node reads it within a minute or two." : `As the node last read it (${stands.at}): ${said(stands)}.`} There is no need to read it again to wait: carry on with other work, or end the turn.`,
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

/** Whether carried work is a watch for word this version can read. */
function isCarriedWord(work: CarriedWork): work is CarriedWord {
	return (
		work.kind === WORD_WORK &&
		typeof work.unit === "string" &&
		typeof work.startedAt === "number"
	);
}

/**
 * Watch on, here, for the word a move carried in, under the job it had
 * and to the two hours it started with; nothing when the work is not a
 * watch this version can read, or names no change a read here would.
 * `held` is given the watch once it runs, and `ended` why once it is
 * over.
 */
export function takeUpWord(
	work: CarriedWork,
	deps: WordDeps,
	held: (word: Word) => void,
	ended: (unit: string, why: WordEnd) => void,
): Taking | undefined {
	if (!isCarriedWord(work)) return undefined;
	// Named afresh from its unit, so what a record said it was called
	// is never said to the session.
	const read = readOf(work.unit);
	if (read === undefined) return undefined;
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
			const watching = watchWord(read, deps, (why) => ended(read.unit, why), {
				job,
				startedAt: work.startedAt,
			});
			// With a job in hand a watch is never refused: it says so itself.
			if (typeof watching === "string") return;
			word = watching;
			held(watching);
		},
	};
}
