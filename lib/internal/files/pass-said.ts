/**
 * What each store's last bounded pass took, said from its stamp.
 *
 * A pass runs in whichever pi starts next, and a pi has no journal
 * of its own, so what a pass took was written only in its stamp,
 * where nobody read it: on 10 December a watcher of a machine's
 * drive saw a hundred megabytes go after a release and could not
 * tell which pass took them. The hourly sweeper has a journal, so it
 * says each stamp there as it stands. This reads the stamps and
 * nothing else, and removes nothing.
 *
 * A stamp is a file any process of the account can write, so only
 * numbers are said from one, under short plain names, and a stamp
 * that is a link, too long or of another shape is said as unread.
 */

import * as fs from "node:fs/promises";
import { isRecord } from "../record.ts";
import { errnoOf } from "./errno.ts";

/** The longest stamp read: a pass's own is a few dozen bytes. */
const STAMP_MOST_BYTES = 4096;

/** The most counts said from one stamp. */
const COUNTS_MOST = 6;

/** A count's name as a pass writes one: a short plain word. */
const COUNT_NAME = /^[a-z]{1,12}$/;

/** The furthest moment a date can name, either side of its start. */
const DATE_MOST_MS = 8.64e15;

const MIB = 1024 * 1024;

/** A store's pass, and where its stamp lies. */
export interface StampedPass {
	/** What the pass ages, in a word or two for the line. */
	readonly what: string;
	readonly stamp: string;
	readonly counts?: readonly (readonly [key: string, said: string])[];
}

/** One line for a journal: what each pass's stamp says it last took. */
export async function passesLine(
	passes: readonly StampedPass[],
): Promise<string> {
	const said = await Promise.all(
		passes.map(async ({ what, stamp }) => `${what}: ${await passSaid(stamp)}`),
	);
	return `last bounded passes, as their stamps say: ${said.length > 0 ? said.join("; ") : "none named"}`;
}

/** What the stamp at `stamp` says of its pass, or that it says nothing. */
async function passSaid(stamp: string): Promise<string> {
	let read: unknown;
	try {
		// A stamp is a file of the pass's own: a link laid at its name
		// would have whatever it points at read into the journal.
		const found = await fs.lstat(stamp);
		if (!found.isFile() || found.size > STAMP_MOST_BYTES) return "stamp unread";
		const text = await fs.readFile(stamp, "utf-8");
		// Read again by its length: it may have grown since it was asked.
		if (text.length > STAMP_MOST_BYTES) return "stamp unread";
		read = JSON.parse(text);
	} catch (error) {
		return errnoOf(error) === "ENOENT" ? "no stamp" : "stamp unread";
	}
	if (!isRecord(read)) return "stamp unread";
	const { began, ended, full } = read;
	if (typeof began !== "number" || !(Math.abs(began) <= DATE_MOST_MS))
		return "stamp unread";
	const ran =
		typeof ended === "number" && ended >= began && ended <= DATE_MOST_MS
			? `ended ${Math.round((ended - began) / 1000)} s on`
			: "never said it ended";
	const counts = Object.entries(read)
		.filter(
			(entry): entry is [string, number] =>
				COUNT_NAME.test(entry[0]) &&
				!["began", "ended", "full"].includes(entry[0]) &&
				Number.isSafeInteger(entry[1]) &&
				(entry[1] as number) >= 0,
		)
		.slice(0, COUNTS_MOST)
		.map(([name, count]) =>
			name === "bytes" ? `${(count / MIB).toFixed(1)} MiB` : `${name} ${count}`,
		);
	return [
		`began ${new Date(began).toISOString().slice(0, 19)}Z`,
		ran,
		...counts,
		...(full === true ? ["stopped full"] : []),
	].join(", ");
}
