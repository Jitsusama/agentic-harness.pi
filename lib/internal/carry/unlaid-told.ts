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
 * So the session is steered of it at each whole arrival, as the
 * machine's pi-carry, whichever reason they weren't laid for
 * (arrive.ts names each).
 */

import { sessionAddress } from "../../mesh/address.ts";
import { cutMiddle, oneLine } from "../../mesh/one-line.ts";
import { giveSteer } from "../../mesh/steer.ts";
import { FROM_MACHINE } from "../../mesh/steer-who.ts";
import { messageOf } from "./message.ts";
import { PI_CARRY } from "./ordered.ts";

/**
 * The most characters of a why that a steer says: it names a folder
 * as the disk named it and an error in its own words, which the
 * session reads here as the machine's words. A quest is named in one
 * only where it is a quest's id.
 */
const MOST_OF_WHY = 1000;

/** What it costs the session, and what it does about it. */
const COST =
	"Unless this machine holds those READMEs already, in its own quests or as an earlier carry laid them, it is in no orchestration here: it is given no standing rules of an orchestrator and hears no group of one, whatever it had where it left. Carry on where you left off, and say so to the session that led it or to the person where it matters to what they do next.";

/** What became of the steer: given as a file, withheld, or why it failed. */
export type UnlaidTold =
	| { readonly told: "given"; readonly file: string }
	| { readonly told: "withheld" }
	| { readonly told: "failed"; readonly why: string };

/**
 * Tells the arriving `session`, through its own steer inbox under
 * `root`, `why` the READMEs of the quests above its own weren't laid
 * and what that costs it. It is withheld where a copy of it here
 * answers its address, or may (`answered`), since that copy would
 * take the steer. It never throws: it is told beside the logs an
 * arrival kept, whose telling is recorded, and a throw here would
 * have those read as untold and told again.
 */
export function tellUnlaid(
	root: string,
	session: string,
	why: string,
	answered = false,
): UnlaidTold {
	if (answered) return { told: "withheld" };
	try {
		const file = giveSteer(root, sessionAddress(session), {
			text: `This session arrived here, and the READMEs of the quests above its own weren't laid. ${cutMiddle(oneLine(why), MOST_OF_WHY)} ${COST}`,
			from: FROM_MACHINE,
			by: PI_CARRY,
			at: new Date().toISOString(),
		});
		return { told: "given", file };
	} catch (error) {
		// Said by whoever asked: the arrival's record holds the why still.
		return { told: "failed", why: messageOf(error) };
	}
}
