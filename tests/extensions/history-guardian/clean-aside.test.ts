import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// The step the rewrite runs, so a change to it picks this file.
import "../../../extensions/history-guardian/aside.sh";
import { destructiveHistoryGuardian } from "../../../extensions/history-guardian/review.ts";
import { restoreSessionModes } from "../../../lib/guardian/policy.ts";
import { setGuardReportSink } from "../../../lib/guardian/report.ts";
import {
	declareGuards,
	GUARDS,
} from "../../../lib/internal/guardian/guards.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";
import { headless, parsed, refused, rewritten, runIn } from "./guarded.ts";

let repo = "";
beforeEach(async () => {
	setGuardReportSink(() => {});
	// Declared as the extension declares it, so it is read as shipped.
	declareGuards(GUARDS.historyDestructive);
	repo = await freshRepo("clean-aside");
});
afterEach(() => {
	disposeRepo(repo);
	restoreSessionModes({});
});

const here = (name: string) => join(repo, name);
const read = (name: string) => readFileSync(here(name), "utf8");
function write(name: string, text: string) {
	mkdirSync(dirname(here(name)), { recursive: true });
	writeFileSync(here(name), text);
}

/** Run the clean as the guard rewrites it, in the repo or a folder of it. */
async function cleaned(command: string, folder = "") {
	return runIn(here(folder), await rewritten(command));
}

/** The command a line of the step's output names to bring files back. */
function bringsBack(out: string): string {
	const lead = "To bring them back: ";
	const line = out.split("\n").find((one) => one.startsWith(lead));
	if (!line) throw new Error(`no way back named in: ${out}`);
	return line.slice(lead.length);
}

/** Where the step's output says the files went. */
function movedTo(out: string): string {
	const found = /moved to (\/\S+)\.$/m.exec(out);
	if (!found?.[1]) throw new Error(`no place named in: ${out}`);
	return found[1];
}

describe("a forced clean under the shipped policy", () => {
	it("moves untracked files and folders aside, runs, and names the command that brings them back", async () => {
		write("notes.txt", "an afternoon of notes\n");
		write("scratch/deep/run.log", "a run nobody committed\n");

		const ran = await cleaned("git clean -fd");

		expect(ran.code, ran.out).toBe(0);
		expect(existsSync(here("notes.txt")), "left in place").toBe(false);
		expect(existsSync(here("scratch")), "left in place").toBe(false);
		expect(ran.out).toMatch(/^Set aside first: 2 untracked paths, moved to /m);
		const back = await runIn(repo, bringsBack(ran.out));
		expect(back.code, back.out).toBe(0);
		expect(read("notes.txt")).toBe("an afternoon of notes\n");
		expect(read("scratch/deep/run.log")).toBe("a run nobody committed\n");
	});

	it("keeps them inside the repository's own folder, where no clean reaches", async () => {
		write("notes.txt", "notes\n");

		const ran = await cleaned("git clean -fd");
		const again = await runIn(repo, "git clean -ffdx");

		expect(again.code, again.out).toBe(0);
		expect(movedTo(ran.out).startsWith(join(repo, ".git", "kept-aside"))).toBe(
			true,
		);
		expect(
			readFileSync(join(movedTo(ran.out), "notes.txt"), "utf8"),
			"the copy",
		).toBe("notes\n");
	});

	it("leaves tracked files, and what git is told to ignore, where they are", async () => {
		write(".gitignore", "*.log\n");
		await git(repo, "add", ".gitignore");
		await git(repo, "commit", "-qm", "ignore logs");
		write("build.log", "ignored\n");
		write("notes.txt", "notes\n");

		const ran = await cleaned("git clean -fd");

		expect(ran.code, ran.out).toBe(0);
		expect(read("build.log")).toBe("ignored\n");
		expect(read("README.md")).toBe("scratch repo\n");
		expect(ran.out).toMatch(/^Set aside first: 1 untracked path, moved to /m);
	});

	it.each([
		["ignored files alone", "git clean -fdX", ["build.log"], ["notes.txt"]],
		["ignored files too", "git clean -fdx", ["build.log", "notes.txt"], []],
		[
			"all but an excluded name",
			"git clean -fd -e notes.txt",
			["other"],
			["notes.txt"],
		],
		[
			"all but a name excluded in the flags' own word",
			"git clean -fdenotes.txt",
			["other"],
			["notes.txt"],
		],
		["one named path", "git clean -fd -- other", ["other"], ["notes.txt"]],
		["files and no folders", "git clean -f", ["notes.txt"], ["other"]],
		["a clean told to say nothing", "git clean -fdq", ["notes.txt"], []],
		[
			"a clean told so in a long word",
			"git clean -fd --quiet",
			["notes.txt"],
			[],
		],
	])(
		"moves what git would remove for %s",
		async (_what, command, gone, stays) => {
			write(".gitignore", "*.log\n");
			await git(repo, "add", ".gitignore");
			await git(repo, "commit", "-qm", "ignore logs");
			write("build.log", "ignored\n");
			write("notes.txt", "notes\n");
			write("other/kept.txt", "other\n");
			const listing = command
				.replace("git clean", "git clean -n")
				.replace(/(-fd)q| --quiet/, "$1");
			const before = await runIn(repo, `LC_ALL=C ${listing}`);

			const ran = await cleaned(command);

			expect(ran.code, ran.out).toBe(0);
			for (const name of gone) {
				expect(existsSync(here(name)), `${name} left in place`).toBe(false);
				expect(before.out, name).toContain(`Would remove ${name}`);
				expect(
					existsSync(join(movedTo(ran.out), name)),
					`${name} not kept`,
				).toBe(true);
			}
			for (const name of stays) {
				expect(existsSync(here(name)), `${name} moved`).toBe(true);
			}
		},
	);

	it("leaves a repository inside this one alone unless the clean is forced twice", async () => {
		mkdirSync(here("inner"));
		await git(here("inner"), "init", "-q");
		write("inner/work.txt", "another repository's work\n");

		const once = await cleaned("git clean -fd");
		expect(once.code, once.out).toBe(0);
		expect(read("inner/work.txt")).toBe("another repository's work\n");

		const twice = await cleaned("git clean -ffd");
		expect(twice.code, twice.out).toBe(0);
		expect(existsSync(here("inner")), "left in place").toBe(false);
		expect(
			readFileSync(join(movedTo(twice.out), "inner", "work.txt"), "utf8"),
		).toBe("another repository's work\n");
	});

	it.each([
		["-n among the flags", "git clean -nfd"],
		["-n on its own", "git clean -fd -n"],
		["the long word", "git clean -fd --dry-run"],
		["the long word cut short", "git clean -fd --dry"],
	])("moves nothing for a dry run, said with %s", async (_how, command) => {
		write("notes.txt", "notes\n");

		const ran = await cleaned(command);

		expect(ran.code, ran.out).toBe(0);
		expect(read("notes.txt")).toBe("notes\n");
		expect(ran.out).not.toMatch(/Set aside first/);
		expect(ran.out).toMatch(/Would remove notes\.txt/);
		expect(existsSync(join(repo, ".git", "kept-aside")), "a copy made").toBe(
			false,
		);
	});

	it("moves what a dry run taken back would remove", async () => {
		write("notes.txt", "notes\n");

		const ran = await cleaned("git clean -fd -n --no-dry-run");

		expect(ran.code, ran.out).toBe(0);
		expect(existsSync(here("notes.txt")), "left in place").toBe(false);
		expect(
			readFileSync(join(movedTo(ran.out), "notes.txt"), "utf8"),
			"the copy",
		).toBe("notes\n");
	});

	it("moves a name with a space in it, and brings it back", async () => {
		write("field notes.txt", "notes\n");

		const ran = await cleaned("git clean -fd");
		const back = await runIn(repo, bringsBack(ran.out));

		expect(back.code, back.out).toBe(0);
		expect(read("field notes.txt")).toBe("notes\n");
	});

	it("moves a name written in another alphabet, and brings it back", async () => {
		write("café/señal.txt", "notes\n");

		const ran = await cleaned("git clean -fd");
		expect(ran.code, ran.out).toBe(0);
		expect(existsSync(here("café")), "left in place").toBe(false);
		const back = await runIn(repo, bringsBack(ran.out));

		expect(back.code, back.out).toBe(0);
		expect(read("café/señal.txt")).toBe("notes\n");
	});

	it("moves nothing and does not clean where the copy has nowhere to go", async () => {
		write("notes.txt", "notes\n");
		writeFileSync(join(repo, ".git", "kept-aside"), "a file in its place\n");

		const ran = await cleaned("git clean -fd");

		expect(ran.code, ran.out).not.toBe(0);
		expect(ran.out).toMatch(/^Not run: `git clean -fd` throws away /m);
		expect(ran.out).toMatch(/notes\.txt couldn't be moved/);
		expect(read("notes.txt")).toBe("notes\n");
	});

	it("moves nothing and does not clean where git writes a name it would remove in quotes", async () => {
		write("notes.txt", "notes\n");
		write("tab\there.txt", "odd\n");

		const ran = await cleaned("git clean -fd");

		expect(ran.code, ran.out).not.toBe(0);
		expect(ran.out).toMatch(/^Not run: `git clean -fd` throws away /m);
		expect(ran.out).toMatch(/Nothing was thrown away/);
		expect(read("notes.txt")).toBe("notes\n");
		expect(read("tab\there.txt")).toBe("odd\n");
		expect(existsSync(join(repo, ".git", "kept-aside")), "a copy made").toBe(
			false,
		);
	});

	it("moves nothing and does not clean where a path lies above the folder it runs in", async () => {
		write("notes.txt", "notes\n");
		write("sub/inner.txt", "inner\n");
		await git(repo, "add", "sub/inner.txt");
		await git(repo, "commit", "-qm", "a folder");

		const ran = await cleaned("git clean -fd -- ..", "sub");

		expect(ran.code, ran.out).not.toBe(0);
		expect(ran.out).toMatch(/Nothing was thrown away/);
		expect(read("notes.txt")).toBe("notes\n");
	});

	it("keeps a worktree's files in the repository they belong to, not in the worktree's own entry", async () => {
		const tree = `${repo}-tree`;
		await git(repo, "worktree", "add", "-q", tree);
		try {
			writeFileSync(join(tree, "notes.txt"), "notes\n");

			const ran = await runIn(tree, await rewritten("git clean -fd"));

			expect(ran.code, ran.out).toBe(0);
			expect(
				movedTo(ran.out).startsWith(join(repo, ".git", "kept-aside")),
				movedTo(ran.out),
			).toBe(true);
			const back = await runIn(tree, bringsBack(ran.out));
			expect(back.code, back.out).toBe(0);
			expect(readFileSync(join(tree, "notes.txt"), "utf8")).toBe("notes\n");
		} finally {
			disposeRepo(tree);
		}
	});

	it("says nothing where there is nothing to remove, and the clean still runs", async () => {
		const ran = await cleaned("git clean -fd");

		expect(ran.code, ran.out).toBe(0);
		expect(ran.out).toBe("");
	});

	it("keeps a copy before a reset and a clean on one line, and both run", async () => {
		write("README.md", "half a day of work\n");
		write("notes.txt", "notes\n");

		const ran = await cleaned("git reset --hard && git clean -fd");

		expect(ran.code, ran.out).toBe(0);
		expect(read("README.md")).toBe("scratch repo\n");
		expect(existsSync(here("notes.txt")), "left in place").toBe(false);
		expect(ran.out.match(/^Set aside first: /gm)).toHaveLength(2);
	});

	it("tells the person on the result that untracked files were moved, and where", async () => {
		const found = parsed("git clean -fd");

		await destructiveHistoryGuardian.review(found, headless, "redirect");

		expect(destructiveHistoryGuardian.said?.(found)).toMatch(/kept-aside/);
		expect(destructiveHistoryGuardian.said?.(found)).toMatch(
			/untracked files a forced clean removes are moved/,
		);
	});

	it.each([
		["inside a loop", "for n in 1 2; do git clean -fd; done"],
		["after an or", "make check || git clean -fd"],
		["sent after a reset by a lone &", "git reset --hard & git clean -fd"],
	])(
		"refuses one %s every time, saying what the refusal gives",
		async (_shape, command) => {
			const first = await refused(command);
			const second = await refused(command);

			expect(first).toMatch(/What this gives: /);
			expect(first).toMatch(/git clean -f/);
			expect(second).toBe(first);
		},
	);
});
