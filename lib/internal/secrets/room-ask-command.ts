/**
 * Why the command of a secret ask from another machine is refused
 * before Joel sees it (room-ask.ts), in the order it is said.
 *
 * The list first (room-ask-programs.ts): a program on no list, or a
 * call the list holds, is refused whatever else it is. What it would
 * do to production (room-ask-production.ts) is read only of a call
 * the list lets by, which runs none of its words, so a word of it
 * that only names a tool or a shell is no call. Until 5 December the
 * production reading was said first, and three rules by name (a cloud
 * tool named where the guard read no call of it, a word that may run
 * the others as a script, a cloud program run as more than the
 * command's one call) ran only for a command the list refused anyway.
 * They are gone; what is let by is what it was, to the call.
 *
 * Two things are still said ahead of the list's words (HBZALA's
 * ruling of 4 December): a change to production the guard itself
 * finds, so a room that tried a production write is told so, and a
 * shell handed anything but one plain command, a word with more for
 * it to fill in than the secret, or the secret joined to a letter,
 * since a shell is on no list and is let by for the program its one
 * plain command runs.
 *
 * A program on no list is counted whichever of those words are said
 * (room-ask-unlisted.ts), so the list may grow by what rooms asked
 * for. The shells read here (sh, bash, dash) are what a room wraps a
 * call in, so none of the three is counted, one handed to another
 * among them; any other shell is counted as the program it is. And
 * the line of a shell read here counts its program where it is read
 * as one plain command, and nothing where it is not: an operator, a
 * variable set, the secret outside double quotes or run as the
 * program, a word the shell keeps for itself, `echo` and `printf`
 * among them, which bare are counted (the rounds on #2815).
 */

import type { CloudJudgement } from "../../core/internal/guardian/production-cloud-gate.ts";
import { namesNoProgram, oneCall, readsALine } from "./room-ask-plain.ts";
import { reachesProduction, saidAhead } from "./room-ask-production.ts";
import { notAsked } from "./room-ask-programs.ts";

/** Why a command is refused unseen. */
export interface Unseen {
	readonly why: string;
	/**
	 * The program it was refused for, where that is on no list of
	 * those a room may ask for, whichever words the refusal says.
	 * sh, bash and dash are none, nor is a line of theirs that is
	 * not read as one plain command of a program written out: a word
	 * the shell keeps for itself (`exec`, `echo`) is none.
	 */
	readonly unlisted?: string;
}

/** How a refusal for what a command may do to production ends. */
const NOT_FROM_AWAY =
	", and nothing that may reach production is asked for from another machine";

/**
 * Why `argv`, the command of an ask whose secret is given in `given`,
 * is refused before Joel sees it, or nothing where it may be put to
 * him.
 */
export function refusedUnseen(
	argv: readonly string[],
	judged: CloudJudgement,
	given: string,
): Unseen | undefined {
	const not = notAsked(oneCall(argv, given));
	if (not === undefined) {
		const reaches = reachesProduction(argv, judged, given);
		return reaches === undefined
			? undefined
			: { why: `${reaches}${NOT_FROM_AWAY}` };
	}
	const ahead = saidAhead(argv, judged, given);
	const counted =
		namesNoProgram(argv, given) === undefined && !readsALine(not.unlisted ?? "")
			? not.unlisted
			: undefined;
	return {
		why: ahead === undefined ? not.why : `${ahead}${NOT_FROM_AWAY}`,
		...(counted === undefined ? {} : { unlisted: counted }),
	};
}
