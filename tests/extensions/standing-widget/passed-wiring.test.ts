/**
 * The Now line's note and the strip's mark driven through pi's events:
 * thirty turns of the session's own work that took twenty minutes, told
 * once in the run under way and said on the strip, never for a burst,
 * a wait or a session with no Now line, and afresh once the line is
 * said again.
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

/** `turns` turns of the run under way end, each a minute's work. */
async function works(session: Session, turns: number): Promise<void> {
	for (let turn = 0; turn < turns; turn++) {
		later(1);
		await session.turn();
	}
}

/** `turns` turns end with no time between them. */
async function bursts(session: Session, turns: number): Promise<void> {
	for (let turn = 0; turn < turns; turn++) await session.turn();
}

/** A session that said its Now line at START and began a run. */
async function working(mode: "rpc" | "tui" = "rpc"): Promise<Session> {
	const session = loaded([], {}, mode);
	await session.start();
	await session.call({ now: "the fence fix" });
	await session.begins();
	return session;
}

describe("a Now line the session's work has passed", () => {
	it("is told in the run under way at the thirtieth turn of twenty minutes' work", async () => {
		const session = await working();

		await works(session, PASSED_TURNS - 1);
		expect(session.passed(), "a turn short").toEqual([]);
		await works(session, 1);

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
		const session = await working();

		await works(session, 3 * PASSED_TURNS);

		expect(session.passed()).toHaveLength(1);
	});

	it("is told beside the next run where the thirtieth turn ended this one", async () => {
		const session = await working();
		await works(session, PASSED_TURNS - 1);
		later(1);

		await session.lastTurn();

		expect(session.passed().map((one) => one.how)).toEqual(["nextTurn"]);
	});

	it("is told to nobody through a burst of quick turns, nor at the turn after a long wait", async () => {
		const session = await working();
		later(5);
		await bursts(session, 2 * PASSED_TURNS);
		await session.ends();

		later(180);
		await session.begins();
		later(1);
		await session.turn();

		expect(
			session.passed(),
			"three hours with no run are no work of the session's",
		).toEqual([]);
	});

	it("counts afresh once the line is said in new words, and is told of that line in its turn", async () => {
		const session = await working();
		await works(session, PASSED_TURNS);
		await session.call({ now: "the strip" });

		await works(session, PASSED_TURNS - 1);
		expect(session.passed(), "the count began again").toHaveLength(1);
		await works(session, 1);

		expect(session.passed().map((one) => one.content)).toEqual([
			expect.stringContaining('("the fence fix")'),
			expect.stringContaining('was said at 15:00 ("the strip")'),
		]);
	});

	it("takes twice the work once a session told of the line says it again as it was", async () => {
		const session = await working();
		await works(session, PASSED_TURNS);
		await session.call({ now: "the fence fix" });

		await works(session, 2 * PASSED_TURNS - 1);
		expect(session.passed(), "a turn short of sixty").toHaveLength(1);
		await works(session, 1);

		expect(session.passed(), "told again at sixty").toHaveLength(2);
	});

	it("takes no more for a line said again before anyone was told", async () => {
		const session = await working();
		await works(session, PASSED_TURNS - 1);
		await session.call({ now: "the fence fix" });

		await works(session, PASSED_TURNS);

		expect(session.passed()).toHaveLength(1);
	});

	it("leaves the count alone where only another line is said", async () => {
		const session = await working();
		await works(session, PASSED_TURNS - 1);
		await session.call({ waitingOn: "a review" });

		await works(session, 1);

		expect(session.passed()).toHaveLength(1);
	});

	it("counts nothing for a session with no Now line, or one that cleared it", async () => {
		const never = loaded();
		await never.start();
		await never.call({ landed: "the fence fix" });
		await never.begins();
		await works(never, 2 * PASSED_TURNS);

		const cleared = await working();
		await cleared.call({ now: "" });
		await works(cleared, 2 * PASSED_TURNS);

		expect(never.passed(), "none was ever said").toEqual([]);
		expect(cleared.passed(), "the line was cleared").toEqual([]);
	});

	it("counts from the start when a session starts again or moves in its tree, whatever its log holds", async () => {
		const at = (minutes: number) => START.getTime() + minutes * 60_000;
		const standing = {
			type: "custom",
			customType: "standing",
			data: { now: { text: "the fence fix", at: at(-600) } },
		};
		const answers = Array.from({ length: 4 * PASSED_TURNS }, (_, turn) => ({
			type: "message",
			timestamp: new Date(at(turn - 500)).toISOString(),
			message: { role: "assistant", content: [], timestamp: at(turn - 500) },
		}));
		const session = loaded([standing, ...answers]);
		await session.start();
		await session.begins();

		await works(session, PASSED_TURNS - 1);
		expect(session.passed(), "the log's turns are not counted").toEqual([]);
		await session.movesTo([standing]);
		await works(session, PASSED_TURNS - 1);
		expect(session.passed(), "a move starts the count again").toEqual([]);
		await works(session, 1);

		expect(session.passed().map((one) => one.content)).toEqual([
			expect.stringContaining("was said at 04:30"),
		]);
	});
});

describe("the strip of a session whose work has passed its Now line", () => {
	it("says how many turns ago the line was said, and counts on with each turn", async () => {
		const session = await working("tui");
		await session.call({ landed: "the door" });

		await works(session, PASSED_TURNS - 1);
		expect(session.strip(), "a turn short").toEqual([
			"✓ Landed      14:30  the door",
			"▸ Now         14:30  the fence fix",
		]);
		await works(session, 2);

		expect(session.strip()).toEqual([
			"✓ Landed      14:30  the door",
			"▸ Now         14:30  31 turns ago: the fence fix",
		]);
		expect(session.strip(40)?.[1], "the mark outlasts a narrow strip").toMatch(
			/^▸ Now {9}14:30 {2}31 turns ago: th/,
		);
	});

	it("stays unmarked while the session sits, and loses the mark once the line is said again", async () => {
		const session = await working("tui");
		later(5);
		await bursts(session, 2 * PASSED_TURNS);
		await session.ends();
		later(600);

		expect(session.strip(), "a burst and ten hours' wait").toEqual([
			"▸ Now         Fri 14:30  the fence fix",
		]);

		await session.begins();
		await works(session, PASSED_TURNS);
		expect(session.strip()?.[0]).toContain("turns ago: the fence fix");
		await session.call({ now: "the strip" });

		expect(session.strip()).toEqual(["▸ Now         01:05  the strip"]);
	});
});
