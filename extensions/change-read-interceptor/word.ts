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
 * Nothing is promised where nothing tells. A job is started, and the
 * session told to expect word, only once the node took the want; a
 * machine with no node, or a node that refuses, is found out in
 * silence. Nor is word promised of a change the node has at rest: what
 * a node keeps of a change nobody sensed for a while may be old, so
 * such a watch waits a few minutes, in silence, for the node to read
 * the change running. It promises word if so, and lets go if not.
 *
 * A watch ends with its one telling, after two hours with none, or
 * with its job. It is carried to another process and watched on
 * there; a reload's new load watches it again through its own watcher
 * (`rearm`).
 */

import type {
	CarriedWork,
	Job,
	JobCarry,
	JobHost,
} from "../../lib/jobs/index.ts";
import type { Taking } from "../../lib/jobs/take-up.ts";
import { cutWhole, oneLine } from "../../lib/mesh/one-line.ts";
import type { Heard, SenseWatcher } from "../../lib/mesh/sense-watch.ts";
import type { Sensed } from "../../lib/mesh/sensed.ts";
import { changeSense } from "../../lib/mesh/sensed-change.ts";
import type { ChangeRead } from "./reads.ts";

/** The kind a carried watch for word of a change is written down as. */
export const WORD_WORK = "change-word";

/** How long a watch waits for a change to come to rest before it says so. */
export const WORD_WATCH_MS = 2 * 60 * 60 * 1000;

/**
 * How long a watch whose watcher went is left for another to take it
 * up, as a reload's new load does, before it says nothing tells of it.
 */
export const REARM_MS = 60_000;

/** How often a watch with no watcher looks for one, within that time. */
export const REARM_EVERY_MS = 5_000;

/**
 * How long a want is left for the node to take before the watch is
 * given up in silence. A node takes one within a second of the
 * session's presence saying it (J181AW, ea11cf64); this is the
 * fail-safe for a presence that never reaches its node, which would
 * otherwise leave the sense said for good with nobody waiting on it.
 */
export const TAKEN_WAIT_MS = 2 * 60_000;

/**
 * How long a change the node has at rest is left for the node to read
 * it running, before the watch lets go. A receptor reads a change a
 * cell newly senses within a minute or two (J181AW, ea11cf64).
 */
export const SETTLE_MS = 3 * 60_000;

/** The most of a reason that is said, on one line. */
const WHY_MOST = 160;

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

/** How `record` says the change at `unit` stands, where it tells of it. */
function standIn(record: Sensed, unit: string): Stand | undefined {
	const told = record.told.find((one) => one.unit === unit);
	if (told === undefined) return undefined;
	return {
		checks: word(told.fields, "checks"),
		state: word(told.fields, "state"),
		queue: word(told.fields, "queue"),
		at: told.at,
	};
}

/**
 * Whether a change that stands so has nothing running on it: it is no
 * longer open, or its checks have settled and no merge queue holds it.
 */
export function atRest(stand: Stand): boolean {
	if (stand.state !== "open") return true;
	if (stand.checks === "pending") return false;
	return stand.queue !== "queued" && stand.queue !== "running";
}

/** A stand as a session is told it. */
function said(stand: Stand): string {
	return `checks ${stand.checks}, state ${stand.state}, merge queue ${stand.queue}`;
}

/** Why a watch ended, for whoever counts the session's reads. */
export type WordEnd =
	/** The session was told, or its job was stopped. */
	| "told"
	/** The change stood at rest and stayed so: nothing to wait for. */
	| "rest"
	/** Nothing here tells of it, found before anything was promised. */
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
	readonly label: string;
	readonly startedAt: number;
}

/** A watch for word of one change. */
export interface Word {
	readonly unit: string;
	/**
	 * Settles once it is known whether the session can be told to expect
	 * word: true when the node took the want and has the change running,
	 * false when the watch ended first.
	 */
	readonly promised: Promise<boolean>;
	/** What a read of the change is told beside its result, while word is promised. */
	note(): string | undefined;
	ended(): boolean;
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
	const startedAt = begun.startedAt ?? deps.now();
	let job = begun.job;
	let stands: Stand | undefined;
	let over = false;
	let find = deps.watcher;
	let unsense: (() => void) | undefined;
	let armed = 0;
	/** Whether the node took the want. */
	let took = false;
	/** Whether the node had the change at rest when nothing was promised yet. */
	let rested = false;
	/** Calls off the look for a watcher, while one stands. */
	let unlook: (() => void) | undefined;
	const calls: (() => void)[] = [];
	let promise: (promised: boolean) => void = () => {};
	const promised = new Promise<boolean>((settle) => {
		promise = settle;
	});

	const end = (why: WordEnd): void => {
		if (over) return;
		over = true;
		unsense?.();
		unsense = undefined;
		unlook?.();
		for (const off of calls.splice(0)) off();
		promise(false);
		ended(why);
	};
	const finish = (summary: string): void => {
		const mine = job;
		end("told");
		mine?.finish({ summary });
	};
	const lastStood = (): string =>
		stands === undefined
			? "The node told nothing of it."
			: `It last stood at ${said(stands)} (${stands.at}).`;

	const carry: JobCarry = {
		what: () =>
			over
				? undefined
				: ({ kind: WORD_WORK, unit, label, startedAt } satisfies CarriedWord),
		handed: () => end("told"),
	};
	/** Hold the watch as a job, from when word can be promised. */
	const held = (mine: Job): void => {
		job = mine;
		mine.signal.addEventListener("abort", () => end("told"), { once: true });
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
		promise(true);
	};

	/** Whether the watch still goes by the sense it said `mine`th. */
	const fresh = (mine: number): boolean => !over && mine === armed;

	const heardBy = (mine: number): Heard => ({
		taken: () => {
			// Once this pass of the tray is read: what it tells of the
			// change follows in the same pass, and says whether it rests.
			queueMicrotask(() => {
				if (!fresh(mine)) return;
				took = true;
				if (!rested) promiseWord();
			});
		},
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
			stands = told;
			if (!atRest(told)) {
				// It runs: word of its rest can be promised now, where the
				// node had it at rest before.
				if (rested) promiseWord();
				return;
			}
			if (job !== undefined) {
				return finish(
					`Word of ${label} from the machine's node (${told.at}): ${said(told)}. Nothing watches it for this session now: read it once for the rest.`,
				);
			}
			// At rest as the node had it, which may be old: left a while
			// for the node to read it running, then let go.
			rested = true;
			calls.push(
				deps.later(SETTLE_MS, () => {
					if (job === undefined) end("rest");
				}),
			);
		},
		lost: (why) => {
			if (!fresh(mine)) return;
			unsense = undefined;
			// Nothing was promised yet: no node here tells, or it refused,
			// or the watcher went while the change rested.
			if (job === undefined) return end(took ? "rest" : "untold");
			leftAlone(why);
		},
	});

	/** With no watcher: look for one for a while, then say nothing tells. */
	function leftAlone(why: string): void {
		const until = deps.now() + REARM_MS;
		const look = (): void => {
			if (arm() === undefined) return;
			if (deps.now() >= until) {
				finish(
					`Nothing on this machine tells of ${label} any more (${cutWhole(oneLine(why), WHY_MOST)}). ${lastStood()} Read it yourself when it matters.`,
				);
				return;
			}
			unlook = deps.later(REARM_EVERY_MS, look);
		};
		unlook = deps.later(REARM_EVERY_MS, look);
	}

	/** Say the sense through the watcher there is now; why not, where it can't be. */
	function arm(): string | undefined {
		const watcher = find();
		if (watcher === undefined) return "this session has no sense watcher";
		armed += 1;
		const stop = watcher.watch(changeSense(unit), heardBy(armed));
		if (typeof stop === "string") return stop;
		unsense = stop;
		return undefined;
	}

	const refused = arm();
	if (refused !== undefined) {
		if (job === undefined) return refused;
		// Carried here with word promised: left a while, then said.
		leftAlone(refused);
	}
	if (job === undefined) {
		calls.push(
			deps.later(TAKEN_WAIT_MS, () => {
				if (!took) end("untold");
			}),
		);
	}

	return {
		unit,
		promised,
		carry,
		note: () =>
			job === undefined || unsense === undefined
				? undefined
				: `[harness] This session has read the state of ${label} more than once in ten minutes. The machine's node now watches it for this session (job ${job.id}): word comes as a message, as a background command's result does, once it comes to rest, with its checks settled or the change merged, closed or out of the merge queue. ${stands === undefined ? "The node reads it within a minute or two." : `As the node last read it (${stands.at}): ${said(stands)}.`} There is no need to read it again to wait: carry on with other work, or end the turn.`,
		ended: () => over,
		rearm: (watcher) => {
			if (over) return;
			find = watcher;
			unsense?.();
			unsense = undefined;
			unlook?.();
			if (arm() !== undefined && job !== undefined) {
				leftAlone("this session's watcher went");
			}
		},
	};
}

/** Whether carried work is a watch for word this version can read. */
function isCarriedWord(work: CarriedWork): work is CarriedWord {
	return (
		work.kind === WORD_WORK &&
		typeof work.unit === "string" &&
		typeof work.label === "string" &&
		typeof work.startedAt === "number"
	);
}

/**
 * Watch on, here, for the word a move carried in, under the job it had
 * and to the two hours it started with; nothing when the work is not a
 * watch this version can read. `held` is given the watch once it runs,
 * and `ended` why once it is over.
 */
export function takeUpWord(
	work: CarriedWork,
	deps: WordDeps,
	held: (word: Word) => void,
	ended: (unit: string, why: WordEnd) => void,
): Taking | undefined {
	if (!isCarriedWord(work)) return undefined;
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
			const watching = watchWord(
				{ unit: work.unit, label: work.label },
				deps,
				(why) => ended(work.unit, why),
				{ job, startedAt: work.startedAt },
			);
			// With a job in hand a watch is never refused: it says so itself.
			if (typeof watching === "string") return;
			word = watching;
			held(watching);
		},
	};
}
