/**
 * The jobs a session is holding: running, finished and waiting to be
 * said, or said and gone.
 *
 * A job is held from `start` until its result is in the session, so its
 * producer can keep showing progress until then and the person can see
 * it in the list. The registry owns each job's stop, so stopping the
 * session stops everything it started.
 */

import {
	type CarriedWork,
	type Job,
	type JobFinished,
	type JobHold,
	type JobHost,
	type JobOutcome,
	type JobSpec,
	jobStopReason,
	type RunningJob,
} from "../../lib/jobs/index.ts";
import type { JobResult } from "./outbox.ts";

/**
 * The most of a summary said to the model. A producer puts the whole
 * output somewhere and names it in the summary; this bounds one that
 * did not.
 */
export const MAX_SUMMARY_CHARS = 4_000;

/** One job as the list shows it. */
export interface JobEntry {
	readonly id: string;
	readonly spec: JobSpec;
	readonly state: "running" | "finished";
	/**
	 * When this registry opened it, in ms: kept as the registry is handed
	 * on at a reload or a rollover, so its work's start survives both.
	 */
	readonly startedAt: number;
}

/** A running job handed to another process, as that process takes it up. */
export interface CarriedJob {
	readonly id: string;
	readonly kind: string;
	readonly label: string;
	readonly toolCallId?: string;
	readonly work: CarriedWork;
}

/** The registry, which is also the host producers are handed. */
export interface Jobs extends JobHost {
	list(): readonly JobEntry[];
	/** Stop a job for the person, saying so to the model. */
	stop(id: string): void;
	/**
	 * Stop a job for the agent, whose tool call is told how it went, so
	 * nothing more is said: `stopped`, or why it was not.
	 */
	stopForAgent(id: string): AgentStop;
	/** These results are in the session: tell their producers and let go. */
	delivered(isWaiting: (id: string) => boolean): void;
	/** The session ended: stop everything and accept nothing more. */
	close(): void;
	/** A job under the id `id`, as another process carried it here. */
	adopt(id: string, spec: JobSpec): Job;
	/** Ids another process gave, which new jobs pass so none is said twice. */
	reserve(ids: readonly string[]): void;
	/**
	 * The session moves to another process: hand on every running job that
	 * can be carried, letting it go unstopped, and say what each was.
	 */
	carryOut(): readonly CarriedJob[];
	/**
	 * The running jobs that hold a move, since they can't be carried, or
	 * whose work `carriable` refuses.
	 */
	holds(carriable?: (work: CarriedWork) => boolean): readonly JobHold[];
	/** The jobs whose work is still under way, oldest first. */
	running(): readonly RunningJob[];
}

/** What came of an agent's stop. */
export type AgentStop = "stopped" | "finished" | "unknown";

interface Held {
	readonly spec: JobSpec;
	readonly controller: AbortController;
	readonly listeners: (() => void)[];
	readonly startedAt: number;
	finished: boolean;
}

/** What a finished job says, bounded. */
function bounded(outcome: JobOutcome): string {
	const text = outcome.failed ? `Failed. ${outcome.summary}` : outcome.summary;
	if (text.length <= MAX_SUMMARY_CHARS) return text;
	return `${text.slice(0, MAX_SUMMARY_CHARS)}\n[cut at ${MAX_SUMMARY_CHARS} characters]`;
}

/**
 * A registry whose finished jobs go to `post`, telling `changed` each
 * time. `retract` takes a posted result back if it has not gone out.
 * `ended` hears each job's work end, once, including the jobs a closing
 * session stops, whose results nobody will say. `now` stamps each
 * job's start as it opens.
 */
export function createJobs(
	post: (result: JobResult) => void,
	changed: () => void,
	retract: (jobId: string) => boolean = () => false,
	ended: (finished: JobFinished) => void = () => {},
	now: () => number = Date.now,
): Jobs {
	const held = new Map<string, Held>();
	let next = 1;
	let closed = false;

	const end = (id: string, spec: JobSpec, failed: boolean) => {
		ended({
			jobId: id,
			kind: spec.kind,
			...(spec.toolCallId !== undefined ? { toolCallId: spec.toolCallId } : {}),
			failed,
		});
	};

	const finish = (id: string, outcome: JobOutcome) => {
		const job = held.get(id);
		if (!job || job.finished || closed) return;
		job.finished = true;
		post({ jobId: id, label: job.spec.label, text: bounded(outcome) });
		end(id, job.spec, outcome.failed === true);
		changed();
	};

	const reserve = (ids: readonly string[]) => {
		for (const id of ids) {
			const number = Number(/^j(\d+)$/.exec(id)?.[1]);
			if (Number.isInteger(number)) next = Math.max(next, number + 1);
		}
	};

	const open = (id: string, spec: JobSpec): Job => {
		const controller = new AbortController();
		const job: Held = {
			spec,
			controller,
			listeners: [],
			startedAt: now(),
			finished: false,
		};
		if (closed) controller.abort(jobStopReason("session"));
		else held.set(id, job);
		changed();
		return {
			id,
			signal: controller.signal,
			finish: (outcome) => finish(id, outcome),
			onDelivered: (listener) => {
				job.listeners.push(listener);
			},
			withdraw: () => {
				if (!job.finished || !held.has(id) || !retract(id)) return false;
				held.delete(id);
				// Nothing will be said, so whatever showed it waiting can go.
				for (const listener of job.listeners.splice(0)) listener();
				changed();
				return true;
			},
		};
	};

	return {
		start: (spec) => open(`j${next++}`, spec),
		adopt(id, spec) {
			reserve([id]);
			return open(id, spec);
		},
		reserve,
		carryOut() {
			const carried: CarriedJob[] = [];
			for (const [id, job] of held) {
				if (job.finished) continue;
				const work = job.spec.carry?.what();
				if (work === undefined) continue;
				job.spec.carry?.handed();
				// Let go unstopped and unended: its end is said where it went.
				held.delete(id);
				const { kind, label, toolCallId } = job.spec;
				carried.push({
					id,
					kind,
					label,
					...(toolCallId !== undefined ? { toolCallId } : {}),
					work,
				});
			}
			if (carried.length > 0) changed();
			return carried;
		},
		holds: (carriable = () => true) =>
			[...held]
				.filter(([, job]) => {
					if (job.finished) return false;
					const work = job.spec.carry?.what();
					return work === undefined || !carriable(work);
				})
				.map(([id, job]) => ({
					id,
					kind: job.spec.kind,
					label: job.spec.label,
				})),
		// Held covers both: a job leaves only once its result is said.
		pending: () => held.size,
		running: () =>
			[...held]
				.filter(([, job]) => !job.finished)
				.map(([id, job]) => ({
					id,
					kind: job.spec.kind,
					label: job.spec.label,
				})),
		list: () =>
			[...held].map(([id, job]) => ({
				id,
				spec: job.spec,
				state: job.finished ? "finished" : "running",
				startedAt: job.startedAt,
			})),
		stop(id) {
			const job = held.get(id);
			if (!job || job.finished) return;
			finish(id, { summary: "Stopped by the person before it finished." });
			job.controller.abort(jobStopReason("person"));
		},
		stopForAgent(id) {
			const job = held.get(id);
			if (!job) return "unknown";
			if (job.finished) return "finished";
			// Finished and let go before the abort, so the producer's own
			// finish, arriving once its work is down, is ignored.
			job.finished = true;
			held.delete(id);
			// The work stops first, then whoever holds a lease on it hears it
			// end: a lease let go while the work ran would hand its place on.
			job.controller.abort(jobStopReason("agent"));
			end(id, job.spec, true);
			for (const listener of job.listeners.splice(0)) listener();
			changed();
			return "stopped";
		},
		delivered(isWaiting) {
			for (const [id, job] of held) {
				if (!job.finished || isWaiting(id)) continue;
				held.delete(id);
				for (const listener of job.listeners.splice(0)) listener();
			}
			changed();
		},
		close() {
			closed = true;
			for (const [id, job] of held) {
				job.controller.abort(jobStopReason("session"));
				// Stopped now, and its answer will be ignored, so this is its end.
				if (!job.finished) end(id, job.spec, true);
			}
			held.clear();
		},
	};
}
