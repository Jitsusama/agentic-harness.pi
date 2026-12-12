/**
 * A line that points a session at a change is the person's ask for a
 * review of it.
 *
 * What the program holds a line that names no change to, since which
 * change a message means is the session's reading: the changes whose
 * diff the session reads while that line stands, each once; no change
 * the person said not to review; and no word of it said as theirs of a
 * change the session has not yet read. The line stands until a review
 * has gone on it and the run that sent it has ended, for a day at
 * most: on 9 December he asked for a review of a message about a
 * colleague's change, the review took several runs and a peer's word
 * arrived among them, and it then waited on "post it" from him, twice.
 */

import { describe, expect, it, vi } from "vitest";
import {
	ASKED,
	answered,
	link,
	REFUSED,
	session,
	WINDOW,
} from "../../support/asked-review.ts";

/** What a refusal says while the last line points at a link. */
const POINTED = "asks for a review of what a link leads to";

/** The mark a read opens under where an ask of theirs may reach its change. */
const REACHES = "\u25b9";

/** What follows how a review posts: what holds of anything else there. */
const ELSE = "Anything else here is held to this: morgan wrote this change";

/** What a refusal says of a change a line did nothing but point at. */
const ONLY_POINTS = "does nothing but point";

/** What only a line that named this change is said to have done. */
const NAMED = "The person asked for a review of this change";

/**
 * Joel, 8 December, typed "take a look at" and a link to a message
 * that asked him to review a colleague's change. The review was
 * written, and then held for a second line from him, since his line
 * named no change and said no "review". What points the session at a
 * change is his ask for it, whatever the verb; and where his line
 * points at a message, the change is the one the session reads in
 * answering that line.
 */
describe("a line that points the session at a change, whatever its verb", () => {
	const message = "https://chat.example/archives/C1/p1796742949475689";

	it("is their ask where it says to take a look at the change", async () => {
		const { hears, reviews, posts } = session([260]);
		hears(`take a look at ${link(260)}`);

		expect(await reviews(260, "approve")).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is their ask for the change the session reads next, where it points at a message", async () => {
		const { hears, reviews, posts } = session([261]);
		hears(`take a look at ${message}`);

		expect(await reviews(261, "approve")).toContain(
			`Posted an approval on Harbour/world#261 ${ASKED}: "take a look at ${message}".`,
		);
		expect(posts()).toBe(1);
	});

	it("is their ask where the line does nothing but say to see the change", async () => {
		const { hears, reviews, posts } = session([271]);
		hears(`see ${link(271)}`);

		expect(await reviews(271)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	// Whether a review is what a bare pointer wants is the session's
	// reading, so the program says what the line did and no more.
	it("says of a change a line only points at that a review of it posts, and never that they asked for one", async () => {
		const { hears, call } = session([272]);
		hears(`see ${link(272)}`);

		const said = await call("review_say", 272, {
			action: "comment",
			body: "This sinks where it is deep.",
		});

		expect(said).toContain(ONLY_POINTS);
		expect(said).toContain("Where a review is what they want");
		expect(said).not.toContain(NAMED);
	});

	it("says of a link a line only points at that a review posts where the link asks one, and never that the line asks one", async () => {
		const { hears, call } = session([273]);
		hears(`see ${message}`);

		const seen = await call("review_see", 273, { action: "change" });

		expect(seen).toContain("does nothing but point at a link");
		expect(seen).not.toContain(POINTED);
		expect(seen).not.toContain(NAMED);
	});

	it("is taken back by a later line that says not to check the change", async () => {
		const { hears, reviews, posts } = session([274]);
		hears(`check ${link(274)}`);
		hears(`don't check ${link(274)} after all`);

		expect(await reviews(274)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is no ask where the pointer stands beside another line of words", async () => {
		const { hears, reviews, posts } = session([275]);
		hears(`fix the build the way this one did\nsee ${link(275)}`);

		expect(await reviews(275)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is their ask where the line does nothing but say to see the message", async () => {
		const { hears, reviews, posts } = session([270]);
		hears(`see ${message}`);

		expect(await reviews(270, "approve")).toContain(
			`Posted an approval on Harbour/world#270 ${ASKED}: "see ${message}".`,
		);
		expect(posts()).toBe(1);
	});

	it("is their ask for each change read in answering it, and a later review of one goes on that word", async () => {
		const { hears, reads, reviews, publishes, drafts, posts } = session([
			262, 263,
		]);
		hears(`review what ${message} asks for`);

		expect(await reviews(262)).toContain(ASKED);
		expect(await reviews(263)).toContain(ASKED);
		await reads(262);
		await drafts(262);
		const second = await publishes(262);
		expect(second).toContain(
			"Posted a review on Harbour/world#262 on the person's earlier word for a review of it",
		);
		expect(posts()).toBe(3);
	});

	it("says of a change not yet read how its review would post, and never that they asked for it", async () => {
		const { hears, call } = session([264]);
		hears(`take a look at ${message}`);

		const seen = await call("review_see", 264, { action: "change" });
		const said = await call("review_say", 264, {
			action: "comment",
			body: "This sinks where it is deep.",
		});

		for (const answer of [seen, said]) {
			expect(answer).toContain(POINTED);
			expect(answer).not.toContain(NAMED);
		}
		// The comment is refused, so its answer opens on that.
		expect(said).toMatch(REFUSED);
	});

	it("opens a read of such a change with how its review posts, not with a refusal", async () => {
		const { hears, call } = session([946]);
		hears(`take a look at ${message}`);

		const seen = await call("review_see", 946, { action: "change" });
		const opened = await call("review_draft", 946, { action: "open" });

		for (const answer of [seen, opened]) {
			// Their line is said back, so which link is theirs to read.
			expect(answer).toContain(
				`${REACHES} A line the person typed ("take a look at ${message}") ${POINTED}. Where this change is what that link leads to, read its diff`,
			);
			expect(answer).toContain(
				"publish that: the review posts on their ask, with no further word of theirs.",
			);
			expect(answer).toContain(ELSE);
			expect(answer).not.toContain("⊘");
			// The mark of what waits on a queue says to wait, and here
			// the session has the review still to write.
			expect(answer).not.toContain("\u25b7");
		}
	});

	it("opens a read of a link's change under a line that only points with how a review would post", async () => {
		const { hears, call } = session([970]);
		hears(`see ${message}`);

		const seen = await call("review_see", 970, { action: "change" });

		expect(seen).toContain(
			`${REACHES} A line the person typed ("see ${message}") does nothing but point at a link. Where what that link leads to asks them for a review of this change, read its diff`,
		);
		expect(seen).toContain(
			"publish that: the review posts on their line, with no further word of theirs.",
		);
		expect(seen).toContain(ELSE);
		expect(seen).not.toContain("⊘");
	});

	it.each(["verdict", "show"] as const)(
		"says the same with a draft's first words, a %s written without opening it",
		async (action) => {
			const pull = action === "verdict" ? 971 : 972;
			const { hears, call } = session([pull]);
			hears(`take a look at ${message}`);

			const begun = await call("review_draft", pull, {
				action,
				...(action === "verdict"
					? { verdict: "comment", body: "Looks fine in the shallow end." }
					: {}),
			});

			expect(begun).toContain(`${REACHES} A line the person typed`);
			expect(begun).toContain(ELSE);
			expect(begun).not.toContain("⊘");
		},
	);

	it("keeps a draft's first words a refusal where no line of theirs points anywhere", async () => {
		const { call } = session([973]);

		const begun = await call("review_draft", 973, {
			action: "verdict",
			verdict: "comment",
			body: "Looks fine in the shallow end.",
		});

		expect(begun).toContain("⊘ morgan wrote this change");
		expect(begun).not.toContain(REACHES);
	});

	it("opens no read with how a review posts on a change whose host says no head", async () => {
		const own = answered(974);
		const record = own["Harbour/world/pulls/974"] as { stdout: string };
		record.stdout = JSON.stringify({
			...JSON.parse(record.stdout),
			head: { ref: "topic" },
		});
		const { hears, call } = session([], own);
		hears(`take a look at ${message}`);

		const seen = await call("review_see", 974, { action: "change" });

		expect(seen).toContain("⊘ morgan wrote this change");
		expect(seen).not.toContain(REACHES);
	});

	it("opens no read with how a review posts a day after the line was typed", async () => {
		vi.useFakeTimers();
		const { hears, call } = session([975]);
		hears(`take a look at ${message}`);
		vi.advanceTimersByTime(24 * 60 * 60 * 1000 + 1);

		const seen = await call("review_see", 975, { action: "change" });

		expect(seen).toContain("⊘ morgan wrote this change");
		expect(seen).not.toContain(REACHES);
	});

	it("opens no read with how a review posts on a change they said not to look at", async () => {
		const { hears, call } = session([976]);
		hears(`take a look at ${message}`);
		hears(`don't look at ${link(976)} yet`);

		const seen = await call("review_see", 976, { action: "change" });

		expect(seen).toContain("⊘ morgan wrote this change");
		expect(seen).not.toContain(REACHES);
	});

	it("says a change is asked for once its diff is read in answering that line", async () => {
		const { hears, reads, call } = session([274]);
		hears(`take a look at ${message}`);
		await reads(274);

		expect(await call("review_see", 274, { action: "change" })).not.toContain(
			"⊘",
		);
	});

	it("still says how a review would post on a read after the run it started is over", async () => {
		const { stub, hears, call } = session([275]);
		hears(`take a look at ${message}`);
		await stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);

		const seen = await call("review_see", 275, { action: "change" });

		expect(seen).toContain(`${REACHES} A line the person typed`);
		expect(seen).toContain(POINTED);
		expect(seen).not.toContain("⊘");
	});

	it("says nothing of that line on a read once a review went on it and that run ended", async () => {
		const { stub, hears, reviews, call } = session([901, 902]);
		hears(`take a look at ${message}`);
		expect(await reviews(901)).toContain(ASKED);
		await stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);

		const seen = await call("review_see", 902, { action: "change" });

		expect(seen).toContain("⊘ morgan wrote this change");
		expect(seen).not.toContain(POINTED);
	});

	it("says to read the diff where a review is published with none read since", async () => {
		const { hears, reads, drafts, publishes, posts } = session([265]);
		await reads(265);
		hears(`take a look at ${message}`);
		await drafts(265);

		const unread = await publishes(265);

		expect(unread).toMatch(REFUSED);
		expect(unread).toContain(
			"read its diff with review_see diff and publish again: nothing more is asked of the person.",
		);
		expect(posts()).toBe(0);
	});

	it("still reaches a change read after a line of theirs that asks for something more", async () => {
		const { hears, reviews, posts } = session([266]);
		hears(`take a look at ${message}`);
		hears("and tell me what the build did");

		expect(await reviews(266)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	// His review of 9 December: a stack of two, written over several
	// runs with his own lines and a peer's word between them.
	it("reaches a stack-mate read in a later run, before any review has gone", async () => {
		const { stub, hears, reads, drafts, publishes, reviews, posts } = session([
			903, 904,
		]);
		hears(`holistically review ${message}`);
		await reads(903);
		await stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);
		hears("make sure it is a strong one");
		hears("a peer says what it found", "extension");
		await drafts(903);

		expect(await reviews(904)).toContain(ASKED);
		expect(await publishes(903)).toContain(ASKED);
		expect(posts()).toBe(2);
	});

	it("reaches no change read once a review has gone on it and that run has ended", async () => {
		const { stub, hears, reviews, posts } = session([905, 906]);
		hears(`take a look at ${message}`);
		expect(await reviews(905)).toContain(ASKED);
		await stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);

		const after = await reviews(906);

		expect(after).toMatch(REFUSED);
		expect(after).not.toContain("publish again");
		expect(posts()).toBe(1);
	});

	it("reaches no change read after that run where the review went on a later line that names the change", async () => {
		const { stub, hears, reads, drafts, publishes, reviews, posts } = session([
			932, 933,
		]);
		hears(`take a look at ${message}`);
		await reads(932);
		hears(`give ${link(932)} a strong review`);
		await drafts(932);
		expect(await publishes(932)).toContain(ASKED);
		await stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);

		expect(await reviews(933)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("reaches no change read a day after it was typed", async () => {
		vi.useFakeTimers();
		const { hears, reviews, posts } = session([907]);
		hears(`take a look at ${message}`);
		vi.advanceTimersByTime(24 * 60 * 60 * 1000 + 1);

		const late = await reviews(907);

		expect(late).toMatch(REFUSED);
		expect(late).not.toContain("publish again");
		expect(posts()).toBe(0);
	});

	it.each([
		["the run it started ends", "agent_end", { type: "agent_end" }],
		[
			"an extension's message",
			"input",
			{
				type: "input",
				text: "background work is reporting",
				source: "extension",
			},
		],
		[
			"words over rpc",
			"input",
			{ type: "input", text: "carry on", source: "rpc" },
		],
		[
			"a command typed to pi",
			"input",
			{ type: "input", text: "/reviewing", source: "interactive" },
		],
	])("still reaches a change read after %s", async (_what, event, sent) => {
		const { stub, hears, reviews, posts } = session([276]);
		hears(`take a look at ${message}`);
		await stub.lifecycle.get(event)?.(sent, WINDOW);

		expect(await reviews(276)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("reaches a change read after the run that was going when it was typed, and none after its review went", async () => {
		const { stub, reviews, posts } = session([277, 278]);
		const ends = () =>
			stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);
		await stub.lifecycle.get("input")?.(
			{
				type: "input",
				text: `take a look at ${message}`,
				source: "interactive",
				streamingBehavior: "followUp",
			},
			WINDOW,
		);
		await ends();

		expect(await reviews(277)).toContain(ASKED);
		await ends();
		expect(await reviews(278)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("still reaches a change read before the run it started ended", async () => {
		const { stub, hears, reads, drafts, publishes, posts } = session([279]);
		hears(`take a look at ${message}`);
		await reads(279);
		await stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);
		await drafts(279);

		expect(await publishes(279)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("reaches no change whose diff was asked for before that line was typed", async () => {
		let typed = () => {};
		const diff = answered(280)["pr diff 280"]?.stdout ?? "";
		const { hears, reads, drafts, publishes, posts } = session([280], {
			"diff 280": {
				// Typed while the diff is on its way.
				get stdout() {
					typed();
					return diff;
				},
			},
		});
		typed = () => void hears(`take a look at ${message}`);
		await reads(280);
		typed = () => {};
		await drafts(280);

		const begunBefore = await publishes(280);
		await reads(280);

		expect(begunBefore).toMatch(REFUSED);
		expect(begunBefore).toContain("publish again");
		expect(await publishes(280)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("reaches no change they said not to review, until they name it again", async () => {
		const { hears, reviews, publishes, reads, posts } = session([281]);
		hears(`don't review ${link(281)}`);
		hears(`take a look at ${message}`);

		const declined = await reviews(281);
		hears(`ok, review ${link(281)}`);
		await reads(281);

		expect(declined).toMatch(REFUSED);
		expect(declined).not.toContain("publish again");
		expect(await publishes(281)).toContain(ASKED);
		hears(`and take another look at ${message}`);
		expect(await reviews(281), "named again, so in reach again").toContain(
			ASKED,
		);
		expect(posts()).toBe(2);
	});

	it("posts nothing on a change whose host says no head, and says no read would", async () => {
		const own = answered(282);
		const record = own["Harbour/world/pulls/282"] as { stdout: string };
		record.stdout = JSON.stringify({
			...JSON.parse(record.stdout),
			head: { ref: "topic" },
		});
		const { hears, reviews, posts } = session([], own);
		hears(`take a look at ${message}`);

		const headless = await reviews(282);

		expect(headless).toMatch(REFUSED);
		expect(headless).toContain("its host says no head for it");
		expect(headless).not.toContain("publish again");
		expect(posts()).toBe(0);
	});

	it.each([
		["not to look at it", (pull: number) => `don't look at ${link(pull)} yet`],
		["not to take a look", () => `don't take a look at ${message}`],
		["to stop looking", () => `stop looking at ${message}`],
	])("is no ask where it says %s", async (_what, line) => {
		const { hears, reviews, posts } = session([283]);
		hears(line(283));

		const turnedDown = await reviews(283);

		expect(turnedDown).toMatch(REFUSED);
		expect(turnedDown).not.toContain("publish again");
		expect(posts()).toBe(0);
	});

	it("still reaches a change read before their next line", async () => {
		const { hears, reads, drafts, publishes, posts } = session([267]);
		hears(`take a look at ${message}`);
		await reads(267);
		hears("be thorough");
		await drafts(267);

		expect(await publishes(267)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is forgotten as the session becomes another", async () => {
		const { stub, hears, reviews, posts } = session([270]);
		hears(`take a look at ${message}`);
		await stub.lifecycle.get("session_start")?.(
			{ type: "session_start", reason: "new" },
			{ sessionManager: { getSessionId: () => "another" } },
		);

		const forgotten = await reviews(270);

		expect(forgotten).toMatch(REFUSED);
		expect(forgotten).not.toContain("publish again");
		expect(posts()).toBe(0);
	});

	it("is taken back by a later line that says not to post", async () => {
		const { hears, reads, drafts, publishes, posts } = session([268]);
		hears(`take a look at ${message}`);
		await reads(268);
		hears("don't post it yet");
		await drafts(268);

		expect(await publishes(268)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it.each([
		["holds no link", "take a look"],
		["points at the link among other words", `see ${message} for context`],
	])("is no ask where it %s", async (_what, line) => {
		const { hears, reviews, posts } = session([269]);
		hears(line);

		expect(await reviews(269)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});
});
