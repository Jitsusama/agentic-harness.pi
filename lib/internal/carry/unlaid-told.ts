/**
 * The arrived session told that the READMEs of the quests above its
 * own weren't laid.
 *
 * A session's orchestrator, the standing rules it is given and its
 * orchestration's group are read from the README of each quest above
 * its own, which a carry takes along and a room lays (above.ts). In
 * December two sessions arrived on a room whole, outside their lead's
 * orchestration and with none of its rules: the pi each left had been
 * started before carries took those READMEs along, and a pi runs the
 * harness it was started or last reloaded with, so their done files
 * named none. Nothing said so. The arrival's own lines go to streams
 * nothing reads once its hold ends, so the sessions carried on as if
 * nothing led them, and each was asked by hand what it could read.
 *
 * So the session is steered of it, once, as the machine's pi-carry,
 * whichever reason they weren't laid for (arrive.ts names each).
 */

import { sessionAddress } from "../../mesh/address.ts";
import { cutMiddle, oneLine } from "../../mesh/one-line.ts";
import { giveSteer } from "../../mesh/steer.ts";
import { FROM_MACHINE } from "../../mesh/steer-who.ts";
import { PI_CARRY } from "./ordered.ts";

/**
 * The most characters of a why that a steer says: it names a quest as
 * a done file wrote it and a folder as the disk named it, which the
 * session reads here as the machine's words.
 */
const MOST_OF_WHY = 1000;

/** What it costs the session, and what it does about it. */
const COST =
	"Unless this machine's quests hold those READMEs themselves, it is in no orchestration here: it is given no standing rules of an orchestrator and hears no group of one, whatever it had where it left. Carry on where you left off, and say so to the session that led it or to the person where it matters to what they do next.";

/**
 * Tells the arriving `session`, through its own steer inbox under
 * `root`, `why` the READMEs of the quests above its own weren't laid
 * and what that costs it; answers the steer's file name, or nothing
 * where a copy of it here answers its address, or may (`answered`),
 * since that copy would take the steer.
 */
export function tellUnlaid(
	root: string,
	session: string,
	why: string,
	answered = false,
): string | undefined {
	if (answered) return undefined;
	return giveSteer(root, sessionAddress(session), {
		text: `This session arrived here, and the READMEs of the quests above its own weren't laid. ${cutMiddle(oneLine(why), MOST_OF_WHY)} ${COST}`,
		from: FROM_MACHINE,
		by: PI_CARRY,
		at: new Date().toISOString(),
	});
}
