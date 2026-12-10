/**
 * What a carry says where its session runs another harness than its
 * machine has in its place.
 *
 * A session runs the harness it started on until it reloads or is
 * started again, and a carry is made by that code: what the one in
 * place does in how a session leaves, and the one it runs doesn't,
 * isn't in it. Past a bar an install's session waits on its reload
 * (current-code.ts); inside the bar, and on a room, whose seat only
 * a start made again moves (lib/internal/reload/laid.ts), the carry
 * goes. So it says which harness makes it and which is in its place:
 * in the session's own conversation before that is carried, so it is
 * read where it arrives, in its done file (carry-away.ts), and on
 * standard error where that is a journal that outlasts the session,
 * or where the conversation couldn't be told. Nothing is refused for
 * it: what it costs is one note each time such a session tries a
 * carry.
 *
 * It is said before the carry goes, so the words hold for one that
 * is then refused: a carry is made by this harness, never that it
 * went. Only that the two differ is read, not which is the newer: an
 * install pointed back at an earlier version leaves a session on the
 * later one, and the words hold for that too.
 *
 * Which side's code the move lacks is said too: the side it leaves.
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
 * runs the harness at `root` where its machine has another in its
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

/** Whether the session's conversation took what it runs. */
async function notedOf(
	behind: RanBehind,
	leaving: LeavingBehind,
	note: ((text: string) => void | Promise<void>) | undefined,
): Promise<boolean> {
	if (note === undefined) return false;
	try {
		await note(
			automatedText(
				"a carry runs another harness than its machine's",
				saidOf(behind, leaving),
			),
		);
		return true;
	} catch {
		// Said or not, the carry goes on.
		return false;
	}
}

/** What the session is told of the harness its carry is made by. */
function saidOf(behind: RanBehind, leaving: LeavingBehind): string {
	const ran = oneLine(behind.ran);
	const laid = oneLine(behind.laid);
	const to = oneLine(leaving.to);
	const here = oneLine(leaving.here);
	return `A carry of this session to ${to} is made by harness ${ran}, which it runs on ${here}, where ${here} has ${laid} in its place. So it leaves by ${ran}'s code, and whatever ${laid} does there that ${ran} doesn't, the move lacks: that is the leaving side's code, ${here}'s. What places it on ${to} is ${to}'s own harness, which this says nothing of.`;
}

/**
 * The one line a journal is told, naming the carry and the session.
 * Every name in it is held to that line, so none it is given opens a
 * line of its own.
 */
function lineOf(behind: RanBehind, leaving: LeavingBehind): string {
	const ran = oneLine(behind.ran);
	const laid = oneLine(behind.laid);
	const opening = `${leaving.who}: ${oneLine(leaving.session)}`;
	return `${opening}: A carry to ${oneLine(leaving.to)} is made by harness ${ran}, where ${oneLine(leaving.here)} has ${laid} in its place: whatever ${laid} does that ${ran} doesn't in how a session leaves, the move lacks.\n`;
}
