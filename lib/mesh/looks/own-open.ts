/**
 * What a quest says, as it is concluded or retired, of the changes its
 * sessions proposed that still stand open.
 *
 * A quest sealed with a change of its still open left that change, and
 * its branch, with nobody: nothing closed it, the quest that would
 * have taken it up was gone, and a draft nobody owned stood on its
 * host for as long as nobody looked. The seal closes none of them
 * itself, since an open change may be waiting on its reviewer and is
 * not the quest's alone to end; it says which they are, once, where
 * the one sealing reads it.
 */

import { count, verb } from "../../ui/count.ts";
import { type OwnChange, ownChanges } from "./own-landed.ts";

/** The most open changes named in the one line; the rest are counted. */
export const MOST_OPEN_NAMED = 8;

/** Whether a change may still be open: read as open, or never read. */
function mayBeOpen(change: OwnChange): boolean {
	return change.stands === undefined || change.stands.state === "open";
}

/**
 * The one line of the changes kept as proposed under `quest` in `dir`
 * that stood open when last read, or were never read on their host:
 * none where there are none. How one stands is what was last read of
 * it, which a session on the quest asks again each half minute and
 * nothing asks once no session is, so the line says so. A record that
 * is there and can't be read says that, since silence would read as
 * none left open.
 */
export function openLeftSaid(dir: string, quest: string): string | undefined {
	let left: OwnChange[];
	try {
		left = ownChanges(dir, quest).filter(mayBeOpen);
	} catch {
		return "What it proposed couldn't be read, so whether a change of its still stands open is not known.";
	}
	if (left.length === 0) return undefined;
	const many = left.length;
	const unread = left.some((one) => one.stands === undefined);
	const urls = left
		.map((one) => one.url)
		.sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
	const named = urls.slice(0, MOST_OPEN_NAMED).join(", ");
	const more = many - Math.min(many, MOST_OPEN_NAMED);
	const stood = unread
		? `stood open when last read or ${verb(many, "was", "were")} never read`
		: "stood open when last read";
	return `${count(many, "change")} it proposed ${stood}, and nothing closes ${verb(many, "it", "them")} with the quest: ${named}${more > 0 ? ` and ${more} more` : ""}. Close what is abandoned with review_offer close, which ends its branch too.`;
}
