/**
 * The authoring conventions, checked where authoring actually happens.
 *
 * A guardian intercepts shell commands, so `gh pr create` is held to
 * the PR format, the title convention and the prose standard. Proposing
 * a change through `review_offer` never touches a shell: it builds a
 * JSON body and posts it to an API. Left alone, that is a way to route
 * around every convention this package enforces, and the better the
 * tool got the more attractive that route became.
 *
 * So the same three checks run here, over the same detectors, before
 * anything is sent. This is not the guardian's code copied: the
 * detectors are pure and shared, and only the response differs. A
 * guardian blocks a command and relents to a human on a repeat, because
 * it cannot rewrite the words. A tool can simply be called again with a
 * better body, so a refusal here is a plain refusal with no relent
 * path, which is also why it cannot loop.
 *
 * The same formatters too. This used to tally an issue word against the
 * offending text, which said "use Canadian English spelling" without
 * naming the word, and printed the title rule's internal word list as
 * though it were a diagnosis: `sentence-case: fix(review, replay,
 * whole, resolution`. The guardian's blocks already name the word and
 * its replacement, and explain what Title Case wants, so both paths now
 * say the same thing and there is one place to improve it.
 */

import { detectProseViolations, formatProseBlock } from "../../prose/index.ts";
import {
	type BodyViolation,
	detectBodyViolations,
	formatBodyBlock,
} from "../sections/gate.ts";
import { PR_SECTIONS, PR_SHAPE } from "../sections/sanctioned.ts";
import type { ChangeSize } from "../sections/shape.ts";
import { detectTitleViolations, formatTitleBlock } from "../title/index.ts";

/** A form a proposal is held to, named as the guard that holds it. */
export type ProposalForm = "sections" | "titles" | "prose";

/** What to fix about a proposal, and which forms it broke. */
export interface ProposalComplaint {
	readonly text: string;
	/** The forms broken, in the guardian's order. */
	readonly broke: readonly ProposalForm[];
}

/** The counts a proposal may run over by a little before it is refused. */
const COUNTED = new Set(["words", "sentences", "codeSpans", "sentenceWords"]);

/** How far over a ceiling a count may run: a quarter. */
const SLACK = 1.25;

/**
 * Whether a violation is a count a little over its ceiling, which goes
 * through. In the week to 6 December the counts refused 2,576
 * proposals and saved none: a description a few words over reads as
 * well as one at the line, and each refusal cost a whole rewrite. The
 * ceilings stay what the skill says, so a writer aims under them.
 */
function slightlyOver(violation: BodyViolation): boolean {
	return (
		violation.kind === "shape" &&
		COUNTED.has(violation.rule) &&
		violation.limit > 0 &&
		violation.actual <= Math.ceil(violation.limit * SLACK)
	);
}

/**
 * A refusal naming what to fix about a proposal, or nothing.
 *
 * The order matters and is the guardian's: structure, then title, then
 * prose. There is no point polishing the words in a section that should
 * not exist, and a wrong title should be caught alongside the structure
 * rather than after the writing has been redone.
 *
 * The size is the change's, as the caller measured it from the checkout
 * or the backend. It is what lets a large change go deeper inside its
 * sections; left out, the body is held to the ordinary shape.
 *
 * A count no more than a quarter over its ceiling is let through.
 */
export function proposalComplaint(
	title: string | undefined,
	body: string | undefined,
	size?: ChangeSize,
): ProposalComplaint | undefined {
	const written = body !== undefined && body.trim() !== "";
	const named = title !== undefined && title.trim() !== "";

	// Every class at once, in the guardian's order. Returning at the first
	// one made each fix reveal the next: a body was refused for its
	// sections, then for its title, then for an emdash, and every round
	// trip through the tool was another chance for something else to go
	// wrong. One refusal that says everything costs one rewrite.
	const blocks: readonly (readonly [ProposalForm, string])[] = [
		[
			"sections",
			written
				? formatBodyBlock(
						detectBodyViolations(
							body,
							{ sanctioned: PR_SECTIONS, shape: PR_SHAPE },
							size,
						).filter((violation) => !slightlyOver(violation)),
						"pull request",
						"github-pr-format",
					)
				: "",
		],
		[
			"titles",
			named
				? formatTitleBlock(
						detectTitleViolations(title),
						"pull request",
						"github-pr-format",
					)
				: "",
		],
		["prose", written ? formatProseBlock(detectProseViolations(body)) : ""],
	];
	const broken = blocks.filter(([, block]) => block !== "");

	if (broken.length === 0) return undefined;
	return {
		text: broken
			.map(([, block]) => block)
			.join("\n")
			.trimEnd(),
		broke: broken.map(([form]) => form),
	};
}
