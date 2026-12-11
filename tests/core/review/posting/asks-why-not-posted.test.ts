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
		"ok, why didnt you post them like i asked?",
		"why the hell haven't the three reviews been posted yet",
		"why did you still not send those",
		"so why hasn't that review been submitted?",
		"why did you not post it yet",
		"why were the reviews not posted on the pull request already?",
	])("says to post, in %j", (typed) => {
		expect(asksToPost(typed), typed).toBe(true);
	});

	// Each of these was heard as his word to post by the first cut of
	// this reading, and is not: a post in his name can't be taken back.
	it.each([
		// The why is no question the line opens with.
		"tell me why I should not post this",
		"this is exactly why you can't post in my name",
		"that's why we don't want you to post it",
		"here's why you shouldn't post these",
		"this is why you don't post without asking",
		"no idea why it broke but do not post it",
		"not sure why you did that please don't post",
		// The question is whether to post at all, or of his own post.
		"why should we not post them?",
		"why shouldn't these be posted?",
		"why would I not send it myself",
		"why don't we just not post it",
		"why can't you just not post it",
		"why haven't I posted it",
		// An order not to post that follows a why of something else.
		"why is this so slow dont post yet",
		"why are you asking again do not post it",
		"why the rush never post without me",
		"wait why are you doing this dont post",
		// The no is of another verb, or there is none.
		"why was this posted?",
		"why was that comment posted?",
		"why wasn't I told this was posted",
		"why didn't you tell me these were posted",
		"why didn't you tell me you posted it",
		"why do you think I didn't want it posted?",
		"why wasn't I asked before this got posted",
		// What was not sent is no review, or goes to him.
		"why haven't you sent me the draft",
		"why was it not sent to me",
		"why hasn't the fix shipped",
		"why was the fix not sent upstream",
		"why has the patch not been submitted",
		"why haven't the logs been sent anywhere",
		"why did the build not get published",
		"why isn't the draft posted to the channel for me to read first",
		"why did you not post it before I read it",
		// The question, then a word to hold or turn.
		"why did you not post it, wait",
		"why did you not post it yet, hold off",
		"why did you not post it stop",
		"why did you not post it yet, leave it for now",
		"why did you not post these cancel that",
		"why were the reviews not posted keep them back",
		"so why did you not post it when you were told to hold",
		"why did you not post nothing",
		"why did you not send the approval back",
		// No question of why, a quote, and a no on another line.
		"it was not posted",
		"why not? it was posted",
		"> why did you not post?",
		"why were they not posted?\ndon't post them now",
	])("says nothing to post, in %j", (typed) => {
		expect(asksToPost(typed), typed).toBe(false);
	});
});
