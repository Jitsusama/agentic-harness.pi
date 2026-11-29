import { describe, expect, it } from "vitest";
import {
	type Job,
	MOST_MEMORY_PRESSURE,
	nextTurn,
	waitingInOrder,
	waitReasons,
} from "../../../../lib/internal/priority/queue.ts";
import { CLASS_HOLDS_FOR_MS } from "../../../../lib/internal/priority/walk-order.ts";
import { job, NOW, ROOMY, startedAgo } from "./queue-line.ts";

describe("walks of World's objects by the class World's push gate ranks", () => {
	const walk = (id: string, agoMs: number, over: Partial<Job> = {}) =>
		job(id, {
			kind: "world-walk",
			what: "git fetch origin main",
			walk: "main-fetch",
			since: startedAgo(agoMs),
			...over,
		});
	const ids = (jobs: readonly Job[]) => jobs.map((one) => one.id);

	it("gives a class-0 walk asked after two class-1 walks the first turn once memory allows", () => {
		// 27 November, 17:24: a class-0 fetch waited 2052 s on memory
		// behind class-1 walks, so the gate's class never applied.
		const jobs = [
			walk("one", 9_000, { pushClass: 1 }),
			walk("two", 8_000, { pushClass: 1 }),
			walk("soonest", 1_000, { pushClass: 0 }),
		];
		const pressed = { ...ROOMY, memoryPressure: MOST_MEMORY_PRESSURE };
		expect(nextTurn(jobs, pressed, NOW)).toBeUndefined();
		expect([...waitReasons(jobs, pressed, NOW).values()]).toEqual([
			"memory",
			"memory",
			"memory",
		]);
		expect(ids(waitingInOrder(jobs, NOW))).toEqual(["soonest", "one", "two"]);
		expect(nextTurn(jobs, ROOMY, NOW)?.id).toBe("soonest");
	});

	it("keeps walks of one class in the order they asked, around a sooner class", () => {
		const jobs = [
			walk("later", 1_000, { pushClass: 1 }),
			walk("earlier", 9_000, { pushClass: 1 }),
			walk("soonest-later", 3_000, { pushClass: 0 }),
			walk("middle", 5_000, { pushClass: 1 }),
			walk("soonest", 7_000, { pushClass: 0 }),
		];
		expect(ids(waitingInOrder(jobs, NOW))).toEqual([
			"soonest",
			"soonest-later",
			"earlier",
			"middle",
			"later",
		]);
		const ones = jobs.filter((one) => one.pushClass === 1);
		expect(nextTurn(ones, ROOMY, NOW)?.id).toBe("earlier");
	});

	it("ranks a walk with no class, or one it can't read, as class 2", () => {
		// What an older harness wrote, or a job file another program wrote.
		const unread: Partial<Job> = JSON.parse('{"pushClass": 7}');
		const jobs = [
			walk("none", 9_000),
			walk("unread", 8_000, unread),
			walk("two", 7_000, { pushClass: 2 }),
			walk("one", 1_000, { pushClass: 1 }),
		];
		expect(ids(waitingInOrder(jobs, NOW))).toEqual([
			"one",
			"none",
			"unread",
			"two",
		]);
		expect(nextTurn(jobs, ROOMY, NOW)?.id).toBe("one");
	});

	it("still puts pushes and fetches of main ahead of other walks of one class", () => {
		const jobs = [
			walk("review", 9_000, { walk: "other", pushClass: 1 }),
			walk("push", 5_000, { walk: "push", pushClass: 1 }),
			walk("urgent-review", 1_000, { walk: "other", pushClass: 0 }),
		];
		expect(ids(waitingInOrder(jobs, NOW))).toEqual([
			"urgent-review",
			"push",
			"review",
		]);
	});

	it("puts a walk ahead of every fresh walk once it has waited past the bound, so no stream of sooner classes holds it", () => {
		const reviews = [1, 2, 3].map((n) =>
			walk(`review-${n}`, n * 1_000, { walk: "other", pushClass: 1 }),
		);
		const push = (agoMs: number) =>
			walk("push", agoMs, { walk: "push", what: "git push" });
		const order = (agoMs: number) =>
			ids(waitingInOrder([push(agoMs), ...reviews], NOW));
		expect(order(CLASS_HOLDS_FOR_MS)).toEqual([
			"review-3",
			"review-2",
			"review-1",
			"push",
		]);
		expect(order(CLASS_HOLDS_FOR_MS + 1)).toEqual([
			"push",
			"review-3",
			"review-2",
			"review-1",
		]);
		const aged = [
			walk("fresh-soonest", 1_000, { pushClass: 0 }),
			walk("aged-one", CLASS_HOLDS_FOR_MS + 1, { pushClass: 1 }),
		];
		expect(ids(waitingInOrder(aged, NOW))).toEqual([
			"aged-one",
			"fresh-soonest",
		]);
		expect(nextTurn(aged, ROOMY, NOW)?.id).toBe("aged-one");
	});

	it("puts an aged walk ahead of fresh pushes and fetches of main, whatever it walks", () => {
		// A fetch of another branch aged out of its class still followed
		// every fresh class-0 push and fetch of main, so a stream of them
		// could hold it with no end.
		const jobs = [
			walk("aged-review", CLASS_HOLDS_FOR_MS + 1, {
				walk: "other",
				what: "git fetch origin someone/branch",
			}),
			walk("push", 2_000, { walk: "push", what: "git push", pushClass: 0 }),
			walk("main", 1_000, { pushClass: 0 }),
		];
		expect(ids(waitingInOrder(jobs, NOW))).toEqual([
			"aged-review",
			"push",
			"main",
		]);
		expect(nextTurn(jobs, ROOMY, NOW)?.id).toBe("aged-review");
	});

	it("keeps aged walks in the order of their classes, then of the line", () => {
		const aged = (id: string, pastMs: number, pushClass: 0 | 1 | 2) =>
			walk(id, CLASS_HOLDS_FOR_MS + pastMs, { walk: "other", pushClass });
		const jobs = [
			aged("two", 9_000, 2),
			aged("one", 8_000, 1),
			aged("zero-later", 6_000, 0),
			aged("zero", 7_000, 0),
		];
		expect(ids(waitingInOrder(jobs, NOW))).toEqual([
			"zero",
			"zero-later",
			"one",
			"two",
		]);
		expect(nextTurn(jobs, ROOMY, NOW)?.id).toBe("zero");
		// Of one class and one hold, its quest put first leads, though it
		// was asked later.
		const firstQuest = jobs.map((one) =>
			one.id === "zero-later" ? { ...one, quest: "q" } : one,
		);
		expect(
			ids(waitingInOrder(firstQuest, NOW, new Set(), new Set(["q"]))),
		).toEqual(["zero-later", "zero", "one", "two"]);
	});

	it("keeps aged walks of one rank in the line's order, whether or not they lead", () => {
		// A push leads a fetch of another branch only while both are fresh:
		// aged, one class and one hold, they go as they asked, its
		// awaited session aside.
		const jobs = [
			walk("review", CLASS_HOLDS_FOR_MS + 2_000, {
				walk: "other",
				what: "git fetch origin someone/branch",
			}),
			walk("push", CLASS_HOLDS_FOR_MS + 1_000, {
				walk: "push",
				what: "git push",
				owner: { session: "pusher", pid: 2 },
			}),
		];
		expect(ids(waitingInOrder(jobs, NOW))).toEqual(["review", "push"]);
		expect(ids(waitingInOrder(jobs, NOW, new Set(["pusher"])))).toEqual([
			"push",
			"review",
		]);
	});

	it("lifts an aged walk one class for each further bound it waits, so no stream of aged sooner classes holds it", () => {
		// Ranked by class alone, a class-2 walk aged for hours stayed
		// behind each class-0 walk that had only just aged.
		const aged = (id: string, waitedMs: number, pushClass: 0 | 1 | 2) =>
			walk(id, waitedMs, { walk: "other", pushClass });
		const order = (twoWaited: number) =>
			ids(
				waitingInOrder(
					[
						aged("two", twoWaited, 2),
						aged("one", CLASS_HOLDS_FOR_MS + 2_000, 1),
						aged("zero", CLASS_HOLDS_FOR_MS + 1_000, 0),
					],
					NOW,
				),
			);
		expect(order(2 * CLASS_HOLDS_FOR_MS - 1)).toEqual(["zero", "one", "two"]);
		expect(order(2 * CLASS_HOLDS_FOR_MS)).toEqual(["zero", "two", "one"]);
		expect(order(4 * CLASS_HOLDS_FOR_MS)).toEqual(["two", "zero", "one"]);
	});

	it("never puts a walk behind other work asked after it, unless a walk placed ahead of it, asked after that work, goes first", () => {
		const jobs = [
			walk("later-class", 9_000, { pushClass: 2 }),
			job("asked-after", { since: startedAgo(8_000) }),
			walk("sooner-class", 7_000, { pushClass: 0 }),
			job("asked-last", { since: startedAgo(6_000) }),
		];
		expect(ids(waitingInOrder(jobs, NOW))).toEqual([
			"sooner-class",
			"later-class",
			"asked-after",
			"asked-last",
		]);
		// The second class-0 walk, asked after the build, waits behind it,
		// and the class-1 walk, placed after both, waits behind them all.
		const behind = [
			walk("w1", 9_000, { pushClass: 1 }),
			job("o", { since: startedAgo(8_000) }),
			walk("w2", 7_000, { pushClass: 0 }),
			walk("w3", 6_000, { pushClass: 0 }),
		];
		expect(ids(waitingInOrder(behind, NOW))).toEqual(["w2", "o", "w3", "w1"]);
	});

	it("keeps other work in its order, whatever class it carries", () => {
		const jobs = [
			job("build", { since: startedAgo(9_000) }),
			walk("bulk-walk", 8_000, { pushClass: 2 }),
			job("classed-build", { since: startedAgo(7_000), pushClass: 0 }),
			walk("soonest", 1_000, { pushClass: 0 }),
		];
		expect(ids(waitingInOrder(jobs, NOW))).toEqual([
			"build",
			"soonest",
			"bulk-walk",
			"classed-build",
		]);
		const builds = [
			job("old", { since: startedAgo(9_000), pushClass: 2 }),
			job("new", { since: startedAgo(1_000), pushClass: 0 }),
			job("timed", { kind: "benchmark", since: startedAgo(500), pushClass: 2 }),
		];
		expect(ids(waitingInOrder(builds, NOW))).toEqual(["timed", "old", "new"]);
		expect(nextTurn(builds, ROOMY, NOW)?.id).toBe("timed");
	});
});
