/**
 * The one rest every sweep on a machine keeps: which sweeps leave its
 * mark, what a sweep makes of a mark left after its first look or
 * while it waited its turn, and what a walk of a repository's trees
 * does once an act is armed, or its moment passes, part-way through.
 */

import { existsSync, rmSync, statSync, writeFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { sweepEndedTrees } from "../../../../lib/core/work/sweep.ts";
import { disposeAll, exec, machine, setUp } from "../support/sweep-live.ts";

afterEach(disposeAll);

/**
 * The rest a sweep is asked to keep. On 8 December one session walked
 * 532 trees for fifteen minutes, took none, and walked them again 48
 * minutes after, past the twenty it then rested.
 */
const REST_MS = 90 * 60 * 1000;

it("leaves no mark of a sweep that stood down before it began", async () => {
	const { lockPath, sweep } = await setUp();

	const outcome = await sweep([], undefined, {
		standsDownFor: () => "an armed switch",
	});

	expect(outcome.stoodDownFor, "what it stood down for").toBe(
		"an armed switch",
	);
	expect(
		existsSync(`${lockPath}.ended`),
		"a sweep that read nothing rests nobody: the next may begin",
	).toBe(false);
});

it("rests where another sweep ended while it waited its turn", async () => {
	const { memory, lockPath, cut } = await setUp();
	const tree = await cut("done", ["-b", "done", "@", "main"]);
	const stamp = `${lockPath}.ended`;
	writeFileSync(lockPath, String(process.pid));
	// The other sweep ends a moment into this one's wait, leaving its
	// mark dated then: after this one's first look, so only a look by
	// the clock as it stands once the lock is won finds it.
	let ended = 0;
	setTimeout(() => {
		writeFileSync(stamp, "");
		ended = statSync(stamp).mtimeMs;
		rmSync(lockPath, { force: true });
	}, 150);

	const waited = await sweepEndedTrees({
		exec,
		memory,
		claims: [],
		lockPath,
		facts: machine,
		restMs: REST_MS,
		lockWaitMs: 10_000,
		lockWaitEveryMs: 20,
	});

	expect(waited.rested, "why it took nothing").toContain("a sweep ended");
	expect(existsSync(tree), `${tree} waits for a sweep past the rest`).toBe(
		true,
	);
	expect(existsSync(lockPath), "the lock it won is given back").toBe(false);
	expect(
		statSync(stamp).mtimeMs,
		"the mark is the other sweep's still, not moved by this one",
	).toBe(ended);
});

it("rests where another sweep ended between its first look and its lock", async () => {
	const { memory, lockPath, cut } = await setUp();
	const tree = await cut("done", ["-b", "done", "@", "main"]);
	const stamp = `${lockPath}.ended`;
	writeFileSync(stamp, "");
	const ended = statSync(stamp).mtimeMs;
	// Its first look is by a clock from before the other sweep's end,
	// and every look after by one a minute past it.
	let looks = 0;

	const swept = await sweepEndedTrees({
		exec,
		memory,
		claims: [],
		lockPath,
		facts: machine,
		restMs: REST_MS,
		now: () => (looks++ === 0 ? ended - 60_000 : ended + 60_000),
	});

	expect(swept.rested, "why it took nothing").toBe("a sweep ended 60 s ago");
	expect(existsSync(tree), `${tree} waits for a sweep past the rest`).toBe(
		true,
	);
	expect(existsSync(lockPath), "the lock it won is given back").toBe(false);
	expect(statSync(stamp).mtimeMs, "the mark is the other sweep's still").toBe(
		ended,
	);
});

it("asks every tree its status though its moment passes part-way through a walk", async () => {
	const { cut, sweep } = await setUp();
	const trees = [
		await cut("one", ["-b", "one", "@", "main"]),
		await cut("two", ["-b", "two", "@", "main"]),
		await cut("three", ["-b", "three", "@", "main"]),
	];
	// The trees asked, each once however often its take asks again.
	const asked = new Set<string>();
	const counting: Exec = (command, args) => {
		const tree = args[args.indexOf("-C") + 1] ?? "";
		if (args.includes("status") && trees.includes(tree)) asked.add(tree);
		return exec(command, args);
	};

	await sweep([], undefined, {
		exec: counting,
		// Its moment passes as the second tree is asked its status, the
		// first of the two asked together.
		awake: () => (asked.size > 1 ? 100 : 0),
		stopsJudgingAt: 50,
	});

	expect(
		asked.size,
		"how many were asked: a run past its moment saves what it remembers of each, so an unasked tree would be read whole again next run",
	).toBe(3);
});

it("asks no further tree its status once an act is armed past its moment", async () => {
	// A run by hand has no bound on its asking, so past its moment it
	// asks on to the end of the listing it is in, and the listings
	// double: a call begun then must end it. Seven trees are listed as
	// one, two and four.
	const { cut, sweep } = await setUp();
	const trees: string[] = [];
	for (const name of ["a", "b", "c", "d", "e", "f", "g"]) {
		trees.push(await cut(name, ["-b", name, "@", "main"]));
	}
	const asked = new Set<string>();
	const counting: Exec = (command, args) => {
		const tree = args[args.indexOf("-C") + 1] ?? "";
		if (args.includes("status") && trees.includes(tree)) asked.add(tree);
		return exec(command, args);
	};

	const outcome = await sweep([], undefined, {
		exec: counting,
		// Its moment passes as the first of the last four is asked its
		// status, and an act is armed as the second of them is.
		awake: () => (asked.size > 3 ? 100 : 0),
		stopsJudgingAt: 50,
		standsDownFor: () => (asked.size > 4 ? "an armed switch" : undefined),
	});

	expect(
		asked.size,
		"how many of the seven were asked their status",
	).toBeLessThan(7);
	expect(outcome.stoodDownFor, "what it stood down for").toBe(
		"an armed switch",
	);
});

it("asks no further tree its status once an act is armed part-way through a walk", async () => {
	const { cut, lockPath, sweep } = await setUp();
	const trees = [
		await cut("one", ["-b", "one", "@", "main"]),
		await cut("two", ["-b", "two", "@", "main"]),
		await cut("three", ["-b", "three", "@", "main"]),
	];
	let asked = 0;
	const counting: Exec = (command, args) => {
		if (args.includes("status")) asked += 1;
		return exec(command, args);
	};

	const outcome = await sweep([], undefined, {
		exec: counting,
		// Armed as the first tree is asked its status.
		standsDownFor: () => (asked > 0 ? "an armed switch" : undefined),
	});

	expect(asked, "how many trees were asked their status").toBe(1);
	expect(outcome.stoodDownFor, "what it stood down for").toBe(
		"an armed switch",
	);
	expect(outcome.taken, "what it took").toEqual([]);
	expect(
		outcome.kept.map((one) => one.why),
		"why each was left",
	).toEqual([
		"the run stood down for an armed switch, so the next run judges it",
		"the run stood down for an armed switch, so the next run judges it",
		"the run stood down for an armed switch, so the next run judges it",
	]);
	expect(
		trees.filter((tree) => existsSync(tree)),
		"the trees left for the next run",
	).toHaveLength(3);
	expect(
		existsSync(`${lockPath}.ended`),
		"the mark of a sweep that began, which the next rests after",
	).toBe(true);
});
