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
		"> land a new review",
	])("is not heard in %j", (typed) => {
		expect(asksToPost(typed), typed).toBe(false);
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
	])("hears %j as saying to", (typed) => {
		expect(asksToPostAReview(typed), typed).toBe(true);
	});

	it.each([
		"go ahead",
		"post it",
		"send those",
		"review it",
		"did you post the review?",
		"should the review be posted?",
		"> post the review",
		"don't post the review",
		"post the review.\ndon't send it yet",
		"review the second one.\ngo ahead",
	])("hears no word to post a review in %j", (typed) => {
		expect(asksToPostAReview(typed), typed).toBe(false);
	});
});
