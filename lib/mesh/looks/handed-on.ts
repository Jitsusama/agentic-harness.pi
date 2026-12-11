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
 * the earlier session has standing names the fresh log's session, and
 * the cell that id gives, and is otherwise as it stood, its id and
 * place on the list among the rest.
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

import { join } from "node:path";
import { isRecord } from "../../internal/record.ts";
import { recordIndex } from "../../internal/session/rollover.ts";
import { writeWhole } from "../../internal/write-whole.ts";
import { sessionAddress } from "../address.ts";
import { type Look, looksIn, standingLooksListed } from "./looks.ts";

/**
 * When the log with `header`, whose branch is `branch`, rolled over:
 * when its record of the roll was written, the latest where it rolled
 * more than once. No time where it holds no record or the record says
 * none, and none where the header names another log than the record
 * says rolled, as a fork of the fresh log's does, or names none.
 */
export function rolledAt(branch: readonly unknown[], header: unknown): number {
	const record = branch[recordIndex(branch)];
	if (!(isRecord(record) && isRecord(record.data) && isRecord(header))) {
		return Number.NaN;
	}
	const earlier = record.data.parentSession;
	const written = record.timestamp;
	return typeof earlier === "string" &&
		header.parentSession === earlier &&
		typeof written === "string"
		? Date.parse(written)
		: Number.NaN;
}

/** Hand the one look `listed` on to `to`; answers whether it was written. */
export function handOn(_dir: string, _listed: Look, _to: string): boolean {
	return false;
}

/** Whether `look` stands on the person's list, unopened or opened. */
const stands = (look: Look): boolean =>
	look.state === "waiting" || look.state === "opened";

/**
 * Hand every look `from` has standing in `dir`, pointed at no later
 * than `rolled`, on to `to`, the session the roll made of it; answers
 * how many. No look is as early as a roll that says no time, so none
 * is handed on then. The folder is listed off the thread, and read
 * again only where that finds one to hand on, so each is written as
 * its file holds it then. A look that can't be written over throws,
 * and it and those not yet written stay as they stood.
 */
export async function handLooksOn(
	dir: string,
	from: string,
	to: string,
	rolled: number,
): Promise<number> {
	// Its own looks are its own already, and none is written over.
	if (from === to) return 0;
	const due = (look: Look): boolean =>
		look.session === from && stands(look) && Date.parse(look.at) <= rolled;
	if (!(await standingLooksListed(dir)).some(due)) return 0;
	const handed = looksIn(dir).filter(due);
	for (const look of handed) {
		const own: Look = { ...look, session: to, cell: sessionAddress(to) };
		writeWhole(
			join(dir, `${look.id}.json`),
			`${JSON.stringify(own, null, 2)}\n`,
		);
	}
	return handed.length;
}
