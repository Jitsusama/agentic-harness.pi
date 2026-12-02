/**
 * A command's clock read as the command speaks: a wait heard from a
 * whole line holding its phrase, and the listener told as each wait
 * starts and ends. Driven on fake timers, so no case waits on a clock.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	startClock,
	type Turn,
	WORKING_RENEWS_AT_MOST,
} from "../../../lib/core/exec/clock.ts";

/** A gate's words, made up for these cases, with a phrase and a keeper. */
const TURN: Turn = {
	waits: "gate: ",
	saying: "this one waits its turn",
	goes: ["its turn came after"],
	longestMs: 5_000,
	keeper: "the gate",
};

/** What the listener is told as git starts waiting at the gate. */
const WAITS = "git waits its turn at the gate, its clock standing still";

/** What the listener is told as git's turn comes after `after`. */
const cameAfter = (after: string): string =>
	`git's turn at the gate came after ${after}`;

/** A clock of 1 s on `turn`, with what it said and was told kept. */
function clocked(turn: Turn | undefined = TURN) {
	const ended: string[] = [];
	const told: string[] = [];
	const clock = startClock(
		1_000,
		turn,
		(why) => ended.push(why),
		"git",
		(words) => told.push(words),
	);
	return { clock, ended, told };
}

describe("a command's clock", () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it("stands still for a line that starts with the mark and holds the phrase", () => {
		const { clock, ended, told } = clocked();
		clock.heard("gate: three pushes are ahead; this one waits its turn.\n");
		vi.advanceTimersByTime(2_000);

		expect(ended, "a wait is not run time").toEqual([]);
		expect(told).toEqual([WAITS]);
		clock.stop();
	});

	it("holds nothing for a line with the mark that says no wait", () => {
		const { clock, ended, told } = clocked();
		clock.heard("gate: another push is running\n");
		vi.advanceTimersByTime(1_000);

		expect(ended).toEqual(["git timed out after 1000 ms"]);
		expect(told, "nothing waited, so nothing is told").toEqual([]);
	});

	it("reads a line not yet ended again once the rest is said", () => {
		const { clock, ended } = clocked();
		const line = "gate: another push is running; this one waits its turn.\n";
		clock.heard(line.slice(0, 30));
		clock.heard(line);
		vi.advanceTimersByTime(2_000);

		expect(ended, "the phrase came in the second piece").toEqual([]);
		clock.stop();
	});

	it("tells the listener when the turn comes, and runs again", () => {
		const { clock, ended, told } = clocked();
		const waited = "gate: this one waits its turn.\n";
		clock.heard(waited);
		vi.advanceTimersByTime(3_000);
		clock.heard(`${waited}gate: its turn came after 3 s\n`);
		vi.advanceTimersByTime(1_000);

		expect(told[1]).toBe(cameAfter("3 s"));
		expect(ended).toEqual([
			"git timed out after running 1 s, besides waiting its turn at the gate for 3 s",
		]);
	});

	it("names the command it times in everything it says", () => {
		// Every other case times git, so a clock that wrote git's name
		// rather than its command's would pass them.
		const ended: string[] = [];
		const told: string[] = [];
		const clock = startClock(
			1_000,
			TURN,
			(why) => ended.push(why),
			"npm",
			(words) => told.push(words),
		);
		const waited = "gate: this one waits its turn.\n";
		clock.heard(waited);
		vi.advanceTimersByTime(3_000);
		clock.heard(`${waited}gate: its turn came after 3 s\n`);
		vi.advanceTimersByTime(1_000);

		expect(told).toEqual([
			"npm waits its turn at the gate, its clock standing still",
			"npm's turn at the gate came after 3 s",
		]);
		expect(ended).toEqual([
			"npm timed out after running 1 s, besides waiting its turn at the gate for 3 s",
		]);

		const plain: string[] = [];
		startClock(1_000, undefined, (why) => plain.push(why), "npm");
		vi.advanceTimersByTime(1_000);
		expect(plain, "a clock with no turn").toEqual([
			"npm timed out after 1000 ms",
		]);

		const outwaited: string[] = [];
		const waiting = startClock(
			1_000,
			TURN,
			(why) => outwaited.push(why),
			"npm",
		);
		waiting.heard(waited);
		vi.advanceTimersByTime(5_000);
		expect(outwaited, "a wait that runs out").toEqual([
			"npm waited its turn at the gate for 5 s in all, the longest its waits may take, after running 0 ms",
		]);

		const working: string[] = [];
		const busy = startClock(
			1_000,
			undefined,
			(why) => working.push(why),
			"npm",
			undefined,
			() => true,
		);
		const clocks = WORKING_RENEWS_AT_MOST + 1;
		vi.advanceTimersByTime(clocks * 1_000);
		expect(working, "a command that never stops working").toEqual([
			`npm timed out still working after running ${clocks} s, the most a working command may run`,
		]);
		busy.stop();

		const idle: string[] = [];
		let doing = 1;
		startClock(
			1_000,
			undefined,
			(why) => idle.push(why),
			"npm",
			undefined,
			() => {
				doing -= 1;
				return doing >= 0;
			},
		);
		vi.advanceTimersByTime(2_000);
		expect(idle, "a command that stops working").toHaveLength(1);
		expect(idle[0]).toMatch(
			/^npm timed out after 1000 ms doing nothing, \d+ ms in$/,
		);
	});

	it("says how long it waited and ran once its waits run out", () => {
		const { clock, ended } = clocked();
		vi.advanceTimersByTime(400);
		clock.heard("gate: this one waits its turn.\n");
		vi.advanceTimersByTime(5_000);

		expect(ended).toEqual([
			"git waited its turn at the gate for 5 s in all, the longest its waits may take, after running 400 ms",
		]);
	});

	it("stands still for a line holding the phrase before its end is said", () => {
		const { clock, ended, told } = clocked();
		clock.heard("gate: three pushes are ahead; this one waits its turn");
		vi.advanceTimersByTime(2_000);

		expect(ended, "the gate may wait before ending its line").toEqual([]);
		expect(told).toEqual([WAITS]);
		clock.heard(
			"gate: three pushes are ahead; this one waits its turn.\ngate: its turn came after 2 s\n",
		);
		expect(told, "the line's end is no second wait").toEqual([
			WAITS,
			cameAfter("2 s"),
		]);
		vi.advanceTimersByTime(1_000);

		expect(ended).toEqual([
			"git timed out after running 1 s, besides waiting its turn at the gate for 2 s",
		]);
	});

	it("hears its turn come in the piece that says its wait, the line unended", () => {
		const { clock, ended, told } = clocked();
		clock.heard("gate: this one waits its turn\rgate: its turn came after 0 s");

		expect(told).toEqual([WAITS, cameAfter("0 ms")]);
		vi.advanceTimersByTime(1_000);

		expect(ended, "its run clock went on").toEqual([
			"git timed out after running 1 s, besides waiting its turn at the gate for 0 ms",
		]);
	});

	it("ends a wait at its phrase however its line is split", () => {
		const line = "gate: this one waits its turn; its turn came after 0 s";
		for (const pieces of [
			[`${line}\n`],
			[line],
			["gate: this one waits its turn", `${line}\n`],
		]) {
			const { clock, told } = clocked();
			for (const piece of pieces) clock.heard(piece);

			expect(told, pieces.join(" | ")).toEqual([WAITS, cameAfter("0 ms")]);
			clock.stop();
		}
	});

	it("hears its turn come after a carriage return, the line ended in the same piece", () => {
		const { clock, ended, told } = clocked();
		clock.heard(
			"gate: this one waits its turn\rgate: its turn came after 0 s\n",
		);

		expect(told).toEqual([WAITS, cameAfter("0 ms")]);
		vi.advanceTimersByTime(1_000);

		expect(ended, "its run clock went on").toEqual([
			"git timed out after running 1 s, besides waiting its turn at the gate for 0 ms",
		]);
	});

	it("hears a second wait that starts after a carriage return", () => {
		const { clock, ended, told } = clocked();
		clock.heard(
			"gate: this one waits its turn\rgate: its turn came after 0 s\rgate: this one waits its turn\r",
		);
		vi.advanceTimersByTime(2_000);

		expect(told).toEqual([WAITS, cameAfter("0 ms"), WAITS]);
		expect(ended, "the second wait is not run time").toEqual([]);
		clock.stop();
	});

	it("keeps its clocks whatever its listener throws", () => {
		const ended: string[] = [];
		const told: string[] = [];
		const throwing = (words: string): void => {
			told.push(words);
			throw new Error("the row is gone");
		};
		const clock = startClock(
			1_000,
			TURN,
			(why) => ended.push(why),
			"git",
			throwing,
		);
		const waited = "gate: this one waits its turn.\n";
		clock.heard(waited);
		vi.advanceTimersByTime(5_000);

		expect(told).toHaveLength(1);
		expect(ended, "the wait's clock still runs out").toEqual([
			"git waited its turn at the gate for 5 s in all, the longest its waits may take, after running 0 ms",
		]);

		const again = startClock(
			1_000,
			TURN,
			(why) => ended.push(why),
			"git",
			throwing,
		);
		again.heard(`${waited}gate: its turn came after 0 s\n`);
		vi.advanceTimersByTime(1_000);

		expect(told, "told of the wait and of the turn").toHaveLength(3);
		expect(ended[1], "the run's clock still runs out").toBe(
			"git timed out after running 1 s, besides waiting its turn at the gate for 0 ms",
		);
	});

	it("hears a mark alone as a wait when the turn names no phrase", () => {
		const { clock, ended, told } = clocked({
			waits: "gate: this one waits",
			goes: ["its turn came after"],
			longestMs: 5_000,
		});
		clock.heard("gate: this one wai");
		clock.heard("gate: this one waits");
		vi.advanceTimersByTime(2_000);

		expect(ended, "the mark needs no line's end").toEqual([]);
		expect(told).toEqual(["git waits its turn, its clock standing still"]);
		clock.stop();
	});

	it("ends a command that never stops working once its clocks run out", () => {
		const ended: string[] = [];
		const clock = startClock(
			1_000,
			undefined,
			(why) => ended.push(why),
			"git",
			undefined,
			() => true,
		);
		const clocks = WORKING_RENEWS_AT_MOST + 1;
		vi.advanceTimersByTime(clocks * 1_000 - 1);

		expect(ended, "each clock but the last is given again").toEqual([]);
		vi.advanceTimersByTime(1);
		expect(ended).toEqual([
			`git timed out still working after running ${clocks} s, the most a working command may run`,
		]);
		clock.stop();
	});

	it("ends a working command once a clock passes with nothing done", () => {
		const ended: string[] = [];
		let working = 2;
		startClock(
			1_000,
			undefined,
			(why) => ended.push(why),
			"git",
			undefined,
			() => {
				working -= 1;
				return working >= 0;
			},
		);
		vi.advanceTimersByTime(3_000);

		expect(ended).toHaveLength(1);
		expect(ended[0]).toMatch(
			/^git timed out after 1000 ms doing nothing, \d+ ms in$/,
		);
	});
});
