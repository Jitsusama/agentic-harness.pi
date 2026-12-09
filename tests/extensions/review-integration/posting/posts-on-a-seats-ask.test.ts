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
 * says to stop, and the seat's own log keeps it, taken up again only
 * where its node still says he asked it.
 */

import { describe, expect, it, vi } from "vitest";
import {
	SEAT_ASK,
	takeUpSeat,
} from "../../../../extensions/review-integration/seat.ts";
import { keepStartedAsk } from "../../../../lib/internal/session/started-ask.ts";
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
	"pi:review-asked:2",
	"pi:review-begun",
	"pi:review-started-ask",
	"agentic-harness.pi/first-prompt",
];

/** The seat's own log, which goes where its conversation goes. */
const log = (customType: string, data: unknown) =>
	void WINDOW.sessionManager.appendCustomEntry(customType, data);

/** What the seat's log last kept of its ask. */
const kept = (): unknown =>
	WINDOW.sessionManager
		.getBranch()
		.filter((entry) => entry.type === "custom" && entry.customType === SEAT_ASK)
		.map((entry) => (entry.type === "custom" ? entry.data : undefined))
		.at(-1);

/** One change by morgan as its host answers it once it is `state`. */
const ended = (pull: number, state: "closed" | "merged") => {
	const open = answered(pull);
	const key = `Shopify/world/pulls/${pull}`;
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

/** Each case's ask is its own: one taken is taken for good. */
let asks = 0x5ea7;

/** A seat its node says the person asked the start of with `text`. */
const seated = async (pulls: number[], text: string, more: object = {}) => {
	const made = session(pulls, more);
	asks += 1;
	const taken = {
		at: Date.now() - HOUR,
		from: "home",
		words: asks.toString(16).padStart(64, "0"),
	};
	await takeUpSeat(WINDOW, { write: log, restore: false });
	keepStartedAsk(WINDOW, { ...taken, text, firstWords: FIRST });
	made.hears(FIRST, "extension");
	const ends = () =>
		made.stub.lifecycle.get("agent_end")?.({ type: "agent_end" }, WINDOW);
	/** pi starts again on the seat's conversation, its node saying `says`. */
	const startsAgain = async (says: "node" | "other" | typeof taken = taken) => {
		for (const held of HELD) {
			delete (globalThis as Record<symbol, unknown>)[Symbol.for(held)];
		}
		const asked: string[] = [];
		await takeUpSeat(WINDOW, {
			write: log,
			restore: true,
			asked: async (one) => {
				asked.push(one.words);
				return says;
			},
		});
		return asked;
	};
	const says = (pull: number) => made.call("review_say", pull, COMMENT);
	return { ...made, ...taken, ends, startsAgain, says };
};

describe("the ask a review seat was started with, once its review has gone", () => {
	it("posts a second review of the change its words name", async () => {
		const { ends, reviews, posts } = await seated([941], `review ${link(941)}`);
		expect(await reviews(941)).toContain(STARTED);
		await ends();

		expect(await reviews(941, "approve")).toContain(
			`Posted an approval on Shopify/world#941 ${STARTED}`,
		);
		expect(posts()).toBe(2);
	});

	it("posts a reply on that change, sent by itself", async () => {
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

	it("posts a reply on a change read in answering a start that points at a link", async () => {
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
			"That ask stands for what this session says on Shopify/world#945 from here, until the change is merged or closed or the person says to stop.",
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

	it("posts no reply on a change its words did not name", async () => {
		const { reads, reviews, says, posts } = await seated(
			[948, 949],
			`review ${link(948)}`,
		);
		await reviews(948);
		await reads(949);

		expect(await says(949)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});

	it("posts no reply on a change not read, where its words point at a link", async () => {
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
	it("keeps the ask it took in its own log, with whose session took it", async () => {
		const taken = await seated([961], `review ${link(961)}`);

		expect(kept()).toEqual({
			session: WINDOW.sessionManager.getSessionId(),
			text: `review ${link(961)}`,
			at: taken.at,
			from: "home",
			words: taken.words,
			read: [],
			declined: [],
			reaches: false,
			stopped: false,
		});
	});

	it("keeps each change read in answering a start that points at a link", async () => {
		const { reviews } = await seated([962], `heavily review ${message}`);
		expect(kept()).toMatchObject({ read: [], reaches: true });

		await reviews(962);

		expect(kept()).toMatchObject({ read: ["shopify/world#962"] });
	});

	it("asks its node of the very ask it took", async () => {
		const { words, startsAgain } = await seated([963], `review ${link(963)}`);

		expect(await startsAgain()).toEqual([words]);
	});

	it("posts a reply on the change its ask named, with no first words said", async () => {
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

	it("posts a reply on a change it had read in answering a start that points at a link", async () => {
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

	it("keeps nothing of an ask another session's log kept, and asks its node nothing", async () => {
		const { startsAgain, reviews, posts } = await seated(
			[971],
			`review ${link(971)}`,
		);
		log(SEAT_ASK, { ...(kept() as object), session: "another-session" });

		expect(await startsAgain()).toEqual([]);
		expect(await reviews(971)).toMatch(REFUSED);
		expect(posts()).toBe(0);
	});

	it("keeps nothing once the person said to stop, though its node still says they asked", async () => {
		const { hears, startsAgain, reviews, posts } = await seated(
			[972],
			`review ${link(972)}`,
		);
		hears("stop the review");

		expect(kept()).toMatchObject({ stopped: true });
		expect(await startsAgain()).toEqual([]);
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

	it("takes up nothing where pi did not start on the session's own conversation", async () => {
		const { reviews, posts } = await seated([975], `review ${link(975)}`);
		await reviews(975);
		for (const held of HELD) {
			delete (globalThis as Record<symbol, unknown>)[Symbol.for(held)];
		}
		const asked: string[] = [];

		await takeUpSeat(WINDOW, {
			write: log,
			restore: false,
			asked: async (one) => {
				asked.push(one.words);
				return "node";
			},
		});

		expect(asked).toEqual([]);
		expect(await reviews(975)).toMatch(REFUSED);
		expect(posts()).toBe(1);
	});
});
