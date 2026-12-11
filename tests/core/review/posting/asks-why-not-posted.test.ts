/**
 * A question why something was not posted is the person's word to
 * post it.
 *
 * Joel, 11 December, in the window of a session a cell had started
 * for him, whose three reviews stood shown and unposted: "why the
 * fuck did you not post?". The line held the word to post and was
 * read as saying not to, since its no stood four words after "why".
 * He had to type "post it".
 */

import { describe, expect, it } from "vitest";
import { asksToPost } from "../../../../lib/core/review/posting/posting.ts";

describe("a line that asks why something was not posted", () => {
	it.each([
		"why the fuck did you not post?",
		"why did you not post them",
		"why have these still not been sent",
		"why were the reviews not posted?",
		"why weren't they posted",
		"why haven't these been posted yet?",
		"why didn't the reviews get posted",
		"why did the reviews I asked for not get posted?",
		"why hasn't my review of it been published",
		"Why didn\u2019t you post it",
	])("says to post, in %j", (typed) => {
		expect(asksToPost(typed), typed).toBe(true);
	});

	it.each([
		"tell me why I should not post this",
		"why should we not post them?",
		"why would I not send it myself",
		"why was this posted?",
		"why wasn't I told this was posted",
		"why didn't you tell me these were posted",
		"why wasn't I asked before this got posted",
		"why haven't you sent me the draft",
		"why was it not sent to me",
		"why hasn't the fix shipped",
		"it was not posted",
		"why not? it was posted",
		"> why did you not post?",
		"why were they not posted?\ndon't post them now",
	])(
		"says nothing to post where the why is of something else, in %j",
		(typed) => {
			expect(asksToPost(typed), typed).toBe(false);
		},
	);
});
