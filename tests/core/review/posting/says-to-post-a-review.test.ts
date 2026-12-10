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
import {
	keepsThePost,
	saysAReviewIsPosted,
} from "../../../../lib/core/review/posting/says-to-post-a-review.ts";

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
		// A review that only says which fix or change is landed.
		"land the review fixes",
		"land the review fix",
		"land the review-integration change",
		"land the feedback changes",
		// A landing spoken of, which is no word to land one.
		"hold off on landing the review",
		"stop landing reviews without asking me first",
	])("is not heard in %j", (typed) => {
		expect(asksToPost(typed), typed).toBe(false);
	});

	// A fix said not to be landed yet takes no review back either.
	it.each([
		"post the review.\ndon't land the review fix yet",
		"post the review.\ndon't land the review-integration change yet",
	])("leaves a word to post standing in %j", (typed) => {
		expect(asksToPost(typed), typed).toBe(true);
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
		"I think you should post a review of it",
		"land a new review on my change",
		"post your review of the first one",
		"land a new review, thanks",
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
		// A review that says which fixes are shipped, or what is mended
		// before a change is.
		"ship the review fixes",
		"address the review feedback and ship it",
		"fix what the review found, then ship it",
		"review it and ship it",
		// A post said to be needless, or kept from.
		"no need to post a review",
		"no need to post a review, just read it",
		"read it without posting a review",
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
		"I want to post the review myself",
		"I'm going to post the review myself, just draft it",
		"post the review, but run it by me first",
		"post a review but I want to see it first",
		"post the review, but wait for my ok",
		"post the review after showing me the draft",
		"before you post a review, check with me",
		"review it and send it back to me",
		// Said on the line after, which is as much his word.
		"land a new review\nlet me read it first",
		"post a review of it\nI'll post it myself once I've read it",
	])("hears no word to post it now in %j", (typed) => {
		expect(asksToPostAReview(typed), typed).toBe(false);
	});
});

describe("one line, read for a review said to be posted", () => {
	it.each([
		"land a new review",
		"post *your* feedback on it",
		"write it up, then send it",
	])("says so of %j, or not", (line) => {
		expect(saysAReviewIsPosted(line), line).toBe(
			line !== "write it up, then send it",
		);
	});

	// Told of a post made, which keeps none back.
	it.each([
		"land a new review and let me know when it is up",
		"post a review of it and tell me what you found",
		"I think you should post a review of it",
	])("keeps no post for the person in %j", (line) => {
		expect(keepsThePost(line), line).toBe(false);
	});

	it.each([
		"let me read it first",
		"tell me before you post it",
		"I'd rather post it _myself_",
	])("keeps the post for the person in %j", (line) => {
		expect(keepsThePost(line), line).toBe(true);
	});
});
