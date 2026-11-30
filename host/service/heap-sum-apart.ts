/**
 * Running a heap snapshot's sum in a node process of its own, as
 * heap-snapshot.ts does: started from this process's node with a
 * bounded heap and no environment, where heap-sum-place.ts says, ended
 * at its limit or with this process, and settled with how it ended.
 * Kept apart from heap-summary.ts, which reads a snapshot, since how a
 * sum is run (its place, its limits, its fallback) changes for reasons
 * of its own. The process it starts runs heap-summary.ts as a program.
 */

import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { withPi } from "../../lib/internal/process/stays-with-pi.ts";
import {
	type SumSetting,
	type SumStart,
	scopeRefusal,
	sumSettingHere,
	sumStart,
} from "./heap-sum-place.ts";
import {
	OWNER_ENDED,
	partOf,
	REASON_CHARS,
	SUM_LIMIT_MS,
	writeSumFailure,
} from "./heap-summary.ts";

/** The heap a summing process may take, in MiB, whatever the snapshot's size. */
const SUM_HEAP_MIB = 2048;
/** The program a summing process runs. */
const SUMMING_PROGRAM = join(import.meta.dirname, "heap-summary.ts");

/**
 * Why a summing process that ended as `code` or `signal` says failed:
 * how it ended, then as much of what it said on stderr as is left of
 * REASON_CHARS, from its end. A SIGKILL is how the kernel's OOM killer
 * ends one, and how its limit or a stop does.
 */
export function sumEnding(
	code: number | null,
	signal: string | null,
	said: string,
): string {
	const how = code === null ? `by ${signal}` : `with status ${code}`;
	const head = `the summing process ended ${how}: `;
	const told = said.trim() || "it said nothing";
	return `${head}${told.slice(-(REASON_CHARS - head.length))}`;
}

/** What says the process a sum runs from is exiting: the process itself, unless given. */
export interface Exits {
	once(event: "exit", listener: () => void): unknown;
	off(event: "exit", listener: () => void): unknown;
}

/** How a summing process is run, unless as sumApart runs one. */
export interface SumLimits {
	/** How long it may run before it is ended; SUM_LIMIT_MS unless given. */
	readonly limitMs?: number;
	/** What says the process that started it exits; the process unless given. */
	readonly exits?: Exits;
	/** Where it may run, as heap-sum-place.ts reads it; this process's unless given. */
	readonly setting?: SumSetting;
	/** Where it says a sum ran directly, and why; nowhere unless given. */
	readonly say?: (line: string) => void;
}

/**
 * Sum the snapshot at `raw` into `into` in a node process of its own,
 * started from this one's node with a heap of at most SUM_HEAP_MIB and
 * no environment, and settle once it has ended: rejected with how it
 * ended and what it said on stderr when it fails, or, once it runs past
 * its limit, when it is ended, saying so. It settles only once it has
 * exited, so a failure written then never races a summary it was
 * still writing. One still running as this process exits is ended with
 * it, and why is written where its summary would be, since nothing here
 * runs after; a kill this process can't hear, SIGKILL or the OOM killer,
 * leaves the sum's scope to end it, bound as it is to this process's
 * service, or at its RuntimeMaxSec. It runs where heap-sum-place.ts
 * says: a scope of its own beside this process's unit, so its memory is
 * never the conversation's, or directly when systemd-run says it
 * couldn't make that scope.
 */
export async function sumApart(
	raw: string,
	into: string,
	limits: SumLimits = {},
): Promise<void> {
	const limitMs = limits.limitMs ?? SUM_LIMIT_MS;
	const start = sumStart(
		process.execPath,
		[
			`--max-old-space-size=${SUM_HEAP_MIB}`,
			"--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
			SUMMING_PROGRAM,
			raw,
			into,
		],
		{ heapMib: SUM_HEAP_MIB, limitMs },
		limits.setting ?? sumSettingHere(),
	);
	const exits = limits.exits ?? process;
	const ending = await scopedOrDirect(
		start,
		(how) => sumRun(how, into, limitMs, exits),
		(why) =>
			limits.say?.(
				`A heap sum of ${raw} runs directly, beside its conversation, since its scope couldn't be made: ${why}`,
			),
	);
	if (ending.code === 0) return;
	// One ended at its limit says so first, then how it ended and what it
	// said, as any failed sum does (F7 on #2515).
	const how = sumEnding(ending.code, ending.signal, ending.said);
	throw new Error(ending.ended === undefined ? how : `${ending.ended}; ${how}`);
}

/**
 * Run `start` with `run`, then, when it had a scope that systemd-run
 * couldn't make or that wouldn't start at all, its direct start, telling
 * `fellBack` why first (F13, F18 on #2527). A scoped sum that ran and
 * failed is never run again.
 */
async function scopedOrDirect(
	start: SumStart,
	run: (how: SumStart) => Promise<SumRunEnding>,
	fellBack: (why: string) => void,
): Promise<SumRunEnding> {
	const { direct } = start;
	if (direct === undefined) return run(start);
	let scoped: SumRunEnding;
	try {
		scoped = await run(start);
	} catch (error) {
		// systemd-run that won't start makes no scope; the sum runs directly.
		sayingSafely(fellBack, `systemd-run wouldn't start: ${messageOf(error)}`);
		return run(direct);
	}
	const refusal =
		scoped.code !== 0 && scoped.ended === undefined
			? scopeRefusal(scoped.opened)
			: undefined;
	if (refusal === undefined) return scoped;
	sayingSafely(fellBack, refusal);
	return run(direct);
}

/** Tell `fellBack` why, never letting a journal that throws stop the sum (F9). */
function sayingSafely(fellBack: (why: string) => void, why: string): void {
	try {
		fellBack(why);
	} catch {
		// A line the journal couldn't take is one fewer said, never a lost sum.
	}
}

/** What `error` says, whatever was thrown. */
function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/** How one summing process ended. */
interface SumRunEnding {
	readonly code: number | null;
	readonly signal: string | null;
	/** The end of what it said on stderr. */
	readonly said: string;
	/**
	 * How what it said on stderr opened, which a refusal is read from,
	 * however much it said after (F2 on #2533).
	 */
	readonly opened: string;
	/** Why this ended it, when it did. */
	readonly ended: string | undefined;
}

/**
 * Run one summing process as `start` says, ending it at `limitMs` or as
 * `exits` says this process exits, and settle once it has exited with
 * how it ended; rejected only when it can't be started.
 */
function sumRun(
	start: SumStart,
	into: string,
	limitMs: number,
	exits: Exits,
): Promise<SumRunEnding> {
	return new Promise((resolve, reject) => {
		const child = withPi(() =>
			spawn(start.command, start.args, {
				env: start.env,
				stdio: ["ignore", "ignore", "pipe"],
			}),
		);
		let said = "";
		let opened = "";
		child.stderr.setEncoding("utf8");
		child.stderr.on("data", (text: string) => {
			said = `${said}${text}`.slice(-REASON_CHARS);
			if (opened.length < REASON_CHARS)
				opened = `${opened}${text}`.slice(0, REASON_CHARS);
		});
		// Why this ended it, once it has.
		let ended: string | undefined;
		const limit = setTimeout(() => {
			ended = `summing took longer than ${limitMs} ms, so it was ended`;
			child.kill("SIGKILL");
		}, limitMs);
		const exiting = () => {
			child.kill("SIGKILL");
			try {
				writeSumFailure(OWNER_ENDED, into);
			} catch {
				// The process exits whatever this couldn't write.
			}
		};
		exits.once("exit", exiting);
		const settle = () => {
			clearTimeout(limit);
			exits.off("exit", exiting);
		};
		child.on("error", (error) => {
			settle();
			reject(error);
		});
		child.on("close", (code, signal) => {
			settle();
			try {
				// What a sum killed as it wrote left aside.
				rmSync(partOf(into, "summed"), { force: true });
			} catch {
				// Left for the next write there, which removes it first, so the
				// sum still settles rather than throwing out of this event.
			}
			resolve({ code, signal, said, opened, ended });
		});
	});
}
