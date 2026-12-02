/**
 * The mycelium's words for a quest's kind. Joel, 1 December 18:16:
 * "pick nerdy names that are accurate and make sense and I'm good with
 * them". F0BKO3's page (BRIF-20261201-KW38WA) names a quest a hypha,
 * the thread a mycelium grows along, and a subquest a ramus, a branch
 * off one. The tool takes either word and answers in the new one, while
 * a README keeps the kind it was written with, so every reader of the
 * folders goes on as before. A sidequest has no word of its own yet:
 * the page makes it a hypha tied to the one it came up beside, later.
 */

import type { QuestKind } from "../../quest/types.ts";

/** The word an answer gives for each kind a README records. */
const WORD: Readonly<Record<QuestKind, string>> = {
	quest: "hypha",
	subquest: "ramus",
	sidequest: "sidequest",
};

/** Each word the tool takes for a kind, old and new, to the kind recorded. */
const KIND: ReadonlyMap<string, QuestKind> = new Map([
	["quest", "quest"],
	["subquest", "subquest"],
	["sidequest", "sidequest"],
	["hypha", "quest"],
	["ramus", "subquest"],
]);

/** Every word the tool takes for a kind, as a refusal lists them. */
export const KIND_WORDS = "hypha (or quest), ramus (or subquest) or sidequest";

/** The kind recorded for `word`, old or new, or undefined for none. */
export function kindFrom(word: string | undefined): QuestKind | undefined {
	return word === undefined ? undefined : KIND.get(word.trim().toLowerCase());
}

/** The word an answer gives for `kind`. */
export function kindWord(kind: QuestKind): string {
	return WORD[kind];
}
