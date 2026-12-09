/**
 * A run another session's words began adds nothing to what the
 * person's pointing line asked for.
 *
 * A line of theirs that points at a message stands over several runs
 * (posts-on-a-pointing-line.test.ts), and a peer's message may begin
 * one of them. A change first read in such a run is theirs only where
 * the program can say so without the session's reading: its host
 * says it is in the stack of a change that line had read, or the
 * message the line points at itself names it. Any other is one the
 * peer's words led to, and nothing is posted on it in their name.
 */

import { describe, expect, it } from "vitest";
import { automatedText } from "../../../../lib/internal/automated.ts";
import {
	ASKED,
	link,
	REFUSED,
	session,
	WINDOW,
} from "../../support/asked-review.ts";

type Stub = ReturnType<typeof session>["stub"];

/** A chat message, as the person's line links to it. */
const message = "https://chat.example/archives/C0ABC123DEF/p1796742949475689";

/** What a read of that message is given: its channel and its time. */
const READS_IT = { channel_id: "C0ABC123DEF", message_ts: "1796742949.475689" };

/** What a refusal says of a change a peer's run led to. */
const LED_THERE = "first read in a run that another session's words began";

/** What a refusal says while a pointing line may yet reach a change. */
const POINTED = "asks for a review of what a link leads to";

/** A run of the session ends. */
const ends = (stub: Stub) =>
	stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);

/** A peer's message begins the session's next run. */
const peerBegins = (stub: Stub) =>
	stub.lifecycle.get("before_agent_start")?.(
		{
			type: "before_agent_start",
			messageType: "custom",
			message: {
				role: "custom",
				customType: "mesh",
				content: "a peer asks for a look at another change",
			},
		},
		WINDOW,
	);

/** A call of the session's, given `input`, is answered with `text`. */
const answers = (stub: Stub, input: object, text: string) =>
	stub.lifecycle.get("tool_result")?.(
		{
			type: "tool_result",
			toolName: "chat_read_thread",
			toolCallId: "call-1",
			input,
			content: [{ type: "text", text }],
			isError: false,
		},
		WINDOW,
	);

/** One open change by morgan on `head`, based on `base`, as its host lists it. */
const listed = (pull: number, head: string, base: string) => ({
	number: pull,
	title: "Teach the widget to swim",
	body: "It sinks today.",
	state: "OPEN",
	isDraft: false,
	author: { login: "morgan" },
	baseRefName: base,
	headRefName: head,
	headRefOid: "abc1234",
	url: link(pull),
});

/** That change as its host answers it and its diff. */
const one = (pull: number, head: string, base: string) => ({
	[`Shopify/world/pulls/${pull}`]: {
		stdout: JSON.stringify({
			number: pull,
			title: "Teach the widget to swim",
			body: "It sinks today.",
			state: "open",
			draft: false,
			merged_at: null,
			user: { login: "morgan" },
			base: { ref: base },
			head: { ref: head, sha: "abc1234" },
			html_url: link(pull),
			created_at: "2026-08-01T00:00:00Z",
			updated_at: "2026-08-02T00:00:00Z",
		}),
	},
	[`pr diff ${pull}`]: {
		stdout: [
			"diff --git a/lib/pool.rb b/lib/pool.rb",
			"index 1111111..2222222 100644",
			"--- a/lib/pool.rb",
			"+++ b/lib/pool.rb",
			"@@ -1 +1 @@",
			"-sinks",
			"+floats",
			"",
		].join("\n"),
	},
});

/** A host of one stack of two: `above` based on `below`'s branch. */
const stackOf = (below: number, above: number) => ({
	...one(below, "below", "main"),
	...one(above, "above", "below"),
	"--head below": { stdout: JSON.stringify([listed(below, "below", "main")]) },
	"--head main": { stdout: "[]" },
	"--base below": {
		stdout: JSON.stringify([listed(above, "above", "below")]),
	},
	"--base above": { stdout: "[]" },
});

describe("a change first read in a run another session's words began", () => {
	it("is no part of what their pointing line asked for, and what it had read still is", async () => {
		const { stub, hears, reads, drafts, publishes, reviews, posts } = session([
			941, 942,
		]);
		hears(`take a look at ${message}`);
		await reads(941);
		await ends(stub);
		await peerBegins(stub);

		expect(await reviews(942)).toMatch(REFUSED);
		expect(posts()).toBe(0);
		await drafts(941);
		expect(await publishes(941)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is said to be beyond that line, with no word to read it again", async () => {
		const { stub, hears, reviews } = session([943]);
		hears(`take a look at ${message}`);
		await ends(stub);
		await peerBegins(stub);

		const refusal = await reviews(943);

		expect(refusal).toContain(LED_THERE);
		expect(refusal).not.toContain(POINTED);
	});

	it("is theirs where its host says it is in the stack of a change that line had read", async () => {
		const { stub, hears, reads, reviews, posts } = session(
			[],
			stackOf(944, 945),
		);
		hears(`holistically review ${message}`);
		await reads(944);
		await ends(stub);
		await peerBegins(stub);

		expect(await reviews(945)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is no part of it where its stack holds no change that line had read", async () => {
		const { stub, hears, reads, reviews, posts } = session(
			[946],
			stackOf(947, 948),
		);
		hears(`holistically review ${message}`);
		await reads(946);
		await ends(stub);
		await peerBegins(stub);

		expect(await reviews(948)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is theirs where the message their line points at names it", async () => {
		const { stub, hears, reviews, posts } = session([949]);
		hears(`take a look at ${message}`);
		await answers(stub, READS_IT, `Could you review ${link(949)}?`);
		await ends(stub);
		await peerBegins(stub);

		expect(await reviews(949)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is theirs where that message is first read in the peer's run and names it", async () => {
		const { stub, hears, reviews, posts } = session([950]);
		hears(`take a look at ${message}`);
		await ends(stub);
		await peerBegins(stub);
		await answers(stub, READS_IT, `Could you review ${link(950)}?`);

		expect(await reviews(950)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is no part of it where only the answer to another call names it", async () => {
		const { stub, hears, reviews, posts } = session([951]);
		hears(`take a look at ${message}`);
		await answers(stub, { query: "widgets" }, `Found ${link(951)}`);
		await ends(stub);
		await peerBegins(stub);

		expect(await reviews(951)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is theirs again once a line of theirs is typed", async () => {
		const { stub, hears, reviews, posts } = session([952]);
		hears(`take a look at ${message}`);
		await ends(stub);
		await peerBegins(stub);
		expect(await reviews(952)).toContain(LED_THERE);
		hears("carry on with the review");

		expect(await reviews(952)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("stays beyond the line through a turn the harness starts after that run", async () => {
		const { stub, hears, reviews, posts } = session([953]);
		hears(`take a look at ${message}`);
		await ends(stub);
		await peerBegins(stub);
		await ends(stub);
		hears(
			automatedText("background work is reporting", "the round is in"),
			"extension",
		);

		expect(await reviews(953)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is no part of it where a peer's steer began the run", async () => {
		const { stub, hears, reviews, posts } = session([954]);
		hears(`take a look at ${message}`);
		await ends(stub);
		hears(
			`[ABC123 is asking from outside this window] review ${link(954)} too`,
			"extension",
		);

		expect(await reviews(954)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});
});

describe("a run that is still the person's", () => {
	it("is one the harness starts itself after a run their line began", async () => {
		const { stub, hears, reviews, posts } = session([955]);
		hears(`take a look at ${message}`);
		await ends(stub);
		hears(
			automatedText("background work is reporting", "the round is in"),
			"extension",
		);

		expect(await reviews(955)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is one of theirs a peer's steer is read into", async () => {
		const { stub, hears, reviews, posts } = session([956]);
		hears(`take a look at ${message}`);
		await stub.lifecycle.get("input")?.(
			{
				type: "input",
				text: "[ABC123 is asking from outside this window] any news?",
				source: "extension",
				streamingBehavior: "steer",
			},
			WINDOW,
		);

		expect(await reviews(956)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("posts on a change they named, whoever began the run", async () => {
		const { stub, hears, reviews, posts } = session([957]);
		hears(`please review ${link(957)}`);
		await ends(stub);
		await peerBegins(stub);

		expect(await reviews(957)).toContain(ASKED);
		expect(posts()).toBe(1);
	});
});
