/**
 * A line of several git commands, as a lease reads it before it runs:
 * which of them it answers, and what it takes each to throw away.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { discardsWork, rewriteIn } from "../../../lib/mesh/rewrite.ts";

let root = "";
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "rewrite-line-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** A checkout under the root, holding a folder and a file. */
function checkout(name: string): string {
	const path = join(root, name);
	mkdirSync(join(path, ".git"), { recursive: true });
	mkdirSync(join(path, "sub"));
	writeFileSync(join(path, "notes.txt"), "");
	return path;
}

const step = "bash '/pkg/extensions/history-guardian/aside.sh'";

describe("a line of several git commands that rewrite a checkout", () => {
	it("answers a later one that throws work away with no step, where the first does not", () => {
		const main = checkout("main");

		expect(rewriteIn("git checkout main; git reset --hard", main)).toEqual({
			checkout: main,
			command: "git reset --hard",
			catchesUp: false,
			discards: true,
			keptFirst: false,
		});
	});

	it("answers the first, where a later one's work is kept first, so the switch is still told", () => {
		const main = checkout("main");

		expect(
			rewriteIn(
				`git checkout main && ${step} git restore a.ts && git restore a.ts`,
				main,
			),
		).toMatchObject({ command: "git checkout main", discards: false });
	});

	it("answers what follows a pull, which only catches up", () => {
		const main = checkout("main");

		expect(rewriteIn("git pull; git rebase origin/main", main)).toMatchObject({
			command: "git rebase origin/main",
			catchesUp: false,
		});
		expect(rewriteIn("git pull", main)).toMatchObject({ catchesUp: true });
	});

	it("answers one that throws work away in another checkout than the first's", () => {
		const main = checkout("main");
		const other = checkout("other");

		expect(
			rewriteIn(`git checkout main; git -C ${other} reset --hard`, main),
		).toMatchObject({ checkout: other, discards: true, keptFirst: false });
	});

	it("reads a command after one sent to the background", () => {
		const main = checkout("main");

		expect(rewriteIn("sleep 1 & git reset --hard", main)).toMatchObject({
			command: "git reset --hard",
			discards: true,
		});
		for (const sent of ["2>&1", "&> out.txt", ">&2"]) {
			expect(rewriteIn(`git restore a.ts ${sent}`, main)?.command).toBe(
				`git restore a.ts ${sent}`,
			);
		}
	});

	it.each([
		["after an and", "false && cd sub; git checkout notes.txt"],
		["after an or", "false || cd sub; git checkout notes.txt"],
		["after an or, in the run of ands", "false || cd sub && git checkout x"],
		["in a pipeline", "cd sub | cat; git checkout notes.txt"],
	])(
		"reads a checkout's word as a path past a cd that may not have run %s",
		(_what, command) => {
			const main = checkout("main");

			expect(rewriteIn(command, main)).toMatchObject({
				checkout: main,
				discards: true,
			});
		},
	);

	it.each([
		"cd sub && git checkout topic",
		"true && cd sub && git checkout topic",
		"cd sub; git checkout topic",
	])(
		"reads a checkout's word in the folder a cd that ran moved to: %s",
		(command) => {
			expect(rewriteIn(command, checkout("main"))).toMatchObject({
				discards: false,
			});
		},
	);
});

describe("a checkout's word, read as a path or a commit", () => {
	it.each([
		["braces around a comma", "{notes,other}.txt"],
		["braces that hold a commit's own", "{a,HEAD@{1}}"],
		["braces around a range", "file{1..3}.txt"],
		["a tilde it opens with", "~/notes.txt"],
		["a colon it opens with, as git's own path words do", ":/notes.txt"],
	])("is a path with %s", (_what, word) => {
		expect(discardsWork("checkout", [word], checkout("main")), word).toBe(true);
	});

	it.each(["main~1", "main@{1}", "@{-1}", "topic"])(
		"is a commit as %s",
		(word) => {
			expect(discardsWork("checkout", [word], checkout("main")), word).toBe(
				false,
			);
		},
	);
});

describe("a clean, forced or not", () => {
	it.each([[["-fd"]], [["-d"]], [[]]])(
		"is read as throwing work away, since the step tells which does: %j",
		(args) => {
			expect(
				discardsWork("clean", args, checkout("main")),
				args.join(" "),
			).toBe(true);
		},
	);
});
