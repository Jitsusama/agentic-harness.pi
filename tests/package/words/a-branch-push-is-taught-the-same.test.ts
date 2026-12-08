/**
 * A push of a branch needs nobody's word, and the three places that
 * teach what waits on the person say so the same way.
 *
 * The person, 8 December, to a session that had kept a commit back
 * and laid a wait on them over it while they were away: "you don't
 * ever need my permission to push a branch." No gate had held the
 * push: the session judged it theirs to allow. So the mend is in what
 * sessions are taught: the away tool's guideline and `mesh_wait`'s
 * description, which every session reads, and the work skill, read as
 * a push is made. The skill is reached by path, which a run of the
 * changed tests alone doesn't follow, so the rule is held here, where
 * every gate runs it.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

/** One line of the skill's prose, its wrapping undone. */
const unwrapped = (text: string) => text.replace(/\s*\n\s*/g, " ");

describe("a push of a branch", () => {
	it.each([
		"extensions/away-workflow/tool-words.ts",
		"extensions/mesh-workflow/tools.ts",
	])("is said to need nobody's word in %s", (path) => {
		expect(read(path)).toContain(
			"A push of a branch to its work remote needs nobody's word",
		);
	});

	const skill = unwrapped(read("skills/work-guide/SKILL.md"));

	it("is said to need nobody's word where the work skill teaches pushing", () => {
		expect(skill).toContain(
			"A push of a branch to its work remote needs nobody's word, away or not: push it, and say what went where.",
		);
	});

	it("is kept there from everything that lists the session as needing them", () => {
		expect(skill).toContain(
			"Never hold one for the person, and never end on `Needs you:` or `Blocked:` for one, close on a question about one, or lay a `mesh_wait` row or a look for one.",
		);
	});

	it("leaves theirs what they kept by name", () => {
		expect(skill).toContain(
			"What stays theirs is a merge of work they did not ask for, a post in their name they did not ask for, and a go to production.",
		);
	});
});
