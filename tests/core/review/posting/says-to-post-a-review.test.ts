/**
 * Whether what the person typed says to post a review, before one is
 * written: "land a new review", "write it up and post the review".
 * Such a line is their word for the review the run it begins writes
 * and shows, where a bare "go ahead" said of something else is not.
 */

import { describe, expect, it } from "vitest";
import {
	asksToPost,
	asksToPostAReview,
} from "../../../../lib/core/review/posting/posting.ts";

describe("a review said to be landed", () => {
	it.each([
		"land a new review",
		"please land that review",
		"land your feedback on it",
	])("is heard in %j as a word to post", (typed) => {
		expect(asksToPost(typed), typed).toBe(true);
	});

	it.each([
		"land it",
		"the plane will land",
		"we land the change, then review it",
		"we land the change then review it",
		"land it once the review is in",
		"land it after review",
		"land this and review the next one",
		"land the change after review",
		"> land a new review",
	])("is not heard in %j", (typed) => {
		expect(asksToPost(typed), typed).toBe(false);
	});

	// A change said not to be landed yet takes no review back.
	it("leaves a word to post standing beside a change said not to be landed", () => {
		const typed = "post the review.\ndon't land it until the review is posted";

		expect(asksToPost(typed), typed).toBe(true);
	});

	it.each(["don't land the review yet", "do not land a review on that one"])(
		"is turned down in %j",
		(typed) => {
			expect(asksToPost(typed), typed).toBe(false);
		},
	);
});

describe("whether what the person typed says to post a review", () => {
	it.each([
		"land a new review",
		"post a review of it",
		"write up your feedback and send it",
		"tighten the summary and post the review",
		"can you post a new review?",
		"thanks.\nnow publish the review",
		"I want you to post a review of it",
		"review it and post it",
		"review the change, then submit it",
	])("hears %j as saying to", (typed) => {
		expect(asksToPostAReview(typed), typed).toBe(true);
	});

	it.each([
		"go ahead",
		"post it",
		"send those",
		"review it",
		"did you post the review?",
		"> post the review",
		"post it\n> post the review",
		"don't post the review",
		"post the review.\ndon't send it yet",
		"review the second one.\ngo ahead",
	])("hears no word to post a review in %j", (typed) => {
		expect(asksToPostAReview(typed), typed).toBe(false);
	});

	// A word to post and a word for a review on one line, where the
	// one doesn't say to post the other.
	it.each([
		"go ahead and review it",
		"review this before we ship",
		"review it and send me a summary",
		"send me your feedback",
		"send your feedback to me",
		"land it once the review is in",
		"post the comment, then review the next one",
	])("hears no review said to be posted in %j", (typed) => {
		expect(asksToPostAReview(typed), typed).toBe(false);
	});

	// The person posting it themselves, or first, is no word to post it.
	it.each([
		"write the review, I'll post it myself",
		"I'll post the review myself",
		"should I post the review?",
		"let me post the review",
		"post the review once I've read it",
		"write a review and post it when I say",
		"post a review, but show me the draft before",
	])("hears no word to post it now in %j", (typed) => {
		expect(asksToPostAReview(typed), typed).toBe(false);
	});
});
