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
	answered,
	link,
	REFUSED,
	session,
	told,
	WINDOW,
} from "../../support/asked-review.ts";

const message = "https://chat.example/archives/C1/p1796742949475689";
const FIRST = "This session was sprouted, and quest QEST-1 is made for it.";
// Whose word the ask is goes with every post on it: the node's reading
// of its asker is a machine's word, which one that drops its marks at
// that machine passes, and never proof.
const STARTED =
	"because the person asked for a review of it, by home's node's reading of who asked this session's start";
const HOUR = 60 * 60 * 1000;

/** Each case's ask is its own: one taken is taken for good. */
let asks = 0;

/** A session whose start its node says the person asked with `text`. */
const startedWith = (
	pulls: number[],
	text: string,
	ago = HOUR,
	more: object = {},
) => {
	const made = session(pulls, more);
	asks += 1;
	keepStartedAsk(WINDOW, {
		text,
		at: Date.now() - ago,
		from: "home",
		words: asks.toString(16).padStart(64, "0"),
		firstWords: FIRST,
	});
	const begins = () => made.hears(FIRST, "extension");
	/** The first words sent to wait for the run already going to end. */
	const beginsAfter = () =>
		made.stub.lifecycle.get("input")?.(
			{
				type: "input",
				text: FIRST,
				source: "extension",
				streamingBehavior: "followUp",
			},
			WINDOW,
		);
	const ends = () =>
		made.stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);
	return { ...made, begins, beginsAfter, ends };
};

describe("a review asked for where the session was started", () => {
	it("posts on the change the session reads in the run its first words start", async () => {
		const { begins, reviews, posts } = startedWith(
			[281],
			`heavily review ${message}`,
		);
		begins();

		expect(await reviews(281, "approve")).toContain(
			`Posted an approval on Harbour/world#281 ${STARTED}: "heavily review ${message}".`,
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
		expect(told.at(-1)).toContain("Posted a review on Harbour/world#282");
	});

	it("posts on each change read in that run, and again on one it has reviewed", async () => {
		const { begins, reads, drafts, publishes, reviews, posts } = startedWith(
			[283, 284],
			`review what ${message} asks for`,
		);
		begins();

		expect(await reviews(283)).toContain(STARTED);
		expect(await reviews(284)).toContain(STARTED);
		await reads(283);
		await drafts(283);
		expect(await publishes(283)).toContain(STARTED);
		expect(posts()).toBe(3);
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

	it("still reaches a change read once that run is over, where no review has gone", async () => {
		const { begins, ends, reviews, posts } = startedWith(
			[287],
			`heavily review ${message}`,
		);
		begins();
		await ends();

		expect(await reviews(287)).toContain(STARTED);
		expect(posts()).toBe(1);
	});

	it("still reaches a change read after a peer's word arrives", async () => {
		const { begins, hears, reviews, posts } = startedWith(
			[288],
			`heavily review ${message}`,
		);
		begins();
		hears("a peer says to review another change", "extension");

		expect(await reviews(288)).toContain(STARTED);
		expect(posts()).toBe(1);
	});

	it("reaches no change read once its review has gone and that run is over", async () => {
		const { begins, ends, reviews, posts } = startedWith(
			[921, 922],
			`heavily review ${message}`,
		);
		begins();
		expect(await reviews(921)).toContain(STARTED);
		await ends();

		expect(await reviews(922)).toMatch(REFUSED);
		expect(posts()).toBe(1);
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

	it("reaches a change read after the run that was going when its first words came", async () => {
		const { beginsAfter, ends, reviews, posts } = startedWith(
			[297],
			`heavily review ${message}`,
		);
		beginsAfter();
		await ends();

		expect(await reviews(297)).toContain(STARTED);
		expect(posts()).toBe(1);
	});

	it("says whose ask waits on a read, where the change is published before it is read", async () => {
		const { begins, drafts, publishes, posts } = startedWith(
			[298],
			`heavily review ${message}`,
		);
		begins();
		await drafts(298);

		const held = await publishes(298);

		expect(held).toMatch(REFUSED);
		expect(held).toContain(
			`What the person started this session with ("heavily review ${message}") asks for a review of what a link leads to`,
		);
		expect(posts()).toBe(0);
	});

	it("says of a change not yet read that their start, not a line of theirs, may reach it", async () => {
		const { begins, call } = startedWith([304], `heavily review ${message}`);
		begins();

		const said = await call("review_say", 304, {
			action: "comment",
			body: "This sinks where it is deep.",
		});

		expect(said).toMatch(REFUSED);
		expect(said).toContain(
			"What the person started this session with asks for a review of what a link leads to.",
		);
		expect(said).not.toContain("The person's last line");
	});

	it("opens a read of a change not yet read with how its review posts, not with a refusal", async () => {
		const { begins, call } = startedWith([399], `heavily review ${message}`);
		begins();

		const seen = await call("review_see", 399, { action: "change" });

		expect(seen).toContain(
			`\u25b9 What the person started this session with ("heavily review ${message}") asks for a review of what a link leads to. Where this change is what that link leads to, read its diff`,
		);
		expect(seen).toContain("publish that: the review posts on their ask");
		expect(seen.indexOf("publish that")).toBeLessThan(
			seen.indexOf("morgan wrote this change"),
		);
		expect(seen).not.toContain("⊘");
	});

	it("opens no read with how a review posts on a merged change", async () => {
		const open = JSON.parse(
			answered(396)["Harbour/world/pulls/396"]?.stdout ?? "{}",
		);
		const { begins, call } = startedWith(
			[],
			`heavily review ${message}`,
			HOUR,
			{
				...answered(396),
				"Harbour/world/pulls/396": {
					stdout: JSON.stringify({
						...open,
						state: "closed",
						merged_at: "2026-08-03T00:00:00Z",
					}),
				},
			},
		);
		begins();

		const seen = await call("review_see", 396, { action: "change" });

		expect(seen).toContain("⊘ morgan wrote this change");
		expect(seen).not.toContain("\u25b9");
	});

	it("says no read is waited on once a pointing ask has lapsed", async () => {
		const { begins, drafts, publishes } = startedWith(
			[299],
			`heavily review ${message}`,
			25 * HOUR,
		);
		begins();
		await drafts(299);

		const held = await publishes(299);

		expect(held).toMatch(REFUSED);
		expect(held).not.toContain("publish again");
	});

	it("has the session say so to the person where its send fails, since no window here is one they read", async () => {
		const { begins, reviews } = startedWith(
			[300],
			`review ${link(300)}`,
			HOUR,
			{
				"--method POST repos/Harbour/world/pulls/300/reviews": {
					code: 1,
					stderr: "HTTP 422",
				},
			},
		);
		begins();

		const went = await reviews(300);

		expect(went).toContain("nothing is known to have landed");
		expect(went).toContain(
			`Say so to the person now, with ${link(300)}: they asked on another machine, and no window here is one they read.`,
		);
	});

	it("goes when the session becomes another", async () => {
		const { stub, begins, reviews, posts } = startedWith(
			[301],
			`heavily review ${message}`,
		);
		await stub.lifecycle.get("session_start")?.(
			{ type: "session_start", reason: "new" },
			WINDOW,
		);
		begins();

		expect(await reviews(301)).toMatch(REFUSED);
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

	it("opens no read there with how a review posts", async () => {
		const { hears, call } = session([397]);
		noteStartUnasked(WINDOW, "node", `heavily review ${message}`);
		hears(FIRST, "extension");

		const seen = await call("review_see", 397, { action: "change" });

		expect(seen).toContain("⊘ morgan wrote this change");
		expect(seen).not.toContain("\u25b9");
	});

	it("says nothing of it beside a line the person has since typed for the change", async () => {
		const { hears, drafts, publishes } = session([302]);
		noteStartUnasked(WINDOW);
		hears(`review ${link(302)}`);
		await drafts(302);

		const held = await publishes(302);

		expect(held).toMatch(REFUSED);
		expect(held, "their line stands").toContain(
			"The person asked for a review",
		);
		expect(held).not.toContain("nobody typed for this review");
	});

	it.each([
		["other", "with other words than this one's"],
		["lapsed", "an ask stands a day"],
		["taken", "was taken before"],
		["unwritten", "couldn't write down"],
	] as const)("says why where the start's ask was %s", async (why, words) => {
		const { reviews, posts } = session([303]);
		noteStartUnasked(WINDOW, why);

		const held = await reviews(303);

		expect(held).toMatch(REFUSED);
		expect(held).toContain(words);
		expect(held).toContain("so it isn't posted in their name");
		expect(posts()).toBe(0);
	});

	// Joel, 9 December: the cell was started for him by another, with
	// his words quoted, so its node said no person asked; he then typed
	// in its window "make sure we do a strong review", and the review
	// still waited on "post it".
	it("posts once a line they type there asks for a review and names nothing, of what the start pointed at", async () => {
		const { hears, reviews, posts } = session([923]);
		noteStartUnasked(WINDOW, "node", `holistically review ${message}`);
		hears(FIRST, "extension");
		hears("make sure we do a strong review, against our own rules");

		expect(await reviews(923, "approve")).toContain(
			"Posted an approval on Harbour/world#923 because the person asked for a review of it",
		);
		expect(posts()).toBe(1);
	});

	it("posts on the change the start named, once such a line is typed there", async () => {
		const { hears, reviews, posts } = session([924]);
		noteStartUnasked(WINDOW, "node", `review ${link(924)}`);
		hears(FIRST, "extension");
		hears("give it a thorough review");

		const went = await reviews(924);

		expect(went).toContain("because the person asked for a review of it");
		expect(went).toContain("give it a thorough review");
		expect(went).toContain(`review ${link(924)}`);
		expect(posts()).toBe(1);
	});

	it("tells them at that line what it is taken to ask for", async () => {
		const { hears } = session([923]);
		noteStartUnasked(WINDOW, "node", `holistically review ${message}`);
		hears(FIRST, "extension");
		hears("make sure we do a strong review");

		expect(told).toEqual([
			`Taking "make sure we do a strong review" as your ask for the review this session was started for: "holistically review ${message}"`,
		]);
	});

	it("says back their line and what the start said, each whole enough to read", async () => {
		const { hears, reviews } = session([935]);
		const line = `make sure we do a strong review, ${"and a kind one, ".repeat(12)}please`;
		noteStartUnasked(WINDOW, "node", `review ${link(935)}`);
		hears(FIRST, "extension");
		hears(line);

		const went = await reviews(935);

		expect(went).toContain(`"${line.slice(0, 40)}`);
		expect(went).toContain(
			`typed where this session was started with "review ${link(935)}"`,
		);
	});

	it("takes the start up once: a later such line reaches no change read after its review went", async () => {
		const { stub, hears, reviews, posts } = session([928, 929]);
		noteStartUnasked(WINDOW, "node", `holistically review ${message}`);
		hears(FIRST, "extension");
		hears("make sure we do a strong review");
		expect(await reviews(928)).toContain("Posted a review");
		await stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);
		hears("keep the review strong");

		expect(await reviews(929)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("takes up nothing once they have taken every review back", async () => {
		const { hears, reviews, posts } = session([930]);
		noteStartUnasked(WINDOW, "node", `holistically review ${message}`);
		hears(FIRST, "extension");
		hears("stop the review");
		hears("make sure we do a strong review");

		expect(await reviews(930)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("takes up no change the start named that they said not to review", async () => {
		const { hears, reviews, posts } = session([934]);
		noteStartUnasked(WINDOW, "node", `review ${link(934)}`);
		hears(FIRST, "extension");
		hears(`don't review ${link(934)}`);
		hears("make sure we do a strong review");

		expect(await reviews(934)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("takes up the words of a start the person asked that an earlier pi took", async () => {
		const { hears, reviews, posts } = session([936]);
		noteStartUnasked(WINDOW, "taken", `review ${link(936)}`);
		hears(FIRST, "extension");
		hears("make sure we do a strong review");

		expect(await reviews(936)).toContain(
			"because the person asked for a review of it",
		);
		expect(posts()).toBe(1);
	});

	it.each([
		["asks for no review", "carry on with it"],
		["says not to review", "don't review it yet"],
		["says not to post", "review it but don't post it"],
		["asks what a review found", "what did the review find"],
		["thanks for one", "thanks for the feedback"],
		["speaks of who reviews", "the reviewer was right about that"],
		["says one is done", "it was reviewed already"],
		["asks whether one is done", "did you review it?"],
	])("still posts nothing where their line %s", async (_what, line) => {
		const { hears, reviews, posts } = session([925]);
		noteStartUnasked(WINDOW, "node", `holistically review ${message}`);
		hears(FIRST, "extension");
		hears(line);

		expect(await reviews(925)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("posts nothing on such a line where the start asked for no review", async () => {
		const { hears, reviews, posts } = session([926]);
		noteStartUnasked(WINDOW, "node", `fix what ${message} reports`);
		hears(FIRST, "extension");
		hears("then review it");

		expect(await reviews(926)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("posts nothing on such a line once the session has become another", async () => {
		const { stub, hears, reviews, posts } = session([927]);
		noteStartUnasked(WINDOW, "node", `holistically review ${message}`);
		await stub.lifecycle.get("session_start")?.(
			{ type: "session_start", reason: "new" },
			{ sessionManager: { getSessionId: () => "another" } },
		);
		hears("make sure we do a strong review");

		expect(await reviews(927)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("says what holds it still once a draft was shown, where nothing they typed stands", async () => {
		const { hears, call, drafts, publishes, posts } = session([928]);
		noteStartUnasked(WINDOW);
		hears(FIRST, "extension");
		await drafts(928);
		await call("review_draft", 928, { action: "render" });

		const held = await publishes(928);

		expect(held).toMatch(REFUSED);
		expect(held).toContain("The draft was shown");
		expect(held).toContain(
			"nobody typed for this review, so it isn't posted in their name",
		);
		expect(posts()).toBe(0);
	});

	// He is at the window then, and "nobody typed" would be untrue.
	it("says nothing of it once a draft was shown and they have typed there since", async () => {
		const { hears, call, drafts, publishes, posts } = session([930]);
		noteStartUnasked(WINDOW);
		hears(FIRST, "extension");
		await drafts(930);
		await call("review_draft", 930, { action: "render" });
		hears("what does the second remark mean?");

		const held = await publishes(930);

		expect(held).toMatch(REFUSED);
		expect(held).toContain("The draft was shown");
		expect(held).not.toContain("nobody typed for this review");
		expect(posts()).toBe(0);
	});

	it("posts the draft shown once they ask there why it was not posted", async () => {
		const { hears, call, drafts, publishes, posts } = session([929]);
		noteStartUnasked(WINDOW);
		hears(FIRST, "extension");
		await drafts(929);
		await call("review_draft", 929, { action: "render" });
		// Joel, 11 December, in the window of a session a cell had
		// started for him, whose three reviews waited on his word.
		hears("why the fuck did you not post?");

		const said = await publishes(929);

		expect(said).toContain(
			'because the person typed: "why the fuck did you not post?"',
		);
		expect(posts()).toBe(1);
	});

	it("says nothing of a start in a session that had none", async () => {
		const { reviews } = session([296]);

		expect(await reviews(296)).not.toContain("nobody typed for this review");
	});
});
