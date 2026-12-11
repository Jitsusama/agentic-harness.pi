/**
 * What the fleet's own words say of work a cell should carry: they
 * must not forbid what a fleet is (several passes at once), and must
 * say where a piece of work goes instead.
 */

import { describe, expect, it } from "vitest";
import {
	SUBAGENT_DESCRIPTION,
	SUBAGENT_PROMPT_SNIPPET,
} from "../../../extensions/subagent-workflow/declaration.ts";

describe("the fleet's own words", () => {
	it("send a piece of work with an outcome of its own to a cell, never to a fleet", () => {
		expect(SUBAGENT_DESCRIPTION).toContain(
			"Never in a cell's place: a piece of work with an outcome of its own goes to a cell (mesh_sprout, or quest spawn where it starts one), never to a fleet.",
		);
		expect(SUBAGENT_PROMPT_SNIPPET).toContain("Never in a cell's place");
	});

	it("do not forbid passes run at once, which is what a fleet is", () => {
		expect(SUBAGENT_DESCRIPTION).not.toContain("done in parallel");
		expect(SUBAGENT_PROMPT_SNIPPET).not.toContain("to be spread");
	});
});
