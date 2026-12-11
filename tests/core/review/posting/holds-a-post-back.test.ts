/**
 * A line that holds a post back, read broadly: what ends a word of
 * the person's that reaches a session's later reviews. A miss here
 * posts in his name after he typed not to, so it errs toward ending;
 * a line wrongly heard costs him one more line to post.
 */

import { describe, expect, it } from "vitest";
import { holdsAPostBack } from "../../../../lib/core/review/posting/holds-a-post-back.ts";

describe("a line that holds a post back", () => {
	it.each([
		"stop posting",
		"stop posting reviews",
		"hold off",
		"hold off on posting",
		"no more reviews",
		"no more reviews on that pull",
		"don't approve it",
		"do not approve https://github.com/Shopify/world/pull/7",
		"do not approve anything without me",
		"hold the approval",
		"ask me before posting again",
		"stop",
		"Stop.",
		"wait",
		"not yet",
		"show me the next review before you post it",
		"don't approve it yet",
		"hold off on https://github.com/Shopify/world/pull/7",
		"I haven't decided, so nothing gets sent until I say",
		"wait for CI before you approve",
		"never post without asking me",
		"don\u2019t send any more reviews",
		"that reads well.\nhold off on the approval though",
		"pause the reviews",
	])("is heard in: %s", (line) => {
		expect(holdsAPostBack(line), `${line} holds a post back`).toBe(true);
	});

	it.each([
		"post it",
		"yes, post them",
		"thanks, that reads well",
		"what did the author push since?",
		"check it again after the next push",
		"review it again",
		"looks good, approve it",
		"the build stopped an hour ago, can you look at the logs for me today?",
		"I did not sleep. Anyway: what does the second file of it do?",
		"",
	])("is not heard in: %s", (line) => {
		expect(holdsAPostBack(line), `${line} holds nothing back`).toBe(false);
	});

	// The test's timeout bounds this: each sentence is read once.
	it("answers at once for a long pasted text", () => {
		expect(
			holdsAPostBack("the log said nothing of note here\n".repeat(20_000)),
			"nothing in it holds a post back",
		).toBe(false);
	});
});
