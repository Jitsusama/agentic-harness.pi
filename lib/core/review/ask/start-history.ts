/**
 * Every start the machine recorded, one JSON line each, so how long
 * each took from its ask can be read back afterwards: the record itself
 * keeps only its last start, and the velocity cell asked on 27 November
 * for each ticket's ask and start, to read a p95 wait from (A210E4CA
 * 1490ad4d). A round starts when it is asked for now, so what is read
 * back is how long its snapshot and prompt took.
 *
 * Kept a file a day beside the record, in `history/`, so a day is read
 * with `jq` alone and an old day goes by removing its file; days older
 * than {@link KEEP_DAYS} go when a new day's file is first written.
 */

import { appendFile, mkdir, readdir, rm } from "node:fs/promises";
import { join } from "node:path";

/** How many days of starts are kept. */
export const KEEP_DAYS = 14;

/** The folder beside the record the history is kept in. */
const HISTORY = "history";

/** How a day's file is named: its UTC date, then `.jsonl`. */
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;

/** A milliseconds day. */
const DAY_MS = 24 * 60 * 60_000;

/** One start, as the history keeps it. */
export interface StartRecord {
	/** The ticket that took it. */
	readonly ticket: string;
	/** The session that asked. */
	readonly by: string;
	/** The change it reads, by label. */
	readonly change: string;
	/** What kind of round, when the ask said. */
	readonly kind?: string;
	/** When it was asked, in ISO form. */
	readonly askedAt: string;
	/** When it started, in ISO form. */
	readonly startAt: string;
	/** How long after its ask it started, in milliseconds. */
	readonly waitedMs: number;
}

/**
 * Adds `record` to the history kept in `folder`, the record's own folder,
 * under the day it started. One write a line, appended, so rounds
 * starting at once never lose each other's lines.
 */
export async function recordStart(
	folder: string,
	record: StartRecord,
): Promise<void> {
	const at = join(folder, HISTORY);
	await mkdir(at, { recursive: true });
	const day = record.startAt.slice(0, "YYYY-MM-DD".length);
	const file = join(at, `${day}.jsonl`);
	const days = await readdir(at);
	await appendFile(file, `${JSON.stringify(record)}\n`);
	if (!days.includes(`${day}.jsonl`)) {
		await forgetOldDays(at, days, Date.parse(record.startAt));
	}
}

/** Removes the days in `days` older than {@link KEEP_DAYS} before `now`. */
async function forgetOldDays(
	at: string,
	days: readonly string[],
	now: number,
): Promise<void> {
	for (const name of days) {
		const day = DAY_FILE.exec(name)?.[1];
		if (day === undefined) continue;
		if (now - Date.parse(`${day}T00:00:00Z`) > KEEP_DAYS * DAY_MS) {
			await rm(join(at, name), { force: true });
		}
	}
}
