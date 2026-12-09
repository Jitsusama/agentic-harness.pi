/**
 * Words that ask for a review and name nothing to review: what a
 * line typed in a session started with nobody's ask must say before
 * the start's words say which change it means.
 */

import { describe, expect, it } from "vitest";
import { asksAReviewOfNothing } from "../../../../lib/core/review/posting/posting.ts";

describe("words that ask for a review and say of nothing which", () => {
	it.each([
		"make sure we do a strong review, and match it against our own rules",
		"Review it thoroughly",
		"i want feedback he can act on",
		"be kind\nand keep the review short",
		"> quoted words\ngive it a thorough reviewing",
	])("are so: %s", (line) => {
		expect(asksAReviewOfNothing(line), line).toBe(true);
	});

	it.each([
		["ask for no review", "carry on with it"],
		["only say to look", "take a look at the build"],
		["name a change", "review https://github.com/Shopify/world/pull/12"],
		["name a change by its label", "review Shopify/world#12"],
		["hold a link", "review https://chat.example/archives/C1/p1"],
		["say not to review", "don't review it yet"],
		["say not to post", "review it but don't post it"],
		["take every review back", "stop the review"],
		["ask only in a quoted line", "> review it\nok"],
		["hold the word only inside another", "preview it"],
	])("are not so where they %s", (_what, line) => {
		expect(asksAReviewOfNothing(line), line).toBe(false);
	});
});
