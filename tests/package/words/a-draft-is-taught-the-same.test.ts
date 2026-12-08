/**
 * A message saved as a draft for the person to send is taught in three
 * places, and they say one thing.
 *
 * The away tool's guideline and `mesh_wait`'s description are read by
 * every session; the mail skill is read as a mail draft is made. Each
 * was written on a different day, and a council found them apart: the
 * skill forbade `Needs you:` alone where the tool's words also forbid
 * `Blocked:` and a closing question, and one said the draft is told
 * "in the reply" where the others said "in the reply that ends the
 * run". The skill is reached by path, which a run of the changed
 * tests alone doesn't follow, so the rule is held here, where every
 * gate runs it.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..", "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const TOLD =
	"say once, in the reply that ends the run, where it is and that nothing was sent";

describe("a message saved as a draft for the person to send", () => {
	it.each([
		"extensions/away-workflow/tool-words.ts",
		"extensions/mesh-workflow/tools.ts",
	])("is told the same way in %s", (path) => {
		expect(read(path)).toContain(TOLD);
	});

	// The skill opens its sentence with the word, so only its case differs.
	const skill = read("skills/google-workspace-guide/SKILL.md");
	const from = skill.indexOf('### "Draft an email');
	const drafting = skill.slice(from, skill.indexOf("\n### ", from + 1));

	it("is told the same way where the mail skill teaches making one", () => {
		expect(from, "the skill's part on drafting a mail").toBeGreaterThan(-1);
		expect(drafting).toContain(
			"A draft is the person's to send when they like. Carry on by a road of your own, and say once, in the reply that ends the run, where it is and that nothing was sent.",
		);
	});

	it("is kept there from every ending that lists the session as needing them", () => {
		expect(drafting).toContain(
			"Never end on `Needs you:` or `Blocked:` for it, never close on a question about it, lay no `mesh_wait` row for it and never ask later whether it was sent; work that needs its answer stays undone, and the reply says so.",
		);
	});
});
