/**
 * A review seat keeps the ask it was started with for its life: for
 * each remark, reply and follow-up on the change that ask named, and
 * across a start on its own conversation.
 *
 * Joel, 9 December: a seat he started for a review on another machine
 * posted its review and was then refused its reply to the author's
 * answer, and a seat whose machine started pi again was refused
 * everything, each holding its words for a line typed in a window he
 * never opens. The ask a start carried was spent by its first review
 * and lived in one process. It now stands for what the seat says on
 * the change it named until that change is merged or closed or he
 * says to stop. A pi that starts on the seat's conversation takes it
 * up again from the seed it is handed and its node's word for that
 * seed, and from its own log only what no node knows: what it had
 * read, what he said not to review, and whether he said to stop.
 */

import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SEAT_ASK } from "../../../../extensions/review-integration/seat.ts";
import { setGuardReportSink } from "../../../../lib/guardian/report.ts";
import { seedAskHash } from "../../../../lib/internal/quest/sessions/sprout-seed.ts";
import {
	askSeatsNode,
	keepStartedAsk,
	type Unasked,
} from "../../../../lib/internal/session/started-ask.ts";
import {
	answered,
	link,
	REFUSED,
	session,
	WINDOW,
} from "../../support/asked-review.ts";

const message = "https://chat.example/archives/C1/p1796742949475690";
const FIRST = "This session was sprouted, and quest QEST-2 is made for it.";
const STARTED =
	"because the person asked for a review of it, by home's node's reading of who asked this session's start";
const COMMENT = { action: "comment", body: "This sinks where it is deep." };
const HOUR = 60 * 60 * 1000;

/** What a process keeps of a session, which a pi that starts again has none of. */
const HELD = [
	"pi:review-shown-and-typed",
	"pi:held-for-the-persons-word",
	"pi:review-asked:2",
	"pi:review-begun",
	"pi:review-started-ask",
	"agentic-harness.pi/first-prompt",
];

/** The process ends: what it held of any session is gone. */
const forgets = () => {
	for (const held of HELD) {
		delete (globalThis as Record<symbol, unknown>)[Symbol.for(held)];
	}
};

/** The seat's own log, which goes where its conversation goes. */
const log = (customType: string, data: unknown) =>
	void WINDOW.sessionManager.appendCustomEntry(customType, data);

/** What the seat's log last kept of its ask. */
const kept = (): unknown =>
	WINDOW.sessionManager
		.getEntries()
		.filter((entry) => entry.type === "custom" && entry.customType === SEAT_ASK)
		.map((entry) => (entry.type === "custom" ? entry.data : undefined))
		.at(-1);

let home: string;

beforeEach(() => {
	home = realpathSync(mkdtempSync(join(tmpdir(), "seat-asks-")));
	vi.stubEnv("HOME", home);
	vi.stubEnv("XDG_STATE_HOME", join(home, ".local", "state"));
	vi.stubEnv("MYCELIUM_WORKER_SOCKET", "");
	// The cases share one log: each starts with none of its own kept.
	log(SEAT_ASK, { session: "an-earlier-seat" });
});

afterEach(() => rmSync(home, { recursive: true, force: true }));

/** An answer a case gives when it chooses to. */
const later = <T>() => {
	let give: (value: T) => void = () => {};
	const answer = new Promise<T>((resolve) => {
		give = resolve;
	});
	return { answer, give };
};

/** One change by morgan as its host answers it once it is `state`. */
const ended = (pull: number, state: "closed" | "merged") => {
	const open = answered(pull);
	const key = `Harbour/world/pulls/${pull}`;
	const change = JSON.parse(open[key]?.stdout ?? "{}");
	return {
		...open,
		[key]: {
			stdout: JSON.stringify({
				...change,
				state: "closed",
				merged_at: state === "merged" ? "2026-08-03T00:00:00Z" : null,
			}),
		},
	};
};

/** What a node says of a start the person asked. */
interface Said {
	readonly at: number;
	readonly from: string;
	readonly words: string;
}

/**
 * A seat started with a seed whose words are `text`, which its node
 * says the person asked: not yet begun, so a case says whether this
 * process took the ask or one before it did.
 */
const seat = (pulls: number[], text: string, more: object = {}) => {
	const made = session(pulls, more);
	const raw = JSON.stringify({ v: 1, words: text });
	const said: Said = {
		at: Date.now() - HOUR,
		from: "home",
		words: seedAskHash(raw) ?? "",
	};
	// The seat's log is the session's, as pi's own writes to it.
	Object.assign(made.stub.pi, { appendEntry: log });
	const begins = (reason = "startup") =>
		made.stub.lifecycle.get("session_start")?.(
			{ type: "session_start", reason },
			WINDOW,
		);
	const ends = () =>
		made.stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);
	/** The start hands the seed over again, its node saying `says`. */
	const replays = (
		says: Unasked | Said | (() => Promise<Unasked | Said>) = said,
	) =>
		askSeatsNode(WINDOW, raw, async () =>
			typeof says === "function" ? says() : says,
		);
	/** pi starts again on the seat's conversation, its node saying `says`. */
	const startsAgain = async (
		says: Unasked | Said = said,
		reason = "startup",
	) => {
		forgets();
		const asking = replays(says);
		await begins(reason);
		await asking;
	};
	const says = (pull: number) => made.call("review_say", pull, COMMENT);
	return { ...made, ...said, raw, begins, ends, replays, startsAgain, says };
};

/** A seat that takes its ask in this process, as its first words arrive. */
const seated = async (pulls: number[], text: string, more: object = {}) => {
	const made = seat(pulls, text, more);
	await made.begins();
	keepStartedAsk(WINDOW, {
		text,
		at: made.at,
		from: made.from,
		words: made.words,
		firstWords: FIRST,
	});
	made.hears(FIRST, "extension");
	return made;
};

/** A peer's message begins the seat's next run, as the mesh delivers one. */
const peerBegins = (stub: ReturnType<typeof session>["stub"]) =>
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

describe("the ask a review seat was started with, once its review has gone", () => {
	it("posts a second review of the change its words name", async () => {
		const { ends, reviews, posts } = await seated([941], `review ${link(941)}`);
		expect(await reviews(941)).toContain(STARTED);
		await ends();

		expect(await reviews(941, "approve")).toContain(
			`Posted an approval on Harbour/world#941 ${STARTED}`,
		);
		expect(posts()).toBe(2);
	});

	it("posts a remark on that change, sent by itself", async () => {
		const { ends, reviews, says, posts } = await seated(
			[942],
			`review ${link(942)}`,
		);
		await reviews(942);
		await ends();

		expect(await says(942)).not.toMatch(REFUSED);
		expect(posts()).toBe(2);
	});

	it("posts a remark on the change its words name before any review has gone", async () => {
		const { says, posts } = await seated([943], `review ${link(943)}`);

		expect(await says(943)).not.toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("posts a remark on a change read in answering a start that points at a link", async () => {
		const { ends, reviews, says, posts } = await seated(
			[944],
			`heavily review ${message}`,
		);
		await reviews(944);
		await ends();

		expect(await says(944)).not.toMatch(REFUSED);
		expect(posts()).toBe(2);
	});

	it("says the ask stands for what the seat says on the change from there", async () => {
		const { reviews } = await seated([945], `review ${link(945)}`);

		expect(await reviews(945)).toContain(
			"That ask stands for what this session says on Harbour/world#945 from here, until the change is merged or closed or the person says to stop.",
		);
	});

	it("stands more than a day after it was taken", async () => {
		const { reviews, says, posts } = await seated([946], `review ${link(946)}`);
		await reviews(946);
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(Date.now() + 30 * HOUR);

		expect(await says(946)).not.toMatch(REFUSED);
		expect(await reviews(946)).toContain(STARTED);
		expect(posts()).toBe(3);
	});

	it.each(["merged", "closed"] as const)(
		"posts nothing on the change once it is %s",
		async (state) => {
			const { reads, drafts, publishes, says, posts } = await seated(
				[],
				`review ${link(947)}`,
				ended(947, state),
			);
			await reads(947);
			await drafts(947);

			const held = await publishes(947);

			expect(held).toMatch(REFUSED);
			expect(held).toContain(
				`The ask this session was started with stood for this change until it was ${state}, so nothing more is posted on it.`,
			);
			expect(await says(947)).toMatch(REFUSED);
			expect(posts()).toBe(0);
		},
	);

	it("posts no remark on a change its words did not name", async () => {
		const { reads, reviews, says, posts } = await seated(
			[948, 949],
			`review ${link(948)}`,
		);
		await reviews(948);
		await reads(949);

		expect(await says(949)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("posts no remark on a change not read, where its words point at a link", async () => {
		const { ends, reviews, says, posts } = await seated(
			[950, 951],
			`heavily review ${message}`,
		);
		await reviews(950);
		await ends();

		expect(await says(951)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("ends where the person types to stop", async () => {
		const { hears, reviews, says, posts } = await seated(
			[952],
			`review ${link(952)}`,
		);
		await reviews(952);
		hears("stop the review");

		expect(await says(952)).toMatch(REFUSED);
		expect(await reviews(952)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("ends for a change the person says not to review, and for no other", async () => {
		const { hears, reviews, says, posts } = await seated(
			[953, 954],
			`review ${link(953)} and ${link(954)}`,
		);
		hears(`don't review ${link(954)}`);

		expect(await reviews(954)).toMatch(REFUSED);
		expect(await says(954)).toMatch(REFUSED);
		expect(await reviews(953)).toContain(STARTED);
		expect(posts()).toBe(1);
	});
});

describe("a review seat that starts again on its own conversation", () => {
	it("keeps in its own log only what no node knows of the ask it took", async () => {
		const taken = await seated([961], `review ${link(961)}`);

		expect(kept()).toEqual({
			session: WINDOW.sessionManager.getSessionId(),
			at: taken.at,
			words: taken.words,
			read: [],
			declined: [],
			reaches: false,
			byOthers: false,
			stopped: false,
		});
	});

	it("keeps each change read in answering a start that points at a link", async () => {
		const { reviews } = await seated([962], `heavily review ${message}`);
		expect(kept()).toMatchObject({ read: [], reaches: true });

		await reviews(962);

		expect(kept()).toMatchObject({ read: ["harbour/world#962"] });
	});

	it("posts a remark on the change its ask named, with no first words said", async () => {
		const { reviews, startsAgain, says, posts } = await seated(
			[964],
			`review ${link(964)}`,
		);
		await reviews(964);
		await startsAgain();

		expect(await says(964)).not.toMatch(REFUSED);
		expect(posts()).toBe(2);
	});

	it("posts a review of the change its ask named, once it has read it again", async () => {
		const { startsAgain, reviews, posts } = await seated(
			[965],
			`review ${link(965)}`,
		);
		await startsAgain();

		expect(await reviews(965)).toContain(`${STARTED}: "review ${link(965)}"`);
		expect(posts()).toBe(1);
	});

	it("posts a remark on a change it had read in answering a start that points at a link", async () => {
		const { ends, reviews, startsAgain, says, posts } = await seated(
			[966],
			`heavily review ${message}`,
		);
		await reviews(966);
		await ends();
		await startsAgain();

		expect(await says(966)).not.toMatch(REFUSED);
		expect(posts()).toBe(2);
	});

	it("still reaches a change read after, where no review had gone on its pointing start", async () => {
		const { startsAgain, reviews, posts } = await seated(
			[967],
			`heavily review ${message}`,
		);
		await startsAgain();

		expect(await reviews(967)).toContain(STARTED);
		expect(posts()).toBe(1);
	});

	it("reaches no further change where a review had gone and that run was over", async () => {
		const { ends, reviews, startsAgain, posts } = await seated(
			[968, 969],
			`heavily review ${message}`,
		);
		await reviews(968);
		await ends();
		await startsAgain();

		expect(await reviews(969)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it.each([
		["nobody asked the start", "node"],
		["they asked with other words", "other"],
	] as const)("keeps nothing where its node says %s", async (_what, says) => {
		const { startsAgain, reviews, posts } = await seated(
			[970],
			`review ${link(970)}`,
		);
		await startsAgain(says);

		expect(await reviews(970)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("keeps nothing once the person said to stop, though its node still says they asked", async () => {
		const { hears, startsAgain, reviews, posts } = await seated(
			[972],
			`review ${link(972)}`,
		);
		hears("stop the review");

		expect(kept()).toMatchObject({ stopped: true });
		await startsAgain();
		expect(await reviews(972)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("keeps no change the person said not to review", async () => {
		const { hears, startsAgain, reviews, posts } = await seated(
			[973, 974],
			`review ${link(973)} and ${link(974)}`,
		);
		hears(`don't review ${link(974)}`);
		await startsAgain();

		expect(await reviews(974)).toMatch(REFUSED);
		expect(await reviews(973)).toContain(STARTED);
		expect(posts()).toBe(1);
	});

	it("still follows another's words it followed when pi stopped", async () => {
		const { stub, reads, startsAgain, reviews, posts } = await seated(
			[975, 976],
			`heavily review ${message}`,
		);
		await reads(975);
		await peerBegins(stub);

		expect(kept()).toMatchObject({ byOthers: true });
		await startsAgain();
		expect(await reviews(976)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("stands through a reload, which leaves what the process holds", async () => {
		const { reviews, begins, says, posts } = await seated(
			[977],
			`review ${link(977)}`,
		);
		await reviews(977);
		const before = kept();
		await begins("reload");

		expect(await says(977)).not.toMatch(REFUSED);
		expect(kept()).toBe(before);
		expect(posts()).toBe(2);
	});

	it.each(["new", "resume", "fork"])(
		"takes up nothing where the session becomes another by %s",
		async (reason) => {
			const { reviews, startsAgain, posts } = await seated(
				[978],
				`review ${link(978)}`,
			);
			await reviews(978);
			await startsAgain(undefined, reason);

			expect(await reviews(978)).toMatch(REFUSED);
			expect(posts()).toBe(1);
		},
	);
});

describe("a review seat whose ask a pi before this one took", () => {
	it("takes it up from its seed where its log kept nothing of it", async () => {
		const { startsAgain, reviews, posts } = seat([981], `review ${link(981)}`);
		await startsAgain();

		expect(await reviews(981)).toContain(`${STARTED}: "review ${link(981)}"`);
		expect(kept()).toMatchObject({ read: [], stopped: false });
		expect(posts()).toBe(1);
	});

	it("comes back with nothing read on a pointing start, and reads on", async () => {
		const { startsAgain, reads, says, posts } = seat(
			[982],
			`heavily review ${message}`,
		);
		await startsAgain();

		expect(await says(982), "before it is read").toMatch(REFUSED);
		await reads(982);
		expect(await says(982)).not.toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("waits for its node's word where a remark comes before it", async () => {
		const { at, from, words, begins, replays, says, posts } = seat(
			[983],
			`review ${link(983)}`,
		);
		const node = later<Said>();
		void replays(() => node.answer);
		await begins();

		const going = says(983);
		node.give({ at, from, words });

		expect(await going).not.toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("asks its node again where it couldn't be asked as pi started", async () => {
		const { at, from, words, begins, replays, says, posts } = seat(
			[984],
			`review ${link(984)}`,
		);
		let asked = 0;
		await replays(async () => {
			asked += 1;
			return asked === 1 ? "node" : { at, from, words };
		});
		await begins();

		expect(await says(984)).not.toMatch(REFUSED);
		expect(asked, "times its node was asked").toBe(2);
		expect(posts()).toBe(1);
	});

	it("ends for good where the person types to stop before its node has said", async () => {
		const made = seat([985], `review ${link(985)}`);
		const node = later<Said>();
		const asking = made.replays(() => node.answer);
		await made.begins();
		made.hears("stop the review");
		node.give({ at: made.at, from: made.from, words: made.words });
		await asking;

		expect(kept()).toMatchObject({ stopped: true });
		expect(await made.reviews(985)).toMatch(REFUSED);
		await made.startsAgain();
		expect(await made.reviews(985)).toMatch(REFUSED);
		expect(made.posts()).toBe(0);
	});
});

describe("what a seat's log can say of its ask", () => {
	const mine = () => WINDOW.sessionManager.getSessionId();

	it("gives no change its words name: the words are the seed's alone", async () => {
		const { at, words, startsAgain, reviews, posts } = seat(
			[986, 987],
			`review ${link(986)}`,
		);
		log(SEAT_ASK, {
			session: mine(),
			text: `review ${link(987)}`,
			from: "home",
			at,
			words,
			read: ["harbour/world#987"],
			declined: [],
			reaches: true,
			byOthers: false,
			stopped: false,
		});
		await startsAgain();

		expect(await reviews(987)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it.each([
		["another ask", { words: "f".repeat(64) }],
		["another time", { at: 1 }],
		["a list out of shape", { read: "harbour/world#988" }],
	])("gives nothing read where it names %s", async (_what, forged) => {
		const { at, words, startsAgain, says, posts } = seat(
			[988],
			`heavily review ${message}`,
		);
		log(SEAT_ASK, {
			session: mine(),
			at,
			words,
			read: ["harbour/world#988"],
			declined: [],
			reaches: true,
			byOthers: false,
			stopped: false,
			...forged,
		});
		await startsAgain();

		expect(await says(988)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("ends the ask where it says the person said to stop, whatever else it holds", async () => {
		const { startsAgain, reviews, posts } = seat([989], `review ${link(989)}`);
		log(SEAT_ASK, { session: mine(), stopped: true });
		await startsAgain();

		expect(await reviews(989)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("is told again what a write that threw did not keep", async () => {
		const made = seat([990], `review ${link(990)}`);
		let fails = true;
		Object.assign(made.stub.pi, {
			appendEntry: (customType: string, data: unknown) => {
				if (fails) throw new Error("no log to write to");
				log(customType, data);
			},
		});
		await made.begins();
		keepStartedAsk(WINDOW, {
			text: `review ${link(990)}`,
			at: made.at,
			from: made.from,
			words: made.words,
			firstWords: FIRST,
		});
		made.hears(FIRST, "extension");
		expect(kept(), "while it can't be written").toEqual({
			session: "an-earlier-seat",
		});
		fails = false;
		await made.ends();

		expect(kept()).toMatchObject({ words: made.words, stopped: false });
	});
});

describe("the ask a review seat was started with, beside what else it hears", () => {
	it("stands after fifty lines the person typed that each ask for a review", async () => {
		const { hears, says, posts } = await seated([991], `review ${link(991)}`);
		for (let pull = 2000; pull < 2050; pull += 1) {
			hears(`review ${link(pull)}`);
		}

		expect(await says(991)).not.toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("reaches no further change once a remark went on a pointing start and that run was over", async () => {
		const { reads, says, ends, reviews, posts } = await seated(
			[992, 993],
			`heavily review ${message}`,
		);
		await reads(992);
		await says(992);
		await ends();

		expect(await reviews(993)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("posts nothing on a merged change read in answering a start that points at a link", async () => {
		const { reads, says, posts } = await seated(
			[],
			`heavily review ${message}`,
			ended(995, "merged"),
		);
		await reads(995);

		expect(await says(995)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("counts each remark that goes on it as let through, with whose word it is", async () => {
		const { says } = await seated([994], `review ${link(994)}`);
		const waved: string[] = [];
		setGuardReportSink((report) => {
			if (report.kind === "waved") waved.push(report.title);
		});

		await says(994);

		expect(waved).toEqual([
			"review_say on Harbour/world#994 on the ask the person started this session with, by home's node's reading of who asked its start",
		]);
	});
});
