/**
 * A run's end held to the strip, driven through pi's events: a run that
 * worked on past a Now line said before it began is sent back once to
 * set it, by a job whose result starts the next turn, and the run that
 * starts is not sent back itself.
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

/** A run of `turns` turns, each a minute's work, begins and ends. */
async function runs(
	session: Session,
	turns: number,
	stopReason = "stop",
): Promise<void> {
	await session.begins();
	for (let turn = 1; turn < turns; turn++) {
		later(1);
		await session.turn();
	}
	later(1);
	await session.lastTurn(stopReason);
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

describe("a run that ends behind its strip", () => {
	// One window's seven asks found its strip 16, 63, 81, 3, 62, 14 and
	// 42 minutes old: each but the fourth after runs of work like this.
	it("is sent back once to set it, by a job whose result starts the next turn", async () => {
		const { session, jobs } = await standingFor(16);

		await runs(session, 6);

		expect(jobs.map((job) => job.spec)).toEqual([
			{ kind: ENDED_JOB, label: ENDED_LABEL },
		]);
		expect(jobs[0]?.summary).toContain(
			`The run that just ended did 6 turns of work over 6 minutes, and the strip's Now line is as it was said at 14:30, before the run began ("the fence fix").`,
		);
		expect(session.ended(), "nothing beside the next run too").toEqual([]);
	});

	it("is not where its Now line was said in the run, however long it worked", async () => {
		const { session, jobs } = await standingFor(16);
		await session.begins();
		later(1);
		await session.turn();
		await session.call({ now: "the fence fix, its tests" });

		await runs(session, 20);

		expect(jobs).toEqual([]);
	});

	it("is not for a few turns, or a quick burst of many", async () => {
		const { session, jobs } = await standingFor(16);

		await runs(session, 4);
		await session.begins();
		for (let turn = 0; turn < 12; turn++) await session.turn();
		await session.lastTurn();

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

		expect(jobs).toEqual([]);
	});

	it("is not where the person stopped it or it failed", async () => {
		const { session, jobs } = await standingFor(16);

		await runs(session, 6, "aborted");
		await runs(session, 6, "error");

		expect(jobs).toEqual([]);
	});
});

describe("the run a send-back starts", () => {
	it("is not sent back itself, and the run after it is judged afresh", async () => {
		const { session, jobs } = await standingFor(16);
		await runs(session, 6);
		jobs[0]?.deliver();

		await runs(session, 6);
		const afterItsOwn = jobs.length;
		await runs(session, 6);

		expect(afterItsOwn, "the strip left alone cost one turn").toBe(1);
		expect(jobs, "the next run of work is held to it again").toHaveLength(2);
	});

	it("is not counted before its result went out: a run begun meanwhile is judged as any", async () => {
		const { session, jobs } = await standingFor(16);
		await runs(session, 6);

		await runs(session, 6);

		expect(jobs).toHaveLength(2);
	});

	it("is taken back where the strip is set before it went out", async () => {
		const { session, jobs } = await standingFor(16);
		await runs(session, 6);

		await session.call({ landed: "a fix" });
		const afterLanded = jobs[0]?.withdrawn;
		await session.call({ now: "the next fix" });

		expect(afterLanded, "the Now line is what it asks for").toBe(false);
		expect(jobs[0]?.withdrawn, "set, so nothing is left to ask").toBe(true);
	});

	it("is left beside the next run where no job host is loaded, starting none", async () => {
		const session = loaded();
		await session.start();
		await session.call({ now: "the fence fix" });
		later(16);

		await runs(session, 6);

		expect(session.ended()).toEqual([
			{
				how: "nextTurn",
				content: expect.stringContaining("The run that just ended did 6 turns"),
			},
		]);
	});
});
