/**
 * What a session waits on: the jobs it has running, with since when and,
 * for a command with a time limit, until when, as its running note
 * writes them (job-workflow's running.ts).
 *
 * The job host says them on the bus each time it writes or takes back a
 * session's note, and answers a start that asks, so the session's peer
 * can say them in its presence (`waits`), which crosses a link whole: a
 * node judging whether a lane on another machine is idle reads them
 * there. Neither side imports the other.
 */

import type { EventBus } from "@earendil-works/pi-coding-agent";

/** One job a session waits on. */
export interface JobWait {
	/** The job's id, as the job list names it. */
	readonly job: string;
	readonly label: string;
	/** When its work started, as an ISO string. */
	readonly since?: string;
	/** When its time limit ends it, as an ISO string, where it has one. */
	readonly until?: string;
}

/** What a session waits on, as one saying of it. */
export interface SessionWaits {
	readonly session: string;
	/** Every job it has running; none once nothing runs. */
	readonly waits: readonly JobWait[];
}

/** Said on the bus each time a session's running jobs are noted. */
const JOBS_WAITS = "jobs:waits:v1";

/**
 * Asked with a session and a callback, which the host noting that
 * session's jobs answers into before `emit` returns.
 */
const JOBS_WAITS_ASK = "jobs:waits-ask:v1";

/** Whether a value is a job wait, as this version says one. */
export function isJobWait(value: unknown): value is JobWait {
	if (typeof value !== "object" || value === null) return false;
	const { job, label, since, until } = value as Record<string, unknown>;
	return (
		typeof job === "string" &&
		typeof label === "string" &&
		(since === undefined || typeof since === "string") &&
		(until === undefined || typeof until === "string")
	);
}

/** Whether a payload says a session's waits, as this version says them. */
function isSessionWaits(data: unknown): data is SessionWaits {
	if (typeof data !== "object" || data === null) return false;
	const { session, waits } = data as Record<string, unknown>;
	return (
		typeof session === "string" &&
		Array.isArray(waits) &&
		waits.every(isJobWait)
	);
}

/** Say what a session waits on now. */
export function sayWaits(
	bus: Pick<EventBus, "emit">,
	said: SessionWaits,
): void {
	bus.emit(JOBS_WAITS, said);
}

/** Hear what each session waits on as it changes. Returns a disposer. */
export function onWaits(
	bus: EventBus,
	listener: (said: SessionWaits) => void,
): () => void {
	return bus.on(JOBS_WAITS, (data) => {
		if (isSessionWaits(data)) listener(data);
	});
}

/** What a start's ask carries: its session, and where to answer. */
interface WaitsAsk {
	readonly session: string;
	readonly answer: (waits: readonly JobWait[]) => void;
}

/** Whether a payload is an ask to answer into. */
function isWaitsAsk(data: unknown): data is WaitsAsk {
	if (typeof data !== "object" || data === null) return false;
	const { session, answer } = data as Record<string, unknown>;
	return typeof session === "string" && typeof answer === "function";
}

/**
 * What `session` waits on, found now, or nothing when no host answers
 * for it, as before the job workflow has started.
 */
export function waitsOf(
	bus: Pick<EventBus, "emit">,
	session: string,
): readonly JobWait[] | undefined {
	let found: readonly JobWait[] | undefined;
	const ask: WaitsAsk = {
		session,
		answer: (waits) => {
			if (waits.every(isJobWait)) found ??= waits;
		},
	};
	bus.emit(JOBS_WAITS_ASK, ask);
	return found;
}

/**
 * Answer an ask for a session's waits with what `waits` gives for it,
 * leaving unanswered a session it gives nothing for. Returns a disposer.
 */
export function answerWaits(
	bus: EventBus,
	waits: (session: string) => readonly JobWait[] | undefined,
): () => void {
	return bus.on(JOBS_WAITS_ASK, (data) => {
		if (!isWaitsAsk(data)) return;
		const known = waits(data.session);
		if (known !== undefined) data.answer(known);
	});
}
