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
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { setGuardReportSink } from "../../../../lib/guardian/report.ts";
import {
	keepStartedAsk,
	keepStartWords,
} from "../../../../lib/internal/session/started-ask.ts";
import { typedClaimFor } from "../../../../lib/mesh/typed-claim.ts";
import { WORKER_SOCKET_VARIABLE } from "../../../../lib/mesh/worker-socket.ts";
import { dir, node, useStandInNode } from "../../../support/worker-node.ts";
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

	// Joel, 9 December: in a seat a cell had started he typed "make
	// sure we do a strong review", and his line took up what that start
	// was for. A claim that came with the start takes none of that away.
	it("posts on a change the start's words name once a line typed in its own window takes them up", async () => {
		const { begins, hears, reviews, posts } = typedFor(
			[936, 937],
			`review ${link(937)}`,
			[handed(936)],
		);
		keepStartWords(WINDOW, `review ${link(937)}`);
		begins();
		hears("make sure we do a strong review");

		expect(await reviews(937)).toContain(
			"because the person asked for a review of it",
		);
		expect(posts()).toBe(1);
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

	// A seat says its remarks on the ask it was started with, and each
	// is counted with whose word that ask is.
	it("counts a remark that goes on it with whose word the ask is", async () => {
		const waved: { title: string; body?: string }[] = [];
		setGuardReportSink((report) => {
			if (report.kind === "waved") waved.push(report);
		});
		const { begins, call } = typedFor([953], "say what you find", [
			handed(953),
		]);
		begins();

		await call("review_say", 953, {
			action: "comment",
			body: "This sinks where it is deep.",
		});

		expect(waved.map((one) => one.title)).toEqual([
			"review_say on Shopify/world#953 on the ask the person started this session with, by CELL42's reading of a line typed in its window, a cell home's node says they were joined to",
		]);
		expect(waved[0]?.body).toMatch(/^a line typed at /u);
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

describe("a pi a session's own start began, as it starts on a node's machine", () => {
	useStandInNode();
	const sha = (text: string) =>
		createHash("sha256").update(text, "utf8").digest("hex");
	/** What the node answers of the start: the cell that asked and its claim. */
	const stamps = (pull: number, words: string) => {
		const at = Date.now() - 60_000;
		return JSON.stringify({
			Ok: {
				StartedOwn: {
					held: "hold-7",
					by: "unknown",
					at: at + 40,
					typed: {
						line: "b".repeat(64),
						at: at - 5_000,
						changes: [handed(pull)],
					},
					asked_of: { address: "CELL42", at, words, joined: 1 },
				},
			},
		});
	};
	/** pi starts with `words` on its command line, under the stand-in node. */
	const starts = async (pull: number, words: string, said: string) => {
		const heard = await node(() => [said]);
		vi.stubEnv(WORKER_SOCKET_VARIABLE, join(dir, "worker.sock"));
		const made = session([pull]);
		const argv = process.argv;
		process.argv = [...argv.slice(0, 2), words];
		await made.stub.lifecycle.get("session_start")?.(
			{ type: "session_start", reason: "startup" },
			WINDOW,
		);
		made.hears(words);
		return { ...made, heard };
	};

	it("asks its node whose words its command line gave it, and posts on what the cell handed on", async () => {
		const words = `The cell CELL42 sprouted this session: "review ${link(961)}".`;
		const { reviews, posts, heard } = await starts(
			961,
			words,
			stamps(961, sha(`${words}\n`)),
		);

		expect(await reviews(961)).toContain(
			"by CELL42's reading of a line typed in its window, a cell this machine's node says they were joined to",
		);
		expect(posts()).toBe(1);
		expect(heard.connections.map((on) => on.said)).toEqual([
			[{ StartedOwn: {} }],
		]);
	});

	it("posts nothing where the node's word is of other words than pi was handed", async () => {
		const words = `The cell CELL42 sprouted this session: "review ${link(962)}".`;
		const { reviews, posts } = await starts(
			962,
			words,
			stamps(962, sha(words)),
		);

		expect(await reviews(962)).toMatch(REFUSED);
		expect(posts()).toBe(0);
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

	/** A line typed while a run is going, read into it. */
	const steers = (stub: Stub, text: string) =>
		stub.lifecycle.get("input")?.(
			{
				type: "input",
				text,
				source: "interactive",
				streamingBehavior: "steer",
			},
			WINDOW,
		);

	// He types for the review, then a word about how to do it while
	// the run is going: the seat that run starts is still for his ask.
	it("stands through a line read into the run that asks for none", () => {
		const { hears, stub } = session([955]);
		const line = `review ${link(955)}`;
		hears(line);

		steers(stub, "use the careful model for it");

		expect(typedClaimFor(WINDOW)?.line).toBe(hash(line));
	});

	it("ends with a line read into the run that takes the review back", () => {
		const { hears, stub } = session([956]);
		hears(`review ${link(956)}`);

		steers(stub, "stop the review");

		expect(typedClaimFor(WINDOW)).toBeUndefined();
	});

	it("lapses a day after their line", () => {
		const { hears } = session([957]);
		hears(`review ${link(957)}`);
		const typedAt = Date.now();
		const clock = vi.spyOn(Date, "now");
		try {
			clock.mockReturnValue(typedAt + 23 * HOUR);
			expect(typedClaimFor(WINDOW), "within the day").toBeDefined();

			clock.mockReturnValue(typedAt + 25 * HOUR);
			expect(typedClaimFor(WINDOW), "a day on").toBeUndefined();
		} finally {
			clock.mockRestore();
		}
	});

	// A new conversation, a resumed one and a fork heard none of it.
	it("is nothing once the session becomes another", async () => {
		const { hears, stub } = session([958]);
		hears(`review ${link(958)}`);
		expect(typedClaimFor(WINDOW), "while it is that session").toBeDefined();

		await stub.lifecycle.get("session_start")?.(
			{ type: "session_start", reason: "new" },
			WINDOW,
		);

		expect(typedClaimFor(WINDOW)).toBeUndefined();
	});

	it("names only the changes a seat would read back", () => {
		const { hears } = session([959]);

		hears(
			`review https://git.example.com:8443/acme/world/pull/3 and ${link(959)}`,
		);

		expect(typedClaimFor(WINDOW)?.changes).toEqual([handed(959)]);
	});

	it("is nothing for words that reached the session from outside its window", () => {
		const { hears } = session([948]);

		hears(`review ${link(948)}`, "extension");

		expect(typedClaimFor(WINDOW)).toBeUndefined();
	});
});
