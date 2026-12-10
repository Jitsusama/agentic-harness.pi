/**
 * The arrived session told which READMEs of the quests above its own
 * it reads from the copies its carry brought.
 *
 * A machine holds a quest above a session's own only where that quest
 * was itself shared with it by name: no share of the session's quest
 * brings anything above it. Where none was, the session reads each
 * from the copy its carry laid (quest/workspace/above.ts), which is as
 * old as that carry. In December ten sessions moved to rooms read
 * their lead's standing rules that way: an edit to those rules reached
 * none of them, nothing said so, and each copy was laid again by hand
 * at each edit.
 *
 * So each whole arrival names them, once: to the session, in its
 * record and home, with the line that cures each. Nothing watches
 * after it: a README that reaches the machine's quests later is read
 * from there at the session's next turn.
 */

import type { UnlaidTold } from "./unlaid-told.ts";

/**
 * The quests above `quest` whose README the session reads from a copy
 * a carry laid beside the scratches at `workspaces`, since the quests
 * root at `quests` holds none: the farthest above first, as they are
 * shared.
 */
export function readFromCopies(
	_quests: string,
	_workspaces: string,
	_quest: string,
): string[] {
	return [];
}

/** What the session is told of `copied`, on the machine `machine`. */
export function copiedSaid(_copied: readonly string[], _machine: string): string {
	return "";
}

/**
 * Tells the arriving `session`, through its own steer inbox under
 * `root`, what {@link copiedSaid} says. It is withheld where a copy of
 * it here answers its address, or may (`answered`), and never throws,
 * as the steer of READMEs that weren't laid doesn't (unlaid-told.ts).
 */
export function tellCopied(
	_root: string,
	_session: string,
	_said: string,
	_answered = false,
): UnlaidTold {
	return { told: "withheld" };
}

/** What became of a steer: given, withheld or failed. */
export type SteerBecame = UnlaidTold["told"];

/** What an arrival has to say of the READMEs above its session's quest. */
export interface AboveSaid {
	/** Why they weren't laid, where they weren't (arrive.ts). */
	readonly unlaid?: string;
	/** The quests it reads from carried copies ({@link readFromCopies}). */
	readonly copied: readonly string[];
	/** This machine, as the line that shares a quest with it names it. */
	readonly machine: string;
}

/** What became of each steer of them, and a line for each that failed. */
export interface AboveTold {
	readonly unlaidSteer?: SteerBecame;
	readonly copiedSteer?: SteerBecame;
	readonly failed: readonly string[];
}

/**
 * Steers the arriving `session` of each thing `said` of the READMEs
 * above its quest, answering what became of each steer, which the
 * arrival's record keeps: a failure said on the arrival's own streams
 * dies with its hold. It never throws.
 */
export function tellOfAbove(
	_root: string,
	_session: string,
	_said: AboveSaid,
	_answered = false,
): AboveTold {
	return { failed: [] };
}
