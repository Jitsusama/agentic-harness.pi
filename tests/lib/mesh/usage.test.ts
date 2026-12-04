/**
 * Usage: what a session's model calls took, counted for its presence.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	type CallMessage,
	carriedUsage,
	isUsage,
	localDay,
	noUsage,
	usageFromLog,
	withCall,
} from "../../../lib/mesh/usage.ts";

const call = (over: Partial<CallMessage> = {}): CallMessage => ({
	role: "assistant",
	provider: "anthropic",
	model: "claude-opus-5-5",
	usage: {
		input: 10,
		output: 200,
		cacheRead: 90_000,
		cacheWrite: 1_500,
		cost: { total: 0.25 },
	},
	...over,
});

describe("a session's usage", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	const evening = new Date("2026-11-06T22:00:00");
	/** When that evening's day began, on this machine's clock. */
	const midnight = new Date("2026-11-06T00:00:00");

	it("counts a call under gen_ai's names, as its last and into today", () => {
		const usage = withCall(noUsage(localDay(evening)), call(), {
			at: evening,
			startedAt: evening.getTime() - 4_000,
			firstTokenAt: evening.getTime() - 3_100,
			context: { used: 91_510, limit: 200_000 },
		});
		const again = withCall(
			usage,
			call({ responseModel: "claude-opus-5-5-20261101" }),
			{ at: evening },
		);

		expect(usage).toEqual({
			day: "2026-11-06",
			since: midnight.toISOString(),
			"gen_ai.request.model": "claude-opus-5-5",
			"gen_ai.response.model": "claude-opus-5-5",
			"gen_ai.provider.name": "anthropic",
			last: {
				"gen_ai.usage.input_tokens": 10,
				"gen_ai.usage.output_tokens": 200,
				"gen_ai.usage.cache_read.input_tokens": 90_000,
				"gen_ai.usage.cache_creation.input_tokens": 1_500,
			},
			today: {
				"gen_ai.usage.input_tokens": 10,
				"gen_ai.usage.output_tokens": 200,
				"gen_ai.usage.cache_read.input_tokens": 90_000,
				"gen_ai.usage.cache_creation.input_tokens": 1_500,
			},
			context: { used: 91_510, limit: 200_000 },
			turns: {
				today: 1,
				last: {
					at: evening.toISOString(),
					duration_ms: 4_000,
					first_token_ms: 900,
				},
			},
			"pi.cost.usd": { last: 0.25, today: 0.25 },
		});
		expect(again).toMatchObject({
			"gen_ai.response.model": "claude-opus-5-5-20261101",
			today: { "gen_ai.usage.output_tokens": 400 },
			turns: { today: 2 },
			"pi.cost.usd": { last: 0.25, today: 0.5 },
		});
	});

	it("starts today afresh once the day turns", () => {
		const late = withCall(noUsage(localDay(evening)), call(), { at: evening });

		const next = withCall(late, call(), {
			at: new Date("2026-11-07T00:00:05"),
		});

		expect(next).toMatchObject({
			day: "2026-11-07",
			turns: { today: 1 },
			"pi.cost.usd": { today: 0.25 },
			today: { "gen_ai.usage.output_tokens": 200 },
		});
	});

	it("says when the day it counts began, for as long as it counts that day", () => {
		const first = withCall(noUsage(localDay(evening)), call(), {
			at: new Date("2026-11-06T09:00:00"),
		});
		const later = withCall(first, call(), { at: evening });
		const next = withCall(later, call(), {
			at: new Date("2026-11-07T00:00:05"),
		});

		expect(first.since).toBe(midnight.toISOString());
		expect(later.since).toBe(midnight.toISOString());
		expect(next.since).toBe(new Date("2026-11-07T00:00:00").toISOString());
	});

	it("says no beginning for a count under way that said none", () => {
		// Begun by a version before `since`, or on another machine's clock:
		// this one's midnight may be hours from when its count began.
		const { since: _since, ...before } = withCall(
			noUsage(localDay(evening)),
			call(),
			{ at: new Date("2026-11-06T09:00:00") },
		);

		const later = withCall(before, call(), { at: evening });
		const next = withCall(later, call(), {
			at: new Date("2026-11-07T00:00:05"),
		});

		expect(later.turns.today).toBe(2);
		expect(later.since).toBeUndefined();
		expect(next.since).toBe(new Date("2026-11-07T00:00:00").toISOString());
	});

	// The round on #2720, C: a count begun afresh after a carry said
	// this clock's midnight, hours before the carry, so the calls the
	// session made on the machine it left came off the wrong day.
	it("says a count begun afresh after a carry began at the carry, until the day turns", () => {
		const yesterday = withCall(noUsage(localDay(evening)), call(), {
			at: evening,
		});
		const carriedAt = new Date("2026-11-07T02:36:00");
		const carried = carriedUsage(yesterday, carriedAt);
		if (carried === undefined) throw new Error("nothing was carried in");

		const first = withCall(carried, call(), {
			at: new Date("2026-11-07T03:00:00"),
		});
		const later = withCall(first, call(), {
			at: new Date("2026-11-07T09:00:00"),
		});
		const next = withCall(later, call(), {
			at: new Date("2026-11-08T00:00:05"),
		});

		expect(carried.since).toBe(carriedAt.toISOString());
		expect(first.since).toBe(carriedAt.toISOString());
		expect(later.since).toBe(carriedAt.toISOString());
		expect(later.turns.today).toBe(2);
		expect(next.since).toBe(new Date("2026-11-08T00:00:00").toISOString());
	});

	it("counts on under the day a clock ahead began, for a session carried west onto the date before", () => {
		// Its count for the 7th, begun where the 7th had come, carried to
		// a clock five hours behind UTC, where it is still the 6th, which
		// the session counted before. The clock is set: on one two hours
		// ahead of UTC or more the 7th has come by the first call, and
		// the case passed with nothing counted on (the round on #2731, D).
		vi.stubEnv("TZ", "Etc/GMT+5");
		const carriedAt = new Date("2026-11-06T22:00:00.000Z");
		const everywhereLater = new Date("2026-11-08T12:00:00.000Z");
		const ahead = {
			...withCall(noUsage("2026-11-06"), call(), { at: evening }),
			day: "2026-11-07",
			since: "2026-11-06T12:00:00.000Z",
		};

		const carried = carriedUsage(ahead, carriedAt);
		if (carried === undefined) throw new Error("nothing was carried in");
		const sameEvening = withCall(carried, call(), {
			at: new Date("2026-11-06T23:00:00.000Z"),
		});
		const nextDayHere = withCall(sameEvening, call(), {
			at: new Date("2026-11-07T09:00:00.000Z"),
		});
		const dayAfter = withCall(nextDayHere, call(), { at: everywhereLater });

		expect(carried).toEqual(ahead);
		expect(sameEvening).toMatchObject({
			day: "2026-11-07",
			since: "2026-11-06T12:00:00.000Z",
			turns: { today: 2 },
		});
		expect(nextDayHere).toMatchObject({
			day: "2026-11-07",
			since: "2026-11-06T12:00:00.000Z",
			turns: { today: 3 },
		});
		expect(dayAfter).toMatchObject({
			day: localDay(everywhereLater),
			turns: { today: 1 },
		});
	});

	// The round on #2731, B: the first call of a count carried in with
	// nothing counted said this clock's midnight as its beginning, which
	// a ledger takes as exact, so the calls the session counted under
	// this clock's own date came off the day ahead too.
	it("says a count carried in from a clock ahead with nothing counted began with its first call", () => {
		vi.stubEnv("TZ", "Etc/GMT+11");
		const ahead = { ...noUsage("2026-11-07"), day: "2026-11-07" };
		const at = new Date("2026-11-06T22:00:00.000Z");

		const timed = withCall(ahead, call(), {
			at,
			startedAt: at.getTime() - 4_000,
		});
		const untimed = withCall(ahead, call(), { at });

		expect(timed).toMatchObject({
			day: "2026-11-07",
			since: "2026-11-06T21:59:56.000Z",
			turns: { today: 1 },
		});
		expect(untimed.since).toBe(at.toISOString());
		expect(withCall(timed, call(), { at }).since).toBe(timed.since);
	});

	// The same round, A: a day counted on lasts up to fifty hours, and a
	// ledger takes one that says no beginning for a day at most before
	// its last turn, so it says the earliest it could have begun.
	it("says a count carried in from a clock ahead under way with no beginning began no earlier than its day did anywhere", () => {
		vi.stubEnv("TZ", "Etc/GMT+5");
		const { since: _unsaid, ...ahead } = {
			...withCall(noUsage("2026-11-06"), call(), { at: evening }),
			day: "2026-11-07",
		};

		const carried = carriedUsage(ahead, new Date("2026-11-06T22:00:00.000Z"));
		if (carried === undefined) throw new Error("nothing was carried in");
		const counted = withCall(carried, call(), {
			at: new Date("2026-11-06T23:00:00.000Z"),
		});

		expect(carried.since).toBeUndefined();
		expect(counted).toMatchObject({
			day: "2026-11-07",
			// The 7th begins fourteen hours ahead of UTC first.
			since: "2026-11-06T10:00:00.000Z",
			turns: { today: 2 },
		});
	});

	it("takes a day for one a clock ahead began from the moment the earliest clock reaches it", () => {
		const ahead = {
			...withCall(noUsage("2026-11-06"), call(), { at: evening }),
			day: "2026-11-07",
		};
		// The 7th begins fourteen hours ahead of UTC first, at 10:00Z.
		const reached = new Date("2026-11-06T10:00:00.000Z");
		const notYet = new Date("2026-11-06T09:59:00.000Z");

		expect(carriedUsage(ahead, reached)).toEqual(ahead);
		expect(carriedUsage(ahead, notYet)).toMatchObject({
			day: localDay(notYet),
			turns: { today: 0 },
		});
	});

	it("begins afresh from a count for a day no clock has reached, which is a slip", () => {
		const slipped = {
			...withCall(noUsage("2026-11-06"), call(), { at: evening }),
			day: "2026-11-09",
		};

		expect(carriedUsage(slipped, evening)).toMatchObject({
			day: "2026-11-06",
			turns: { today: 0 },
		});
		expect(withCall(slipped, call(), { at: evening })).toMatchObject({
			day: "2026-11-06",
			turns: { today: 1 },
		});
	});

	it("counts nothing for a message that is not a model call's", () => {
		const usage = noUsage(localDay(evening));

		expect(withCall(usage, { role: "user" }, { at: evening })).toBe(usage);
		expect(withCall(usage, call({ usage: undefined }), { at: evening })).toBe(
			usage,
		);
	});

	it("counts a session's own log from local midnight", () => {
		const logged = (timestamp: string, message: unknown) => ({
			type: "message",
			timestamp,
			message,
		});
		const entries = [
			logged(new Date("2026-11-05T23:59:00").toISOString(), call()),
			logged(new Date("2026-11-06T08:00:00").toISOString(), call()),
			{ type: "compaction", timestamp: new Date().toISOString() },
			logged(new Date("2026-11-06T09:00:00").toISOString(), {
				role: "user",
				content: "hi",
			}),
			logged(new Date("2026-11-06T21:00:00").toISOString(), call()),
		];

		expect(usageFromLog(entries, evening)).toMatchObject({
			day: "2026-11-06",
			since: midnight.toISOString(),
			turns: { today: 2 },
			"pi.cost.usd": { today: 0.5 },
			today: { "gen_ai.usage.cache_read.input_tokens": 180_000 },
		});
	});

	it("is carried in whole for today, and only when it reads", () => {
		const today = withCall(noUsage(localDay(evening)), call(), {
			at: evening,
		});

		expect(carriedUsage(today, evening)).toEqual(today);
		expect(carriedUsage({ day: "2026-11-06" }, evening)).toBeUndefined();
		expect(
			isUsage(JSON.parse(JSON.stringify(today))),
			"the carried usage reads back from JSON",
		).toBe(true);
	});

	it("keeps its last call past midnight, with today's counts started afresh", () => {
		// 02:36 on 9 November: a session reloaded after midnight said no last
		// turn, and was read as idle since it began (80ECO2 [800fe3db]).
		const yesterday = withCall(noUsage(localDay(evening)), call(), {
			at: evening,
			startedAt: evening.getTime() - 4000,
		});

		const carried = carriedUsage(yesterday, new Date("2026-11-07T02:36:00"));

		expect(carried).toEqual({
			...noUsage("2026-11-07"),
			since: new Date("2026-11-07T02:36:00").toISOString(),
			"gen_ai.request.model": "claude-opus-5-5",
			"gen_ai.response.model": "claude-opus-5-5",
			"gen_ai.provider.name": "anthropic",
			turns: {
				today: 0,
				last: { at: evening.toISOString(), duration_ms: 4000 },
			},
		});
	});
});
