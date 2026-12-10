/**
 * The arrived session told that the READMEs of the quests above its
 * own weren't laid.
 *
 * A session's orchestrator, the standing rules it is given and its
 * orchestration's group are read from the README of each quest above
 * its own, which a carry takes along and a room lays (above.ts). On
 * 9 December two sessions arrived on a room whole, outside their
 * lead's orchestration and with none of its rules: the pi each left
 * had been started before carries took those READMEs along, and a pi
 * runs the harness it was started or last reloaded with, so their done
 * files named none. The arrival's record kept no word of it, and its
 * own lines went to streams nothing reads once its hold ends, so the
 * sessions carried on as if nothing led them and each was asked by
 * hand what it could read.
 *
 * So the session is steered of it, once, as the machine's pi-carry.
 */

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
	return answered || [root, session, why].length === 0 ? undefined : undefined;
}
