/**
 * What a review posted in the person's name may not carry: our workings.
 *
 * A review goes on somebody else's change under the person's own name,
 * and the reader is a colleague, not a cell. On shop/world#2605308 one
 * went out naming a council round's id, "fix-afters" with our dates, and
 * a section on the overlap with our own open changes: the machinery
 * behind the review, said as if the person had written it. So the bodies
 * are held to four marks of that machinery before the gate: a cell's or
 * a session's address, a review round's id, a fix-after, and talk of our
 * own open changes. Each is refused by name, so the review is rewritten in
 * the person's voice rather than the mark alone stripped out.
 *
 * Apart from `render.ts`, whose prose gate holds the standard every
 * written thing keeps, because this one changes with how our cells name
 * themselves and their work, which nothing else written here does.
 */

import { readdirSync } from "node:fs";
import { join } from "node:path";
import { questsDir, stateDir } from "../../lib/internal/paths.ts";
import { sessionRegistryDir } from "../../lib/internal/quest/sessions/loaded.ts";
import { questAddress, sessionAddress } from "../../lib/mesh/address.ts";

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
 * Where a word starts: no letter or digit before it. A word boundary
 * would miss one just inside an underscore's bold label, since an
 * underscore counts as a word's letter.
 */
const STARTS = "(?<![A-Za-z0-9])";

/** Where a word ends: no letter or digit after it. */
const ENDS = "(?![A-Za-z0-9])";

/**
 * Our changes, one or many, by any of the words we use for them, with
 * any space between the words, a wrapped line's or a no-break one's, as
 * GitHub shows them all alike.
 */
const OURS = String.raw`${STARTS}our\s+(?:own\s+|other\s+)?(?:open\s+)?(?:changes?|PRs?|pull\s+requests?)${ENDS}`;

/**
 * Our own open changes, or the overlap with ours, said anywhere; or a
 * heading or a bold label, in a list or not, about our changes. A plain
 * "our change" in prose passes, since the person may well say it. A bold
 * label opens on a mark a word follows and closes on a mark a word's end
 * comes before, so the plain words between two bold spans are never
 * read as one; an underscore's opens only where no letter comes before
 * it, as GitHub reads one inside a word as a letter.
 */
const OUR_CHANGES = [
	new RegExp(
		String.raw`${STARTS}our\s+(?:own\s+|other\s+)?open\s+(?:changes?|PRs?|pull\s+requests?)${ENDS}`,
		"i",
	),
	new RegExp(String.raw`\boverlap(?:s|ped|ping)?(?:\s+with)?\s+${OURS}`, "i"),
	new RegExp(
		String.raw`^\s*(?:[-*+]\s+|\d+[.)]\s+)?#{1,6}\s[^\n]*${OURS}`,
		"im",
	),
	new RegExp(
		String.raw`(?:\*\*|${STARTS}__)(?=\S)[^*_\n]*${OURS}[^*_\n]*?(?<=\S)(?:\*\*|__)`,
		"im",
	),
];

/** The folder of the mesh's presence files, one a session it knows. */
function presenceFolder(): string {
	return join(stateDir("mesh-workflow"), "presence");
}

/** A quest's folder, whose last six letters are its cell's address. */
const QUEST_FOLDER = /^QEST-\d{8}-[A-Z0-9]{6}$/;

/** Another change a description names, by `#123` or a `/pull/123` link. */
const NAMED_CHANGE = /(?:#|\/pull\/)(\d{3,})\b/g;

/**
 * Every cell's address this machine knows: each quest's, from its
 * folder's name, and each session's, from the mesh's presence files and
 * the quest workflow's session records, which keep ended ones too. Only
 * known ones, so an eight-letter hex word in a review that names no
 * session of ours still goes out.
 */
export function cellAddresses(
	root: string = questsDir(),
	presence: string = presenceFolder(),
	records: string = sessionRegistryDir(),
): Set<string> {
	const quests = namesIn(root)
		.filter((name) => QUEST_FOLDER.test(name))
		.map(questAddress)
		// One of digits alone would refuse any six-digit number.
		.filter((address) => /[A-Z]/.test(address));
	const sessions = [...namesIn(presence), ...namesIn(records)]
		.filter((name) => name.endsWith(".json"))
		.map((name) => sessionAddress(name.slice(0, -".json".length)))
		.filter((address) => /[A-Z]/.test(address) && /\d/.test(address));
	return new Set([...quests, ...sessions]);
}

/** The names in a folder, or none when it isn't there. */
function namesIn(folder: string): string[] {
	try {
		return readdirSync(folder);
	} catch {
		// No folder means no cells to name: the other marks still hold, and
		// a review is never stopped for want of a folder.
		return [];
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
				.filter((word) => addresses.has(word.toUpperCase())),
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
