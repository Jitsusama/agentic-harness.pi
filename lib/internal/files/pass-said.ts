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
 * numbers are said from one, each under words its store's own code
 * gives for a count that store's pass writes: no name in a stamp
 * reaches the line. A stamp that is a link, a pipe, too long or of
 * another shape is said as unread (`readStamp`).
 */

import { isRecord } from "../record.ts";
import { readStamp } from "./pass.ts";

/** The last moment a date says in four figures of a year. */
const DATE_MOST_MS = Date.UTC(9999, 11, 31, 23, 59, 59, 999);

const MIB = 1024 * 1024;

/** A store's pass, where its stamp lies and what its pass counts. */
export interface StampedPass {
	/** What the pass ages, in a word or two for the line. */
	readonly what: string;
	readonly stamp: string;
	/**
	 * Each count the pass writes beside its bytes: the name its stamp
	 * gives it, and the words the line says it under, since one name
	 * means folders read in one store and folders removed in another.
	 */
	readonly counts: readonly (readonly [key: string, said: string])[];
}

/** One line for a journal: what each pass's stamp says it last took. */
export async function passesLine(
	passes: readonly StampedPass[],
): Promise<string> {
	const said = await Promise.all(
		passes.map(async (pass) => `${pass.what}: ${await passSaid(pass)}`),
	);
	return `last bounded passes, as their stamps say: ${said.length > 0 ? said.join("; ") : "none named"}`;
}

/** Whether `count` is one a pass could have counted. */
function whole(count: unknown): count is number {
	return Number.isSafeInteger(count) && (count as number) >= 0;
}

/** What the stamp of `pass` says of it, or that it says nothing. */
async function passSaid({ stamp, counts }: StampedPass): Promise<string> {
	const found = await readStamp(stamp);
	if (found === "none") return "no stamp";
	if (found === "unread" || !isRecord(found.held)) return "stamp unread";
	const read = found.held;
	const { began, ended, full, bytes, heldBy } = read;
	// A moment before 1970 or past the year 9999 is no pass's, and a
	// date says the later ones in a longer form.
	if (typeof began !== "number" || !(began >= 0 && began <= DATE_MOST_MS))
		return "stamp unread";
	// With no end the pass may be running now, or was cut short.
	const ran =
		typeof ended === "number" && ended >= began && ended <= DATE_MOST_MS
			? `ended ${Math.round((ended - began) / 1000)} s on`
			: "has not said it ended";
	return [
		`began ${new Date(began).toISOString().slice(0, 19)}Z`,
		ran,
		...counts.flatMap(([key, words]) =>
			whole(read[key]) ? [`${words} ${read[key]}`] : [],
		),
		...(whole(bytes) ? [`${(bytes / MIB).toFixed(1)} MiB`] : []),
		...(full === true ? ["stopped full"] : []),
		// Only that one stopped it: what the stamp names is a file's
		// words, and this line is a journal's.
		...(isRecord(heldBy) ? ["stopped by a hold"] : []),
	].join(", ");
}
