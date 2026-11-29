/**
 * How long each act of a carry took, step by step, for `mycelium
 * timings` to read: one JSON line an act, appended to the day's log at
 * `$XDG_STATE_HOME/mycelium/timings/<local date>.jsonl` (mycelium's
 * PROTOCOL.md, 'How Long Each Act Took').
 *
 * A line goes in one append of under 4096 bytes, so lines other acts
 * append at the same moment never interleave with it; one too long is
 * cut, dropping steps from its end, rather than written whole. The
 * folder is made where it is missing but never listed or pruned, since
 * the node prunes it; and a line that can't be written never fails the
 * carry it times.
 */

import { closeSync, mkdirSync, openSync, writeSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** A line's bytes, its newline among them, are fewer than this. */
const LINE_BYTES_UNDER = 4096;

/** The step a cut line ends with, standing for the steps it dropped. */
const CUT = "cut";

/**
 * What an act that threw before any step finished failed at, since it
 * went no further than its start.
 */
const START = "start";

/** Time as a stopwatch reads it, in milliseconds since the epoch. */
export interface Reading {
	now(): number;
}

/** One step of an act and the milliseconds it took. */
export interface Step {
	readonly step: string;
	readonly ms: number;
}

/**
 * One act timed: when it finished, in milliseconds since the epoch, how
 * long it took all told, each step in the order it finished, and, where
 * it failed, the step it failed at.
 */
export interface Timed {
	readonly at: number;
	readonly ms: number;
	readonly steps: readonly Step[];
	readonly failed?: string;
}

/**
 * Which act a line times and of what: `subject` is a session's id, or
 * the quest's where no one session is carried; `from` is this machine,
 * as `thisMachine` names it, and `to` the other one, where it is known.
 */
export interface Act {
	readonly act: "handover" | "arrive";
	readonly subject: string;
	readonly from: string;
	readonly to?: string;
}

/** Times an act's steps one after another, from when it was started. */
export interface Stopwatch {
	/**
	 * Runs `work` as the step `step`, timed from when the step before it
	 * finished; where it throws, the act failed there and the throw goes on.
	 */
	step<T>(step: string, work: () => T | Promise<T>): Promise<T>;
	/** Says the act failed at `step`; only the first step said is kept. */
	fail(step: string): void;
	/**
	 * Says the act threw outside every step, so it failed at the last
	 * step that finished, the one it went no further than, or at its start
	 * where none had; a failure already said is kept.
	 */
	thrown(): void;
	/** The act as timed so far, finished now. */
	stop(): Timed;
}

/** A stopwatch started now, reading `clock`. */
export function stopwatch(clock: Reading): Stopwatch {
	const start = clock.now();
	let lap = start;
	const steps: Step[] = [];
	let failed: string | undefined;
	const fail = (step: string) => {
		failed ??= step;
	};
	return {
		step: async (step, work) => {
			try {
				return await work();
			} catch (error) {
				fail(step);
				throw error;
			} finally {
				const now = clock.now();
				steps.push({ step, ms: now - lap });
				lap = now;
			}
		},
		fail,
		thrown: () => fail(steps.at(-1)?.step ?? START),
		stop: () => {
			const at = clock.now();
			return {
				at,
				ms: at - start,
				steps: [...steps],
				...(failed === undefined ? {} : { failed }),
			};
		},
	};
}

/**
 * Runs `act` on a stopwatch started now, reading `clock`, and hands
 * `timed` what it timed however it ends: thrown, failed, or answering
 * what `timesIt` takes, by default anything. A throw outside every step
 * fails the act as {@link Stopwatch.thrown} says. A `timed` that throws
 * is let go, so timing an act never changes how it ends.
 */
export async function timedAct<T>(
	clock: Reading,
	timed: (timed: Timed) => void,
	act: (watch: Stopwatch) => Promise<T>,
	timesIt: (answer: T) => boolean = () => true,
): Promise<T> {
	const watch = stopwatch(clock);
	let times = true;
	try {
		const answer = await act(watch);
		times = timesIt(answer);
		return answer;
	} catch (error) {
		watch.thrown();
		throw error;
	} finally {
		const done = watch.stop();
		if (times || done.failed !== undefined) {
			try {
				timed(done);
			} catch {
				// The act went as it went; only how long it took goes unsaid.
			}
		}
	}
}

/**
 * Appends `act`'s line, as `timed` times it, to the timings log of the
 * local date it finished on, under `env`'s `XDG_STATE_HOME`, or `home`'s
 * `.local/state` where that is unset or empty. It says nothing where the
 * line can't be written, since timing a carry must never fail it.
 */
export function appendTiming(
	act: Act,
	timed: Timed,
	env: NodeJS.ProcessEnv = process.env,
	home: string = homedir(),
): void {
	try {
		const line = lineOf(act, timed);
		if (line === undefined) return;
		const logs = join(
			env.XDG_STATE_HOME || join(home, ".local", "state"),
			"mycelium",
			"timings",
		);
		mkdirSync(logs, { recursive: true });
		const log = openSync(join(logs, `${localDate(timed.at)}.jsonl`), "a");
		try {
			writeSync(log, line);
		} finally {
			closeSync(log);
		}
	} catch {
		// The carry went as it went; only how long it took goes unsaid.
	}
}

/**
 * The line, its newline and all, cut to fewer than
 * {@link LINE_BYTES_UNDER} bytes by dropping steps from its end; or
 * nothing where even a line with none is too long.
 */
function lineOf(act: Act, timed: Timed): string | undefined {
	for (let kept = timed.steps.length; kept >= 0; kept--) {
		const line = `${JSON.stringify(fieldsOf(act, timed, kept))}\n`;
		if (Buffer.byteLength(line) < LINE_BYTES_UNDER) return line;
	}
	return undefined;
}

/**
 * The line's fields in the order the protocol gives them, keeping the
 * first `kept` steps and ending with a cut one for the time of the rest.
 */
function fieldsOf(act: Act, timed: Timed, kept: number) {
	const dropped = timed.steps.slice(kept);
	const steps =
		dropped.length === 0
			? timed.steps
			: [
					...timed.steps.slice(0, kept),
					{ step: CUT, ms: dropped.reduce((all, one) => all + one.ms, 0) },
				];
	return {
		at: new Date(timed.at).toISOString(),
		act: act.act,
		subject: act.subject,
		from: act.from,
		...(act.to === undefined ? {} : { to: act.to }),
		...(timed.failed === undefined ? {} : { failed: timed.failed }),
		ms: Math.round(timed.ms),
		steps: steps.map(({ step, ms }) => ({ step, ms: Math.round(ms) })),
	};
}

/** The local date of `at`, as YYYY-MM-DD. */
function localDate(at: number): string {
	const day = new Date(at);
	const twoDigits = (part: number) => String(part).padStart(2, "0");
	return `${day.getFullYear()}-${twoDigits(day.getMonth() + 1)}-${twoDigits(day.getDate())}`;
}
