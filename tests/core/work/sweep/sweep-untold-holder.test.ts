/**
 * A tree whose holder's record names no pid namespace, as a harness
 * from before they were kept wrote it: a sweep outside the machine's
 * first namespace can't tell that holder ended from one counted in
 * another seat and still running, so it keeps the tree and counts it,
 * apart from a tree kept because a holder couldn't be told ended for
 * another reason.
 * Against a real repository, as the other ended cases are.
 */

import { existsSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import type { ProcessFacts } from "../../../../lib/core/process/index.ts";
import { sweepEndedTrees } from "../../../../lib/core/work/sweep.ts";
import { MACHINES_OWN } from "../../../../lib/internal/process/pid-namespace.ts";
import type { TickFacts } from "../../../../lib/internal/process-ticks.ts";
import { disposeAll, exec, machine, setUp } from "../support/sweep-live.ts";

afterEach(disposeAll);

/** A sweep of the one ended, merged tree, run where `facts` says. */
async function swept(facts: ProcessFacts) {
	const { cut, memory, lockPath } = await setUp();
	const tree = await cut("done", ["-b", "done", "@", "main"]);
	const outcome = await sweepEndedTrees({
		exec,
		memory,
		claims: [],
		lockPath,
		facts,
	});
	return { tree, outcome };
}

it("keeps it from inside a seat, and says how many it kept so", async () => {
	const { tree, outcome } = await swept({
		...machine,
		pidSpace: () => "pid:[4026533008]",
	});

	expect(existsSync(tree), "the tree stands").toBe(true);
	expect(outcome.taken).toEqual([]);
	expect(outcome.heldUntold, "the trees kept on no word").toBe(1);
});

it("takes it from the machine's first namespace, which saw every process", async () => {
	const above: TickFacts = {
		...machine,
		pidSpace: () => MACHINES_OWN,
		nested: async () => ({ began: Date.now(), whole: true, processes: [] }),
	};

	const { tree, outcome } = await swept(above);

	expect(existsSync(tree), "the tree is taken").toBe(false);
	expect(outcome.heldUntold).toBeUndefined();
});

it("counts apart one whose holder it couldn't tell ended for another reason", async () => {
	const hidden: TickFacts = {
		...machine,
		pidSpace: () => MACHINES_OWN,
		// A /proc that hides other accounts' processes.
		nested: async () => ({ began: Date.now(), whole: false, processes: [] }),
	};

	const { tree, outcome } = await swept(hidden);

	expect(existsSync(tree), "the tree stands").toBe(true);
	expect(outcome.heldUnseen, "the trees kept with nobody seen").toBe(1);
	expect(outcome.heldUntold).toBeUndefined();
});

it("takes it where no namespace is read, as before", async () => {
	const { tree, outcome } = await swept(machine);

	expect(existsSync(tree), "the tree is taken").toBe(false);
	expect(outcome.heldUntold).toBeUndefined();
});
