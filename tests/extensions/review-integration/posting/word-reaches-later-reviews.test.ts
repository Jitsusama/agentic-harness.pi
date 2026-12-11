/**
 * The person's word for a review of a change reaches the session's
 * later reviews of that change, for a day.
 *
 * Joel, 8 December: "When I give instruction to review something,
 * that means I give approval to post a review." 9 December: "I
 * should not have to type post it when I explicitly asked it to
 * review for me." On 11 December a session whose three reviews had
 * gone on his "post it" read the author's fixes, wrote an approval
 * of one of those changes, and held it for a second "post it": the
 * third time that day he was rung for a word he had given.
 *
 * So once a review of a change has gone from a session on his word,
 * typed in its window, that word stands for the session's later
 * reviews of the same change, a day from when he typed it. Each one
 * says which line of his it went on, he is told in his window what
 * went and what it follows, and the session is told to say why the
 * verdict changed. It reaches no other change, no remark sent
 * outside a review and no other session, and it ends when he says
 * not to.
 */

import { describe, expect, it, vi } from "vitest";
import {
	answered,
	link,
	REFUSED,
	session,
	told,
} from "../../support/asked-review.ts";

const EARLIER = "on the person's earlier word for a review of it";
const HOUR = 60 * 60 * 1000;

/** A session whose first review of `pull` went on a shown draft and "post it". */
const postedOnHisWord = async (pull: number, more: object = {}) => {
	const made = session([pull], more);
	await made.reads(pull);
	await made.drafts(pull, "request-changes");
	await made.call("review_draft", pull, { action: "render" });
	made.hears("post it");
	await made.publishes(pull);
	return made;
};

describe("a later review of a change one went on his word for", () => {
	it("posts on the ask the first went on, with no second ask", async () => {
		const { hears, reviews, drafts, publishes, posts } = session([700]);
		hears(`review ${link(700)}`);
		await reviews(700, "request-changes");
		await drafts(700, "approve");

		const second = await publishes(700);

		expect(second).toContain(
			`Posted an approval on Shopify/world#700 ${EARLIER}: "review ${link(700)}"`,
		);
		expect(posts()).toBe(2);
	});

	it("posts on the word he typed for the first once it was shown", async () => {
		const { reads, drafts, publishes, posts } = await postedOnHisWord(701);
		await reads(701);
		await drafts(701, "approve");

		const second = await publishes(701);

		expect(second).toContain(
			`Posted an approval on Shopify/world#701 ${EARLIER}: "post it"`,
		);
		expect(posts()).toBe(2);
	});

	it("posts a third and a fourth the same way within the day", async () => {
		const { drafts, publishes, posts } = await postedOnHisWord(702);
		await drafts(702, "comment");
		await publishes(702);
		await drafts(702, "approve");

		expect(await publishes(702)).toContain(EARLIER);
		expect(posts()).toBe(3);
	});

	it("tells him in his window what is going, on which line, and what it follows", async () => {
		const { drafts, publishes } = await postedOnHisWord(703);
		told.length = 0;
		await drafts(703, "approve");

		await publishes(703);

		expect(told).toEqual([
			'Posting an approval on Shopify/world#703 on your earlier word for a review of it: "post it". The last review posted on it from here was a request for changes.',
			`Posted an approval on Shopify/world#703, with no remarks on its lines: ${link(703)}`,
		]);
	});

	it("has the session say to him why the verdict changed", async () => {
		const { drafts, publishes } = await postedOnHisWord(704);
		await drafts(704, "approve");

		expect(await publishes(704)).toContain(
			"Say to the person now, in this session's own words, what went and why it is an approval where the last was a request for changes.",
		);
	});

	it("says until when the word stands", async () => {
		const { drafts, publishes } = await postedOnHisWord(705);
		await drafts(705, "approve");

		expect(await publishes(705)).toMatch(
			/That word stands for this session's reviews of Shopify\/world#705 until \d{4}-\d{2}-\d{2} \d{2}:\d{2}Z, or until the person says not to\./,
		);
	});
});

describe("what his word for one review does not reach", () => {
	it("is another change", async () => {
		const { hears, reviews, posts } = session([710, 711]);
		hears(`review ${link(710)}`);
		await reviews(710);

		expect(await reviews(711)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("is a review a day after he typed it", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { drafts, publishes, posts } = await postedOnHisWord(712);
		await drafts(712, "approve");

		vi.setSystemTime(Date.now() + 24 * HOUR);

		expect(await publishes(712)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("is one within the hour before that day ends", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { drafts, publishes, posts } = await postedOnHisWord(713);
		await drafts(713, "approve");

		vi.setSystemTime(Date.now() + 23 * HOUR);

		expect(await publishes(713)).toContain(EARLIER);
		expect(posts()).toBe(2);
	});

	it("is a review once he names the change and says not to", async () => {
		const { hears, drafts, publishes, posts } = await postedOnHisWord(714);
		await drafts(714, "approve");
		hears(`don't review ${link(714)} again`);

		expect(await publishes(714)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it.each(["stop the review", "don't post anything more yet"])(
		"is any review once he says, naming none: %s",
		async (line) => {
			const { hears, drafts, publishes, posts } = await postedOnHisWord(715);
			await drafts(715, "approve");
			hears(line);

			expect(await publishes(715)).toMatch(REFUSED);
			expect(posts()).toBe(1);
		},
	);

	it("is the change at a head the session has not read: it reads, and nothing is asked of him", async () => {
		const own = answered(716);
		const { hears, reads, drafts, publishes, posts } = session([], own);
		hears(`review ${link(716)}`);
		await reads(716);
		await drafts(716, "request-changes");
		await publishes(716);
		await drafts(716, "approve");
		// The author pushed: the host's record now has a new head.
		for (const [key, pushed] of Object.entries(answered(716, "def5678"))) {
			(own[key] as { stdout: string }).stdout = pushed.stdout;
		}

		const stale = await publishes(716);
		await reads(716);
		const posted = await publishes(716);

		expect(stale).toMatch(REFUSED);
		expect(stale).toContain(
			"Read it with review_see diff, bring the draft up to it, and publish again: nothing more is asked of the person.",
		);
		expect(posted).toContain(EARLIER);
		expect(posts()).toBe(2);
	});

	it("is the change once it is merged or closed", async () => {
		const own = answered(720);
		const { hears, reads, drafts, publishes, posts } = session([], own);
		hears(`review ${link(720)}`);
		await reads(720);
		await drafts(720, "request-changes");
		await publishes(720);
		const record = own["Shopify/world/pulls/720"] as { stdout: string };
		record.stdout = JSON.stringify({
			...JSON.parse(record.stdout),
			state: "closed",
		});
		await drafts(720, "approve");

		expect(await publishes(720)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("is a remark sent outside a review", async () => {
		const { hears, reviews, call, posts } = session([717]);
		hears(`review ${link(717)}`);
		await reviews(717);

		const said = await call("review_say", 717, {
			action: "comment",
			body: "One more thought.",
		});

		expect(said).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("is a review after one whose send failed, which may have landed", async () => {
		const { hears, reviews, drafts, publishes, posts } = session([718], {
			"--method POST repos/Shopify/world/pulls/718/reviews": {
				code: 1,
				stderr: "HTTP 422",
			},
		});
		hears(`review ${link(718)}`);
		await reviews(718);
		await drafts(718, "approve");

		expect(await publishes(718)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("is a change no review went on here, though he typed a word to post", async () => {
		const { hears, reviews, posts } = session([719]);
		hears("post it");

		expect(await reviews(719)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});
});
