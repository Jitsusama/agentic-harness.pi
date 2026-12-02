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

/** A council round's id, as `council-20261202T224628413-000076`. */
const ROUND_ID = /\bcouncil-\d{8}T\d{6,9}-\d{6}\b/;

/** Our word for a finding put off to a date, in any letters. */
const FIX_AFTER = /\bfix-afters?\b/i;

/** A heading that gives a section to our own open changes. */
const OUR_CHANGES =
	/^#{1,6}[^\n]*\bour (?:own )?(?:open )?(?:changes|PRs|pull requests)\b/im;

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
				.map(questAddress),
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
		...new Set(text.split(/[^A-Za-z0-9]+/).filter((w) => addresses.has(w))),
	];
	const marks = [
		...(named.length > 0 ? [`a cell's address: ${named.join(", ")}`] : []),
		...(ROUND_ID.test(text) ? ["a council round's id"] : []),
		...(FIX_AFTER.test(text) ? ["a fix-after"] : []),
		...(OUR_CHANGES.test(text) ? ["a section on our own open changes"] : []),
	];
	if (marks.length === 0) return undefined;
	return [
		"This review goes out in the person's name, and it carries our workings, which its reader doesn't know:",
		...marks.map((mark) => `   ${mark}`),
		"Say what you found as the person would, with no cells, rounds or dates of ours, and leave our own changes out; then publish.",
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
