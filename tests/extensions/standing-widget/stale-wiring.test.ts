/**
 * The Landed line's note driven through pi's events and its bus: a
 * change the session merged, with the line still behind it once the
 * turn that merged it and one more have ended.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAway } from "../../../lib/internal/away/state.ts";
import { sayLanded } from "../../../lib/internal/session/landings.ts";
import { later, loaded, START } from "./told-session.ts";

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(START);
});

afterEach(() => {
	vi.useRealTimers();
	resetAway();
});

describe("a change the session merged", () => {
	const merged = {
		ref: "agentic-harness.pi#2814",
		what: "Start a Review Round When It Is Asked",
		url: "https://github.com/Jitsusama/agentic-harness.pi/pull/2814",
	};

	it("is told once the turn that merged it and one more have ended, with the Landed line still behind", async () => {
		const session = loaded();
		await session.start();
		await session.call({ landed: "the fence fix" });
		later(10);
		await session.begins();
		sayLanded(session.pi.events, merged);

		await session.turn();
		expect(
			session.stale(),
			"the session has had no turn of its own to set the line yet",
		).toEqual([]);
		await session.turn();

		expect(session.stale()).toEqual([
			{
				how: "steer",
				content:
					'agentic-harness.pi#2814 was said landed at 14:40, titled "Start a Review Round When It Is Asked", and the strip\'s Landed line was last said at 14:30 ("the fence fix"). If the line doesn\'t already say it, set it with standing, in a few plain words the person reads at a glance.',
			},
		]);
	});

	it("is told beside the next run when the second turn ended this one", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		sayLanded(session.pi.events, merged);
		await session.turn();

		await session.lastTurn();

		expect(session.stale().map((one) => one.how)).toEqual(["nextTurn"]);
	});

	it("is told once, however many turns follow", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		sayLanded(session.pi.events, merged);

		await session.turn();
		await session.turn();
		await session.turn();
		await session.turn();

		expect(session.stale()).toHaveLength(1);
	});

	it("is told to nobody once the session set the Landed line after it", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		sayLanded(session.pi.events, merged);
		await session.turn();
		later(1);
		await session.call({ landed: "no-wait review rounds" });

		await session.turn();
		await session.turn();

		expect(session.stale()).toEqual([]);
	});

	// A queued change is said landed up to five minutes after it merged,
	// by when the session may have set the line already.
	it("is told to nobody where the Landed line names it, though it was said before the landing was", async () => {
		const session = loaded();
		await session.start();
		await session.call({ landed: "#2814 merged: no-wait review rounds" });
		later(4);
		await session.begins();
		sayLanded(session.pi.events, merged);

		await session.turn();
		await session.turn();

		expect(session.stale()).toEqual([]);
	});

	it("is still told where only another line was set after it", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		sayLanded(session.pi.events, merged);
		await session.turn();
		later(1);
		await session.call({ now: "the next change" });

		await session.turn();

		expect(session.stale()[0]?.content).toContain(
			"the strip's Landed line says nothing",
		);
	});

	it("tells of the newest when two landed before the session was told", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		sayLanded(session.pi.events, merged);
		await session.turn();
		later(3);
		sayLanded(session.pi.events, {
			...merged,
			ref: "agentic-harness.pi#2811",
		});

		await session.turn();
		await session.turn();

		expect(session.stale().map((one) => one.content)).toEqual([
			expect.stringContaining(
				"agentic-harness.pi#2811 was said landed at 14:33",
			),
		]);
	});

	it("is told though its read-back failed, and so it has no page", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		sayLanded(session.pi.events, { ref: merged.ref, what: merged.what });

		await session.turn();
		await session.turn();

		expect(session.stale()).toHaveLength(1);
	});

	it("says nothing of a ticked plan item, which lands too", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		sayLanded(session.pi.events, {
			ref: "PLAN-20261203-DQS157#3",
			what: "the gate asks for a check",
		});

		await session.turn();
		await session.turn();

		expect(session.stale()).toEqual([]);
	});

	it("is heard no more once the session has shut down", async () => {
		const session = loaded();
		await session.start();
		await session.shutdown();
		await session.begins();
		sayLanded(session.pi.events, merged);

		await session.turn();
		await session.turn();

		expect(session.stale()).toEqual([]);
	});
});
