/**
 * The git repositories a carry names nowhere
 * (lib/internal/carry/stays-unnamed.ts): the walk of a session's
 * folders, what is read of each repository through real git with its
 * own settings put aside, and who is told. The words themselves are
 * held in stays-unnamed-said.test.ts.
 */

import {
	chmodSync,
	existsSync,
	mkdirSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { EXIT_TIMED_OUT, type Exec } from "../../../../lib/core/exec/index.ts";
import { isAutomatedText } from "../../../../lib/internal/automated.ts";
import {
	readOf,
	readsBounded,
	repositoriesUnder,
	tellOfUnnamed,
	UNNAMED_READ_MS,
	UNNAMED_READS,
	UNNAMED_READS_MS,
	type Walk,
	whatStaysUnnamed,
} from "../../../../lib/internal/carry/stays-unnamed.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	bareOrigin,
	cloneAt,
	commit,
	folder,
	removeAll,
} from "./support/machines.ts";

/** Git as a carry's read runs it: bounded, taking no lock, fetching nothing. */
const exec = readsBounded();

const made: string[] = [];
afterEach(() => removeAll(made));

/** A folder at `path` holding a `.git` folder, as a repository does. */
function repositoryAt(path: string): string {
	mkdirSync(join(path, ".git"), { recursive: true });
	return path;
}

/** A repository made by hand at `path`, on `work`, with one commit. */
async function handMade(path: string): Promise<string> {
	mkdirSync(path, { recursive: true });
	await git(path, "init", "-q", "-b", "work");
	await git(path, "config", "user.email", "test@example.com");
	await git(path, "config", "user.name", "Test");
	await git(path, "config", "commit.gpgsign", "false");
	await commit(path, "notes.md", "first\n");
	return path;
}

/**
 * A program at `at` that leaves `marker` behind when it is run, and
 * then runs `then`: `cat` for a filter, which must hand on what it is
 * given, and nothing for a monitor, which is given nothing to read.
 */
function leavesMarker(at: string, marker: string, then = ""): string {
	writeFileSync(at, `#!/bin/sh\n: > '${marker}'\n${then}\n`);
	chmodSync(at, 0o755);
	return at;
}

describe("the git repositories under a session's folders", () => {
	it("finds one a level down and one two down, and none deeper", () => {
		const seat = folder(made, "seat");
		const one = repositoryAt(join(seat, "src"));
		const two = repositoryAt(join(seat, "clones", "harness"));
		repositoryAt(join(seat, "a", "b", "too-deep"));

		expect(repositoriesUnder([seat], [], folder(made, "home"))).toEqual({
			found: [two, one],
			unfollowed: [],
			notWalked: [],
		});
	});

	it("takes a folder that is a repository, or lies in one, as that repository", () => {
		const seat = folder(made, "seat");
		const top = repositoryAt(join(seat, "app"));
		mkdirSync(join(top, "src", "deep"), { recursive: true });
		repositoryAt(join(top, "vendored"));
		const home = folder(made, "home");

		expect(repositoriesUnder([top], [], home).found).toEqual([top]);
		expect(
			repositoriesUnder([join(top, "src", "deep")], [], home).found,
		).toEqual([top]);
	});

	it("leaves out a tree the carry takes or names as left, and what lies in one", () => {
		const seat = folder(made, "seat");
		const taken = repositoryAt(join(seat, "taken"));
		repositoryAt(join(taken, "inner"));
		const left = repositoryAt(join(seat, "left"));
		const mine = repositoryAt(join(seat, "mine"));
		const home = folder(made, "home");

		expect(repositoriesUnder([seat], [taken, left], home).found).toEqual([
			mine,
		]);
		expect(
			repositoriesUnder([join(taken, "inner")], [taken], home),
			"a folder inside a taken tree",
		).toEqual({ found: [], unfollowed: [], notWalked: [] });
	});

	it("finds one once, however many of the folders hold it", () => {
		const seat = folder(made, "seat");
		const one = repositoryAt(join(seat, "src"));

		expect(
			repositoriesUnder([seat, one, seat], [], folder(made, "home")).found,
		).toEqual([one]);
	});

	it("never walks the home folder or one above it, and says so", () => {
		const home = folder(made, "home");
		repositoryAt(join(home, "src", "app"));
		const above = join(home, "..");

		const walked = repositoriesUnder([home, above], [], home);

		expect(walked.found).toEqual([]);
		expect(walked.notWalked).toEqual([
			{
				folder: home,
				why: "it is the home folder, whose repositories are the person's own",
			},
			{
				folder: above,
				why: "it holds the home folder, whose repositories are the person's own",
			},
		]);
	});

	it("says a folder it couldn't read", () => {
		// A link to itself: there, and leading nowhere that can be read.
		const loop = join(folder(made, "seat"), "loop");
		symlinkSync(loop, loop);

		const walked = repositoriesUnder([loop], [], folder(made, "home"));

		expect(walked.found).toEqual([]);
		expect(walked.notWalked).toHaveLength(1);
		expect(walked.notWalked[0]?.folder).toBe(loop);
		expect(walked.notWalked[0]?.why).toMatch(/^it couldn't be read: /);
	});

	// A quest that never made its scratch holds no repository there.
	it("says nothing of a folder that isn't there", () => {
		const seat = folder(made, "seat");
		writeFileSync(join(seat, "notes.md"), "a file, no folder\n");

		const walked = repositoriesUnder(
			[join(seat, "gone"), join(seat, "notes.md", "under")],
			[],
			folder(made, "home"),
		);

		expect(walked).toEqual({ found: [], unfollowed: [], notWalked: [] });
	});

	it("passes by a folder named with a dot, installed packages and a link", () => {
		const seat = folder(made, "seat");
		repositoryAt(join(seat, ".cache", "clone"));
		repositoryAt(join(seat, "node_modules", "package"));
		const elsewhere = repositoryAt(join(folder(made, "elsewhere"), "repo"));
		symlinkSync(elsewhere, join(seat, "linked"));

		expect(repositoriesUnder([seat], [], folder(made, "home")).found).toEqual(
			[],
		);
	});

	// A worktree's `.git` is a file naming a folder in another
	// repository: git would read that one's settings from here.
	it("names, and never follows, a .git leading outside the folder walked", () => {
		const seat = folder(made, "seat");
		const outside = folder(made, "outside");
		mkdirSync(join(seat, "worktree"));
		writeFileSync(
			join(seat, "worktree", ".git"),
			`gitdir: ${join(outside, "repo", ".git", "worktrees", "w")}\n`,
		);
		mkdirSync(join(seat, "within", "store"), { recursive: true });
		writeFileSync(join(seat, "within", ".git"), "gitdir: store\n");
		mkdirSync(join(outside, "repo", ".git"), { recursive: true });
		mkdirSync(join(seat, "linked"));
		symlinkSync(join(outside, "repo", ".git"), join(seat, "linked", ".git"));
		mkdirSync(join(seat, "inlink"));
		symlinkSync(join(seat, "within", "store"), join(seat, "inlink", ".git"));

		expect(repositoriesUnder([seat], [], folder(made, "home"))).toEqual({
			found: [join(seat, "inlink"), join(seat, "within")],
			unfollowed: [join(seat, "linked"), join(seat, "worktree")],
			notWalked: [],
		});
	});

	// Git takes the refs, the objects and the settings of wherever a
	// `commondir` in a git folder points.
	it("names, and never reads, one whose .git folder holds a commondir", () => {
		const seat = folder(made, "seat");
		const odd = repositoryAt(join(seat, "odd"));
		writeFileSync(join(odd, ".git", "commondir"), "../../elsewhere/.git\n");

		expect(repositoriesUnder([seat], [], folder(made, "home"))).toEqual({
			found: [],
			unfollowed: [odd],
			notWalked: [],
		});
	});

	it("says a folder whose folders are too many to look in each", () => {
		const seat = folder(made, "seat");
		for (let n = 0; n < 201; n += 1) {
			mkdirSync(join(seat, `d${String(n).padStart(3, "0")}`));
		}
		const last = repositoryAt(join(seat, "d200"));
		const first = repositoryAt(join(seat, "d000"));

		const walked = repositoriesUnder([seat], [], folder(made, "home"));

		expect(walked.found).toEqual([first]);
		expect(walked.found).not.toContain(last);
		expect(walked.notWalked).toEqual([
			{
				folder: seat,
				why: "it holds 201 folders, and only the first 200 by name were looked in",
			},
		]);
	});
});

describe("what is read of a repository the carry names nowhere", () => {
	it("says its branch, the commits no remote holds and the files staged or never added", async () => {
		const clone = await cloneAt(
			await bareOrigin(made),
			join(folder(made, "seat"), "src"),
		);
		await git(clone, "switch", "-q", "-c", "by-hand");
		await commit(clone, "one.md", "one\n");
		await commit(clone, "two.md", "two\n");
		// Changed since it was added: telling so would start a filter
		// the repository names, so it isn't counted.
		writeFileSync(join(clone, "two.md"), "two, changed\n");
		writeFileSync(join(clone, "never-added.md"), "new\n");
		writeFileSync(join(clone, "staged.md"), "staged\n");
		await git(clone, "add", "staged.md");

		expect(await readOf(exec, clone)).toEqual({
			path: clone,
			branch: "by-hand",
			unheld: 2,
			newOrStaged: 2,
		});
	});

	// A line that says no remote lacks a commit is read as leave to
	// let the machine go.
	it("counts the commits of every branch, not only the one it is on", async () => {
		const clone = await cloneAt(
			await bareOrigin(made),
			join(folder(made, "seat"), "src"),
		);
		await git(clone, "switch", "-q", "-c", "feature");
		await commit(clone, "one.md", "one\n");
		await commit(clone, "two.md", "two\n");
		await git(clone, "switch", "-q", "main");

		expect(await readOf(exec, clone)).toEqual({
			path: clone,
			branch: "main",
			unheld: 2,
			newOrStaged: 0,
		});
	});

	it("says a clean one equal to its remote as holding nothing more", async () => {
		const clone = await cloneAt(
			await bareOrigin(made),
			join(folder(made, "seat"), "src"),
		);

		expect(await readOf(exec, clone)).toEqual({
			path: clone,
			branch: "main",
			unheld: 0,
			newOrStaged: 0,
		});
	});

	it("says one on no branch, and counts every commit of one with no remote", async () => {
		const repo = await handMade(join(folder(made, "seat"), "notes"));
		await commit(repo, "more.md", "second\n");
		await git(repo, "switch", "-q", "--detach");

		expect(await readOf(exec, repo)).toEqual({
			path: repo,
			branch: null,
			unheld: 2,
			newOrStaged: 0,
		});
	});

	it("says one with no commit yet", async () => {
		const repo = join(folder(made, "seat"), "fresh");
		mkdirSync(repo);
		await git(repo, "init", "-q", "-b", "work");
		writeFileSync(join(repo, "draft.md"), "x\n");
		writeFileSync(join(repo, "staged.md"), "y\n");
		await git(repo, "add", "staged.md");

		expect(await readOf(exec, repo)).toEqual({
			path: repo,
			branch: "work",
			unheld: null,
			newOrStaged: 2,
		});
	});

	// The repository is one a fenced command wrote, and the carry's git
	// runs outside the fence: a program its settings name must not
	// start. Plain git starts it, which is what the read is held from.
	it("starts no program the repository names for its filesystem monitor", async () => {
		const seat = folder(made, "seat");
		const repo = await handMade(join(seat, "notes"));
		const marker = join(seat, "monitor-ran");
		await git(
			repo,
			"config",
			"core.fsmonitor",
			leavesMarker(join(seat, "monitor.sh"), marker),
		);
		await git(repo, "status", "--porcelain");
		expect(existsSync(marker), "plain git starts the program").toBe(true);
		rmSync(marker);
		writeFileSync(join(repo, "draft.md"), "x\n");

		const read = await readOf(exec, repo);

		expect(existsSync(marker), "the read started the program").toBe(false);
		expect(read).toEqual({
			path: repo,
			branch: "work",
			unheld: 1,
			newOrStaged: 1,
		});
	});

	it("starts no program brought in by a settings file the repository includes", async () => {
		const seat = folder(made, "seat");
		const repo = await handMade(join(seat, "notes"));
		const marker = join(seat, "monitor-ran");
		const included = join(seat, "more.cfg");
		writeFileSync(
			included,
			`[core]\n\tfsmonitor = ${leavesMarker(join(seat, "monitor.sh"), marker)}\n`,
		);
		await git(repo, "config", "include.path", included);
		await git(repo, "status", "--porcelain");
		expect(existsSync(marker), "plain git starts the program").toBe(true);
		rmSync(marker);

		const read = await readOf(exec, repo);

		expect(existsSync(marker), "the read started the program").toBe(false);
		expect(read).toEqual({
			path: repo,
			branch: "work",
			unheld: 1,
			newOrStaged: 0,
		});
	});

	// A filter goes by a name the repository chooses and can't be put
	// aside, so no git is run there and the repository is named alone.
	it("reads nothing of one whose settings name a filter, and names it", async () => {
		const seat = folder(made, "seat");
		const repo = await handMade(join(seat, "notes"));
		const marker = join(seat, "filter-ran");
		await commit(repo, ".gitattributes", "*.md filter=theirs\n");
		await git(
			repo,
			"config",
			"filter.theirs.clean",
			leavesMarker(join(seat, "filter.sh"), marker, "cat"),
		);
		// As long as it was, so git must read it through the filter to
		// tell whether it changed.
		writeFileSync(join(repo, "notes.md"), "FIRST\n");
		await git(repo, "status", "--porcelain");
		expect(existsSync(marker), "plain git starts the program").toBe(true);
		rmSync(marker);

		const read = await readOf(exec, repo);

		expect(existsSync(marker), "the read started the program").toBe(false);
		expect(read).toEqual({
			path: repo,
			unread:
				"its own settings couldn't be read, or name a program that can't be put aside, so git wasn't run there",
		});
	});

	// A command still running in the fence can write a filter after
	// the settings were listed, so no git of the read may be one that
	// starts a filter, whenever it is written.
	it("starts no filter written once the read is under way", async () => {
		const seat = folder(made, "seat");
		const repo = await handMade(join(seat, "notes"));
		const marker = join(seat, "filter-ran");
		const program = leavesMarker(join(seat, "filter.sh"), marker, "cat");
		// As long as it was, so git must read it through the filter to
		// tell whether it changed.
		writeFileSync(join(repo, "notes.md"), "FIRST\n");
		let asked = 0;
		const racing: Exec = async (command, args) => {
			asked += 1;
			if (asked === 2) {
				await git(repo, "config", "filter.theirs.clean", program);
				mkdirSync(join(repo, ".git", "info"), { recursive: true });
				writeFileSync(
					join(repo, ".git", "info", "attributes"),
					"*.md filter=theirs\n",
				);
			}
			return exec(command, args);
		};

		await readOf(racing, repo);

		expect(asked, "gits ran after the filter was written").toBeGreaterThan(2);
		expect(existsSync(marker), "the read started the program").toBe(false);
		await git(repo, "status", "--porcelain");
		expect(existsSync(marker), "plain git starts the program").toBe(true);
	});

	// Git quotes what it can't parse: a `packed-refs` linked to a file
	// the fence hides would have its lines said to the session.
	it("passes on none of git's own words, which can quote a file outside", async () => {
		const repo = await handMade(join(folder(made, "seat"), "notes"));
		const hidden = join(folder(made, "hidden"), "token");
		writeFileSync(hidden, "first-secret\nsecond-secret\n");
		rmSync(join(repo, ".git", "refs", "heads", "work"));
		rmSync(join(repo, ".git", "packed-refs"), { force: true });
		symlinkSync(hidden, join(repo, ".git", "packed-refs"));

		expect(await readOf(exec, repo)).toEqual({
			path: repo,
			unread: "git ended 128 there; what it said isn't passed on",
		});
	});

	it("names a folder whose .git holds no repository, after one git", async () => {
		const empty = repositoryAt(join(folder(made, "seat"), "empty"));
		const asked: string[] = [];
		const counting: Exec = (command, args) => {
			asked.push(command);
			return exec(command, args);
		};

		expect(await readOf(counting, empty)).toEqual({
			path: empty,
			unread: "git ended 128 there; what it said isn't passed on",
		});
		expect(asked).toEqual(["git"]);
	});

	it("says one whose read passed its bound", async () => {
		const repo = await handMade(join(folder(made, "seat"), "huge"));
		const slow: Exec = () =>
			Promise.resolve({ code: EXIT_TIMED_OUT, stdout: "", stderr: "" });

		expect(await readOf(slow, repo)).toEqual({
			path: repo,
			unread: `git took longer than ${UNNAMED_READ_MS / 1000} seconds there`,
		});
	});

	it("says one git couldn't read, by how git ended", async () => {
		const repo = await handMade(join(folder(made, "seat"), "broken"));
		const failing: Exec = () =>
			Promise.resolve({
				code: 128,
				stdout: "",
				stderr: "fatal: bad object HEAD\n",
			});

		expect(await readOf(failing, repo)).toEqual({
			path: repo,
			unread: "git ended 128 there; what it said isn't passed on",
		});
	});

	it("runs each git with the repository named whole and its settings put aside", async () => {
		const repo = await handMade(join(folder(made, "seat"), "notes"));
		const asked: string[][] = [];
		const listening: Exec = (command, args) => {
			asked.push([command, ...args]);
			return exec(command, args);
		};

		await readOf(listening, repo);

		expect(asked).toHaveLength(5);
		for (const words of asked) {
			expect(words, "a git that starts a filter").not.toContain("status");
			expect(words, "a git that starts a filter").not.toContain("diff-files");
			expect(words[0]).toBe("git");
			expect(words).toContain("--no-optional-locks");
			expect(words).toContain("core.fsmonitor=false");
			expect(words).toContain("core.hookspath=/dev/null");
			expect(words).toContain(`--git-dir=${join(repo, ".git")}`);
			expect(words).toContain(`--work-tree=${repo}`);
		}
	});
});

describe("a carry about to go, told of what it names nowhere", () => {
	/** A carry from a session seated in `seat`. */
	const walkOf = (seat: string, named: readonly string[] = []): Walk => ({
		exec,
		folders: [seat],
		named,
		home: folder(made, "home"),
		to: "penelope",
		here: "odysseus",
	});

	it("reads each repository found and names one whose .git leads outside", async () => {
		const seat = folder(made, "seat");
		const repo = await handMade(join(seat, "notes"));
		mkdirSync(join(seat, "worktree"));
		writeFileSync(
			join(seat, "worktree", ".git"),
			`gitdir: ${join(folder(made, "outside"), ".git", "worktrees", "w")}\n`,
		);

		const said = await whatStaysUnnamed(walkOf(seat));

		expect(said).toContain(
			`\n- ${repo}: on work, 1 commit no remote holds, no file staged or never added\n`,
		);
		expect(said).toContain(
			`\n- ${join(seat, "worktree")}: holds a git repository the carry takes none of; not read: its .git leads outside the folder looked in\n`,
		);
	});

	it("reads only so many repositories, and names the rest", async () => {
		const seat = folder(made, "seat");
		for (let n = 0; n <= UNNAMED_READS; n += 1) {
			repositoryAt(join(seat, `r${String(n).padStart(3, "0")}`));
		}

		const asked: string[] = [];
		const counting: Exec = (command, args) => {
			asked.push(command);
			return exec(command, args);
		};

		const said = await whatStaysUnnamed({ ...walkOf(seat), exec: counting });

		// A `.git` holding no repository ends its read at the first git.
		expect(asked, "one git for each read").toHaveLength(UNNAMED_READS);
		expect(said).toContain(
			`\n- and ${UNNAMED_READS + 1 - 20} more git repositories, not listed here\n`,
		);
	});

	it("stops reading once the reads have taken too long in all, and names the rest", async () => {
		const seat = folder(made, "seat");
		const first = await handMade(join(seat, "a"));
		const second = await handMade(join(seat, "b"));
		let now = 0;
		const clock = () => {
			now += UNNAMED_READS_MS;
			return now;
		};

		const said = await whatStaysUnnamed({ ...walkOf(seat), clock });

		expect(said).toContain(
			`\n- ${first}: on work, 1 commit no remote holds, no file staged or never added\n`,
		);
		expect(said).toContain(
			`\n- ${second}: holds a git repository the carry takes none of; not read: the reads before it took longer than ${UNNAMED_READS_MS / 1000} seconds in all\n`,
		);
	});

	it("says nothing of a seat holding only what the carry takes", async () => {
		const seat = folder(made, "seat");
		const taken = await handMade(join(seat, "src"));

		expect(await whatStaysUnnamed(walkOf(seat, [taken]))).toBeUndefined();
	});

	it("tells the session and whoever ordered the carry the same lines, marked as no person's words", async () => {
		const seat = folder(made, "seat");
		const repo = await handMade(join(seat, "notes"));
		const noted: string[] = [];
		const ordered: string[] = [];

		await tellOfUnnamed(
			walkOf(seat),
			(text) => void noted.push(text),
			(text) => void ordered.push(text),
		);

		expect(noted).toHaveLength(1);
		expect(noted[0]).toContain(`\n- ${repo}: on work, 1 commit no remote`);
		expect(isAutomatedText(noted[0] ?? ""), "marked as automated").toBe(true);
		expect(ordered).toEqual(noted);
	});

	it("tells whoever ordered it even where the session has no note", async () => {
		const seat = folder(made, "seat");
		await handMade(join(seat, "notes"));
		const ordered: string[] = [];

		await tellOfUnnamed(
			walkOf(seat),
			undefined,
			(text) => void ordered.push(text),
		);

		expect(ordered).toHaveLength(1);
	});

	it("walks nothing where it is given no way to say it", async () => {
		const asked: string[] = [];
		const counting: Exec = (command, args) => {
			asked.push(command);
			return exec(command, args);
		};
		const seat = folder(made, "seat");
		await handMade(join(seat, "notes"));

		await tellOfUnnamed({ ...walkOf(seat), exec: counting }, undefined);

		expect(asked).toEqual([]);
	});

	it("lets the carry go on, saying nothing, where the read throws", async () => {
		const seat = folder(made, "seat");
		await handMade(join(seat, "notes"));
		const noted: string[] = [];
		const broken: Exec = () => {
			throw new Error("no git here");
		};

		await expect(
			tellOfUnnamed(
				{ ...walkOf(seat), exec: broken },
				(text) => void noted.push(text),
			),
		).resolves.toBeUndefined();
		expect(noted).toEqual([]);
	});

	it("lets the carry go on where a note throws, and still tells the other", async () => {
		const seat = folder(made, "seat");
		await handMade(join(seat, "notes"));
		const ordered: string[] = [];

		await expect(
			tellOfUnnamed(
				walkOf(seat),
				() => {
					throw new Error("the conversation is closed");
				},
				(text) => void ordered.push(text),
			),
		).resolves.toBeUndefined();
		expect(ordered).toHaveLength(1);
	});
});
