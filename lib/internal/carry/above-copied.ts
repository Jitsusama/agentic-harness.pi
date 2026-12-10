/**
 * The arrived session told which READMEs of the quests above its own
 * it reads from the copies a carry brought.
 *
 * A machine holds a quest above a session's own only where that quest
 * was itself shared with it by name: no share of the session's quest
 * brings anything above it. Where none was, the session reads each
 * from the copy a carry laid (quest/workspace/above.ts), which is as
 * old as the carry that laid it: its own, or an earlier one of its
 * quest where its own named none. In December ten sessions moved to rooms read
 * their lead's standing rules that way: an edit to those rules reached
 * none of them, nothing said so, and each copy was laid again by hand
 * at each edit.
 *
 * So each whole arrival that brings a session names them, once: to
 * the session, in its record and home, with the line that cures each.
 * Nothing watches after it: a README that reaches the machine's quests
 * later is read from there at the session's next turn.
 *
 * The ids are the ones the carried copies name, and a copy lies where
 * a command of the carried quest can write one. So the session is
 * told to hold each against the quest's own parents, on the machine
 * that holds it, before sharing it, and whoever reads them at home
 * holds them against its own chain the same way.
 *
 * Both steers of the READMEs above a session's quest are given here,
 * this one and the one that they weren't laid (unlaid-told.ts), so
 * what became of each is answered for the arrival's record.
 */

import { sessionAddress } from "../../mesh/address.ts";
import { oneLine } from "../../mesh/one-line.ts";
import { giveSteer } from "../../mesh/steer.ts";
import { FROM_MACHINE } from "../../mesh/steer-who.ts";
import { readmeFor } from "../quest/workspace/above.ts";
import { readmesAboveHere } from "./above.ts";
import { messageOf } from "./message.ts";
import { PI_CARRY } from "./ordered.ts";
import { tellUnlaid, type UnlaidTold } from "./unlaid-told.ts";

/**
 * The quests above `quest` whose README the session reads from a copy
 * a carry laid beside the scratches at `workspaces`, since the quests
 * root at `quests` holds none: the farthest above first, as they are
 * shared. They are the ones its walk to its orchestrator reads, so
 * none where the quest's own README isn't here to start it, and none
 * for a name that is no quest's id, which no copy is read for.
 */
export function readFromCopies(
	quests: string,
	workspaces: string,
	quest: string,
): string[] {
	return readmesAboveHere(quests, workspaces, quest)
		.map((one) => one.quest)
		.filter((id) => readmeFor(quests, id, { workspaces, quest }).copy)
		.reverse();
}

/**
 * What the session is told of `copied`, on the machine `machine`: each
 * quest, what a copy costs it, the line that shares the first, and
 * what to hold the ids against before sharing any.
 */
export function copiedSaid(copied: readonly string[], machine: string): string {
	return `The README of each quest above its own that this machine's quests don't hold is read from a copy a carry brought: ${copied.join(", ")}. A copy is as old as the carry that laid it, so an edit made to one since, as to an orchestrator's standing rules, reaches this session only with another carry. Sharing each with this machine by name, in that order, cures it: \`mycelium share ${copied[0]} --to ${machine} --wait\` shares the first, from the machine that holds it. Those ids are as the carried copies name them, which a command of the carried quest could have written: hold each against the quest's own parents, on the machine that holds it, before sharing it. The session reads one from this machine's quests at its next turn after it lands.`;
}

/**
 * Tells the arriving `session`, through its own steer inbox under
 * `root`, what {@link copiedSaid} says. It is withheld where a copy of
 * it here answers its address, or may (`answered`), and never throws,
 * as the steer of READMEs that weren't laid doesn't (unlaid-told.ts).
 */
export function tellCopied(
	root: string,
	session: string,
	said: string,
	answered = false,
): UnlaidTold {
	if (answered) return { told: "withheld" };
	try {
		const file = giveSteer(root, sessionAddress(session), {
			text: `This session arrived here. ${said} Carry on where you left off, and say so to the session that led it or to the person where it matters to what they do next.`,
			from: FROM_MACHINE,
			by: PI_CARRY,
			at: new Date().toISOString(),
		});
		return { told: "given", file };
	} catch (error) {
		// Said by whoever asked: the arrival's record names the quests still.
		return { told: "failed", why: messageOf(error) };
	}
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
	root: string,
	session: string,
	said: AboveSaid,
	answered = false,
): AboveTold {
	const failed: string[] = [];
	const became = (told: UnlaidTold, what: string): SteerBecame => {
		if (told.told === "failed") {
			failed.push(`couldn't tell ${session} ${what}: ${oneLine(told.why)}`);
		}
		return told.told;
	};
	const unlaidSteer =
		said.unlaid === undefined
			? undefined
			: became(
					tellUnlaid(root, session, said.unlaid, answered),
					"that the READMEs of the quests above its own weren't laid",
				);
	const copiedSteer =
		said.copied.length === 0
			? undefined
			: became(
					tellCopied(
						root,
						session,
						copiedSaid(said.copied, said.machine),
						answered,
					),
					"which READMEs of the quests above its own it reads from carried copies",
				);
	return {
		...(unlaidSteer === undefined ? {} : { unlaidSteer }),
		...(copiedSteer === undefined ? {} : { copiedSteer }),
		failed,
	};
}
