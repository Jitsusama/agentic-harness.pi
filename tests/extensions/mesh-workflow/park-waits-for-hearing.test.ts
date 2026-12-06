/**
 * A park waits for a line still being heard: between a message landing
 * and its hand-over the hearing waits on the node and the classifier,
 * and a line to act on waits for the mesh to settle; a session that
 * parked meanwhile left the line untaken, with nothing to wake it once
 * its node had seen it busy since. A park the idle clock or the
 * person's own window asks is refused for it. A Park steered in from
 * outside waits for it instead, since a refusal there would call the
 * person's Park off for a wait of seconds.
 */

import { mkdirSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
	PARK_ASK,
	PARK_NOW_ASK,
	type ParkNowAsk,
} from "../../../lib/internal/session/park.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { inboxOf } from "../../../lib/mesh/steer.ts";
import { quietFor, until } from "../../support/until.ts";
import {
	caughtUp,
	fixture,
	fromElsewhere,
	session,
	startSession,
} from "./support/mesh.ts";
import { session as paused } from "./support/pausing.ts";

/** What is said to refuse a park while a line is still being heard. */
const HEARING = "a message it heard is not handed over yet";

/** A classifier each of whose answers waits until the test gives it. */
const slow = () => {
	const answers: (() => void)[] = [];
	return {
		/** Answer the call that came `at` in order, from 0. */
		answer: (at = 0) => answers[at]?.(),
		calls: () => answers.length,
		ctx: {
			modelRegistry: {
				getAvailableOfType: async () => [
					{ provider: "typesafe", id: "jev-latest" },
				],
				classify: async () => {
					await new Promise<void>((resolve) => {
						answers.push(resolve);
					});
					return { stopReason: "stop", answers: { about: undefined } };
				},
			},
		},
	};
};

/** What a park asked now is refused for. */
const refusals = (
	emit: (channel: string, data: unknown) => void,
	more: object = {},
) => {
	const ask = { session, refusals: [] as string[], ...more };
	emit(PARK_ASK, ask);
	return ask.refusals;
};

describe("a park asked while a line is still being heard", () => {
	it("is refused until the line is handed over, and not after", async () => {
		const judged = slow();
		const { emit, sent } = await startSession({}, judged.ctx);
		// A start reads what it missed first, which counts as hearing too.
		await vi.waitFor(() =>
			expect(refusals(emit), "nothing heard yet").toEqual([]),
		);

		fromElsewhere({ text: "the build queue is short again" });
		await vi.waitFor(() => expect(judged.calls()).toBe(1));

		expect(refusals(emit)).toEqual([HEARING]);

		judged.answer();
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(refusals(emit), "handed over").toEqual([]);
	});

	it("is refused while either of two lines is, each heard apart", async () => {
		const judged = slow();
		const { emit, sent } = await startSession({}, judged.ctx);
		fromElsewhere({ text: "the build queue is short again" });
		await vi.waitFor(() => expect(judged.calls()).toBe(1));
		fromElsewhere({ text: "and the cache is warm" });
		await vi.waitFor(() => expect(judged.calls()).toBe(2));

		judged.answer(0);
		await vi.waitFor(() => expect(sent).toHaveLength(1));
		expect(refusals(emit), "the second is still heard").toEqual([HEARING]);

		judged.answer(1);
		await vi.waitFor(() => expect(sent).toHaveLength(2));
		expect(refusals(emit), "both handed over").toEqual([]);
	});

	it("is refused while a line it will act on waits for the mesh to settle", async () => {
		// Longer than the case: the question waits to act throughout it.
		const settling = { settleMs: 60_000, spreadMs: 0 };
		const { emit, sent } = await startSession(
			{},
			{ isIdle: () => true },
			[],
			settling,
		);
		fromElsewhere({ intent: "question", text: "7M6JKG: your bug?" });
		// No event says a line was queued to act on, and nothing is handed
		// over: ten looks' worth of real time for its route to end.
		await quietFor(20, 10);

		expect(sent, "not handed over").toEqual([]);
		expect(refusals(emit)).toEqual([HEARING]);
	});

	it("is refused from the mesh settling until the line is handed over", async () => {
		const { emit, sent } = await startSession({}, { isIdle: () => true });
		await caughtUp(emit);
		fromElsewhere({ intent: "question", text: "7M6JKG: your bug?" });

		// Looked at each turn of the loop, since no event says the wait
		// to act ended: the hand-over that follows reads who answers it.
		let heard = 0;
		const free: number[] = [];
		await new Promise<void>((handed) => {
			let looks = 0;
			const look = () => {
				looks += 1;
				if (sent.length > 0) return handed();
				if (refusals(emit).length > 0) heard += 1;
				else if (heard > 0) free.push(looks);
				setImmediate(look);
			};
			look();
		});

		expect(heard, "looks that found it refused").toBeGreaterThan(0);
		expect(free, "looks that found a park free, the line not handed").toEqual(
			[],
		);
	});

	it("is not refused where the ask is a check ahead of a park that may come", async () => {
		const judged = slow();
		const { emit } = await startSession({}, judged.ctx);
		fromElsewhere({ text: "the build queue is short again" });
		await vi.waitFor(() => expect(judged.calls()).toBe(1));

		expect(refusals(emit, { check: true })).toEqual([]);
		judged.answer();
	});

	it("still starts again in place, since what waits is read as it starts", async () => {
		const judged = slow();
		const { emit } = await startSession({}, judged.ctx);
		fromElsewhere({ text: "the build queue is short again" });
		await vi.waitFor(() => expect(judged.calls()).toBe(1));

		expect(refusals(emit, { restart: true })).toEqual([]);
		expect(refusals(emit, { goesOn: true })).toEqual([]);
		judged.answer();
	});
});

/** A steer's `at`, written `ms` into the test's clock. */
const written = (ms: number) => new Date(ms).toISOString();

/** What a session is still hearing, handed over when the test says. */
const hearing = () => {
	let under = true;
	const ends: (() => void)[] = [];
	// Twice round the loop, so what follows a settled wait has run.
	const settle = async () => {
		for (const end of ends.splice(0)) end();
		await new Promise((resolve) => setImmediate(resolve));
		await new Promise((resolve) => setImmediate(resolve));
	};
	return {
		heard: (): Promise<void> | undefined =>
			under ? new Promise<void>((resolve) => ends.push(resolve)) : undefined,
		/** Everything heard is handed over. */
		handOver: async () => {
			under = false;
			await settle();
		},
		/** What was heard is handed over, and another line came meanwhile. */
		another: settle,
	};
};

describe("a Park steered in while a line the session heard is not handed over", () => {
	it("waits for the hand-over rather than being refused, and parks then", async () => {
		const line = hearing();
		const idle = paused(true, undefined, { heard: line.heard });

		idle.pausing.act("park", "joel", written(0));

		expect(idle.did, "not parked, and not refused").toEqual([]);
		expect(idle.told.at(-1)).toContain(
			"once a message it heard is handed over",
		);

		await line.handOver();

		expect(idle.did).toEqual(["park"]);
		expect(idle.journal).toEqual([
			"Parked from outside its window, steered by joel.",
		]);
	});

	it("parks after the turn the line gave it, where it gave one", async () => {
		const line = hearing();
		const one = paused(true, undefined, { heard: line.heard });
		one.pausing.act("park", "joel", written(0));

		// Handed over with a turn: its run is under way as the wait ends.
		one.idle = false;
		await line.handOver();
		expect(one.did, "nothing parks mid-turn").toEqual([]);

		one.pausing.turnEnded();
		one.idle = true;
		one.pausing.settled();

		expect(one.did).toEqual(["abort", "park"]);
	});

	it("waits as its run settles too, where a line landed during the run", async () => {
		const line = hearing();
		const busy = paused(false, undefined, { heard: line.heard });
		busy.pausing.act("park", "joel", written(0));
		busy.pausing.turnEnded();
		busy.idle = true;

		busy.pausing.settled();
		expect(busy.did, "its run ended, and it waits").toEqual(["abort"]);

		await line.handOver();

		expect(busy.did).toEqual(["abort", "park"]);
	});

	it("is called off by what its person did meanwhile, and parks nothing", async () => {
		const line = hearing();
		const one = paused(true, undefined, { heard: line.heard });
		one.pausing.act("park", "joel", written(0));

		one.pausing.talked();
		await line.handOver();

		expect(one.did).toEqual([]);
	});

	it("stops waiting where lines keep coming, and lets its park watch answer", async () => {
		const line = hearing();
		const one = paused(true, undefined, {
			heard: line.heard,
			park: () => HEARING,
		});
		one.pausing.act("park", "joel", written(0));

		// Well past any wait a hand-over takes.
		one.time = 10 * 60_000;
		await line.another();

		expect(one.did).toEqual(["park"]);
		expect(one.told.at(-1)).toBe(
			`A Park from outside its window, steered by joel, was refused: ${HEARING}.`,
		);
	});
});

/**
 * A whole idle session watching its steer inbox, with a park watch that
 * parks whatever it is asked to, and a way to steer a Park into it.
 */
async function steeredSession(
	ctx: Record<string, unknown> = {},
	settling?: { settleMs: number; spreadMs: number },
) {
	const steer = join(fixture.root, "steer");
	fixture.paths = { ...fixture.paths, steer };
	const asked: ParkNowAsk[] = [];
	const { sent, emit } = await startSession(
		{},
		{ ...ctx, isIdle: () => true },
		[],
		settling,
		undefined,
		(_emit, on) =>
			on(PARK_NOW_ASK, (data) => {
				const ask = data as ParkNowAsk;
				asked.push({ ...ask });
				ask.parked = true;
			}),
	);
	const inbox = inboxOf(steer, sessionAddress(session));
	mkdirSync(inbox, { recursive: true });
	let steers = 0;
	/** Steer in a Park written at `at`, and wait until it is taken. */
	const steered = async (at: number) => {
		steers += 1;
		const name = join(inbox, `${Date.now()}-0a1${steers}.json`);
		writeFileSync(
			`${name}.tmp`,
			JSON.stringify({ act: "park", from: "joel", at: written(at) }),
		);
		renameSync(`${name}.tmp`, name);
		await until(
			"the Park to be taken from its inbox",
			() => readdirSync(inbox).every((one) => !one.endsWith(".json")),
			10_000,
		);
	};
	return { sent, emit, asked, steered };
}

describe("a whole session a Park is steered into while it hears a line", () => {
	// any time: a session first looks at its inbox three seconds after it
	// starts, and each of the three waits below may take its ten.
	it("asks its park watch only once the line is handed over", {
		timeout: 40_000,
	}, async () => {
		const judged = slow();
		const { sent, asked, steered } = await steeredSession(judged.ctx);
		// A Park from before it started is dropped: once it is taken the
		// inbox is watched, so the next is taken as it lands, inside the
		// two and a half seconds a classifier is waited for.
		await steered(0);
		expect(asked, "a stale Park asks nothing").toEqual([]);

		fromElsewhere({ text: "the build queue is short again" });
		await vi.waitFor(() => expect(judged.calls()).toBe(1));
		await steered(Date.now());
		// Nothing says a Park taken was held: twenty looks' worth of real
		// time for one that wasn't to reach its park watch.
		await quietFor(20, 20);
		expect(asked, "nothing parks it while the line is heard").toEqual([]);

		judged.answer();
		await until("its park watch to be asked", () => asked.length > 0, 10_000);
		expect(sent, "the line was handed over first").toHaveLength(1);
		expect(asked).toEqual([{ session }]);
	});

	// any time: the inbox's first look, three seconds on, and three waits
	// of up to ten.
	it("hands over at once what waited to act, and parks after", {
		timeout: 40_000,
	}, async () => {
		// Longer than the case: left alone, the question waits throughout.
		const settling = { settleMs: 60_000, spreadMs: 0 };
		const { sent, asked, steered } = await steeredSession({}, settling);
		await steered(0);
		fromElsewhere({ intent: "question", text: "7M6JKG: your bug?" });
		// No event says a line was queued to act on: ten looks' worth of
		// real time for its route to end.
		await quietFor(20, 10);
		expect(sent, "it waits to act").toEqual([]);

		await steered(Date.now());
		await until("its park watch to be asked", () => asked.length > 0, 10_000);

		expect(sent, "handed over before the park").toHaveLength(1);
	});

	// any time: the inbox's first look, three seconds on, which the
	// start's reading waits for, and a wait of up to ten.
	it("is refused a park as it starts, while it reads what it missed", {
		timeout: 20_000,
	}, async () => {
		const { emit } = await steeredSession();

		expect(refusals(emit)).toEqual([HEARING]);

		await until(
			"its start to have read what it missed",
			() => refusals(emit).length === 0,
			10_000,
		);
	});
});
