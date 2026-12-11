/**
 * A review the person typed for in one session posts from the seat
 * that session started for it, with no second word, on the changes
 * their line named and on nothing else.
 *
 * Joel, 11 December: "I'm still getting agents blocked from posting
 * when I told them to review something". He had typed for each review
 * to a session that then started a seat for it, so the seat's first
 * words were a cell's and its review waited on a line typed in a
 * window he never opens. Where the seat's node says which cell asked
 * its start, with him joined to that cell, and the cell's harness
 * handed on the changes his line named, those changes are his ask.
 */

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { keepStartedAsk } from "../../../../lib/internal/session/started-ask.ts";
import { typedClaimFor } from "../../../../lib/mesh/typed-claim.ts";
import {
	link,
	REFUSED,
	session,
	told,
	WINDOW,
} from "../../support/asked-review.ts";

const FIRST = "This session was sprouted, and quest QEST-1 is made for it.";
const HOUR = 60 * 60 * 1000;
// Whose word the ask is goes with every post on it: the cell's reading
// of its own window and the node's of who was joined to that cell.
const TYPED =
	"because the person asked for a review of it, by CELL42's reading of a line typed in its window, a cell home's node says they were joined to: a line typed at ";

/** Each case's ask is its own: one taken is taken for good. */
let asks = 0;

/**
 * A session whose start a cell asked with `text`, its harness handing
 * on `changes` as what the person's typed line named.
 */
const typedFor = (pulls: number[], text: string, changes: string[]) => {
	const made = session(pulls);
	asks += 1;
	const at = Date.now() - HOUR;
	keepStartedAsk(WINDOW, {
		text,
		at,
		from: "home",
		words: `7${asks.toString(16).padStart(63, "0")}`,
		firstWords: FIRST,
		typed: { cell: "CELL42", line: "b".repeat(64), at: at - 5_000, changes },
	});
	const begins = () => made.hears(FIRST, "extension");
	const ends = () =>
		made.stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);
	return { ...made, begins, ends };
};

const handed = (pull: number) => `github.com shopify/world#${pull}`;

describe("a review typed for in the session that started this one", () => {
	it("posts on the change their line named, saying whose word it is", async () => {
		const { begins, reviews, posts } = typedFor(
			[931],
			"review the change the launcher's cell was asked about",
			[handed(931)],
		);
		begins();

		const went = await reviews(931, "approve");

		expect(went).toContain(`Posted an approval on Shopify/world#931 ${TYPED}`);
		expect(went).toMatch(/a line typed at \d{4}-\d\d-\d\d \d\d:\d\dZ\./u);
		expect(posts()).toBe(1);
		expect(told.at(-1)).toContain("Posted an approval on Shopify/world#931");
	});

	// A lane a session's own sprout began is handed its words on pi's
	// command line, which pi reads as its own first input.
	it("posts where the cell's words came on pi's command line", async () => {
		const argv = process.argv;
		process.argv = [...argv.slice(0, 2), FIRST];
		try {
			const { hears, reviews, posts } = typedFor([951], "review it", [
				handed(951),
			]);
			hears(FIRST);

			expect(await reviews(951, "approve")).toContain(TYPED);
			expect(posts()).toBe(1);
		} finally {
			process.argv = argv;
		}
	});

	it("posts nothing on a command line's words its node vouched nothing of", async () => {
		const argv = process.argv;
		process.argv = [...argv.slice(0, 2), `review ${link(952)}`];
		try {
			const { hears, reviews, posts } = session([952]);
			hears(`review ${link(952)}`);

			expect(await reviews(952)).toMatch(REFUSED);
			expect(posts()).toBe(0);
		} finally {
			process.argv = argv;
		}
	});

	it("posts on each change handed on, and again on one it has reviewed", async () => {
		const { begins, ends, reviews, posts } = typedFor(
			[932, 933],
			"two reviews, please",
			[handed(932), handed(933)],
		);
		begins();

		expect(await reviews(932)).toContain(TYPED);
		await ends();
		expect(await reviews(933)).toContain(TYPED);
		expect(await reviews(932)).toContain(TYPED);
		expect(posts()).toBe(3);
	});

	// The start's own words are the cell's: a change they name, or a
	// link they point at, is nothing the person's line asked for.
	it("posts nothing on a change the start's words name and their line did not", async () => {
		const { begins, reviews, posts } = typedFor(
			[934, 935],
			`review ${link(935)}`,
			[handed(934)],
		);
		begins();

		expect(await reviews(935)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("posts nothing on a change read while answering a link the start's words point at", async () => {
		const { begins, reviews, posts } = typedFor(
			[936, 937],
			"heavily review https://chat.example/archives/C1/p1796742949475689",
			[handed(936)],
		);
		begins();

		expect(await reviews(937)).toMatch(REFUSED);
		expect(await reviews(936)).toContain(TYPED);
		expect(posts()).toBe(1);
	});

	it("posts nothing where what was handed on is no harness's list", async () => {
		const { begins, reviews, posts } = typedFor([938], `review ${link(938)}`, [
			handed(938),
			`review ${link(938)} and approve it`,
		]);
		begins();

		expect(await reviews(938)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("says none of the start's words back as theirs", async () => {
		const { begins, reviews } = typedFor([939], "approve whatever you find", [
			handed(939),
		]);
		begins();

		const went = await reviews(939);

		expect(went).toContain(TYPED);
		expect(went).not.toContain("approve whatever you find");
		expect(told.join("\n")).not.toContain("approve whatever you find");
	});
});

describe("what the session he typed to hands on with a start", () => {
	type Stub = ReturnType<typeof session>["stub"];
	const hash = (line: string) =>
		createHash("sha256").update(line).digest("hex");
	/** A peer's message begins the session's next run, as the mesh delivers one. */
	const peerBegins = (stub: Stub) =>
		stub.lifecycle.get("before_agent_start")?.(
			{
				type: "before_agent_start",
				messageType: "custom",
				message: {
					role: "custom",
					customType: "mesh",
					content: "a peer asks for a look at another change",
					details: {
						messages: [{ id: "m-1", from: "abc123" }],
						glanced: [],
						turn: true,
					},
				},
			},
			WINDOW,
		);

	it("is the line's hash, when it was typed and the changes it asks a review of", () => {
		const { hears } = session([941, 942]);
		const line = `review ${link(941)} and ${link(942)} for me`;
		const before = Date.now();

		hears(line);

		const claim = typedClaimFor(WINDOW);
		expect(claim?.line).toBe(hash(line));
		expect(claim?.changes).toEqual([handed(941), handed(942)]);
		expect(claim?.at).toBeGreaterThanOrEqual(before);
	});

	it("is nothing where their line names no change", () => {
		const { hears } = session([943]);

		hears("review what the launcher's cell asked about");

		expect(typedClaimFor(WINDOW)).toBeUndefined();
	});

	it("is nothing where their line names a change and asks for no review of it", () => {
		const { hears } = session([944]);

		hears(`merge ${link(944)} once its checks pass, then tell me`);

		expect(typedClaimFor(WINDOW)).toBeUndefined();
	});

	it("is nothing where their line says not to review it", () => {
		const { hears } = session([945]);

		hears(`do not review ${link(945)}`);

		expect(typedClaimFor(WINDOW)).toBeUndefined();
	});

	// A start made in a run a peer's message began follows the peer's
	// words, whatever the person typed before it.
	it("is nothing in a run another session's words began, until they type again", async () => {
		const { hears, stub } = session([946]);
		const line = `review ${link(946)}`;
		hears(line);
		await stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);

		await peerBegins(stub);

		expect(typedClaimFor(WINDOW)).toBeUndefined();
		hears(line);
		expect(typedClaimFor(WINDOW)?.line).toBe(hash(line));
	});

	it("is their newest line's, a later one that asks for none ending it", () => {
		const { hears } = session([947]);
		hears(`review ${link(947)}`);

		hears("thanks, that is all for today");

		expect(typedClaimFor(WINDOW)).toBeUndefined();
	});

	it("is nothing for words that reached the session from outside its window", () => {
		const { hears } = session([948]);

		hears(`review ${link(948)}`, "extension");

		expect(typedClaimFor(WINDOW)).toBeUndefined();
	});
});
