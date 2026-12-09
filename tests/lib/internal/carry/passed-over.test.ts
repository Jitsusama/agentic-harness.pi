/**
 * Which trees a settle lists for a path git is told to pass over, and
 * what it makes of the listing (lib/internal/carry/changes.ts). The
 * git here answers what each case says of it, since no test can change
 * the version of the real one or the bytes it names a path with; the
 * folders it names are real. Through real git: settle.test.ts.
 */

import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { passedOver } from "../../../../lib/internal/carry/changes.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/**
 * What a git says of one setting: what it is set to, nothing where
 * nothing sets it, `"unread"` for a git that failed as it was asked,
 * or `"unstarted"` for one that couldn't be started, which the exec a
 * settle runs under answers as ended 1 with why (lib/core/exec/spawn.ts).
 */
type Setting = boolean | "unread" | "unstarted" | undefined;

/** What a git says of one tree. */
interface Said {
	/** Whether the tree stands in a sparse checkout. */
	readonly sparse?: Setting;
	/** Whether git is told to expect files outside the patterns. */
	readonly expects?: Setting;
	/** Its version; a current one where none is given. */
	readonly version?: string;
	/** Its index's entries, each a tag, a space and a path. */
	readonly entries?: readonly string[];
}

/** A git answering `said` of any tree; `asked` keeps each command put to it. */
function gitSaying(said: Said): { exec: Exec; asked: string[] } {
	const asked: string[] = [];
	const setting = (on: Setting, words: readonly string[]) => {
		if (on === "unread") return { code: 128, stdout: "", stderr: "" };
		if (on === "unstarted") {
			return { code: 1, stdout: "", stderr: "spawn git EAGAIN" };
		}
		// As git does: one nothing sets ends 1 saying nothing, unless it
		// is asked with what to say then.
		const given = words.indexOf("--default");
		if (on === undefined && given < 0) {
			return { code: 1, stdout: "", stderr: "" };
		}
		const says = on === undefined ? words[given + 1] : String(on);
		return { code: 0, stdout: `${says}\n`, stderr: "" };
	};
	const exec: Exec = async (_, args) => {
		// Past `-C` and the tree.
		const [command = "", ...rest] = args.slice(2);
		asked.push(command);
		if (command === "version") {
			return {
				code: 0,
				stdout: `git version ${said.version ?? "2.56.1"}\n`,
				stderr: "",
			};
		}
		if (command === "config") {
			return setting(
				rest.includes("core.sparseCheckout") ? said.sparse : said.expects,
				rest,
			);
		}
		return {
			code: 0,
			stdout: (said.entries ?? []).map((entry) => `${entry}\0`).join(""),
			stderr: "",
		};
	};
	return { exec, asked };
}

/** A tree's folder holding `out/held.txt`. */
function treeHolding(): string {
	const tree = folder(made, "tree");
	mkdirSync(join(tree, "out"));
	writeFileSync(join(tree, "out", "held.txt"), "written by hand\n");
	return tree;
}

describe("what a tree holds that git is told to pass over", () => {
	// A sparse checkout's git looks at each file it is told to skip and
	// takes one that stands, so there is nothing to list: and a listing
	// of a large repository's index is longer than a command may say.
	it.each(["2.56.1", "2.36.0", "3.0.0", "2.39.5 (Apple Git-154)"])(
		"is not listed where git %s itself looks at what it is told to skip",
		async (version) => {
			const { exec, asked } = gitSaying({
				sparse: true,
				version,
				entries: ["S out/held.txt"],
			});

			expect(await passedOver(exec, treeHolding())).toBeUndefined();
			expect(asked, "no listing was asked for").not.toContain("ls-files");
		},
	);

	it("is not listed where git is told outright to expect no file outside the patterns", async () => {
		const { exec, asked } = gitSaying({
			sparse: true,
			expects: false,
			entries: ["S out/held.txt"],
		});

		expect(await passedOver(exec, treeHolding())).toBeUndefined();
		expect(asked, "no listing was asked for").not.toContain("ls-files");
	});

	it.each([
		["a git too old to look itself", { sparse: true, version: "2.35.9" }],
		["a git older by its second number", { sparse: true, version: "2.4.0" }],
		["a git older by its first number", { sparse: true, version: "1.99.0" }],
		["a git that doesn't say which it is", { sparse: true, version: "" }],
		[
			"a git told to expect files outside the patterns",
			{ sparse: true, expects: true },
		],
		// One that failed says nothing, as one whose setting nothing sets.
		[
			"a git that couldn't say whether it is told to expect them",
			{ sparse: true, expects: "unread" },
		],
		[
			"a git that couldn't say whether the checkout is sparse",
			{ sparse: "unread" },
		],
		// A git that never started ends 1 too, as one whose setting nothing
		// sets does: it has said nothing of what the tree's git is told.
		[
			"a git that couldn't be started to say whether it is told to expect them",
			{ sparse: true, expects: "unstarted" },
		],
		[
			"a git that couldn't be started to say whether the checkout is sparse",
			{ sparse: "unstarted" },
		],
		// As `git sparse-checkout disable` leaves it: set, and to false.
		["a tree whose sparse checkout was turned off", { sparse: false }],
		["a tree in no sparse checkout", {}],
	] as const)("is listed and looked for under %s", async (_, said) => {
		const { exec } = gitSaying({
			...said,
			entries: ["H in.txt", "S out/gone.txt", "S out/held.txt"],
		});

		expect(await passedOver(exec, treeHolding())).toMatch(
			/^It holds out\/held\.txt, which git is told to pass over/u,
		);
	});

	it("is nothing where no path marked to be skipped stands", async () => {
		const { exec } = gitSaying({
			entries: ["H out/held.txt", "S out/gone.txt"],
		});

		expect(await passedOver(exec, treeHolding())).toBeUndefined();
	});

	// The carry has git look once more at each file it assumes
	// unchanged, so an edit to one goes: only a skipped one is passed over.
	it("is not a file git is only told to assume unchanged", async () => {
		const { exec } = gitSaying({ entries: ["h out/held.txt"] });

		expect(await passedOver(exec, treeHolding())).toBeUndefined();
	});

	it("is a file marked both ways, which the look at assumed files skips", async () => {
		const { exec } = gitSaying({ entries: ["s out/held.txt"] });

		expect(await passedOver(exec, treeHolding())).toMatch(
			/^It holds out\/held\.txt/u,
		);
	});

	it.skipIf(process.getuid?.() === 0)(
		"is a marked path it couldn't look at, which may stand",
		async () => {
			const tree = treeHolding();
			chmodSync(join(tree, "out"), 0o000);
			const { exec } = gitSaying({ entries: ["S out/held.txt"] });
			try {
				expect(await passedOver(exec, tree)).toMatch(
					/^It holds out\/held\.txt/u,
				);
			} finally {
				chmodSync(join(tree, "out"), 0o755);
			}
		},
	);

	// A name git wrote in bytes that are no text reaches here with the
	// mark of that in their place, and names no file to look for.
	it("is a marked path whose name isn't text, which can't be looked for", async () => {
		const { exec } = gitSaying({ entries: ["S out/caf\uFFFD.txt"] });

		expect(await passedOver(exec, treeHolding())).toMatch(
			/^It holds a path whose name isn't text, which git is told to pass over/u,
		);
	});
});
