/**
 * The Now line's note driven through pi's events: thirty turns of the
 * session's own work over twenty minutes, told once in the run under
 * way, and never where the line was said again meanwhile.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PASSED_TURNS } from "../../../extensions/standing-widget/passed.ts";
import { resetAway } from "../../../lib/internal/away/state.ts";
import { later, loaded, START } from "./told-session.ts";

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(START);
});

afterEach(() => {
	vi.useRealTimers();
	resetAway();
});

type Session = ReturnType<typeof loaded>;

/** `turns` turns of the run under way end. */
async function works(session: Session, turns: number): Promise<void> {
	for (let turn = 0; turn < turns; turn++) await session.turn();
}

describe("a Now line the session's work has passed", () => {
	it("is told in the run under way once thirty turns have ended twenty minutes after it was said", async () => {
		const session = loaded();
		await session.start();
		await session.call({ now: "the fence fix" });
		await session.begins();
		later(25);

		await works(session, PASSED_TURNS - 1);
		expect(session.passed(), "a turn short").toEqual([]);
		await session.turn();

		expect(session.passed()).toEqual([
			{
				how: "steer",
				content: expect.stringContaining(
					'The strip\'s Now line was said at 14:30 ("the fence fix"), and 30 turns of your work have ended since',
				),
			},
		]);
	});

	it("is told once, however much more work follows", async () => {
		const session = loaded();
		await session.start();
		await session.call({ now: "the fence fix" });
		await session.begins();
		later(25);

		await works(session, 3 * PASSED_TURNS);

		expect(session.passed()).toHaveLength(1);
	});

	it("is told beside the next run where the thirtieth turn ended this one", async () => {
		const session = loaded();
		await session.start();
		await session.call({ now: "the fence fix" });
		await session.begins();
		later(25);
		await works(session, PASSED_TURNS - 1);

		await session.lastTurn();

		expect(session.passed().map((one) => one.how)).toEqual(["nextTurn"]);
	});

	it("is told to nobody through a burst of quick turns", async () => {
		const session = loaded();
		await session.start();
		await session.call({ now: "the fence fix" });
		await session.begins();
		later(5);

		await works(session, 2 * PASSED_TURNS);

		expect(session.passed()).toEqual([]);
	});

	it("counts afresh once the line is said again, the same words or new, and is told of that line in its turn", async () => {
		const session = loaded();
		await session.start();
		await session.call({ now: "the fence fix" });
		await session.begins();
		later(25);
		await works(session, PASSED_TURNS - 1);
		await session.call({ now: "the fence fix" });

		await works(session, PASSED_TURNS - 1);
		expect(session.passed(), "the count began again").toEqual([]);
		later(25);
		await session.turn();

		expect(session.passed().map((one) => one.content)).toEqual([
			expect.stringContaining("was said at 14:55"),
		]);
	});

	it("leaves the count alone where only another line is said", async () => {
		const session = loaded();
		await session.start();
		await session.call({ now: "the fence fix" });
		await session.begins();
		later(25);
		await works(session, PASSED_TURNS - 1);
		await session.call({ waitingOn: "a review" });

		await session.turn();

		expect(session.passed()).toHaveLength(1);
	});

	it("tells a session that never said a Now line to say one, counted from its first run", async () => {
		const session = loaded();
		await session.start();
		await session.begins();
		later(25);

		await works(session, PASSED_TURNS);

		expect(session.passed().map((one) => one.content)).toEqual([
			expect.stringContaining("with no Now line on the strip"),
		]);
	});

	it("counts on from what the log holds when a session starts again, and tells nobody twice", async () => {
		const at = (minutes: number) => START.getTime() + minutes * 60_000;
		const answer = (minutes: number) => ({
			type: "message",
			timestamp: new Date(at(minutes)).toISOString(),
			message: { role: "assistant", content: [], timestamp: at(minutes) },
		});
		const standing = {
			type: "custom",
			customType: "standing",
			data: { now: { text: "the fence fix", at: at(0) } },
		};
		const worked = Array.from({ length: PASSED_TURNS - 1 }, (_, turn) =>
			answer(turn + 1),
		);
		vi.setSystemTime(new Date(at(60)));
		const session = loaded([standing, ...worked]);
		await session.start();
		await session.begins();

		await session.turn();

		expect(session.passed(), "told at the thirtieth, one turn in").toHaveLength(
			1,
		);

		const again = loaded([
			standing,
			...worked,
			answer(31),
			{
				type: "custom_message",
				customType: "standing-passed",
				timestamp: new Date(at(32)).toISOString(),
			},
		]);
		await again.start();
		await again.begins();
		await works(again, 5);

		expect(again.passed(), "told before it started again").toEqual([]);
	});
});
