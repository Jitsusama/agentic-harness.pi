/**
 * A push of a branch needs nobody's word, and the three places that
 * teach what waits on the person say so the same way, with the same
 * limits.
 *
 * The person, 8 December, to a session that had kept a commit back
 * and laid a wait on them over it while they were away: "you don't
 * ever need my permission to push a branch." No gate had held the
 * push: the session judged it theirs to allow. So the mend is in what
 * sessions are taught: the away tool's guideline, which every session
 * reads; `mesh_wait`'s description, read by a session that loads it to
 * lay a wait; and the work skill, read as a push is made. The skill
 * is reached by path, which a run of the changed tests alone doesn't
 * follow, so the rule is held here, where every gate runs it.
 *
 * A council, the same day: the limits stood in the skill alone, so
 * the line every session reads gave the leave without them. Each
 * place now carries them, and each is held here.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AWAY_TOOL } from "../../../extensions/away-workflow/tool-words.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

/** Prose as one line, its wrapping undone. */
const unwrapped = (text: string) => text.replace(/\s*\n\s*/g, " ");

/** The away tool's one line on a push. */
const line =
	AWAY_TOOL.promptGuidelines.find((one) => one.includes("push of a branch")) ??
	"";

/** What the work skill says under the push verb, up to its next part. */
const guide = read("skills/work-guide/SKILL.md");
const from = guide.indexOf("`push` publishes");
const pushing = unwrapped(
	guide.slice(from, guide.indexOf("\n## ", from === -1 ? 0 : from)),
);

/** The sentence of `mesh_wait`'s description that speaks of a push. */
const wait =
	read("extensions/mesh-workflow/tools.ts")
		.split("\n")
		.find(
			(one) =>
				one.includes("Say that this session's quest has something waiting") &&
				one.includes("push of a branch"),
		) ?? "";

describe("a push of a branch", () => {
	it("is found in each of the three places", () => {
		expect(line, "the away tool's line").not.toBe("");
		expect(from, "the skill's part on pushing").toBeGreaterThan(-1);
		expect(wait, "mesh_wait's description").not.toBe("");
	});

	it.each([
		["the away tool's line", line],
		["the work skill", pushing],
		["mesh_wait's description", wait],
	])(
		"is said to need nobody's word in %s, naming which remote",
		(_where, text) => {
			expect(text).toContain(
				"push of a branch to the remote its checkout fetches from",
			);
			expect(text).toContain("needs nobody's word");
		},
	);

	// Without these the leave reads as covering a forced push and a
	// push to the branch everyone builds on, which nobody ruled on.
	it.each([
		["the away tool's line", line],
		["the work skill", pushing],
		["mesh_wait's description", wait],
	])(
		"leaves out a replacing push and a push to trunk in %s",
		(_where, text) => {
			expect(text).toContain("replaces what the remote holds");
			expect(text).toContain("trunk");
		},
	);

	it("is kept in the skill from everything that lists the session as needing them", () => {
		expect(pushing).toContain(
			"Never keep one back for the person by your own judgement, and never end on `Needs you:` or `Blocked:` for one, close on a question about one, or lay an ask, a `mesh_wait` row or a look for one.",
		);
	});

	// A push a guard, a check or the remote refuses is not the
	// session's to force: the refusal says what to do.
	it.each([
		["the away tool's line", line],
		["the work skill", pushing],
	])("leaves a refused push to its refusal in %s", (_where, text) => {
		expect(text).toContain(
			"A push that a tool or the remote refuses is done as its refusal says.",
		);
	});

	// Said as what does not change, so the line is read as leave for
	// nothing but the push.
	it("gives leave for nothing else in the skill", () => {
		expect(pushing).toContain(
			"are not this; nor is a merge, a post in the person's name or a go to production, which are as they were.",
		);
	});
});
