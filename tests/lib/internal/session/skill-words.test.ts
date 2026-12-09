/**
 * What was typed where pi put a skill's text in its place, read from
 * a user's text as pi writes one.
 */

import { describe, expect, it } from "vitest";
import { skillTyped } from "../../../../lib/internal/session/skill-words.ts";

const OPENS =
	'<skill name="review-guide" location="/skills/review-guide/SKILL.md">';

describe("what was typed where a skill's text stands", () => {
	it("is the skill's name where nothing was typed after it", () => {
		expect(skillTyped(`${OPENS}\n# Review\n\nRead it.\n</skill>`)).toBe(
			"/skill:review-guide",
		);
	});

	it("is the name and what was typed after it", () => {
		expect(skillTyped(`${OPENS}\n# Review\n</skill>\n\nthe change above`)).toBe(
			"/skill:review-guide the change above",
		);
	});

	it("ends the skill's text at the last closing, since a skill may show one", () => {
		expect(
			skillTyped(`${OPENS}\nEnd with\n</skill>\nas here.\n</skill>\n\nnow`),
		).toBe("/skill:review-guide now");
	});

	it.each([
		["a line that opens with no skill", "Read the review guide"],
		["a skill's text that never closes", `${OPENS}\n# Review`],
		["a closing with words run on after it", `${OPENS}\nx\n</skill>and on`],
		["a skill with no name", '<skill name="" location="/x">\nx\n</skill>'],
	])("is nothing for %s", (_what, words) => {
		expect(skillTyped(words)).toBeUndefined();
	});
});
