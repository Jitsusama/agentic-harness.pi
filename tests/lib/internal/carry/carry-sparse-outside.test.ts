/**
 * What a carried tree holds outside its sparse checkout's patterns
 * goes with it (lib/internal/carry/changes.ts) and stands where it
 * arrives (settle-tree.ts): an edit to a tracked file there, which
 * git's `add` passes over unless told `--sparse`, a file never added,
 * which it refuses, and a tracked file removed there. Through real git
 * on both machines.
 *
 * The tree that leaves has a commit made after its outside file was
 * written, so by the carry a git has opened what a sparse index kept
 * closed; the tree that arrives keeps its folder closed. A carry
 * reading an index still closed is settle.test.ts's.
 */

import {
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { git } from "../../../support/git-fixture.ts";
import { arrivals } from "./support/arriving.ts";
import { commit, exec, folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const { carried, arriveAt } = arrivals(made);

/**
 * Stands the leaving tree in a sparse checkout of `zone` alone, as
 * `stood` has git do it, and then writes each of `written` in
 * `elsewhere`, which that checkout leaves out; a name given no text
 * is a tracked file written out there and then removed by hand.
 * `elsewhere` holds a second tracked file, `other.txt`, that nothing
 * here touches, and each of `more` beside it.
 */
function sparseHolding(
	written: Readonly<Record<string, string | undefined>>,
	stood: readonly string[] = ["set", "--cone", "zone"],
	more: readonly string[] = [],
) {
	return async (tree: string) => {
		mkdirSync(join(tree, "zone"));
		mkdirSync(join(tree, "elsewhere"));
		for (const name of more) {
			writeFileSync(join(tree, "elsewhere", name), `${name}\n`);
		}
		await git(tree, "add", "elsewhere");
		await commit(tree, "zone/kept.txt", "kept\n");
		await commit(tree, "elsewhere/left.txt", "left\n");
		await commit(tree, "elsewhere/other.txt", "other\n");
		await git(tree, "sparse-checkout", ...stood);
		for (const [name, text] of Object.entries(written)) {
			const path = join("elsewhere", name);
			mkdirSync(join(tree, "elsewhere"), { recursive: true });
			if (text !== undefined) {
				writeFileSync(join(tree, path), text);
				continue;
			}
			// Git marks a file its checkout leaves out to be skipped, and
			// shows no removal of one so marked: the mark goes as it does
			// when git finds the file written out.
			await git(tree, "update-index", "--no-skip-worktree", path);
			rmSync(join(tree, path), { force: true });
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
			expect(
				existsSync(join(tree, "elsewhere", "other.txt")),
				"the file beside it, which nobody wrote, is still left out",
			).toBe(false);
		},
	);

	// Applied through the index, the removal is staged; putting the
	// index back as the head has it marks the entry to be skipped once
	// more, and git then shows no removal at all (run on git 2.56.1).
	it.each(KEPT_AS)(
		"takes the removal of a tracked file its checkout leaves out, kept as %s",
		async (_, stood) => {
			const { from } = await carried(
				undefined,
				{},
				sparseHolding({ "left.txt": undefined }, stood),
			);

			const { whole, tree } = await arrived(from);

			expect(whole, "it arrived whole").toBe(true);
			expect(
				await git(tree, "status", "--porcelain"),
				"the removal came as it was left, not staged",
			).toBe("M README.md\n D elsewhere/left.txt\n?? draft.txt");
			expect(
				existsSync(join(tree, "elsewhere")),
				"nothing its checkout leaves out was written",
			).toBe(false);
		},
	);

	// A removal that doesn't show is one a later commit leaves out, and
	// changes left staged aren't as they left, so a git that failed at
	// either step is said, not taken as done.
	it.each([
		[
			"a removal doesn't show where git couldn't unmark its file",
			"--no-skip-worktree",
			/^Its changes remove a file git is told to skip.*doesn't show: fatal: no$/su,
		],
		[
			"its changes stand staged where git couldn't put its index back",
			"reset",
			/^Its changes stand staged.*out of its index: fatal: no$/su,
		],
		// Put back unread, the index would say nothing of what to unmark.
		[
			"its changes stand staged where git couldn't say which files they remove",
			"--diff-filter=D",
			/^Its changes stand staged.*out of its index: fatal: no$/su,
		],
	])("says %s", async (_, failing, why) => {
		const { from } = await carried(
			undefined,
			{},
			sparseHolding({ "left.txt": undefined }),
		);
		const through: Exec = (command, args) =>
			args.includes(failing)
				? Promise.resolve({ code: 128, stdout: "", stderr: "fatal: no\n" })
				: exec(command, args);

		const { whole, said } = await arriveAt(
			folder(made, "arriving"),
			from,
			undefined,
			undefined,
			undefined,
			through,
		);

		expect(whole, "the arrival is not whole").toBe(false);
		const line = said.find((each) => each.kind === "tree");
		expect(String(line?.kind === "tree" && line.why)).toMatch(why);
	});

	// Git reads a file removed and one like it never added as a move,
	// where it is asked for the files removed in other words.
	it("takes a tracked file its checkout leaves out moved to another name", async () => {
		const { from } = await carried(
			undefined,
			{},
			sparseHolding({ "left.txt": undefined, "moved.txt": "left\n" }),
		);

		const { whole, tree } = await arrived(from);

		expect(whole, "it arrived whole").toBe(true);
		expect(
			await git(tree, "status", "--porcelain", "--untracked-files=all"),
			"the removal and the new file came as they were left",
		).toBe(
			"M README.md\n D elsewhere/left.txt\n?? draft.txt\n?? elsewhere/moved.txt",
		);
	});

	// More than one git is told of, so each lot of them is.
	it("takes the removal of every file of many its checkout leaves out", async () => {
		const many = Array.from({ length: 120 }, (_, i) => `many-${i}.txt`);
		const { from } = await carried(
			undefined,
			{},
			sparseHolding(
				Object.fromEntries(many.map((name) => [name, undefined])),
				undefined,
				many,
			),
		);

		const { whole, tree } = await arrived(from);

		expect(whole, "it arrived whole").toBe(true);
		expect(
			(await git(tree, "status", "--porcelain"))
				.split("\n")
				.filter((line) => /^ D elsewhere\/many-\d+\.txt$/u.test(line)),
			"each removal came as it was left",
		).toHaveLength(120);
	});

	it.each(KEPT_AS)(
		"takes a file never added beside an edit its checkout leaves out, kept as %s",
		async (_, stood) => {
			const { from } = await carried(
				undefined,
				{},
				sparseHolding(
					{ "left.txt": "edited by hand\n", "new.txt": "never added\n" },
					stood,
				),
			);

			const { whole, tree } = await arrived(from);

			expect(whole, "it arrived whole").toBe(true);
			expect(
				readFileSync(join(tree, "elsewhere", "new.txt"), "utf8"),
				"the file stands where it arrived",
			).toBe("never added\n");
			expect(
				await git(tree, "status", "--porcelain", "--untracked-files=all"),
				"it came never added, as it was left",
			).toBe(
				"M README.md\n M elsewhere/left.txt\n?? draft.txt\n?? elsewhere/new.txt",
			);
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

	it("records nothing for the files its checkout leaves out and nobody wrote", async () => {
		const { from } = await carried(undefined, {}, sparseHolding({}));

		const { whole, tree } = await arrived(from);

		expect(whole, "it arrived whole").toBe(true);
		expect(await git(tree, "sparse-checkout", "list")).toBe("zone");
		expect(
			await git(tree, "status", "--porcelain"),
			"its changes came as they were left, no file recorded removed",
		).toBe("M README.md\n?? draft.txt");
		expect(
			existsSync(join(tree, "elsewhere")),
			"what its checkout leaves out is left out where it arrived",
		).toBe(false);
	});
});
