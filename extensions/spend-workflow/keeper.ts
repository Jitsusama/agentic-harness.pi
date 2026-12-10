/**
 * Keeping the ledger current without anyone asking, and saying how
 * current it is.
 *
 * Only the `spend` tool indexed, so a day when no session asked left
 * the ledger hours behind, and whatever read it outside pi (the spend
 * cards) showed old figures as if they were today's. Now one idle pi on
 * the machine runs a pass every half hour under a lease, and every pass,
 * the tool's or the keeper's, writes a stamp beside the ledger: when it
 * ran, what it read, and the error when it failed. A reader that finds
 * the stamp old or failed knows not to trust the figures.
 */

import { randomUUID } from "node:crypto";
import {
	closeSync,
	openSync,
	readFileSync,
	rmSync,
	statSync,
	utimesSync,
	writeSync,
} from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { hosted } from "../../lib/core/session/index.ts";
import { stateDir } from "../../lib/internal/paths.ts";
import { writeWhole } from "../../lib/internal/write-whole.ts";
import { PASS_STOPPED } from "./indexer.ts";
import type { IndexOutcome } from "./report.ts";

/** The stamp every pass writes, beside the ledger. */
const STAMP_NAME = "ledger-indexed.json";

/** The ledger, and the write-ahead log SQLite keeps beside it. */
const LEDGER_NAME = "ledger.db";
const WAL_NAME = `${LEDGER_NAME}-wal`;

/**
 * A line for each pass that ended, newest last, beside the stamp. The
 * stamp holds the last pass alone, so what a day of passes read, and
 * what each did to the ledger's file, could not be read afterwards
 * (10 December: a ledger of 9.1 GB with no record of how it grew).
 */
const PASSES_NAME = "ledger-passes.jsonl";

/**
 * The most the kept lines hold: three days of passes half an hour
 * apart at their longest line, and over a week of ordinary ones.
 */
const PASSES_BYTES = 256 * 1024;

/**
 * The most one kept line holds. A pass says why it read each log
 * whole, and after a change to what a scan reads that is every log,
 * so a line has no length of its own; one past this is kept with its
 * lists as counts.
 */
const LINE_BYTES = 16 * 1024;

/** The most of a failure's words a line cut short keeps. */
const CUT_WORDS = 2000;

/**
 * The outcomes and failures that already have a line. A pass under
 * way is handed to every caller that arrives while it runs, and each
 * stamps it as it ends, so a day summed from the lines counted one
 * pass as many as shared it.
 */
const KEPT = new WeakSet<object>();

/** The lease a keeper holds while its pass runs. */
export const LEASE_NAME = "ledger-pass.lease";

/** How old the newest pass may be before the keeper runs another. */
export const PASS_EVERY_MS = 30 * 60_000;

/** How often a keeper looks whether a pass is due. */
const LOOK_EVERY_MS = 5 * 60_000;

/** How long its session must have been still before a keeper runs. */
const STILL_FOR_MS = 2 * 60_000;

/**
 * A lease older than this is taken over whoever holds it. A pass after
 * a day unread took seven minutes, so anything this old is a holder
 * that stopped rather than one still reading.
 */
const LEASE_STALE_MS = 30 * 60_000;

/**
 * How often a holder marks its lease as still held. A pass after the
 * restart of 25 November took 24 minutes, close enough to the half
 * hour that a slower one would be taken over mid-pass, with two
 * writers on the ledger.
 */
const LEASE_RENEW_MS = 5 * 60_000;

/**
 * How long a holder keeps renewing its lease. Renewal proves only that
 * the holder's process runs, not that its pass moves, so a pass still
 * going after this is told it lost the lease and stops, and the lease
 * goes stale half an hour on: five times the longest pass seen.
 */
const LEASE_HOLD_MS = 2 * 60 * 60_000;

/** What the last pass did, as written beside the ledger. */
interface PassStamp {
	/** When the pass ended, as an ISO time. */
	readonly at: string;
	/** Whether it finished. */
	readonly ok: boolean;
	/** The pid that ran it. */
	readonly pid: number;
	/** Who asked: the spend tool, the keeper or the daily measure. */
	readonly by: "tool" | "keeper" | "measure";
	/** How long it took, in seconds. */
	readonly seconds: number;
	/**
	 * The ledger's bytes and its write-ahead log's, each as the pass
	 * began and as it ended; 0 for a file that isn't there or can't
	 * be read.
	 */
	readonly bytes?: {
		readonly ledger: readonly [number, number];
		readonly wal: readonly [number, number];
	};
	/** Logs read and turns new to the ledger, when it finished. */
	readonly scanned?: number;
	readonly inserted?: number;
	/**
	 * The pass's other counts, when it finished: logs found and passed
	 * over, lines read and unreadable, turns already held, calls new and
	 * already held, dropped calls new, bytes of logs read, and the
	 * largest logs read whole. `inserted` counts turns alone, so a pass
	 * that took in calls and no turn read as having taken nothing.
	 */
	readonly files?: number;
	readonly skipped?: number;
	readonly lines?: number;
	readonly unparseable?: number;
	readonly duplicates?: number;
	readonly insertedCalls?: number;
	readonly duplicateCalls?: number;
	readonly insertedDropped?: number;
	readonly bytesRead?: number;
	readonly readWhole?: IndexOutcome["readWhole"];
	/** Of those, how many were read from where the last pass stopped. */
	readonly resumed?: number;
	/** Why each log that carried something was read whole instead. */
	readonly refused?: readonly string[];
	/** Why it failed, when it did. */
	readonly error?: string;
	/**
	 * Why the last pass to listen for other machines couldn't hear
	 * them. Kept here, not by the process that ran the pass, so a report
	 * built on another process's pass says it too, and none goes on
	 * saying a failure a later pass didn't have (round 000037 on #2719,
	 * C). A pass that never listened, or failed before it could, hands
	 * on what the stamp before it said, since it learned nothing of them
	 * (the round on #2720, A: the daily measure's pass dropped it, and
	 * the next report gave stale figures with no word).
	 */
	readonly unheard?: string;
}

function isStamp(value: unknown): value is PassStamp {
	if (typeof value !== "object" || value === null) return false;
	const candidate = value as Record<string, unknown>;
	return (
		typeof candidate.at === "string" &&
		typeof candidate.ok === "boolean" &&
		!Number.isNaN(Date.parse(candidate.at))
	);
}

/** The last pass's stamp in `dir`, or undefined when none reads. */
export function readStamp(dir: string): PassStamp | undefined {
	try {
		const parsed: unknown = JSON.parse(
			readFileSync(join(dir, STAMP_NAME), "utf8"),
		);
		return isStamp(parsed) ? parsed : undefined;
	} catch {
		// No stamp yet, or one cut short: either way no pass is known to
		// have run, which is what an absent stamp says.
		return undefined;
	}
}

/** A file's bytes, or 0 where it isn't there or can't be read. */
function bytesOf(file: string): number {
	try {
		return statSync(file, { throwIfNoEntry: false })?.size ?? 0;
	} catch {
		// There, and not to be read: a pass is not ended over a count.
		return 0;
	}
}

/** The ledger's bytes and its write-ahead log's, in `dir`, as they stand. */
function ledgerBytes(dir: string): { ledger: number; wal: number } {
	return {
		ledger: bytesOf(join(dir, LEDGER_NAME)),
		wal: bytesOf(join(dir, WAL_NAME)),
	};
}

/**
 * The line kept for a pass: its stamp, or past {@link LINE_BYTES} its
 * counts with each list as how many it held, a failure's words cut
 * short, and `cut` as the bytes its whole line had.
 */
function lineOf(whole: PassStamp): string {
	const line = `${JSON.stringify(whole)}\n`;
	const bytes = Buffer.byteLength(line);
	if (bytes <= LINE_BYTES) return line;
	const { refused, readWhole, error, unheard, ...counts } = whole;
	return `${JSON.stringify({
		...counts,
		...(refused === undefined ? {} : { refused: refused.length }),
		...(readWhole === undefined ? {} : { readWhole: readWhole.length }),
		...(error === undefined ? {} : { error: error.slice(0, CUT_WORDS) }),
		...(unheard === undefined ? {} : { unheard: unheard.slice(0, CUT_WORDS) }),
		cut: bytes,
	})}\n`;
}

/**
 * Keep `whole` as the newest of the passes' lines in `dir`, dropping
 * the oldest whole lines once they pass {@link PASSES_BYTES}.
 */
function keepLine(dir: string, whole: PassStamp): void {
	const file = join(dir, PASSES_NAME);
	try {
		let kept: Buffer = Buffer.alloc(0);
		try {
			kept = readFileSync(file);
		} catch (error) {
			// None kept yet. Lines that are there and can't be read stay
			// as they are: this one would replace them all.
			if (!hasCode(error, "ENOENT")) return;
		}
		const all = Buffer.concat([kept, Buffer.from(lineOf(whole))]);
		const over = all.length - PASSES_BYTES;
		const from = over > 0 ? all.indexOf(0x0a, over - 1) + 1 : 0;
		writeWhole(file, all.subarray(from));
	} catch {
		// A line that can't be kept costs the record of one pass, never
		// the pass: the stamp beside it is already written.
	}
}

/**
 * Run one pass and stamp what it did, whether it finished or failed.
 * A failure is stamped and then thrown again, so the caller still
 * hears it. A pass stopped by its session's end is neither, so it
 * leaves the stamp as the last pass that ended wrote it.
 */
export async function stampedPass(
	dir: string,
	by: PassStamp["by"],
	pass: () => Promise<IndexOutcome>,
): Promise<IndexOutcome> {
	const started = Date.now();
	const began = ledgerBytes(dir);
	// Read as the pass ends, so one that ran meanwhile is not unsaid.
	const saidBefore = (): Pick<PassStamp, "unheard"> => {
		const before = readStamp(dir)?.unheard;
		return typeof before === "string" ? { unheard: before } : {};
	};
	const stamp = (fields: Partial<PassStamp>, of: unknown): void => {
		const ended = ledgerBytes(dir);
		const whole: PassStamp = {
			at: new Date().toISOString(),
			ok: false,
			pid: process.pid,
			by,
			seconds: (Date.now() - started) / 1000,
			bytes: {
				ledger: [began.ledger, ended.ledger],
				wal: [began.wal, ended.wal],
			},
			...fields,
		};
		writeWhole(join(dir, STAMP_NAME), `${JSON.stringify(whole)}\n`);
		// One line a pass, however many callers it was handed to.
		if (typeof of === "object" && of !== null) {
			if (KEPT.has(of)) return;
			KEPT.add(of);
		}
		keepLine(dir, whole);
	};
	let outcome: IndexOutcome;
	try {
		outcome = await pass();
	} catch (error) {
		if (describe(error) !== PASS_STOPPED) {
			stamp({ ok: false, error: describe(error), ...saidBefore() }, error);
		}
		throw error;
	}
	stamp(
		{
			ok: true,
			seconds: outcome.seconds,
			scanned: outcome.scanned,
			inserted: outcome.inserted,
			resumed: outcome.resumed,
			files: outcome.files,
			skipped: outcome.skipped,
			lines: outcome.lines,
			unparseable: outcome.unparseable,
			duplicates: outcome.duplicates,
			insertedCalls: outcome.insertedCalls,
			duplicateCalls: outcome.duplicateCalls,
			insertedDropped: outcome.insertedDropped,
			...(outcome.bytesRead === undefined
				? {}
				: { bytesRead: outcome.bytesRead }),
			...(outcome.readWhole === undefined
				? {}
				: { readWhole: outcome.readWhole }),
			...(outcome.refused.length > 0 ? { refused: outcome.refused } : {}),
			...(outcome.heard === undefined
				? saidBefore()
				: outcome.unheard === undefined
					? {}
					: { unheard: outcome.unheard }),
		},
		outcome,
	);
	return outcome;
}

/** Whether a pass is due: none has run, or the last is old or failed. */
export function passDue(
	stamp: PassStamp | undefined,
	now: number,
	every = PASS_EVERY_MS,
): boolean {
	if (!stamp?.ok) return true;
	return now - Date.parse(stamp.at) >= every;
}

/**
 * Take the lease for a pass, or undefined when a live holder has it.
 * The lease names its holder's pid, so one left by a process that has
 * gone is taken over at once, and one older than any pass takes is
 * taken over whoever it names. While held it is marked fresh every few
 * minutes, for up to `holdMs`, so only a holder that stopped, or held
 * it past any pass's length, goes stale. The release removes the lease
 * only while it is still this holder's.
 *
 * A holder that loses the lease, taken over after a suspend or past the
 * hold bound, is told through `lost` at its next renewal, so its pass
 * stops rather than writing beside the one that took it over.
 */
export function claimLease(
	dir: string,
	now = Date.now(),
	staleMs = LEASE_STALE_MS,
	renewMs = LEASE_RENEW_MS,
	holdMs = LEASE_HOLD_MS,
	lost: () => void = () => undefined,
): (() => void) | undefined {
	const path = join(dir, LEASE_NAME);
	// Its pid, which says whether its holder still runs, then a word this
	// claim alone wrote, which says whose it is.
	const mine = `${process.pid}\n${randomUUID()}`;
	for (let attempt = 0; attempt < 2; attempt += 1) {
		try {
			const fd = openSync(path, "wx");
			try {
				try {
					writeSync(fd, mine);
				} finally {
					closeSync(fd);
				}
			} catch (error) {
				// A lease half written, its pid missing or its close failed,
				// would hold every keeper off until it went stale: take back
				// what we made, and say the first failure, not the cleanup's.
				try {
					rmSync(path, { force: true });
				} catch {
					// Left for staleness to free: the write's failure is the one
					// worth saying.
				}
				throw error;
			}
			// By the word it wrote, not its file's number or its pid: some
			// filesystems hand a file made just after one was removed the same
			// inode, and a session's tool and its keeper claim under one pid, so
			// on one a lease taken over read as ours by either, and its old
			// holder renewed it and then removed it.
			const ours = (): boolean => readFileSync(path, "utf8") === mine;
			const claimed = Date.now();
			const renewing = setInterval(() => {
				if (Date.now() - claimed >= holdMs) {
					clearInterval(renewing);
					lost();
					return;
				}
				try {
					if (!ours()) {
						clearInterval(renewing);
						lost();
						return;
					}
					const at = new Date();
					utimesSync(path, at, at);
				} catch {
					// Gone, so taken over and released, or not to be read: either
					// way it can't be told ours, so nothing is renewed and the pass
					// stops rather than write beside one that may hold the ledger.
					clearInterval(renewing);
					lost();
				}
			}, renewMs);
			renewing.unref();
			return () => {
				clearInterval(renewing);
				try {
					if (ours()) rmSync(path);
				} catch {
					// Taken over and removed already, or not to be read: one that
					// can't be told ours is left for staleness to free.
				}
			};
		} catch (error) {
			if (!hasCode(error, "EEXIST")) throw error;
		}
		if (!leaseLeft(path, now, staleMs)) return undefined;
		rmSync(path, { force: true });
	}
	return undefined;
}

/** Whether the lease at `path` was left by a holder no longer passing. */
function leaseLeft(path: string, now: number, staleMs: number): boolean {
	try {
		// A lease marked further ahead than any renewal could mark it was
		// planted or written under a clock since set back: either way no
		// holder is renewing it, and left alone it would hold the ledger.
		const age = now - statSync(path).mtimeMs;
		if (Math.abs(age) > staleMs) return true;
		const pid = Number.parseInt(readFileSync(path, "utf8"), 10);
		// A lease with no pid yet is one being made, not one left.
		if (!Number.isFinite(pid) || pid <= 0) return false;
		return !alive(pid);
	} catch (error) {
		// Released between the failed create and here: free to take.
		if (hasCode(error, "ENOENT")) return true;
		throw error;
	}
}

function alive(pid: number): boolean {
	if (pid === process.pid) return true;
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		// EPERM is a process that exists and belongs to somebody else.
		return hasCode(error, "EPERM");
	}
}

/** What a keeper needs from the session it runs in. */
interface KeeperDeps {
	/** The folder holding the ledger and its stamp. */
	readonly dir: () => string;
	/** Whether the session has been still long enough to read logs in. */
	readonly still: () => boolean;
	/** Run one pass, as the spend tool would, stopping when `lost` fires. */
	readonly pass: (lost: AbortSignal) => Promise<IndexOutcome>;
	readonly now?: () => number;
}

/**
 * Look whether a pass is due, and run it when this session is still,
 * the stamp says one is due and nobody else holds the lease. Answers
 * what it did, for a test to read; a failed pass is in the stamp.
 */
export async function keepOnce(
	deps: KeeperDeps,
): Promise<"ran" | "failed" | "busy" | "current" | "held"> {
	if (!deps.still()) return "busy";
	const now = deps.now?.() ?? Date.now();
	const dir = deps.dir();
	if (!passDue(readStamp(dir), now)) return "current";
	const lost = new AbortController();
	let release: (() => void) | undefined;
	try {
		release = claimLease(
			dir,
			now,
			LEASE_STALE_MS,
			LEASE_RENEW_MS,
			LEASE_HOLD_MS,
			() => lost.abort(),
		);
	} catch {
		// A lease that can't be written, on a full disk or a folder gone,
		// is a pass that can't run now, not a reason to end the session
		// the keeper runs in: the next look tries again.
		return "failed";
	}
	if (!release) return "held";
	try {
		// Another keeper may have finished between the look and the lease.
		if (!passDue(readStamp(dir), deps.now?.() ?? Date.now())) {
			return "current";
		}
		await stampedPass(dir, "keeper", () => deps.pass(lost.signal));
		return "ran";
	} catch {
		// The stamp holds the failure, which is where every reader of the
		// ledger looks; the next look tries again.
		return "failed";
	} finally {
		release();
	}
}

/**
 * Keep the ledger from this session while it lives: a session with a
 * person at it, or a host's. A subagent's pass would be one more reader
 * of every log for nothing, since its parent's session keeps the ledger
 * as well. `pass` is the spend tool's own, so the two share a pass
 * under way rather than run two.
 */
export function registerKeeper(
	pi: ExtensionAPI,
	pass: (lost: AbortSignal) => Promise<IndexOutcome>,
): void {
	// Whether a run is under way, and when one last moved, so a pass
	// reads logs only in a session nobody is working in.
	let running = false;
	let lastMoved = Date.now();
	let stop: (() => void) | null = null;
	pi.on("agent_start", () => {
		running = true;
		lastMoved = Date.now();
	});
	pi.on("agent_settled", () => {
		running = false;
		lastMoved = Date.now();
	});
	pi.on("session_start", (_event, ctx) => {
		if (stop || !(ctx.hasUI || hosted())) return;
		stop = startKeeper({
			dir: () => stateDir("observability"),
			still: () => !running && Date.now() - lastMoved >= STILL_FOR_MS,
			pass,
		});
	});
	pi.on("session_shutdown", () => {
		stop?.();
		stop = null;
	});
}

/** Start looking every few minutes; answers how to stop. */
function startKeeper(deps: KeeperDeps, every = LOOK_EVERY_MS): () => void {
	let looking = false;
	const timer = setInterval(() => {
		if (looking) return;
		looking = true;
		void keepOnce(deps)
			.catch(() => {
				// Nothing a look does may end the session it runs in: the ledger
				// is kept in the background, and the next look tries again.
			})
			.finally(() => {
				looking = false;
			});
	}, every);
	timer.unref();
	return () => clearInterval(timer);
}

function describe(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function hasCode(error: unknown, code: string): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		error.code === code
	);
}
