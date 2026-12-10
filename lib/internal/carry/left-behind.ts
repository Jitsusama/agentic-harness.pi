/**
 * What a carry says where its session ran another harness than its
 * machine has in its place.
 *
 * A session runs the harness it started on until it reloads or is
 * started again, and a carry is made by that code: a fix to how a
 * session leaves, laid since, isn't in it. Past a bar an install's
 * session waits on its reload (current-code.ts); inside the bar, and
 * on a room, whose seat only a start made again moves
 * (lib/internal/reload/laid.ts), the carry goes. So it says which
 * harness made it and which was in its place: in the session's own
 * conversation before that is carried, so it is read where it
 * arrives, in its done file (carry-away.ts), and on standard error
 * where that is a journal that outlasts the session, or where the
 * conversation couldn't be told. Nothing is refused for it: what it
 * costs is one note a carry from such a session.
 *
 * Which side's code the move lacks is said too: the side it left.
 * What places the session where it arrives is that machine's own
 * harness, which nothing here reads.
 */

import { oneLine } from "../../mesh/one-line.ts";
import { automatedText } from "../automated.ts";
import { type RanBehind, ranBehind } from "./current-code.ts";

/** A carry about to go, as what it ran is said for it. */
export interface LeavingBehind {
	/** Who says it on standard error, as each of its lines opens. */
	readonly who: string;
	readonly session: string;
	/** The machine the session is carried to. */
	readonly to: string;
	/** This machine. */
	readonly here: string;
	/**
	 * Whether standard error is a journal that outlasts the session, as
	 * a host's is: it is told there too.
	 */
	readonly journal: boolean;
}

/**
 * Tells the session of the carry `leaving`, through `note`, that it
 * ran the harness at `root` where its machine has another in its
 * place, answering both names for its done file; nothing where it
 * runs the one in place. On a room the one in place is what `link`
 * leads to, the node's own link by default. A carry never stops for
 * what it says: a note that throws, or none given, is said on
 * standard error instead, and a closed standard error says nothing.
 */
export async function tellOfBehind(
	root: string,
	leaving: LeavingBehind,
	note: ((text: string) => void | Promise<void>) | undefined,
	link?: string,
): Promise<RanBehind | undefined> {
	const behind = ranBehind(root, link);
	if (behind === undefined) return undefined;
	const noted = await notedOf(behind, leaving, note);
	if (noted && !leaving.journal) return behind;
	try {
		process.stderr.write(lineOf(behind, leaving));
	} catch {
		// Standard error is closed; the carry goes either way.
	}
	return behind;
}

/** Whether the session's conversation took what it ran. */
async function notedOf(
	behind: RanBehind,
	leaving: LeavingBehind,
	note: ((text: string) => void | Promise<void>) | undefined,
): Promise<boolean> {
	if (note === undefined) return false;
	try {
		await note(
			automatedText(
				"a carry ran another harness than its machine's",
				saidOf(behind, leaving),
			),
		);
		return true;
	} catch {
		// Said or not, the carry goes on.
		return false;
	}
}

/** What the session is told of the harness its carry was made by. */
function saidOf({ ran, laid }: RanBehind, { to, here }: LeavingBehind): string {
	const going = oneLine(to);
	return `This session's carry to ${going} was made by harness ${ran}, which it ran on ${here}, where ${here} has ${laid} in its place. So the move lacks whatever ${laid} changed in how a session leaves: that is the leaving side's code, ${here}'s. What places it on ${going} is ${going}'s own harness, which this says nothing of.`;
}

/** The one line a journal is told, naming the carry and the session. */
function lineOf(
	{ ran, laid }: RanBehind,
	{ who, session, to, here }: LeavingBehind,
): string {
	return `${who}: ${session}: Carried to ${oneLine(to)} by harness ${ran}, where ${here} has ${laid} in its place: the move lacks whatever ${laid} changed in how a session leaves.\n`;
}
