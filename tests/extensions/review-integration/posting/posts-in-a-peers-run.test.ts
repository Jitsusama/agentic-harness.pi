/**
 * A run another session's words began adds nothing to what the
 * person's pointing line asked for.
 *
 * A line of theirs that points at a message stands over several runs
 * (posts-on-a-pointing-line.test.ts), and a peer's message may begin
 * one of them. A change first read in such a run is theirs only where
 * the program can say so without the session's reading: its host
 * says it is in the stack of a change that line had read, or an
 * answer to a read of the link the line points at names it. Any
 * other is one the peer's words led to, and nothing is posted on it
 * in their name.
 *
 * Another's words are given here as the mesh gives them: a delivery
 * that carries a peer's message, and a steer framed by the function
 * that frames every steer a session reads.
 */

import { describe, expect, it } from "vitest";
import { steerText } from "../../../../extensions/mesh-workflow/steer.ts";
import { settledText } from "../../../../extensions/mesh-workflow/wait.ts";
import {
	automatedText,
	START_WORDS_REASON,
} from "../../../../lib/internal/automated.ts";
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
const LED_THERE = "first read after another session's words began a run";

/** What a refusal says while a pointing line may yet reach a change. */
const POINTED = "asks for a review of what a link leads to";

/** A run of the session ends. */
const ends = (stub: Stub) =>
	stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);

/** A message of the mesh's begins the session's next run. */
const meshBegins = (stub: Stub, message: object) =>
	stub.lifecycle.get("before_agent_start")?.(
		{
			type: "before_agent_start",
			messageType: "custom",
			message: { role: "custom", customType: "mesh", ...message },
		},
		WINDOW,
	);

/** A peer's message begins the session's next run, as the mesh delivers one. */
const peerBegins = (stub: Stub) =>
	meshBegins(stub, {
		content: "a peer asks for a look at another change",
		details: {
			messages: [{ id: "m-1", from: "abc123" }],
			glanced: [],
			turn: true,
		},
	});

/** Words reach the session as a user's from outside its window. */
const steered = (stub: Stub, text: string, streamingBehavior?: string) =>
	stub.lifecycle.get("input")?.(
		{
			type: "input",
			text,
			source: "extension",
			...(streamingBehavior === undefined ? {} : { streamingBehavior }),
		},
		WINDOW,
	);

/** pi reads words that waited for the run going to end. */
const readsQueued = (stub: Stub, text: string) =>
	stub.lifecycle.get("message_start")?.(
		{
			type: "message_start",
			message: { role: "user", content: [{ type: "text", text }] },
		},
		WINDOW,
	);

/** A peer's steer, as a session reads one. */
const peersSteer = (text: string) =>
	steerText({ text, from: "abc123", file: "f" }, { busy: false });

/** A call of the session's, given `input`, is answered with `text`. */
const answers = (stub: Stub, input: object, text: string, isError = false) =>
	stub.lifecycle.get("tool_result")?.(
		{
			type: "tool_result",
			toolName: "chat_read_thread",
			toolCallId: "call-1",
			input,
			content: [{ type: "text", text }],
			isError,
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
		// One read beyond the line vouches for no mate of its own.
		await reads(947);

		expect(await reviews(948)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is no part of it where all that joins the two is a head named as the trunk is", async () => {
		// 962 comes from a fork's main onto main, so every change based on
		// main, 961 among them, lists as sitting on its branch.
		const { stub, hears, reads, reviews, posts } = session([], {
			...one(961, "feature", "main"),
			...one(962, "main", "main"),
			"--head main": { stdout: JSON.stringify([listed(962, "main", "main")]) },
			"--base main": {
				stdout: JSON.stringify([
					listed(961, "feature", "main"),
					listed(962, "main", "main"),
				]),
			},
			"--base feature": { stdout: "[]" },
		});
		hears(`holistically review ${message}`);
		await reads(961);
		await ends(stub);
		await peerBegins(stub);

		expect(await reviews(962)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is not said to be beyond it where its host couldn't say its stack, and a later read takes it in", async () => {
		const listing = { code: 1, stdout: "", stderr: "the host is away" };
		const { stub, hears, reads, reviews, drafts, publishes, posts } = session(
			[],
			{
				...one(963, "below", "main"),
				...one(964, "above", "below"),
				"--head below": listing,
				"--head main": { stdout: "[]" },
				"--base below": {
					stdout: JSON.stringify([listed(964, "above", "below")]),
				},
				"--base above": { stdout: "[]" },
			},
		);
		hears(`holistically review ${message}`);
		await reads(963);
		await ends(stub);
		await peerBegins(stub);

		const refusal = await reviews(964);
		expect(refusal).toMatch(REFUSED);
		expect(refusal).not.toContain(LED_THERE);
		expect(refusal).toContain(POINTED);

		listing.code = 0;
		listing.stdout = JSON.stringify([listed(963, "below", "main")]);
		await reads(964);
		await drafts(964);
		expect(await publishes(964)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is not said, on a read before its diff, to be one a review posts on", async () => {
		const { stub, hears, call } = session([980]);
		hears(`take a look at ${message}`);
		await ends(stub);
		await peerBegins(stub);

		const seen = await call("review_see", 980, { action: "change" });

		expect(seen).toContain("⊘ morgan wrote this change");
		expect(seen).not.toContain("\u25b9");
	});

	it("is said so on that read where the message their line points at names it", async () => {
		const { stub, hears, call } = session([981]);
		hears(`take a look at ${message}`);
		await answers(stub, READS_IT, `Could you review ${link(981)}?`);
		await ends(stub);
		await peerBegins(stub);

		const seen = await call("review_see", 981, { action: "change" });

		expect(seen).toContain("\u25b9 A line the person typed");
		expect(seen).not.toContain("⊘");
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

	it("is no longer said to be beyond it once a read of the link is answered with its name", async () => {
		const { stub, hears, reviews, publishes, posts } = session([965]);
		hears(`take a look at ${message}`);
		await ends(stub);
		await peerBegins(stub);
		expect(await reviews(965)).toContain(LED_THERE);
		await answers(stub, READS_IT, `Could you review ${link(965)}?`);

		const refusal = await publishes(965);

		expect(refusal).not.toContain(LED_THERE);
		expect(refusal).toContain(POINTED);
		expect(await reviews(965)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is no part of it where the read that names it failed", async () => {
		const { stub, hears, reviews, posts } = session([966]);
		hears(`take a look at ${message}`);
		await answers(stub, READS_IT, `no such thread; see ${link(966)}`, true);
		await ends(stub);
		await peerBegins(stub);

		expect(await reviews(966)).toMatch(REFUSED);
		expect(posts()).toBe(0);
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
		await steered(stub, peersSteer(`review ${link(954)} too`));

		expect(await reviews(954)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is no part of it where the machine's steer began the run", async () => {
		const { stub, hears, reviews, posts } = session([967]);
		hears(`take a look at ${message}`);
		await ends(stub);
		await steered(
			stub,
			steerText(
				{ text: `review ${link(967)} too`, from: "machine", file: "f" },
				{ busy: false },
			),
		);

		expect(await reviews(967)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is no part of it where a peer's steer in the frame of older logs began the run", async () => {
		const { stub, hears, reviews, posts } = session([968]);
		hears(`take a look at ${message}`);
		await ends(stub);
		await steered(
			stub,
			`[ABC123 is asking from outside this window] review ${link(968)} too`,
		);

		expect(await reviews(968)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is no part of it where a start's words began the run", async () => {
		const { stub, hears, reviews, posts } = session([969]);
		hears(`take a look at ${message}`);
		await ends(stub);
		await steered(
			stub,
			automatedText(START_WORDS_REASON, `review ${link(969)} too`),
		);

		expect(await reviews(969)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is no part of it once a peer's steer that waited for their run is read", async () => {
		const { stub, hears, reads, reviews, drafts, publishes, posts } = session([
			970, 971,
		]);
		const waits = peersSteer(`review ${link(971)} too`);
		hears(`take a look at ${message}`);
		// Queued behind the run their line began, it has begun nothing yet.
		await steered(stub, waits, "followUp");
		await reads(970);
		await readsQueued(stub, waits);

		expect(await reviews(971)).toMatch(REFUSED);
		await drafts(970);
		expect(await publishes(970)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is no part of it in a run begun to read what peers had sent", async () => {
		const { stub, hears, reviews, posts } = session([972]);
		hears(`take a look at ${message}`);
		await ends(stub);
		await meshBegins(stub, {
			content: "Woken from parking. The mesh messages above reached you.",
		});

		expect(await reviews(972)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("stays beyond the line through the person's words from outside the window", async () => {
		const { stub, hears, reviews, posts } = session([973]);
		hears(`take a look at ${message}`);
		await ends(stub);
		await peerBegins(stub);
		await ends(stub);
		// Whoever writes a steer says who it is from.
		await steered(
			stub,
			steerText(
				{ text: "carry on with that review", from: "joel", file: "f" },
				{ busy: false },
			),
		);

		const refusal = await reviews(973);

		expect(refusal).toContain("no line of theirs typed here since");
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

	// A launcher's "carry on" to a session it reopens is a turn nobody
	// asked for: it continues what came before, as the harness's do.
	it("is one a program's line under their name starts after a run their line began", async () => {
		const { stub, hears, reviews, posts } = session([977]);
		hears(`take a look at ${message}`);
		await ends(stub);
		await steered(
			stub,
			steerText(
				{
					text: automatedText("the machine restarted", "carry on"),
					from: "joel",
					file: "f",
				},
				{ busy: false },
			),
		);

		expect(await reviews(977)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is one of theirs while a peer's steer waits for it to end", async () => {
		const { stub, hears, reviews, posts } = session([956]);
		hears(`take a look at ${message}`);
		await steered(stub, peersSteer("any news?"), "followUp");

		expect(await reviews(956)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is one of theirs another's words are read into", async () => {
		const { stub, hears, reviews, posts } = session([976]);
		hears(`take a look at ${message}`);
		await steered(stub, peersSteer("any news?"), "steer");

		expect(await reviews(976)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is one the mesh starts as a hold the session waited on ends", async () => {
		const { stub, hears, reviews, posts } = session([974]);
		hears(`take a look at ${message}`);
		await ends(stub);
		await meshBegins(stub, {
			content: "A hold this peer waited on is over.",
			details: { messages: [], glanced: [], turn: true },
		});

		expect(await reviews(974)).toContain(ASKED);
		expect(posts()).toBe(1);
	});

	it("is one the mesh starts as what waited on the person settles", async () => {
		const { stub, hears, reviews, posts } = session([975]);
		hears(`take a look at ${message}`);
		await ends(stub);
		await meshBegins(stub, {
			content: settledText([
				{
					id: "login",
					title: "Sign in to the host",
					why: "only they can",
					minutes: 1,
					window: null,
					quest: "QEST-1",
					ready: true,
					doneWhen: { by: "person" },
				},
			]),
		});

		expect(await reviews(975)).toContain(ASKED);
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
