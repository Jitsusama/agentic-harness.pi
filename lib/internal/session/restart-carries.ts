/**
 * A plain pi starting again on the log it runs on takes its bash calls
 * with it.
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
 * place opens the same log a moment later, so the same carry serves.
 * No move note is written, since a host adopts a session by one.
 *
 * Two things join the park watch, which decides the start, to the job
 * workflow, which carries at the quit:
 *
 * - An ask on the bus. The watch lets a call go only where the job
 *   workflow on its bus answers that it carries at a start again. One
 *   loaded from before this answers nothing, so its calls hold the
 *   start as they did: a quit there would stop them and say nothing.
 * - A mark on the process, naming the log its exit starts again on,
 *   set as the watch arms that exit. Nothing takes the armed exit
 *   back, so nothing takes the mark back: every later quit of the
 *   process starts that log again, a second on or an hour, through a
 *   reload too, and each carries. It is kept on the process, not on a
 *   clock, since a slow shutdown or a clock stepped back would
 *   otherwise stop the calls unsaid and start again all the same.
 */

import type { EventBus } from "@earendil-works/pi-coding-agent";
import { processGlobal } from "../process/process-global.ts";
import { isRecord } from "../record.ts";

/** Asked by the park watch before it lets a session's calls go. */
const RESTART_CARRIES = "session:restart-carries:v1";

/**
 * Whether somebody on `bus` carries `session`'s bash calls at a start
 * again: answered before `emit` returns, so nobody there reads as no.
 */
export function restartCarried(
	bus: Pick<EventBus, "emit">,
	session: string,
): boolean {
	const ask = { session, carried: false };
	bus.emit(RESTART_CARRIES, ask);
	return ask.carried === true;
}

/**
 * Answer the watch's ask for each session `carries` says yes to.
 * Returns a disposer.
 */
export function answerRestartCarries(
	bus: Pick<EventBus, "on">,
	carries: (session: string) => boolean,
): () => void {
	return bus.on(RESTART_CARRIES, (data) => {
		if (!isRecord(data) || typeof data.session !== "string") return;
		if (carries(data.session)) data.carried = true;
	});
}

const starting = processGlobal<{ readonly logs: Set<string> }>(
	"agentic-harness.session.restart-carries",
	() => ({ logs: new Set() }),
);

/** Mark that this process's exit starts pi again on `log`. */
export function startsAgainOn(log: string): void {
	starting.logs.add(log);
}

/**
 * Whether a quit of the session writing `log` is one that starts it
 * again on that log: this process's exit was armed to.
 */
export function quitsToStartAgain(log: string | undefined): boolean {
	return log !== undefined && starting.logs.has(log);
}
