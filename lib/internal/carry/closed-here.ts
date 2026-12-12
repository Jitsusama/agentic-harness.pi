/**
 * What a carry's records say of a session this machine heard end.
 *
 * A carry closes its session on the machine it leaves, and what that
 * machine then hears of the session reads as any ending does: a plain
 * pi's presence says it ended, and a hosted conversation's goes. So
 * whoever acts on a session having ended here asks this first, of the
 * carry's own records.
 *
 * Two carries close a session and leave it closed. One that stands and
 * that the session has not come back from, as far as these records
 * and the log it is asked with say (went.ts's `carriedAway`): it runs
 * on the machine it went to, or is on its way. And one its node says
 * failed before anything started there, whose done file still stands:
 * it runs nowhere, and waits to be opened here again. A start let in
 * on that word sets the done file aside, and from then the session
 * runs here, so its next ending is one.
 *
 * And a session that left by a carry and arrived here again is heard,
 * until it says anything here, only by what this machine last heard
 * of it: its closing as it left. So an ending said before its newest
 * arrival here is of an earlier stay, and ends nothing.
 *
 * What these records are: files in each quest's scratch, which a
 * command fenced to that quest can write. One that writes a done file
 * for a session keeps that session's ending from counting here; one
 * that writes an arrival's record, or removes a done file, has a
 * carried session read as ended here. Neither reaches past what the
 * asker does with the answer.
 *
 * What it doesn't see, asked with no log: a session back here with
 * no arrival's record, as one opened here over a standing carry by
 * the person's variable, one whose arrival couldn't write its record,
 * or one whose failed carry's done file couldn't be set aside, reads
 * as carried for as long as that done file stands.
 *
 * What it costs to ask: the scratch root looked at and listed once
 * for a session never carried from here, which is most; listed twice,
 * with its done file read whole each time, for one a carry from here
 * stands for; and a third time, with a record looked for in each
 * quest, for one that came back. A root that is there and can't be
 * looked at fails the asking, since it says nothing either way; a
 * quest's own folder that can't be read still reads as holding no
 * carry.
 */

import { accessSync, constants, readdirSync } from "node:fs";
import { join } from "node:path";
import { arrivalRecordOf } from "./arrival-record.ts";
import { isMissing } from "./beside-record.ts";
import { type AwayAsked, carriedAway, carriesHere, writtenAt } from "./went.ts";

/** What a carry's records say of a session heard to end here. */
export type Ending =
	/** A carry closed it here, and it is neither back nor started here since. */
	| "carried"
	/** It arrived here again since that ending was said. */
	| "arrived"
	/** Nothing of a carry's stands against its ending. */
	| "ended";

/**
 * What the carry's records say of `asked.session`, which this machine
 * heard end at `said`, in epoch milliseconds, where it heard that at
 * all. Throws where the scratch root is there and can't be looked at.
 */
export function endingHere(asked: AwayAsked, said?: number): Ending {
	if (!lies(asked.workspaces)) return "ended";
	const carries = carriesHere(asked);
	if (carries.length === 0) return "ended";
	const closed =
		carries.some((carry) => carry.failed !== undefined && !carry.aside) ||
		carriedAway(asked) !== undefined;
	if (closed) return "carried";
	return said !== undefined && arrivedSince(asked, said) ? "arrived" : "ended";
}

/** Whether the folder at `path` is there; throws where it can't be looked at. */
function lies(path: string): boolean {
	try {
		accessSync(path, constants.R_OK | constants.X_OK);
		return true;
	} catch (error) {
		if (isMissing(error)) return false;
		throw error;
	}
}

/**
 * Whether an arrival of `asked.session` here left its record at
 * `since` or later, in any quest's scratch. Whether it came whole is
 * `carriedAway`'s to read: one that didn't leaves its carry standing,
 * and this is not asked.
 */
function arrivedSince(asked: AwayAsked, since: number): boolean {
	const { workspaces, session } = asked;
	return readdirSync(workspaces).some((quest) => {
		const at = writtenAt(arrivalRecordOf(join(workspaces, quest), session));
		return at !== undefined && at >= since;
	});
}
