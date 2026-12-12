/**
 * The looks a session pointed at, handed on to the session a rollover
 * made of it.
 *
 * A log that rolls over into a fresh one carries on under a new id,
 * as the same peer: its start hands the earlier session's leases and
 * the changes it proposed to that id. Its looks stayed under the id
 * that pointed, which is nobody's from then on. A look with no quest
 * was then no session's to take back, replace or say, and no look
 * pointed at before a rollover was the session's own for its carry to
 * name, so a question asked before one stayed on the machine left.
 *
 * So the start that hands the rest on hands these on too: each look
 * the earlier session has standing names the fresh log's session
 * wherever it named the earlier one, and is otherwise as its file
 * holds it, its id and place on the list among the rest. It named the
 * earlier one as its session and its cell; as its address, where the
 * session signed as itself; and as what it opens, where it is a look
 * at the session's own window, which a parked question is.
 *
 * Only the fresh log a roll wrote is read so. A session forked from
 * another lives beside its source, which keeps its looks, and a fork
 * of a log that rolled over copies the roll's record with the rest of
 * its branch: what tells it from the fresh log is its header, which
 * names the log it was made of, where the fresh log's names the log
 * that rolled. And a look pointed at after the log rolled is left:
 * the earlier log, opened again, pointed it, and it is that session's
 * own. What those bounds cost: a rollover whose record says no time,
 * or whose log says no header, hands nothing on, and its looks stay
 * as they did before.
 */

import { readFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { isGone } from "../../internal/files/errno.ts";
import { isRecord } from "../../internal/record.ts";
import { rolledFrom } from "../../internal/session/rollover.ts";
import { writeWhole } from "../../internal/write-whole.ts";
import { sessionAddress } from "../address.ts";
import { type Look, standingLooksListed } from "./looks.ts";

/** How many looks a handing on made its session's, and how many it could not. */
export interface HandedOn {
	/** Those written over to name the session. */
	readonly handed: number;
	/** Those that could not be read or written over, and stay the earlier one's. */
	readonly stayed: number;
}

/**
 * When the log with `header`, whose branch is `branch`, rolled over:
 * when its record of the roll was written, the latest well formed
 * where it holds several, which is the one its earlier session is
 * read from. No time where it holds none or the record says none, and
 * none where the header names another log than the record says
 * rolled, as a fork of the fresh log's does, or names none.
 */
export function rolledAt(branch: readonly unknown[], header: unknown): number {
	if (!isRecord(header)) return Number.NaN;
	for (let at = branch.length - 1; at >= 0; at--) {
		const entry = branch[at];
		const rolled = rolledFrom([entry]);
		if (rolled === undefined) continue;
		const written = isRecord(entry) ? entry.timestamp : undefined;
		return header.parentSession === rolled.parentSession &&
			typeof written === "string"
			? Date.parse(written)
			: Number.NaN;
	}
	return Number.NaN;
}

/**
 * What of a look's file says it is the look that was listed as due:
 * which look it holds, whose it is and when it was pointed at.
 */
const AS_LISTED = ["id", "session", "at"] as const;

/** What a look's file says of one that still stands on his list. */
const STANDS: readonly unknown[] = ["waiting", "opened"];

/**
 * What `still`, a look at a window, opens once it is `to`'s: the new
 * session's window where it opened `from`'s own, in each place it
 * says so, and nothing where it opens anything else.
 */
function opening(
	still: Record<string, unknown>,
	from: string,
	to: string,
): Record<string, unknown> {
	if (still.kind !== "terminal" || still.target !== from) return {};
	const about = still.about;
	return {
		target: to,
		...(isRecord(about) && about.target === from
			? { about: { ...about, target: to } }
			: {}),
	};
}

/**
 * Hand the one look `listed` on to `to`: its file, read again at
 * once, written over as it holds it then, naming `to` wherever it
 * named the session `listed` says. Answers whether it was written. It
 * is not where the file is gone, or holds a look no longer due: one
 * that stands no more (he answered or cleared it meanwhile),
 * another session's, or pointed at again since. One he only opened,
 * or that was shown again, is still due and is written as he left
 * it, since the write is of what the file holds and undoes nothing.
 * The read and the write are not one step, so a change landing
 * between them, from another process, is written over. Throws where
 * the file is there and can't be read, as one that reads torn can't,
 * or can't be written: such a look is not judged, and may be due.
 */
export function handOn(dir: string, listed: Look, to: string): boolean {
	const file = join(dir, `${listed.id}.json`);
	let still: unknown;
	try {
		still = JSON.parse(readFileSync(file, "utf8"));
	} catch (error) {
		// Gone since it was listed: nothing of it is handed on. Any other
		// failure, a torn read among them, says nothing of the look, which
		// stays.
		if (isGone(error)) return false;
		throw error;
	}
	if (!isRecord(still) || !STANDS.includes(still.state)) return false;
	if (!AS_LISTED.every((part) => still[part] === listed[part])) return false;
	const from = listed.session;
	const own = {
		...still,
		session: to,
		...(still.address === sessionAddress(from)
			? { address: sessionAddress(to) }
			: {}),
		cell: sessionAddress(to),
		...opening(still, from, to),
	};
	writeWhole(file, `${JSON.stringify(own, null, 2)}\n`);
	return true;
}

/**
 * Whether `dir` is there to list, failing where it is there and can't
 * be. The lister the handing on reads by answers no looks for a
 * folder it can't list, which suits a clock that reads again in a
 * minute and not this: looks read as none are told to nobody and
 * tried no more. What it costs is the folder's names listed once more
 * for each handing on.
 */
async function thereToList(dir: string): Promise<boolean> {
	try {
		await readdir(dir);
		return true;
	} catch (error) {
		// No folder yet is no looks yet; any other failure says nothing
		// of the looks in it.
		if (isGone(error)) return false;
		throw error;
	}
}

/**
 * Hand every look `from` has standing in `dir`, pointed at no later
 * than `rolled`, on to `to`, the session the roll made of it; answers
 * how many it handed on and how many it could not read or write
 * over, which stay as they stood while the rest are tried. One left
 * because its file is gone or holds a look no longer due is neither.
 * No look is as early as a
 * roll that says no time, so the folder is not read for one. It is
 * listed off the thread, and each look's own file is read again as it
 * is written ({@link handOn}). Rejects where the folder is there and
 * can't be listed, since nothing is then known of its looks.
 */
export async function handLooksOn(
	dir: string,
	from: string,
	to: string,
	rolled: number,
): Promise<HandedOn> {
	// Its own looks are its own already, and no look is before no time.
	if (from === to || Number.isNaN(rolled)) return { handed: 0, stayed: 0 };
	if (!(await thereToList(dir))) return { handed: 0, stayed: 0 };
	const due = (await standingLooksListed(dir)).filter(
		(look) => look.session === from && Date.parse(look.at) <= rolled,
	);
	let handed = 0;
	let stayed = 0;
	for (const look of due) {
		try {
			if (handOn(dir, look, to)) handed += 1;
		} catch {
			// It can't be read or written over: it stays, counted, and the
			// rest are tried.
			stayed += 1;
		}
	}
	return { handed, stayed };
}
