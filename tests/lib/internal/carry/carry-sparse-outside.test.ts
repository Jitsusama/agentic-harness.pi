/**
 * What a carried tree holds outside its sparse checkout's patterns
 * goes with it (lib/internal/carry/changes.ts) and stands where it
 * arrives (settle-tree.ts): an edit to a tracked file there, which
 * git's `add` passes over unless told `--sparse`, and a file never
 * added, which it refuses. Through real git on both machines.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { git } from "../../../support/git-fixture.ts";
import { arrivals } from "./support/arriving.ts";
import { commit, folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const { carried, arriveAt } = arrivals(made);

/**
 * Stands the leaving tree in a sparse checkout of `zone` alone, as
 * `stood` has git do it, and then writes each of `written` in
 * `elsewhere`, which that checkout leaves out.
 */
function sparseHolding(
	written: Readonly<Record<string, string>>,
	stood: readonly string[] = ["set", "--cone", "zone"],
) {
	return async (tree: string) => {
		mkdirSync(join(tree, "zone"));
		mkdirSync(join(tree, "elsewhere"));
		await commit(tree, "zone/kept.txt", "kept\n");
		await commit(tree, "elsewhere/left.txt", "left\n");
		await git(tree, "sparse-checkout", ...stood);
		for (const [name, text] of Object.entries(written)) {
			mkdirSync(join(tree, "elsewhere"), { recursive: true });
			writeFileSync(join(tree, "elsewhere", name), text);
		}
	};
}

/** Arrives from `from` on a machine of its own; answers how, and the tree. */
async function arrived(from: string) {
	const home = folder(made, "arriving");
	const { whole } = await arriveAt(home, from);
	return { whole, tree: join(home, "src", "app") };
}

/** Each way git keeps a sparse checkout, by the words that stand a tree in one. */
const KEPT_AS = [
	["cones", ["set", "--cone", "zone"]],
	["cones in a sparse index", ["set", "--cone", "--sparse-index", "zone"]],
	[
		"patterns that are no cones",
		["set", "--no-cone", "/zone/", "/*.txt", "/*.md"],
	],
] as const;

describe("a tree carried from a sparse checkout", () => {
	it.each(KEPT_AS)(
		"takes an edit to a tracked file its checkout leaves out, kept as %s",
		async (_, stood) => {
			const { from } = await carried(
				undefined,
				{},
				sparseHolding({ "left.txt": "edited by hand\n" }, stood),
			);

			const { whole, tree } = await arrived(from);

			expect(whole, "it arrived whole").toBe(true);
			expect(
				readFileSync(join(tree, "elsewhere", "left.txt"), "utf8"),
				"the edit stands where it arrived",
			).toBe("edited by hand\n");
			expect(
				await git(tree, "status", "--porcelain"),
				"its changes came as they were left, none staged",
			).toBe("M README.md\n M elsewhere/left.txt\n?? draft.txt");
		},
	);

	it("takes a file never added that its checkout leaves out", async () => {
		const { from } = await carried(
			undefined,
			{},
			sparseHolding({ "new.txt": "never added\n" }),
		);

		const { whole, tree } = await arrived(from);

		expect(whole, "it arrived whole").toBe(true);
		expect(
			readFileSync(join(tree, "elsewhere", "new.txt"), "utf8"),
			"the file stands where it arrived",
		).toBe("never added\n");
	});

	it("leaves out of the tree it arrives as what its checkout leaves out and nothing changed", async () => {
		const { from } = await carried(undefined, {}, sparseHolding({}));

		const { whole, tree } = await arrived(from);

		expect(whole, "it arrived whole").toBe(true);
		expect(await git(tree, "sparse-checkout", "list")).toBe("zone");
		expect(
			await git(tree, "status", "--porcelain"),
			"its changes came as they were left",
		).toBe("M README.md\n?? draft.txt");
	});
});
