/**
 * A look show_person refuses says, as its last words, the call that
 * takes it: the tool by its name and the part to change, so a session
 * refused is never left to guess what to send next.
 */

import { describe, expect, it } from "vitest";
import { refusalOf } from "../../../../lib/mesh/looks/looks.ts";

/** A look said in the second form, which show_person takes whole. */
const bar = {
	kind: "pr" as const,
	target: "https://github.com/Jitsusama/agentic-harness.pi/pull/1378",
	title: "The status bar at narrow widths",
	why: "",
	ask: "",
	happened: "The status bar now keeps the model and the cost at narrow widths",
	matters: "At 76 columns it showed only the folder.",
	act: "Try the Bar",
	choices: ["Keep It", "Roll It Back"],
	follows: ["It stays as it is.", "I put the old bar back tonight."],
};

/** What every such refusal's last sentence opens with. */
const AGAIN = "Call show_person again with";

/** What a look that names the agents' own talk is told of writing. */
const PLAIN =
	"Write it for the person, in plain words that say what it means for him.";

/** A part of a look that names the agents' own talk, and what it names. */
const TALK = [
	[{ happened: "WCJQSG said the bar is ready" }, "a session's address"],
	[{ matters: "See `git log` for what moved." }, "code"],
	[{ act: "Ask WCJQSG" }, "a session's address"],
	[
		{ follows: ["It stays.", "QEST-20261025-123456 takes it."] },
		"a quest's or document's id",
	],
	[{ title: "What [0123abcd] asked for" }, "a mesh message's id"],
] as const;

describe("a look refused for running long", () => {
	it("says the call that takes what happened", () => {
		expect(refusalOf({ ...bar, happened: `${"a".repeat(120)}.` })).toBe(
			`A look's happened is at most 100 characters; it is 121. ${AGAIN} happened as one sentence of at most 100 characters, and the rest moved to matters.`,
		);
	});

	it("says the call that takes why it matters", () => {
		expect(refusalOf({ ...bar, matters: `${"a".repeat(200)}.` })).toBe(
			`A look's matters is at most 200 characters; it is 201. ${AGAIN} matters cut to at most 200 characters.`,
		);
	});
});

describe("a look refused for naming what the person can't place", () => {
	it.each(TALK)("says the part to write again: %j", (part, what) => {
		const [named] = Object.keys(part);

		expect(refusalOf({ ...bar, ...part })).toBe(
			`A look names ${what}, which the person can't place. ${PLAIN} ${AGAIN} ${named} written without it.`,
		);
	});

	it.each([
		["why", { why: "WCJQSG wants it read." }],
		["ask", { ask: "Ask WCJQSG, or just see." }],
	])("says so of a look in its first form: %s", (named, part) => {
		expect(
			refusalOf({
				kind: "pr",
				target: bar.target,
				title: bar.title,
				why: "Yours to read.",
				ask: "Nothing, just to see.",
				...part,
			}),
		).toBe(
			`A look names a session's address, which the person can't place. ${PLAIN} ${AGAIN} ${named} written without it.`,
		);
	});

	// The kinds of talk are read in one order and its parts within each,
	// so of two parts that name it the refusal says one, the same each time.
	it("says one part where two name it, by the talk read first", () => {
		expect(
			refusalOf({
				...bar,
				happened: "See `git log` for what moved",
				matters: "WCJQSG wants it read.",
			}),
		).toBe(
			`A look names a session's address, which the person can't place. ${PLAIN} ${AGAIN} matters written without it.`,
		);
	});

	it("says so of a choice", () => {
		expect(refusalOf({ ...bar, choices: ["Ask WCJQSG", "Drop It"] })).toBe(
			`A look's choice names a session's address, which the person can't place. ${AGAIN} choices written without it.`,
		);
	});
});

describe("a look refused for what it opens", () => {
	it.each([
		["pr", "the pull request's URL, beginning https://"],
		["page", "the page's URL, beginning https://"],
		["file", "the file's absolute path, beginning with a slash"],
		[
			"diff",
			"the diff's URL, beginning https://, or its file's absolute path, beginning with a slash",
		],
		["terminal", "the session's id"],
	] as const)("says what a %s's target is where it has none", (kind, is) => {
		expect(refusalOf({ ...bar, kind, target: " " })).toBe(
			`A look needs what it opens. ${AGAIN} target set to ${is}.`,
		);
	});

	it("says the call that opens a pull request", () => {
		expect(
			refusalOf({ ...bar, target: "Jitsusama/agentic-harness.pi#1070" }),
		).toBe(
			`A pull request opens by its URL. ${AGAIN} target set to the pull request's URL, beginning https://.`,
		);
	});

	it("says the call that opens a page", () => {
		expect(
			refusalOf({ ...bar, kind: "page", target: "example.com/tour" }),
		).toBe(
			`A page opens by its URL. ${AGAIN} target set to the page's URL, beginning https://.`,
		);
	});

	it("says the call that opens a file", () => {
		expect(refusalOf({ ...bar, kind: "file", target: "notes/plan.md" })).toBe(
			`A file opens by its absolute path. ${AGAIN} target set to the file's absolute path, beginning with a slash.`,
		);
	});
});
