/**
 * Which kinds of refusal kept trees pi's git wouldn't run in, for a
 * sweep's log line.
 *
 * A sweep keeps a tree pi's git refuses, since it can't be judged, and
 * its line said only how many: on 9 December a run at home kept 27 for
 * that one reason, and nothing written said whether their `.git` was a
 * link, their repository stood unguarded or their folder held no `.git`
 * at all, which are mended in three different places. A refusal's words
 * name its folders, so no two read alike. Here each is cut to its kind:
 * the door it may open with taken off, each path said as a folder, and
 * its first sentence kept. The line then counts each kind and names the
 * first tree of it, so one tree can be looked at.
 */

import { withoutDoor } from "../../internal/sandbox/tree-git.ts";

/** A tree pi's git was refused in, with the refusal's words. */
export interface GitRefusal {
	readonly path: string;
	readonly said: string;
}

/** The most kinds of refusal one log line names. */
export const GIT_REFUSALS_NAMED = 8;

/**
 * The kinds of refusal among `refused`, the commonest first: how many
 * trees each kept and the first of them, or nothing when none was.
 */
export function gitRefusedSaid(refused: readonly GitRefusal[] | undefined): {
	gitRefused?: Record<string, { count: number; first: string }>;
} {
	if (refused === undefined || refused.length === 0) return {};
	const kinds = new Map<string, { count: number; first: string }>();
	for (const { path, said } of refused) {
		const kind = kindOf(said);
		const met = kinds.get(kind);
		kinds.set(kind, {
			count: (met?.count ?? 0) + 1,
			first: met?.first ?? path,
		});
	}
	return {
		gitRefused: Object.fromEntries(
			[...kinds]
				.sort(([, a], [, b]) => b.count - a.count)
				.slice(0, GIT_REFUSALS_NAMED),
		),
	};
}

/** What a refusal that came with no words is counted as. */
const SAID_NOTHING = "it said nothing";

/** The most characters of a kind one log line says. */
const KIND_CHARS = 240;

/**
 * An absolute path as a refusal names one: from a slash that opens a
 * word to the last character that isn't the possessive, comma, bracket
 * or stop after it.
 */
const A_PATH = /(^|[\s(])\/[^\s',)]*[^\s',).:;]/g;

/**
 * A refusal's kind: its words past the door, each path said as a
 * folder, cut at the end of its first sentence.
 */
function kindOf(said: string): string {
	const words = withoutDoor(said.trim()).replace(A_PATH, "$1a folder");
	if (words === "") return SAID_NOTHING;
	const end = words.indexOf(". ");
	const first = end < 0 ? words : words.slice(0, end + 1);
	return first.slice(0, KIND_CHARS);
}
