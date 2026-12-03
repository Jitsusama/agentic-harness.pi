/**
 * What a review posted in the person's name may not carry: our workings.
 *
 * A review goes on somebody else's change under the person's own name,
 * and the reader is a colleague, not a cell. On shop/world#2605308 one
 * went out naming a council round's id, "fix-afters" with our dates, and
 * a section on the overlap with our own open changes: the machinery
 * behind the review, said as if the person had written it. So the bodies
 * are held to four marks of that machinery before the gate: a cell's
 * address, a council round's id, a fix-after, and a heading about our own
 * open changes. Each is refused by name, so the review is rewritten in
 * the person's voice rather than the mark alone stripped out.
 *
 * Apart from `render.ts`, whose prose gate holds the standard every
 * written thing keeps, because this one changes with how our cells name
 * themselves and their work, which nothing else written here does.
 */

import { readdirSync } from "node:fs";
import { questsDir } from "../../lib/internal/paths.ts";
import { questAddress } from "../../lib/mesh/address.ts";

/**
 * A review round's id, of any pass (lib/core/review/ask/run.ts names
 * them), as `council-20261202T224628413-000076`.
 */
const ROUND_ID =
	/\b(?:council|judge|critique|audit|stack)-\d{8}T\d{6,9}-\d{6}\b/i;

/**
 * Our word for a finding put off to a date, in any letters: hyphened,
 * run together, or plural with a space, but not the plain English "fix
 * after".
 */
const FIX_AFTER = /\bfix-?afters?\b|\bfix afters\b/i;

/**
 * Our own open changes, said anywhere, or a heading giving a section to
 * our changes or the overlap with them.
 */
const OUR_CHANGES = [
	/\bour (?:own )?open (?:changes|PRs|pull requests)\b/i,
	/^(?:#{1,6}|\*\*)[^\n]*\b(?:overlap with )?our (?:own )?(?:changes|PRs|pull requests)\b/im,
];

/**
 * A session's address, the last eight of its id in capitals, which is
 * hex: a letter and a digit both, so a word or a year never reads as one.
 * Held to capitals, since a commit is written in small letters.
 */
const SESSION_ADDRESS = /^(?=[0-9A-F]*[A-F])(?=[0-9A-F]*\d)[0-9A-F]{8}$/;

/** A quest's folder, whose last six letters are its cell's address. */
const QUEST_FOLDER = /^QEST-\d{8}-[A-Z0-9]{6}$/;

/** Another change a description names, by `#123` or a `/pull/123` link. */
const NAMED_CHANGE = /(?:#|\/pull\/)(\d{3,})\b/g;

/**
 * Every cell's address this machine knows, from its quests' folders.
 *
 * Read from the folder names alone, since an address is the last six
 * letters of a quest's id and nothing in a README is needed for it.
 */
export function cellAddresses(root: string = questsDir()): Set<string> {
	try {
		return new Set(
			readdirSync(root)
				.filter((name) => QUEST_FOLDER.test(name))
				.map(questAddress)
				// One of digits alone would refuse any six-digit number.
				.filter((address) => /[A-Z]/.test(address)),
		);
	} catch {
		// No quests folder means no cells to name: the other three marks
		// still hold, and a review is never stopped for want of a folder.
		return new Set();
	}
}

/**
 * A refusal naming the marks of our workings in a review's bodies, or
 * nothing when it reads as the person's own.
 */
export function workingsComplaint(
	bodies: readonly string[],
	addresses: ReadonlySet<string>,
): string | undefined {
	const text = bodies.join("\n\n");
	const named = [
		...new Set(
			text
				.split(/[^A-Za-z0-9]+/)
				.filter(
					(word) =>
						addresses.has(word.toUpperCase()) || SESSION_ADDRESS.test(word),
				),
		),
	];
	const marks = [
		...(named.length > 0 ? [`a cell's address: ${named.join(", ")}`] : []),
		...(ROUND_ID.test(text) ? ["a review round's id"] : []),
		...(FIX_AFTER.test(text) ? ["a fix-after"] : []),
		...(OUR_CHANGES.some((said) => said.test(text))
			? ["our own open changes"]
			: []),
	];
	if (marks.length === 0) return undefined;
	return [
		"This goes out in the person's name, and it carries our workings, which its reader doesn't know:",
		...marks.map((mark) => `   ${mark}`),
		"Say what you found as the person would, with no cells, rounds or dates of ours, and leave our own changes out; then send it again.",
	].join("\n");
}

/**
 * The question for the gate when the change's description names other
 * changes the review never mentions, or nothing.
 *
 * Asked rather than refused: a review that read them may still say so
 * without their numbers, and only the person can tell. `label` is the
 * change's own, as `shop/world#123`, so its own number isn't asked of.
 */
export function dependenciesAsked(
	description: string,
	bodies: readonly string[],
	label?: string,
): string | undefined {
	const own = label?.match(/#(\d+)$/)?.[1];
	const said = bodies.join("\n");
	const unsaid = [
		...new Set(
			[...description.matchAll(NAMED_CHANGE)]
				.map((match) => match[1] ?? "")
				.filter((number) => number !== own),
		),
	].filter((number) => !new RegExp(`\\b${number}\\b`).test(said));
	if (unsaid.length === 0) return undefined;
	const list = unsaid.map((number) => `#${number}`).join(", ");
	return `The description names ${list}, which this review never mentions. Were they read alongside it?`;
}
