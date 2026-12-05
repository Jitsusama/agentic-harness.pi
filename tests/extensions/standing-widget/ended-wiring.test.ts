/**
 * A run's end held to the strip, driven through pi's events: a run that
 * worked on and never said its Now line is sent back once it settles,
 * by a job whose result starts the next turn, and the run that reads
 * that result is not sent back itself.
 *
 * The shapes are those of three windows on 5 December, read from their
 * logs: at each "where are we at?" the strip was 3 to 81 minutes old,
 * and one window had written none all day.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ENDED_JOB,
	ENDED_LABEL,
} from "../../../extensions/standing-widget/ended.ts";
import { resetAway } from "../../../lib/internal/away/state.ts";
import { sayLanded } from "../../../lib/internal/session/landings.ts";
import { type HeldJob, later, loaded, START } from "./told-session.ts";

beforeEach(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(START);
});

afterEach(() => {
	vi.useRealTimers();
	resetAway();
});

type Session = ReturnType<typeof loaded>;

/** A run under way works `turns` turns, each a minute, and ends. */
async function works(
	session: Session,
	turns: number,
	stopReason = "stop",
): Promise<void> {
	for (let turn = 1; turn < turns; turn++) {
		later(1);
		await session.turn();
	}
	later(1);
	await session.lastTurn(stopReason);
}

/** A run of `turns` turns, each a minute's work, begins, ends and settles. */
async function runs(
	session: Session,
	turns: number,
	stopReason = "stop",
): Promise<void> {
	await session.begins();
	await works(session, turns, stopReason);
	await session.settles(stopReason === "aborted");
}

/**
 * The run `job`'s result starts: begun, the result read, as a host
 * tells it once the run it started is under way, then `turns` turns.
 */
async function runsFrom(
	session: Session,
	job: HeldJob | undefined,
	turns: number,
): Promise<void> {
	await session.begins();
	job?.deliver();
	await works(session, turns);
	await session.settles();
}

/** A session with a job host, its Now line said `minutes` ago. */
async function standingFor(minutes: number) {
	const session = loaded();
	const jobs = session.hosts();
	await session.start();
	await session.call({ now: "the fence fix" });
	later(minutes);
	return { session, jobs };
}

describe("a run that settles behind its strip", () => {
	// One window's seven asks found its strip 16, 63, 81, 3, 62, 14 and
	// 42 minutes old: each but the fourth after runs of work like this.
	it("is sent back once, by a job whose result starts the next turn", async () => {
		const { session, jobs } = await standingFor(16);

		await runs(session, 6);

		expect(jobs.map((job) => job.spec)).toEqual([
			{ kind: ENDED_JOB, label: ENDED_LABEL },
		]);
		expect(jobs[0]?.summary).toContain(
			`The run before this did 6 turns of work over 6 minutes, and the strip's Now line is as it was said at 14:30, before that run ("the fence fix").`,
		);
		expect(session.ended(), "nothing beside the next run too").toEqual([]);
	});

	it("is judged only once it settles, a run that ended and went on being one run", async () => {
		const { session, jobs } = await standingFor(16);
		await session.begins();
		await works(session, 3);
		const atItsFirstEnd = jobs.length;
		later(30);
		await session.begins();
		await works(session, 3);
		const beforeItSettled = jobs.length;

		await session.settles();

		expect([atItsFirstEnd, beforeItSettled]).toEqual([0, 0]);
		// Six turns of a minute each: the half hour between is no work.
		expect(jobs[0]?.summary).toContain("did 6 turns of work over 6 minutes");
	});

	it("is not where its Now line was said in the run, or cleared, however long it worked", async () => {
		const { session, jobs } = await standingFor(16);
		await session.begins();
		later(1);
		await session.turn();
		await session.call({ now: "the fence fix, its tests" });
		await works(session, 20);
		await session.settles();

		await session.begins();
		await session.call({ now: "" });
		await works(session, 20);
		await session.settles();

		expect(jobs).toEqual([]);
	});

	it("is not for a few turns, or a quick burst of many", async () => {
		const { session, jobs } = await standingFor(16);

		await runs(session, 4);
		await session.begins();
		for (let turn = 0; turn < 12; turn++) await session.turn();
		await session.lastTurn();
		await session.settles();

		expect(jobs).toEqual([]);
	});

	// One window wrote no strip at all that day.
	it("is sent back with no Now line at all", async () => {
		const session = loaded();
		const jobs = session.hosts();
		await session.start();

		await runs(session, 5);

		expect(jobs[0]?.summary).toContain("and the strip has no Now line.");
	});

	it("is sent back after a merge, though the run was short", async () => {
		const { session, jobs } = await standingFor(40);
		await session.begins();
		sayLanded(session.pi.events, {
			ref: "agentic-harness.pi#2814",
			what: "No-wait review rounds",
		});
		later(1);
		await session.lastTurn();

		await session.settles();

		expect(jobs[0]?.summary).toContain(
			"did 1 turn of work over 1 minute, and merged a change,",
		);
	});

	it("is not for a plan item ticked, which is no merge", async () => {
		const { session, jobs } = await standingFor(40);
		await session.begins();
		sayLanded(session.pi.events, { ref: "PLAN-20261204-HB87SW#3", what: "x" });
		later(1);
		await session.lastTurn();

		await session.settles();

		expect(jobs).toEqual([]);
	});

	it("is not where the person stopped it or it failed", async () => {
		const { session, jobs } = await standingFor(16);

		await runs(session, 6, "aborted");
		await runs(session, 6, "error");
		// Ended by itself, and stopped before it settled.
		await session.begins();
		await works(session, 6);
		await session.settles(true);

		expect(jobs).toEqual([]);
	});

	it("is not where nobody reads the session, since a send-back starts a run", async () => {
		const { session, jobs } = await standingFor(16);
		session.unread();

		await runs(session, 6);

		expect(jobs).toEqual([]);
		expect(session.ended()).toEqual([]);
	});
});

describe("the run that reads a send-back", () => {
	// A host tells a result read once the run it started is under way.
	it("is not sent back itself, and the run after it is judged afresh", async () => {
		const { session, jobs } = await standingFor(16);
		await runs(session, 6);

		await runsFrom(session, jobs[0], 6);
		const afterItsOwn = jobs.length;
		await runs(session, 6);

		expect(afterItsOwn, "the strip left alone cost one turn").toBe(1);
		expect(jobs, "the next run of work is held to it again").toHaveLength(2);
	});

	it("is the next to begin, where the result was read before any run", async () => {
		const { session, jobs } = await standingFor(16);
		await runs(session, 6);
		jobs[0]?.deliver();

		await runs(session, 6);
		const afterItsOwn = jobs.length;
		await runs(session, 6);

		expect([afterItsOwn, jobs.length]).toEqual([1, 2]);
	});

	it("waits for no second send-back while the first has not been read", async () => {
		const { session, jobs } = await standingFor(16);
		await runs(session, 6);

		await runs(session, 6);

		expect(jobs).toHaveLength(1);
	});

	it("is taken back where the Now line is set before it went out, and exempts no run", async () => {
		const { session, jobs } = await standingFor(16);
		await runs(session, 6);

		await session.call({ landed: "a fix" });
		const afterLanded = jobs[0]?.withdrawn;
		await session.call({ now: "the next fix" });
		later(16);
		await runs(session, 6);

		expect(afterLanded, "the Now line is what it asks for").toBe(false);
		expect(jobs[0]?.withdrawn, "set, so nothing is left to ask").toBe(true);
		expect(jobs, "the run after is held to the strip as any").toHaveLength(2);
	});

	it("is taken back as the session shuts down, so it starts no turn at the next open", async () => {
		const { session, jobs } = await standingFor(16);
		await runs(session, 6);

		await session.shutdown();

		expect(jobs[0]?.withdrawn, "left waiting past the shutdown").toBe(true);
	});

	// Said again as it was after a send-back: long on one task, so the
	// next takes twice the work.
	it("makes the next take twice the work where it says the Now line again as it was", async () => {
		const { session, jobs } = await standingFor(16);
		await runs(session, 6);
		await session.begins();
		jobs[0]?.deliver();
		await session.call({ now: "the fence fix" });
		await session.lastTurn();
		await session.settles();

		await runs(session, 9);
		const afterNine = jobs.length;
		await runs(session, 10);

		expect([afterNine, jobs.length]).toEqual([1, 2]);
	});

	it("is left beside the next run where no job host is loaded, starting none, and that run is not sent back", async () => {
		const session = loaded();
		await session.start();
		await session.call({ now: "the fence fix" });
		later(16);

		await runs(session, 6);
		await runs(session, 6);

		expect(session.ended()).toEqual([
			{
				how: "nextTurn",
				content: expect.stringContaining("The run before this did 6 turns"),
			},
		]);
	});
});
