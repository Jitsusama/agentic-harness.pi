/**
 * Stand-ins for the tests of a watch for word of a change: a watcher a
 * case tells by hand, a job host that keeps what was started and said,
 * a clock whose timers a case runs, and a watch begun over the three.
 */

import { watchWord } from "../../../extensions/change-read-interceptor/word.ts";
import type {
	Job,
	JobHost,
	JobOutcome,
	JobSpec,
} from "../../../lib/jobs/index.ts";
import { type JobStop, jobStopReason } from "../../../lib/jobs/index.ts";
import type { Heard, SenseWatcher } from "../../../lib/mesh/sense-watch.ts";
import type { Sensed } from "../../../lib/mesh/sensed.ts";
import type { WordEnd } from "../../../lib/mesh/unit-word.ts";

/** World's change these tests watch. */
export const UNIT = "changes/delta/shop/world/12";

/** The change as its reads name it. */
export const READ = { unit: UNIT, label: "shop/world#12" };

/** One watch a stand-in watcher was asked for. */
export interface Watched {
	readonly said: string;
	readonly heard: Heard;
	stopped: boolean;
}

/** A watcher that keeps each watch asked of it, told by the case. */
export function standInWatcher() {
	const watches: Watched[] = [];
	let refusal: string | undefined;
	const watcher: SenseWatcher = {
		watch(said, heard) {
			if (refusal !== undefined) return refusal;
			const watched: Watched = { said, heard, stopped: false };
			watches.push(watched);
			return () => {
				watched.stopped = true;
			};
		},
		reads: () => false,
	};
	return {
		watcher,
		watches,
		/** The watches not stopped. */
		live: () => watches.filter((one) => !one.stopped),
		/** Refuse every watch from now on, saying `why`. */
		refuses: (why: string | undefined) => {
			refusal = why;
		},
	};
}

/** How a change stands, as a case says it. */
export interface Stood {
	readonly checks?: string;
	readonly state?: string;
	readonly queue?: string;
	/** The seconds of the minute the node took it at. */
	readonly at?: number;
	/** Read since the want, so every field is named as changed. */
	readonly since?: boolean;
	/** The change told of, where it is another than `UNIT`. */
	readonly unit?: string;
}

/** A record telling how a change stands: the one at `UNIT`, unless said. */
export function record(stood: Stood = {}): Sensed {
	const fields = {
		checks: [stood.checks ?? "pending"],
		state: [stood.state ?? "open"],
		queue: [stood.queue ?? "none"],
	};
	return {
		want: "sense@2026-12-05T17:00:00.000Z",
		state: "taken",
		seq: 1,
		told: [
			{
				unit: stood.unit ?? UNIT,
				at: `2026-12-05T17:00:${String(stood.at ?? 0).padStart(2, "0")}Z`,
				changed: stood.since ? Object.keys(fields) : [],
				fields,
			},
		],
		unread: 0,
	};
}

/**
 * Tell `watched` how the node already had the change, as a want newly
 * taken is told: nothing named as changed. Answers once what follows
 * has run.
 */
export async function passes(watched: Watched, stood: Stood): Promise<void> {
	watched.heard.word(record(stood));
	await Promise.resolve();
}

/** Tell `watched` what the node read of the change since its want. */
export function moves(watched: Watched, stood: Stood): void {
	watched.heard.word(record({ since: true, ...stood }));
}

/** A job host that keeps what was started, and what each job said. */
export function standInJobs() {
	const started: JobSpec[] = [];
	const outcomes: JobOutcome[] = [];
	const controllers: AbortController[] = [];
	const adopt = (id: string): Job => {
		const controller = new AbortController();
		controllers.push(controller);
		return {
			id,
			signal: controller.signal,
			finish: (outcome) => outcomes.push(outcome),
			onDelivered: () => {},
			withdraw: () => false,
		};
	};
	const host: JobHost = {
		start(spec) {
			started.push(spec);
			return adopt(`j${started.length}`);
		},
	};
	return {
		host,
		started,
		outcomes,
		/** A job as a host gives one to carried work, under the id it had. */
		adopt,
		/** Stop every job, as the person does unless `by` says who. */
		stop: (by: JobStop = "person") => {
			for (const controller of controllers) {
				controller.abort(jobStopReason(by));
			}
		},
	};
}

/** A clock a case moves, running the timers that come due. */
export function standInClock(from = Date.parse("2026-12-05T17:00:00Z")) {
	let now = from;
	const timers: { at: number; fn: () => void }[] = [];
	return {
		now: () => now,
		later: (ms: number, fn: () => void) => {
			const timer = { at: now + ms, fn };
			timers.push(timer);
			return () => {
				const at = timers.indexOf(timer);
				if (at >= 0) timers.splice(at, 1);
			};
		},
		/** Let `ms` pass, running each timer as its time comes. */
		advance: (ms: number) => {
			const until = now + ms;
			for (;;) {
				timers.sort((a, b) => a.at - b.at);
				const next = timers[0];
				if (next === undefined || next.at > until) break;
				timers.shift();
				now = next.at;
				next.fn();
			}
			now = until;
		},
		/** How many timers wait. */
		waiting: () => timers.length,
	};
}

/** A watch over stand-ins, keeping why it ended. */
export function watching(over: { jobs?: boolean } = {}) {
	const senses = standInWatcher();
	const jobs = standInJobs();
	const clock = standInClock();
	const ends: WordEnd[] = [];
	const deps = {
		watcher: () => senses.watcher,
		jobs: () => (over.jobs === false ? undefined : jobs.host),
		now: clock.now,
		later: clock.later,
	};
	const begin = () => watchWord(READ, deps, (why) => ends.push(why));
	return { senses, jobs, clock, ends, deps, begin };
}

/** A watch that must begin, and the one watch it asked for. */
export function begun(stage: ReturnType<typeof watching>) {
	const word = stage.begin();
	if (typeof word === "string") throw new Error(`not watched: ${word}`);
	const [watched] = stage.senses.watches;
	if (watched === undefined) throw new Error("no sense was said");
	return { word, watched };
}

/** A watch the node told of with its checks running, so word is promised. */
export async function promised(stage: ReturnType<typeof watching>, at = 0) {
	const { word, watched } = begun(stage);
	moves(watched, { checks: "pending", at });
	if (!(await word.promised)) throw new Error("no word was promised");
	return { word, watched };
}

/** The watch asked for last. */
export function latest(senses: ReturnType<typeof standInWatcher>): Watched {
	const watched = senses.watches.at(-1);
	if (watched === undefined) throw new Error("no sense was said");
	return watched;
}
