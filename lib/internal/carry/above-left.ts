/**
 * What a session is told, before it is carried, of the quests above
 * its own whose READMEs the carry leaves.
 *
 * A carry takes the README of each quest above the one it carries
 * (above.ts), and the chain stops at one that may not go: kept home,
 * longer than a carry takes, naming another quest, naming what is
 * above it by no quest's id, or not on this machine. Until this said
 * so, such a quest was left out in silence: the session arrived, read
 * no word of that lead's standing rules, and nothing had told it that
 * any were missing.
 *
 * So the session is told, in its own conversation and before that is
 * carried, so that it reads it where it arrives: each quest left, and
 * why. Nothing is refused for one and none is taken that may not go.
 * What it costs is one note at a carry that leaves one, a carry on
 * from a machine that holds only copies included, since which
 * READMEs the machine arrived at holds itself isn't known from here.
 */

import { oneLine } from "../../mesh/one-line.ts";
import { count } from "../../ui/count.ts";
import { automatedText } from "../automated.ts";
import { questsDir } from "../paths.ts";
import { questWorkspacesRoot } from "../quest/workspace/workspace-root.ts";
import {
	type AboveGathered,
	type AboveLeft,
	aboveGatheredHere,
} from "./above.ts";

/**
 * What a carry of `quest` takes and leaves of the quests above it, as
 * this machine's quests hold them, or as an earlier carry brought
 * them here.
 */
export function aboveOnThisMachine(quest: string): AboveGathered {
	return aboveGatheredHere(questsDir(), questWorkspacesRoot(), quest);
}

/**
 * What the session is told of the quests above its own whose READMEs
 * its carry to `to` leaves, or nothing where it leaves none.
 */
export function saidOfAboveLeft(
	left: readonly AboveLeft[],
	to: string,
): string | undefined {
	if (left.length === 0) return undefined;
	const there = oneLine(to);
	const one = left.length === 1;
	return [
		`A carry to ${there} takes the README of each quest above this one, since what a session is told of its place, its lead's standing rules and the groups above it is read from them. It takes none of ${count(left.length, "quest")}, and reads no further up from ${one ? "it" : "them"}:`,
		...left.map((each) => `- ${oneLine(each.quest)}: ${oneLine(each.why)}`),
		`Where ${there} holds a README of its own for ${one ? "it" : "one of them"}, that one is read there. Where it holds none, this session is told nothing there of that quest's standing rules or of any quest above it: ask its lead there for what it needs of them.`,
	].join("\n");
}

/**
 * Tells the session, through `note`, which READMEs above its quest
 * its carry to `to` leaves; nothing where it leaves none, or is given
 * no way to say it. A carry never stops for what it says, so a note
 * that throws says nothing and the work goes all the same.
 */
export async function tellAboveLeft(
	left: readonly AboveLeft[],
	to: string,
	note: ((text: string) => void | Promise<void>) | undefined,
): Promise<void> {
	if (note === undefined) return;
	try {
		const said = saidOfAboveLeft(left, to);
		if (said === undefined) return;
		await note(automatedText("a carry leaves these READMEs", said));
	} catch {
		// Said or not, the carry goes on: what is left is no reason to stay.
	}
}
