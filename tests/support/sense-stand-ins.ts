/**
 * Stand-ins for the tests of a watch for word of a unit: a watcher a
 * case tells by hand, a job host that keeps what was started and said,
 * and a clock whose timers a case runs.
 */

import type {
	Job,
	JobHost,
	JobOutcome,
	JobSpec,
} from "../../lib/jobs/index.ts";
import { type JobStop, jobStopReason } from "../../lib/jobs/index.ts";
import type { Heard, SenseWatcher } from "../../lib/mesh/sense-watch.ts";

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

/** The watch asked for last. */
export function latest(senses: ReturnType<typeof standInWatcher>): Watched {
	const watched = senses.watches.at(-1);
	if (watched === undefined) throw new Error("no sense was said");
	return watched;
}
