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
	WINDOW,
} from "../../support/asked-review.ts";

const EARLIER = "on the person's earlier word for a review of it";
const HOUR = 60 * 60 * 1000;

/** The host's answer to a review sent on `pull`, which a case may fail. */
const SENT = (pull: number) =>
	`--method POST repos/Shopify/world/pulls/${pull}/reviews`;

/** A session over `pull` whose sends a case can make fail and mend. */
const failing = (pull: number) => {
	const send = { code: 0, stderr: "" };
	const made = session([pull], { [SENT(pull)]: send });
	return {
		...made,
		fails: () => Object.assign(send, { code: 1, stderr: "HTTP 502" }),
		mends: () => Object.assign(send, { code: 0, stderr: "" }),
	};
};

/** His window, where he types `line` as a send is under way. */
const typesAsItSends = (hears: (text: string) => unknown, line: string) => ({
	...WINDOW,
	ui: {
		notify: (said: string) => {
			told.push(said);
			if (said.startsWith("Posting ")) hears(line);
		},
	},
});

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
		await drafts(702, "comment");
		await publishes(702);
		await drafts(702, "approve");

		expect(await publishes(702)).toContain(EARLIER);
		expect(posts()).toBe(4);
	});

	it("says of a third what the second was, not the first", async () => {
		const { drafts, publishes } = await postedOnHisWord(706);
		await drafts(706, "comment");
		await publishes(706);
		told.length = 0;
		await drafts(706, "approve");

		await publishes(706);

		expect(told[0]).toContain(
			"The last review posted on it from here was a review.",
		);
	});

	it("posts one written in a run another's words began, as his ask would", async () => {
		const { stub, hears, reads, drafts, publishes, posts } =
			await postedOnHisWord(707);
		await stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);
		hears("a peer says the author pushed a fix", "extension");
		await reads(707);
		await drafts(707, "approve");

		expect(await publishes(707)).toContain(EARLIER);
		expect(posts()).toBe(2);
	});

	it("says, where a remark outside a review is refused, that a review of it posts", async () => {
		const { hears, reviews, call } = session([708]);
		hears(`review ${link(708)}`);
		await reviews(708);

		const said = await call("review_say", 708, {
			action: "comment",
			body: "One more thought.",
		});

		expect(said).toMatch(REFUSED);
		expect(said).toContain("which reaches this session's later reviews of it");
		expect(said).not.toContain("once they then say");
	});

	it("takes a newer word of his as the one that reaches, a day from it", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-11T09:00:00Z"));
		const { hears, reviews, drafts, publishes, posts } =
			await postedOnHisWord(709);
		vi.setSystemTime(new Date("2026-12-12T10:00:00Z"));
		hears(`review ${link(709)} again`);

		const asked = await reviews(709, "comment");
		vi.setSystemTime(new Date("2026-12-13T09:00:00Z"));
		await drafts(709, "approve");
		const later = await publishes(709);

		expect(asked).toContain("until 2026-12-13 10:00Z");
		expect(later).toContain(`${EARLIER}: "review ${link(709)} again"`);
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
			/That word stands for this session's reviews of Shopify\/world#705 until \d{4}-\d{2}-\d{2} \d{2}:\d{2}Z, or until the person says not to or this pi starts again\./,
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

	it("is a review a day after he typed it, though one went on it since", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { drafts, publishes, posts } = await postedOnHisWord(721);
		vi.setSystemTime(Date.now() + 23 * HOUR);
		await drafts(721, "comment");
		await publishes(721);
		await drafts(721, "approve");

		vi.setSystemTime(Date.now() + 2 * HOUR);

		expect(await publishes(721)).toMatch(REFUSED);
		expect(posts()).toBe(2);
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

	it.each([
		"stop posting",
		"hold off",
		"no more reviews on that pull",
		"don't approve it yet",
		"hold the approval",
		"ask me before posting again",
		"stop",
		"show me the next review before you post it",
	])("is any review once he holds it back: %s", async (line) => {
		const { hears, drafts, publishes, posts } = await postedOnHisWord(722);
		await drafts(722, "approve");
		hears(line);

		expect(await publishes(722)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it.each(["thanks, that reads well", "what did morgan push since?"])(
		"is still reached after a line that holds nothing back: %s",
		async (line) => {
			const { hears, drafts, publishes, posts } = await postedOnHisWord(723);
			await drafts(723, "approve");
			hears(line);

			expect(await publishes(723)).toContain(EARLIER);
			expect(posts()).toBe(2);
		},
	);

	it("is a review once he said to stop as an earlier one was being sent on his word", async () => {
		const { hears, call, drafts, publishes, posts } =
			await postedOnHisWord(724);
		await drafts(724, "comment");
		await call(
			"review_draft",
			724,
			{ action: "publish" },
			typesAsItSends(hears, "stop the review"),
		);
		await drafts(724, "approve");

		expect(await publishes(724)).toMatch(REFUSED);
		expect(posts()).toBe(2);
	});

	it("is a review once he said to stop as the first was being sent on his ask", async () => {
		const { hears, call, reads, drafts, publishes, posts } = session([725]);
		hears(`review ${link(725)}`);
		await reads(725);
		await drafts(725, "request-changes");
		await call(
			"review_draft",
			725,
			{ action: "publish" },
			typesAsItSends(hears, "stop the review"),
		);
		await drafts(725, "approve");

		expect(await publishes(725)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("is a review once he said to stop as the first was being sent on his typed word", async () => {
		const { hears, call, reads, drafts, publishes, posts } = session([726]);
		await reads(726);
		await drafts(726, "request-changes");
		await call("review_draft", 726, { action: "render" });
		hears("post it");
		await call(
			"review_draft",
			726,
			{ action: "publish" },
			typesAsItSends(hears, "hold off on posting"),
		);
		await drafts(726, "approve");

		expect(await publishes(726)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("is a review once the session became another", async () => {
		const { stub, reads, drafts, publishes, posts } =
			await postedOnHisWord(727);
		await stub.lifecycle.get("session_start")?.(
			{ type: "session_start", reason: "new" },
			{ sessionManager: { getSessionId: () => "another" } },
		);
		await reads(727);
		await drafts(727, "approve");

		expect(await publishes(727)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("is a change of the same name on another host", async () => {
		const own = answered(728);
		const { hears, reads, drafts, publishes, posts } = session([], own);
		hears(`review ${link(728)}`);
		await reads(728);
		await drafts(728, "request-changes");
		await publishes(728);
		const record = own["Shopify/world/pulls/728"] as { stdout: string };
		record.stdout = JSON.stringify({
			...JSON.parse(record.stdout),
			html_url: "https://git.example.com/Shopify/world/pull/728",
		});
		await reads(728);
		await drafts(728, "approve");

		expect(await publishes(728)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("is a change whose host says no head, which is shown first", async () => {
		const own = answered(729);
		const { hears, reads, drafts, publishes, posts } = session([], own);
		hears(`review ${link(729)}`);
		await reads(729);
		await drafts(729, "request-changes");
		await publishes(729);
		const record = own["Shopify/world/pulls/729"] as { stdout: string };
		record.stdout = JSON.stringify({
			...JSON.parse(record.stdout),
			head: { ref: "topic" },
		});
		await drafts(729, "approve");

		const held = await publishes(729);

		expect(held).toMatch(REFUSED);
		expect(held).toContain("its host says no head for it");
		expect(posts()).toBe(1);
	});

	it("is the review that went, published again", async () => {
		const { publishes, posts } = await postedOnHisWord(730);

		await publishes(730);

		expect(posts()).toBe(1);
	});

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

	it("is a review after a first whose send failed, which may have landed", async () => {
		const { hears, reviews, drafts, publishes, fails, posts } = failing(718);
		fails();
		hears(`review ${link(718)}`);
		await reviews(718);
		await drafts(718, "approve");

		expect(await publishes(718)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("is a review after a later one's send failed on that word", async () => {
		const { hears, reviews, drafts, publishes, fails, mends, posts } =
			failing(731);
		hears(`review ${link(731)}`);
		await reviews(731, "request-changes");
		await drafts(731, "comment");
		fails();
		const failed = await publishes(731);
		mends();
		await drafts(731, "approve");

		expect(failed).toContain(
			"The person's earlier word reaches nothing more here",
		);
		expect(await publishes(731)).toMatch(REFUSED);
		expect(posts()).toBe(2);
	});

	it("is a review after a new ask's send failed while the word stood", async () => {
		const { hears, reviews, drafts, publishes, fails, mends, posts } =
			failing(732);
		hears(`review ${link(732)}`);
		await reviews(732, "request-changes");
		hears(`review ${link(732)} again`);
		fails();
		await reviews(732, "comment");
		mends();
		await drafts(732, "approve");

		expect(await publishes(732)).toMatch(REFUSED);
		expect(posts()).toBe(2);
	});

	it("is a review after a shown draft's send failed while the word stood", async () => {
		const { hears, call, reviews, drafts, publishes, fails, mends, posts } =
			failing(733);
		hears(`review ${link(733)}`);
		await reviews(733, "request-changes");
		await drafts(733, "comment");
		await call("review_draft", 733, { action: "render" });
		hears("post it");
		fails();
		await publishes(733);
		mends();
		await drafts(733, "approve");

		expect(await publishes(733)).toMatch(REFUSED);
		expect(posts()).toBe(2);
	});

	it("is a change no review went on here, though he typed a word to post", async () => {
		const { hears, reviews, posts } = session([719]);
		hears("post it");

		expect(await reviews(719)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});
});
