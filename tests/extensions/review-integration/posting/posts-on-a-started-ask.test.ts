/**
 * A review the person asked for where they started the session posts
 * on that ask, with no second word.
 *
 * Joel, 8 December, three times: he asked at his own shell for work
 * to be started on another machine with the words "heavily review"
 * and a link to a message. Each started session wrote its review and
 * then held it for a word typed in a window on a machine he never
 * opens, since the words a session is started with are its starter's.
 * Where the session's node says the person asked the start, those
 * words are their ask, as a line typed in a window is: of each change
 * the session reads in the run its first words start, once.
 */

import { describe, expect, it } from "vitest";
import {
	keepStartedAsk,
	noteStartUnasked,
} from "../../../../lib/internal/session/started-ask.ts";
import {
	link,
	REFUSED,
	session,
	told,
	WINDOW,
} from "../../support/asked-review.ts";

const message = "https://chat.example/archives/C1/p1796742949475689";
const FIRST = "This session was sprouted, and quest QEST-1 is made for it.";
const STARTED =
	"because the person asked for a review of it where they started this session, on home";
const HOUR = 60 * 60 * 1000;

/** Each case's ask is its own: one taken is taken for good. */
let asks = 0;

/** A session whose start its node says the person asked with `text`. */
const startedWith = (pulls: number[], text: string, ago = HOUR) => {
	const made = session(pulls);
	asks += 1;
	keepStartedAsk(WINDOW, {
		text,
		at: Date.now() - ago,
		from: "home",
		words: asks.toString(16).padStart(64, "0"),
		firstWords: FIRST,
	});
	const begins = () => made.hears(FIRST, "extension");
	const ends = () =>
		made.stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);
	return { ...made, begins, ends };
};

describe("a review asked for where the session was started", () => {
	it("posts on the change the session reads in the run its first words start", async () => {
		const { begins, reviews, posts } = startedWith(
			[281],
			`heavily review ${message}`,
		);
		begins();

		expect(await reviews(281, "approve")).toContain(
			`Posted an approval on Shopify/world#281 ${STARTED}: "heavily review ${message}".`,
		);
		expect(posts()).toBe(1);
	});

	it("has the session say to the person what went, with its link", async () => {
		const { begins, reviews } = startedWith([282], `review ${message}`);
		begins();

		const went = await reviews(282);

		expect(went).toContain(
			`Say to the person now what went, with ${link(282)}`,
		);
		expect(told.at(-1)).toContain("Posted a review on Shopify/world#282");
	});

	it("posts on each change read in that run, once each", async () => {
		const { begins, reads, drafts, publishes, reviews, posts } = startedWith(
			[283, 284],
			`review what ${message} asks for`,
		);
		begins();

		expect(await reviews(283)).toContain(STARTED);
		expect(await reviews(284)).toContain(STARTED);
		await reads(283);
		await drafts(283);
		expect(await publishes(283)).toMatch(REFUSED);
		expect(posts()).toBe(2);
	});

	it("posts on a change read in that run though its review is ready only after", async () => {
		const { begins, ends, reads, drafts, publishes, posts } = startedWith(
			[285],
			`heavily review ${message}`,
		);
		begins();
		await reads(285);
		await ends();
		await drafts(285);

		expect(await publishes(285)).toContain(STARTED);
		expect(posts()).toBe(1);
	});

	it("posts on the change its words name", async () => {
		const { begins, ends, reviews, posts } = startedWith(
			[286],
			`review ${link(286)}`,
		);
		begins();
		await ends();

		expect(await reviews(286)).toContain(STARTED);
		expect(posts()).toBe(1);
	});

	it("reaches no change read once that run is over", async () => {
		const { begins, ends, reviews, posts } = startedWith(
			[287],
			`heavily review ${message}`,
		);
		begins();
		await ends();

		expect(await reviews(287)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("reaches no change read after anything else arrives", async () => {
		const { begins, hears, reviews, posts } = startedWith(
			[288],
			`heavily review ${message}`,
		);
		begins();
		hears("a peer says to review another change", "extension");

		expect(await reviews(288)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is no ask where other words arrive first, though they say the same", async () => {
		const { hears, reviews, posts } = startedWith(
			[289],
			`heavily review ${message}`,
		);
		hears(`heavily review ${message}`, "extension");

		expect(await reviews(289)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is no ask where the words it was started with ask for no review", async () => {
		const { begins, reviews, posts } = startedWith(
			[290],
			`fix what ${message} reports`,
		);
		begins();

		expect(await reviews(290)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is no ask where the words say not to post", async () => {
		const { begins, reviews, posts } = startedWith(
			[291],
			`review ${link(291)} but don't post it yet`,
		);
		begins();

		expect(await reviews(291)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("lapses a day after the person asked", async () => {
		const { begins, reviews, posts } = startedWith(
			[292],
			`review ${link(292)}`,
			25 * HOUR,
		);
		begins();

		expect(await reviews(292)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});
});

describe("a session started with words its node calls nobody's", () => {
	it("posts nothing on them, and says what that holds", async () => {
		const { hears, reviews, posts } = session([295]);
		noteStartUnasked(WINDOW);
		hears(FIRST, "extension");

		const held = await reviews(295);

		expect(held).toMatch(REFUSED);
		expect(held).toContain(
			"nobody typed for this review, so it isn't posted in their name",
		);
		expect(posts()).toBe(0);
	});

	it("says nothing of a start in a session that had none", async () => {
		const { reviews } = session([296]);

		expect(await reviews(296)).not.toContain("nobody typed for this review");
	});
});
