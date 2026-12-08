/**
 * The one rest every sweep on a machine keeps: how long it is, which
 * sweeps leave its mark, what a sweep that waited its turn makes of a
 * mark left while it waited, and what a walk of a repository's trees
 * does once an act is armed part-way through it.
 */

import {
	existsSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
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
	// The other sweep ends a moment into this one's wait, leaving its mark.
	const ended = Math.floor(Date.now() / 1000) * 1000 - 60_000;
	setTimeout(() => {
		writeFileSync(stamp, "");
		utimesSync(stamp, ended / 1000, ended / 1000);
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

it("asks no further tree its status once an act is armed part-way through a walk", async () => {
	const { cut, sweep } = await setUp();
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
});
