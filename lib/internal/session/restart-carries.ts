/**
 * The word a plain pi's park watch says as it starts its session again
 * on the log it runs on: the bash calls it has out go with it.
 *
 * A start again used to wait out every job, since a quit stops what it
 * started. On 9 December three sessions on one machine ran code ten to
 * seventeen hours old: each kept a command of its own out, laid again
 * each time the last ended, so the start their moved links asked for
 * was refused every ten minutes and would have been for good.
 *
 * A bash call already outlives a move to a host: the job workflow lets
 * it go unstopped as its session quits, names it in the log, and takes
 * it up under its own id as the log is opened again. A start again in
 * place opens the same log a moment later, so the same carry serves:
 * the watch says this word once it has decided to go, and the job
 * workflow, hearing it, carries at the quit that follows. No move note
 * is written, since a host adopts a session by one.
 *
 * The word is good for a minute. A quit it wasn't said for, as one its
 * person asks for long after a start again that never ended the
 * process, stops its jobs as before.
 */

import type { EventBus } from "@earendil-works/pi-coding-agent";
import { isRecord } from "../record.ts";

/** Said by the park watch as it starts a session again on its own log. */
const RESTART_CARRIES = "session:restart-carries:v1";

/** How long after the word a quit is taken as the start again's. */
export const RESTART_CARRIES_FOR_MS = 60_000;

/** A session starting again on its own log, and when it said so. */
export interface RestartCarries {
	readonly session: string;
	/** When it was said, in milliseconds. */
	readonly at: number;
}

/** Say on `bus` that `session` starts again on its own log now. */
export function sayRestartCarries(
	bus: Pick<EventBus, "emit">,
	session: string,
	now: number = Date.now(),
): void {
	const said: RestartCarries = { session, at: now };
	bus.emit(RESTART_CARRIES, said);
}

/** Hear each session saying it starts again. Returns a disposer. */
export function onRestartCarries(
	bus: Pick<EventBus, "on">,
	listener: (said: RestartCarries) => void,
): () => void {
	return bus.on(RESTART_CARRIES, (data) => {
		if (!isRecord(data)) return;
		const { session, at } = data;
		if (typeof session === "string" && typeof at === "number")
			listener({ session, at });
	});
}

/**
 * Whether a quit of `session` at `now` is the start again `said` told
 * of: the same session, said within the minute before.
 */
export function quitsToStartAgain(
	said: RestartCarries | string | undefined,
	session?: string,
	now: number = Date.now(),
): boolean {
	// Asked by log: nothing marks one yet.
	if (typeof said === "string") return false;
	return (
		said !== undefined &&
		session !== undefined &&
		said.session === session &&
		now >= said.at &&
		now - said.at < RESTART_CARRIES_FOR_MS
	);
}

/** Whether somebody on `bus` carries at a start again: not asked yet. */
export function restartCarried(
	_bus: Pick<EventBus, "emit">,
	_session: string,
): boolean {
	return true;
}

/** Answer the watch's ask: not asked yet. Returns a disposer. */
export function answerRestartCarries(
	_bus: Pick<EventBus, "on">,
	_carries: (session: string) => boolean,
): () => void {
	return () => {};
}

/** Mark that this process's exit starts pi again on a log: not yet. */
export function startsAgainOn(_log: string): void {}
