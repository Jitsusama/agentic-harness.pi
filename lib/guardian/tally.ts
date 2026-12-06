/**
 * What every guard did on this machine, a line for each report, kept
 * by the day so `/guards` can say how often each guard refused, mended
 * or let a call through across every session, not only the one asked.
 *
 * A session's log already holds each report whole; this holds only
 * which guard, what became of the call, the mode it was under and the
 * session, so a week of them is read at a glance. The mode is kept
 * because a refusal under redirect, which the agent may make again,
 * and one under block mean different things.
 */

import {
	access,
	appendFile,
	constants,
	mkdir,
	readdir,
	readFile,
	unlink,
} from "node:fs/promises";
import { join } from "node:path";
import { isRecord } from "../internal/record.ts";
import { type GuardMode, isGuardMode } from "./policy.ts";
import { type GuardReportKind, isGuardReportKind } from "./report.ts";

/** One report, as the tally keeps it. */
export interface Tallied {
	/** When the guard reported, as an ISO time. */
	readonly at: string;
	readonly guard: string;
	readonly kind: GuardReportKind;
	/** The mode the guard was under as it reported. */
	readonly mode: GuardMode;
	readonly session: string;
}

/** How many of each kind one guard reported. */
export type Counted = Partial<Record<GuardReportKind, number>>;

/** One guard's counts over the last day and the last week. */
export interface GuardCounts {
	readonly day: Counted;
	readonly week: Counted;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** How far back `/guards` counts. */
export const COUNTED_DAYS = 7;

/** How long a day's file is kept, past which nothing reads it. */
const KEPT_DAYS = 30;

/** The day a time falls in, as its file is named. */
const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

const fileOf = (folder: string, day: string) => join(folder, `${day}.jsonl`);

/** A day file's name, its day captured. */
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;

/**
 * The tally's folder, made where it isn't there. It and its day files
 * are the account's alone: a row names a session and what its guards
 * let through, which is nobody else's to read.
 */
const made = (folder: string) =>
	mkdir(folder, { recursive: true, mode: 0o700 });

/**
 * Add one report to its day's file in `folder`. A tally that can't be
 * written, or a report whose time names no day, refuses nothing and
 * says nothing: the report itself is in the session's log, and a
 * guard's verdict never waits on a count. {@link tallyState} says
 * where this process can't write it, for `/guards` to show.
 */
export async function tally(folder: string, row: Tallied): Promise<void> {
	try {
		const day = dayOf(Date.parse(row.at));
		await made(folder);
		// One short append a row, which lands whole among other writers'.
		await appendFile(fileOf(folder, day), `${JSON.stringify(row)}\n`, {
			mode: 0o600,
		});
	} catch {
		// Kept nowhere, as above.
	}
}

/**
 * What a guard's name may be made of. A name read from the tally is
 * drawn in the person's terminal, so one holding anything else, an
 * escape or a line feed, is no report.
 */
const GUARD_NAME = /^[\w.:-]{1,80}$/;

/** A line of a day's file as a report, or nothing where it isn't one. */
function rowOf(line: string): Tallied | undefined {
	let read: unknown;
	try {
		read = JSON.parse(line);
	} catch {
		return undefined;
	}
	if (!isRecord(read)) return undefined;
	const { at, guard, kind, mode, session } = read;
	if (typeof at !== "string") return undefined;
	if (typeof guard !== "string" || typeof session !== "string") {
		return undefined;
	}
	if (!GUARD_NAME.test(guard)) return undefined;
	if (!isGuardReportKind(kind) || !isGuardMode(mode)) return undefined;
	return { at, guard, kind, mode, session };
}

/**
 * Every report in `folder` from the {@link COUNTED_DAYS} before `now`,
 * oldest day first. A day with no file, a file that won't read, a
 * line that isn't a report and one whose time is none each count for
 * nothing.
 */
export async function tallied(folder: string, now: number): Promise<Tallied[]> {
	const since = now - COUNTED_DAYS * DAY_MS;
	const rows: Tallied[] = [];
	for (let back = COUNTED_DAYS; back >= 0; back -= 1) {
		let text: string;
		try {
			text = await readFile(fileOf(folder, dayOf(now - back * DAY_MS)), "utf8");
		} catch {
			continue;
		}
		for (const line of text.split("\n")) {
			const row = rowOf(line);
			if (row === undefined) continue;
			const at = Date.parse(row.at);
			if (at > since && at <= now) rows.push(row);
		}
	}
	return rows;
}

/** What stands in the way of reading the tally as a whole week. */
export interface TallyState {
	/** The first day counted, where that is inside the week counted. */
	readonly since?: string;
	/** The error's code, where this process can't add to the tally. */
	readonly unwritable?: string;
}

/**
 * Whether `folder` holds a whole week before `now`, and whether this
 * process can add to it. Without this a tally begun two days ago, or
 * one that can't be written, as in a pi started inside the fence,
 * reads the same as guards that stopped firing.
 */
export async function tallyState(
	folder: string,
	now: number,
): Promise<TallyState> {
	let unwritable: string | undefined;
	try {
		await made(folder);
		await access(folder, constants.W_OK);
	} catch (error) {
		const code = isRecord(error) ? error.code : undefined;
		unwritable = typeof code === "string" ? code : "an error";
	}
	// A folder that won't list holds no day to count from.
	const names = await readdir(folder).catch(() => []);
	const [first] = names
		.flatMap((name) => DAY_FILE.exec(name)?.[1] ?? [])
		.sort();
	const whole = dayOf(now - COUNTED_DAYS * DAY_MS);
	return {
		...(first !== undefined && first > whole && { since: first }),
		...(unwritable !== undefined && { unwritable }),
	};
}

/** `rows` counted by guard, over the day and the week before `now`. */
export function countedBy(
	rows: readonly Tallied[],
	now: number,
): Map<string, GuardCounts> {
	const counts = new Map<string, { day: Counted; week: Counted }>();
	for (const row of rows) {
		const guard = counts.get(row.guard) ?? { day: {}, week: {} };
		counts.set(row.guard, guard);
		guard.week[row.kind] = (guard.week[row.kind] ?? 0) + 1;
		if (Date.parse(row.at) > now - DAY_MS) {
			guard.day[row.kind] = (guard.day[row.kind] ?? 0) + 1;
		}
	}
	return counts;
}

/**
 * Remove the day files in `folder` from more than {@link KEPT_DAYS}
 * before `now`, so the tally stays a month long. A folder that isn't
 * there, or a file that won't go, is left as it is.
 */
export async function forgetOld(folder: string, now: number): Promise<void> {
	const oldest = dayOf(now - KEPT_DAYS * DAY_MS);
	let names: string[];
	try {
		names = await readdir(folder);
	} catch {
		return;
	}
	for (const name of names) {
		const day = DAY_FILE.exec(name)?.[1];
		if (day === undefined || day >= oldest) continue;
		await unlink(join(folder, name)).catch(() => undefined);
	}
}
