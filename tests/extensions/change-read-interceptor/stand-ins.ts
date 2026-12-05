/**
 * Stand-ins for the tests of a watch for word of a change: a watcher a
 * case tells by hand, a job host that keeps what was started and said,
 * and a clock whose timers a case runs.
 */
import type {
	Job,
	JobHost,
	JobOutcome,
	JobSpec,
} from "../../../lib/jobs/index.ts";
import { jobStopReason } from "../../../lib/jobs/index.ts";
import type { Heard, SenseWatcher } from "../../../lib/mesh/sense-watch.ts";
import type { Sensed } from "../../../lib/mesh/sensed.ts";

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
}

/** A record telling how the change at `UNIT` stands. */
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
				unit: UNIT,
				at: `2026-12-05T17:00:${String(stood.at ?? 0).padStart(2, "0")}Z`,
				changed: stood.since ? Object.keys(fields) : [],
				fields,
			},
		],
		unread: 0,
	};
}

/**
 * Tell `watched` what one pass over the tray would: that the node took
 * its want and, with `stood`, how the change stands. Answers once what
 * follows a pass has run.
 */
export async function passes(watched: Watched, stood?: Stood): Promise<void> {
	watched.heard.taken?.();
	if (stood !== undefined) watched.heard.word(record(stood));
	await Promise.resolve();
}

/** Tell `watched` of a move, as a later pass over the tray would. */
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
		/** Stop every job, as the person does. */
		stop: () => {
			for (const controller of controllers) {
				controller.abort(jobStopReason("person"));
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
