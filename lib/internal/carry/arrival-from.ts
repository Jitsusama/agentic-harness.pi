/**
 * The machine a session was last carried here from, as this machine's
 * own record of its arrival says ([`arrival-record.ts`](arrival-record.ts)).
 *
 * A session's log is carried whole and says what it likes of where it
 * has been. The record of an arrival is written on the machine arrived
 * at, by the arrival itself, before the session's pi starts there: so
 * it is this machine's word for where the session came from, and what
 * a start holds a carried log's own word against.
 *
 * The record lies in the scratch of the quest the session was carried
 * under, which a start may not know yet, so every quest's is looked
 * in. It is read only where a start needs it.
 */

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { isMachineName } from "../machine/machine.ts";
import { isRecord } from "../record.ts";
import { recordRead } from "./arrival-record.ts";

/** A session's id as a file is named by it: plain, with no path in it. */
const PLAIN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * The machine `session` last arrived here from, by the newest record
 * of its arrival under any quest's scratch in `workspaces`; nothing
 * where none holds one that reads as a record, or the session's id is
 * no plain name.
 */
export function arrivedFrom(
	session: string,
	workspaces: string,
	_now: number = Date.now(),
): string | undefined {
	if (!PLAIN.test(session)) return undefined;
	let newest: { readonly at: number; readonly from: string } | undefined;
	for (const quest of questsIn(workspaces)) {
		const record = arrivalIn(join(workspaces, quest), session);
		if (record !== undefined && (newest === undefined || record.at > newest.at))
			newest = record;
	}
	return newest?.from;
}

/** The folders of `workspaces`, by name; none where it can't be listed. */
function questsIn(workspaces: string): string[] {
	try {
		return readdirSync(workspaces);
	} catch {
		// No workspaces here, so no arrival was recorded here.
		return [];
	}
}

/** When `session` arrived and from where, by its record under `scratch`. */
function arrivalIn(
	scratch: string,
	session: string,
): { readonly at: number; readonly from: string } | undefined {
	let record: unknown;
	try {
		record = recordRead(scratch, session);
	} catch {
		// No record of it under this quest, or none that reads as one.
		return undefined;
	}
	if (!isRecord(record) || !isMachineName(record.from)) return undefined;
	const at = typeof record.at === "string" ? Date.parse(record.at) : Number.NaN;
	return Number.isNaN(at) ? undefined : { at, from: record.from };
}
