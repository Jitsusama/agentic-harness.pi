/**
 * What a carry's record says of its arrivals: which folder the arrival
 * made, and each carry that arrived in it, by its done file's own
 * time. A return is held to both before a tree is put aside.
 */

import {
	mkdirSync,
	readdirSync,
	readFileSync,
	renameSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { HeldTree } from "../../../../lib/core/work/broker.ts";
import { createTreeMemory } from "../../../../lib/core/work/memory.ts";
import {
	arrivedOf,
	carryOf,
	holdArrived,
} from "../../../../lib/internal/carry/arrival-holds.ts";
import { standsAs } from "../../../../lib/internal/carry/stands-as.ts";
import { SESSION } from "./support/arriving.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** A home with a folder where a tree arrived, and records of its own. */
function arrivedAt() {
	const home = folder(made, "arriving");
	const records = join(folder(made, "records"), "cut");
	const tree = join(home, "src", "app");
	mkdirSync(tree, { recursive: true });
	const holding = { records, home, session: SESSION };
	return { records, tree, holding };
}

/**
 * Makes another folder at `tree`, the first kept under another name so
 * the disk gives the new one a number of its own.
 */
function madeAgain(tree: string): void {
	renameSync(tree, `${tree}.was`);
	mkdirSync(tree);
}

/** The one record `records` holds, as it was written. */
function recordIn(records: string): Record<string, unknown> {
	const [name, ...more] = readdirSync(records).filter((one) =>
		one.endsWith(".json"),
	);
	expect(more, "one record").toEqual([]);
	return JSON.parse(readFileSync(join(records, name ?? ""), "utf8"));
}

/** A tree's record that says `arrived`, whatever that is. */
const saying = (arrived: unknown) =>
	({
		identity: { key: "k", shareable: false },
		path: "/x",
		providerId: "carried",
		arrived,
	}) as HeldTree;

describe("the record of a tree an arrival made", () => {
	it("says which folder it made and the carry that arrived in it", async () => {
		const { records, tree, holding } = arrivedAt();

		await holdArrived({ ...holding, carry: "t1" }, tree, true);

		expect(recordIn(records)).toMatchObject({
			providerId: "carried",
			sessions: [SESSION],
			arrived: { stood: standsAs(tree), carries: ["t1"] },
		});
	});

	it("says the folder and no carry where the done file said no time", async () => {
		const { records, tree, holding } = arrivedAt();

		await holdArrived(holding, tree, true);

		expect(recordIn(records).arrived).toEqual({
			stood: standsAs(tree),
			carries: [],
		});
	});

	// Whoever made it looked where it was made, which no fenced command
	// writes; what stands at its place a moment later may be another.
	it("says the folder its maker says it made, not what stands at its place by then", async () => {
		const { records, tree, holding } = arrivedAt();
		const stood = standsAs(tree);
		madeAgain(tree);

		await holdArrived({ ...holding, carry: "t1" }, tree, true, stood);

		expect(stood, "the folder that was made").toEqual(expect.any(String));
		expect(recordIn(records).arrived).toEqual({ stood, carries: ["t1"] });
	});

	it("keeps the carry of each of two arrivals that found the tree standing at once", async () => {
		const { records, tree, holding } = arrivedAt();
		await holdArrived({ ...holding, carry: "t1" }, tree, true);

		// Each reads the record before either writes it.
		await Promise.all([
			holdArrived({ ...holding, carry: "t2" }, tree, false),
			holdArrived({ ...holding, carry: "t3" }, tree, false),
		]);

		const { arrived } = recordIn(records) as {
			arrived: { carries: string[] };
		};
		expect([...arrived.carries].sort()).toEqual(["t1", "t2", "t3"]);
	});

	it("keeps the folder a second arrival made where one that only found it standing writes after", async () => {
		const { records, tree, holding } = arrivedAt();
		await holdArrived({ ...holding, carry: "t1" }, tree, true);
		madeAgain(tree);

		await Promise.all([
			holdArrived({ ...holding, carry: "t2" }, tree, true),
			holdArrived({ ...holding, carry: "t3" }, tree, false),
		]);

		const { arrived } = recordIn(records) as {
			arrived: { stood: string; carries: string[] };
		};
		expect(arrived.stood, "the folder that stands").toBe(standsAs(tree));
		expect([...arrived.carries].sort()).toEqual(["t1", "t2", "t3"]);
	});

	// A pi that read the record before an arrival changed it writes its
	// copy back as it takes the tree up: the carry must not go with it.
	it.each([
		["asks for the tree", undefined],
		["only names the tree", { asked: false }],
	] as const)(
		"keeps a carry where a session that read the record before it %s after",
		async (_what, how) => {
			const { records, tree, holding } = arrivedAt();
			await holdArrived({ ...holding, carry: "t1" }, tree, true);
			const stood = standsAs(tree);
			const memory = createTreeMemory(records, { sessions: () => [SESSION] });
			const [read] = memory.recall();
			if (read === undefined) throw new Error("no record was read");
			await holdArrived({ ...holding, carry: "t2" }, tree, false);

			await memory.rememberHeldByUs(read, undefined, how);

			expect(recordIn(records).arrived).toEqual({
				stood,
				carries: ["t1", "t2"],
			});
		},
	);

	it("gains a carry that found the tree standing, and keeps the folder it says", async () => {
		const { records, tree, holding } = arrivedAt();
		await holdArrived({ ...holding, carry: "t1" }, tree, true);
		const stood = standsAs(tree);
		madeAgain(tree);

		const unheld = await holdArrived({ ...holding, carry: "t2" }, tree, false);

		expect(unheld, "the records name the session on it").toBeUndefined();
		expect(recordIn(records).arrived).toEqual({ stood, carries: ["t1", "t2"] });
	});

	it("says the folder anew where an arrival made the tree again at its place", async () => {
		const { records, tree, holding } = arrivedAt();
		await holdArrived({ ...holding, carry: "t1" }, tree, true);
		const was = standsAs(tree);
		madeAgain(tree);

		await holdArrived({ ...holding, carry: "t2" }, tree, true);

		const { arrived } = recordIn(records) as { arrived: { stood: string } };
		expect(arrived).toEqual({ stood: standsAs(tree), carries: ["t1", "t2"] });
		expect(arrived.stood, "the folder it said before").not.toBe(was);
	});

	it("is left as it is by a carry that arrived in it before and made nothing", async () => {
		const { records, tree, holding } = arrivedAt();
		await holdArrived({ ...holding, carry: "t1" }, tree, true);
		const [name] = readdirSync(records);
		const file = join(records, name ?? "");
		const before = readFileSync(file, "utf8");
		const { ino } = statSync(file);

		await holdArrived({ ...holding, carry: "t1" }, tree, false);

		expect(readFileSync(file, "utf8")).toBe(before);
		expect(statSync(file).ino, "the file was not written again").toBe(ino);
	});

	it("keeps the last twenty carries that arrived in it", async () => {
		const { records, tree, holding } = arrivedAt();
		for (let n = 1; n <= 22; n += 1) {
			await holdArrived({ ...holding, carry: `t${n}` }, tree, n === 1);
		}

		const { arrived } = recordIn(records) as {
			arrived: { carries: string[] };
		};
		expect(arrived.carries).toHaveLength(20);
		expect(arrived.carries[0]).toBe("t3");
		expect(arrived.carries[19]).toBe("t22");
	});

	// A tree the work tool cut is its provider's, whoever arrives in it.
	it("says nothing of an arrival on a record something other than a carry made, where the tree stood already", async () => {
		const { records, tree, holding } = arrivedAt();
		const cut = {
			identity: { key: "worktree-app", shareable: false },
			path: tree,
			providerId: "git-worktree",
			sessions: [SESSION],
		};
		createTreeMemory(records).remember(cut);

		const unheld = await holdArrived({ ...holding, carry: "t1" }, tree, false);

		expect(unheld).toBeUndefined();
		expect(recordIn(records)).toEqual(cut);
	});

	// Its session came back to the machine that cut it, and the folder
	// that stands there by now is the arrival's: the record stays its
	// provider's and is told which folder that is, and by which carry.
	it("says the folder on the work tool's own record, which names the session, for a tree it made there", async () => {
		const { records, tree, holding } = arrivedAt();
		const cut = {
			identity: { key: "worktree-app", shareable: false },
			path: tree,
			providerId: "git-worktree",
			sessions: [SESSION],
		};
		createTreeMemory(records).remember(cut);

		const unheld = await holdArrived({ ...holding, carry: "t1" }, tree, true);
		await holdArrived({ ...holding, carry: "t2" }, tree, false);

		expect(unheld).toBeUndefined();
		expect(recordIn(records)).toMatchObject({
			...cut,
			arrived: { stood: standsAs(tree), carries: ["t1", "t2"] },
		});
	});

	it("says the folder on a record of another's it keeps for a tree it made, which a return isn't put aside by", async () => {
		const { records, tree, holding } = arrivedAt();
		createTreeMemory(records).remember({
			identity: { key: "worktree-app", shareable: false },
			path: tree,
			providerId: "git-worktree",
			sessions: ["s-other"],
		});

		await holdArrived({ ...holding, carry: "t1" }, tree, true);

		expect(recordIn(records)).toMatchObject({
			providerId: "git-worktree",
			sessions: ["s-other", SESSION],
			arrived: { stood: standsAs(tree), carries: ["t1"] },
		});
	});

	it("still names the session where its arrival couldn't be written on it", async () => {
		const { records, tree, holding } = arrivedAt();
		await holdArrived({ ...holding, carry: "t1" }, tree, true);
		const [name] = readdirSync(records);
		const file = join(records, name ?? "");
		// A removal's mark on it, whose remover is gone: nothing is
		// written on a tree half removed.
		const marked = {
			...JSON.parse(readFileSync(file, "utf8")),
			going: { by: { pid: 2 ** 22 + 1, startedAt: 1 }, at: 1 },
		};
		writeFileSync(file, JSON.stringify(marked));

		const unheld = await holdArrived({ ...holding, carry: "t2" }, tree, false);

		expect(unheld, "the records name the session on it").toBeUndefined();
		expect(recordIn(records)).toEqual(marked);
	});
});

describe("the name a carry is kept under", () => {
	it("is its done file's time, as it says it", () => {
		expect(carryOf("2026-01-02T03:04:05.678Z")).toBe(
			"2026-01-02T03:04:05.678Z",
		);
		expect(carryOf("x".repeat(64)), "the longest kept").toBe("x".repeat(64));
	});

	it.each([
		["no time", undefined],
		["a number", 1767225600000],
		["no text at all", ""],
		["more than a time holds", "x".repeat(65)],
		["a list", ["2026-01-02T03:04:05.678Z"]],
	])("is none where it says %s", (_what, at) => {
		expect(carryOf(at)).toBeUndefined();
	});
});

describe("what a record says of its arrivals", () => {
	it("is the folder and the carries it says", () => {
		expect(
			arrivedOf(saying({ stood: "1:2:3", carries: ["t1", "t2"] })),
		).toEqual({ stood: "1:2:3", carries: ["t1", "t2"] });
	});

	it.each([
		["nothing", undefined],
		["no object", "1:2:3"],
		["nothing at all", null],
		["neither", {}],
		["a folder that is no text", { stood: 7 }],
		["carries that are no list", { carries: "t1" }],
	])("is no folder and no carry where it says %s", (_what, arrived) => {
		expect(arrivedOf(saying(arrived))).toEqual({ carries: [] });
	});

	it("leaves out a carry that is no text, keeping the rest and the folder", () => {
		expect(
			arrivedOf(saying({ stood: "1:2:3", carries: ["t1", 7, null, "t2"] })),
		).toEqual({ stood: "1:2:3", carries: ["t1", "t2"] });
	});
});
