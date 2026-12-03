/**
 * pi's git outside the sandbox runs where no link stands in the parts
 * of the git folders sandboxed commands write, and reads no index that
 * names a path outside the tree. Real git throughout: what is judged
 * is whether a file outside the tree is written or read.
 */
import { execFileSync, spawnSync } from "node:child_process";
import {
	chmodSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../../../lib/internal/priority/linkless-git.sh";
import { errnoOf } from "../../../../lib/internal/files/errno.ts";
import {
	type Gitlinks,
	listed,
} from "../../../../lib/internal/sandbox/index-gitlinks.ts";
import { plantedLink } from "../../../../lib/internal/sandbox/planted-links.ts";
import {
	type GitRules,
	type GitRun,
	gitRun,
	heldGit,
} from "../../../../lib/internal/sandbox/tree-git.ts";
import {
	disposeRepo,
	freshRepo,
	git,
	withoutGitSettings,
} from "../../../support/git-fixture.ts";

let home: string;
let trees: string;
let template: string;
/** A repository under ~/src, which the fence keeps read-only. */
let repo: string;
/** A worktree of it where the work tool cuts them. */
let cut: string;
/** That worktree's own git folder, which its session writes. */
let own: string;
/** A file outside the tree and the sandbox, which the person keeps. */
let outside: string;

beforeEach(async () => {
	home = realpathSync(mkdtempSync(join(tmpdir(), "planted-links-home-")));
	trees = join(home, ".local/state/work/trees");
	mkdirSync(trees, { recursive: true });
	template = await freshRepo("planted-links");
	repo = join(home, "src", "r");
	mkdirSync(repo, { recursive: true });
	cpSync(template, repo, { recursive: true });
	cut = join(trees, "t");
	await git(repo, "worktree", "add", "-q", "-b", "side", cut);
	own = join(repo, ".git", "worktrees", "t");
	outside = join(home, "startup");
	writeFileSync(outside, "the person's own\n");
	writeFileSync(join(cut, "f"), "changed\n");
	await git(cut, "add", "f");
});

afterEach(() => {
	rmSync(home, { recursive: true, force: true });
	disposeRepo(template);
});

const fenced = (): GitRules => ({
	home,
	fenced: true,
	trees,
	room: join(home, "no-room"),
});

/** The environment a git of these cases runs in: no settings but the repository's. */
const bare = () => ({
	...withoutGitSettings(process.env),
	GIT_CONFIG_GLOBAL: "/dev/null",
	GIT_CONFIG_NOSYSTEM: "1",
	GIT_AUTHOR_NAME: "a",
	GIT_AUTHOR_EMAIL: "a@example.test",
	GIT_COMMITTER_NAME: "a",
	GIT_COMMITTER_EMAIL: "a@example.test",
});

/** Runs git in `folder` with `args`, and says how it ended. */
const runs = (folder: string, args: readonly string[]) =>
	spawnSync("git", args, { cwd: folder, env: bare() }).status;

/** What the guard says of a git it won't run over a link at `path`. */
const refusedOver = (top: string, path: string) => ({
	top,
	curable: true,
	refused: expect.stringContaining(`${path} is a link`),
});

// Lab 28 on git 2.56.1; council 000017 on #2690 (F3, F15).
describe("a link in the parts of a git folder a sandboxed command writes", () => {
	it("has git write the commit's message over the file it leads to, and pi's git not run", () => {
		symlinkSync(outside, join(own, "COMMIT_EDITMSG"));
		const run = gitRun(cut, ["commit", "-m", "words"], fenced());
		const plain = runs(cut, ["commit", "-q", "-m", "a line; a program"]);

		expect(plain, "git's own commit").toBe(0);
		expect(readFileSync(outside, "utf8"), "what git itself does").toBe(
			"a line; a program\n",
		);
		expect(run).toEqual(refusedOver(cut, join(own, "COMMIT_EDITMSG")));
	});

	it.each([
		["the tree's own record of its head", () => join(own, "logs", "HEAD")],
		["a folder deep in the tree's own", () => join(own, "a", "b", "c")],
		[
			"the repository's record of a branch",
			() => join(repo, ".git", "logs", "refs", "heads", "planted"),
		],
		[
			"the repository's commit graph",
			() => join(repo, ".git", "objects", "info", "commit-graph"),
		],
		[
			"the repository's branches",
			() => join(repo, ".git", "refs", "heads", "planted"),
		],
	])("stops every git of pi's there: %s", (_, at) => {
		const path = at();
		rmSync(path, { force: true });
		mkdirSync(join(path, ".."), { recursive: true });
		symlinkSync(outside, path);

		for (const words of [["status"], ["commit", "-m", "m"], ["add", "--all"]]) {
			expect(gitRun(cut, words, fenced()), words.join(" ")).toEqual(
				refusedOver(cut, path),
			);
		}
	});

	it("stops a git in the repository's own checkout, whose records a sandboxed command writes", () => {
		const path = join(repo, ".git", "logs", "HEAD");
		rmSync(path, { force: true });
		symlinkSync(outside, path);

		expect(gitRun(repo, ["status"], fenced())).toEqual(refusedOver(repo, path));
	});

	it.each([
		["the tree's own", () => join(own, "logs")],
		["the repository's", () => join(repo, ".git", "logs")],
	])("stops a git where a part is a link itself: %s", (_, at) => {
		const logs = at();
		rmSync(logs, { recursive: true, force: true });
		symlinkSync(home, logs);

		expect(gitRun(cut, ["status"], fenced())).toEqual(refusedOver(cut, logs));
	});

	// 85PKB2's lab on #2693: git opens a file by its name in a folder
	// nobody can list. Root lists any folder.
	it.skipIf(process.getuid?.() === 0)(
		"stops a git where a folder there can't be listed",
		() => {
			const heads = join(repo, ".git", "logs", "refs", "heads");
			chmodSync(heads, 0o300);
			const run = gitRun(cut, ["status"], fenced());
			chmodSync(heads, 0o700);

			expect(run).toEqual({
				top: cut,
				curable: true,
				refused: expect.stringMatching(
					/\/heads couldn't be looked through for a link.* Let each folder there be listed/,
				),
			});
		},
	);

	it("leaves a git to run where none stands, held to the parts it looked through", () => {
		const shared = [
			"objects/info",
			"objects/pack",
			"lfs",
			"reftable",
			"refs",
			"logs",
		].map((name) => join(repo, ".git", name));

		expect(gitRun(cut, ["status"], fenced())).toMatchObject({
			args: expect.arrayContaining(["status"]),
			// The tree's own last, looked through nearest git's start.
			linkless: [...shared, own],
		});
		expect(gitRun(repo, ["status"], fenced())).toMatchObject({
			linkless: shared,
		});
		expect(
			heldGit(fenced)("git", ["-C", cut, "status"]),
			"through the look every git of pi's passes",
		).toMatchObject({ linkless: [...shared, own] });
	});

	// Council 000021 on #2695 (F21, F24): the listing takes a large
	// index seconds, which the look before it would leave a command.
	it("stops a git where a link was made while its index was listed", () => {
		const path = join(own, "COMMIT_EDITMSG");
		const run = gitRun(
			cut,
			["commit", "-m", "words"],
			fenced(),
			(naming, gitDir) => {
				symlinkSync(outside, path);
				return listed(naming, gitDir);
			},
		);

		expect(run).toEqual(refusedOver(cut, path));
	});

	// Round 000002 on #2701 (F4): a listing kept from an earlier git is
	// asked of nobody, and the look still comes before git starts.
	it("stops a git where a link was made since the listing it keeps", async () => {
		let listings = 0;
		const counting: Gitlinks = (naming, gitDir) => {
			listings++;
			return listed(naming, gitDir);
		};
		// A listing is kept only for an index its clock has ticked a tenth
		// of a second past, and the fixture wrote this one just now.
		await wait(150);
		const first = gitRun(cut, ["status"], fenced(), counting);
		const path = join(own, "COMMIT_EDITMSG");
		symlinkSync(outside, path);

		const run = gitRun(cut, ["status"], fenced(), counting);

		expect(first, "the git that listed").toHaveProperty("args");
		expect(listings, "listings made, the second git's being kept").toBe(1);
		expect(run).toEqual(refusedOver(cut, path));
	});

	// Round 000001 on #2697 (F6, F11): read before #2697 as an index
	// nobody could read, which release takes as a tree to set aside.
	it("stops a git where the tree's own index is a link, by its name", () => {
		const index = join(own, "index");
		renameSync(index, join(home, "moved-index"));
		symlinkSync(join(home, "moved-index"), index);

		expect(gitRun(cut, ["status"], fenced())).toEqual(refusedOver(cut, index));
	});

	// Round 000001 on #2697 (F18): the name is a sandboxed command's to
	// choose, and a model reads the refusal.
	it("doesn't say back a name that is more than a plain path, asked for or waited for", () => {
		const run = gitRun(cut, ["status"], fenced());

		symlinkSync(outside, join(own, "run `this`; now"));
		const asked = gitRun(cut, ["status"], fenced());
		const ended = later(run);

		expect(asked).toEqual({
			top: cut,
			curable: true,
			refused: expect.stringMatching(
				/^Something in \S+ whose name isn't plain enough to say is a link, .* Remove it and ask again\.$/,
			),
		});
		// Where it stands is pi's to say (round 000002 on #2701, F7).
		expect("refused" in asked && asked.refused).toContain(
			`Something in ${own} whose name`,
		);
		expect(ended.status, ended.said).toBe(126);
		expect(ended.said).toContain(
			`Something in ${own} whose name isn't plain enough to say is a link`,
		);
		expect(ended.said).not.toContain("`this`");
	});

	// Round 000002 on #2701 (F7): only the part a sandboxed command
	// chose is held to being plain, so a home that isn't is said still.
	it("says where a link stands under a folder of the person's whose name isn't plain", () => {
		const spaced = join(home, "src", "with space");
		cpSync(template, spaced, { recursive: true });
		const path = join(spaced, ".git", "refs", "planted");
		symlinkSync(outside, path);

		expect(gitRun(spaced, ["status"], fenced())).toEqual(
			refusedOver(spaced, path),
		);
	});

	// Round 000004 on #2705 (F16, F22): read as text, such a name
	// named a folder that isn't there, and what it held went unlooked.
	it("is found under a folder whose name isn't text", ({ skip }) => {
		const folder = Buffer.concat([
			Buffer.from(`${join(own, "logs")}/`),
			Buffer.from([0xff]),
		]);
		// The last part is made alone: made with its parents, APFS
		// answers that nothing stands there (67FEB45D's run on the Mac).
		mkdirSync(join(own, "logs"), { recursive: true });
		try {
			mkdirSync(folder);
		} catch (error) {
			if (errnoOf(error) !== "EILSEQ") throw error;
			skip("this file system takes no name that isn't text");
		}
		symlinkSync(outside, Buffer.concat([folder, Buffer.from("/planted")]));

		const run = gitRun(cut, ["status"], fenced());

		expect(plantedLink([own])).toHaveProperty("link");
		// Its name isn't said back, as text it isn't (round 000005 on
		// #2706, F7, F15, F21).
		expect(run).toMatchObject({
			refused: expect.stringContaining("whose name isn't plain enough to say"),
		});
		expect("refused" in run && run.refused).not.toContain("\ufffd");
	});

	it("reads a folder that isn't there as holding none", () => {
		expect(plantedLink([join(home, "nowhere"), own])).toBeUndefined();
	});
});

/** The script a queued git held to git folders with no link runs behind. */
const LINKLESS = readFileSync(
	join(
		import.meta.dirname,
		"../../../../lib/internal/priority/linkless-git.sh",
	),
	"utf8",
);

/**
 * How `LINKLESS` ends when given `words`: a count, its folders and a
 * command. `path` is where it finds its programs, where not the
 * machine's own.
 */
function looked(
	words: readonly string[],
	path?: string,
): {
	status: number | null;
	said: string;
} {
	const ended = spawnSync(
		"bash",
		["-c", LINKLESS, "pi-linkless-git", ...words],
		{
			cwd: cut,
			encoding: "utf8",
			timeout: 20_000,
			env: path === undefined ? bare() : { ...bare(), PATH: path },
		},
	);
	return { status: ended.status, said: ended.stderr };
}

/** How `LINKLESS` ends for a git held as `run` was, once its turn comes. */
function later(
	run: GitRun,
	path?: string,
): { status: number | null; said: string } {
	if (!("args" in run) || run.linkless === undefined) {
		return { status: null, said: "held to nothing" };
	}
	return looked(
		[`${run.linkless.length}`, ...run.linkless, "git", ...run.args],
		path,
	);
}

// Council 000019 on #2693 (F20): git waits at a pipe it reads until a
// command writes to it, which can be long after the look.
describe("a named pipe in the parts of a git folder a sandboxed command writes", () => {
	it("stops a git of pi's when it is asked for, and one that waited its turn", () => {
		const run = gitRun(cut, ["status"], fenced());

		const pipe = join(own, "ORIG_HEAD");
		rmSync(pipe, { force: true });
		const made = spawnSync("mkfifo", [pipe]).status;
		const ended = later(run);

		expect(made, "mkfifo").toBe(0);
		expect(gitRun(cut, ["status"], fenced())).toEqual({
			top: cut,
			curable: true,
			refused: expect.stringContaining(`${pipe} is a named pipe`),
		});
		expect(ended.status, ended.said).toBe(126);
		expect(ended.said).toContain(`${pipe} is a named pipe`);
		expect(ended.said).toContain("Remove it and ask again");
	});

	// Council 000021 on #2695 (F21, F24, F10): the git that lists the
	// index reads the tree's `HEAD`, and waited at a pipe there for a
	// minute on pi's loop, to be read as an index nobody could read.
	it("stops a git before its index is listed, at the name the listing would wait on", () => {
		const pipe = join(own, "HEAD");
		rmSync(pipe);
		const made = spawnSync("mkfifo", [pipe]).status;
		let listings = 0;
		const run = gitRun(cut, ["status"], fenced(), () => {
			listings++;
			return [];
		});

		expect(made, "mkfifo").toBe(0);
		expect(run).toEqual({
			top: cut,
			curable: true,
			refused: expect.stringContaining(`${pipe} is a named pipe`),
		});
		expect(listings, "listings of the index").toBe(0);
	});

	// Round 000001 on #2697 (F1, F8, F15, F21): made after the look, it
	// holds the listing, which then fails as an index nobody could read.
	it("is what a failed listing is said to have met, which the tree's session can end", () => {
		const pipe = join(own, "HEAD");
		const run = gitRun(cut, ["status"], fenced(), () => {
			rmSync(pipe);
			spawnSync("mkfifo", [pipe]);
			return undefined;
		});

		expect(run).toEqual({
			top: cut,
			curable: true,
			refused: expect.stringMatching(
				/\/HEAD is a named pipe, .* Remove it and ask again\.$/,
			),
		});
	});

	// Round 000001 on #2697 (F16, F22): a room repository's settings are
	// read with git, which waited at the pipe for its ten seconds before
	// any look.
	it("stops a git on a room before the repository's settings are read", async () => {
		const room = join(home, "room");
		const lent = join(room, "src", "r");
		mkdirSync(join(room, "trees"), { recursive: true });
		mkdirSync(join(room, "world.git", "objects"), { recursive: true });
		mkdirSync(lent, { recursive: true });
		cpSync(template, lent, { recursive: true });
		const cut = join(room, "trees", "r");
		await git(lent, "worktree", "add", "-q", "--detach", cut);
		const pipe = join(lent, ".git", "worktrees", "r", "HEAD");
		rmSync(pipe);
		const made = spawnSync("mkfifo", [pipe]).status;

		const began = Date.now();
		const run = gitRun(cut, ["status"], { ...fenced(), room });
		const took = Date.now() - began;

		expect(made, "mkfifo").toBe(0);
		expect(took, "milliseconds, of the ten seconds git waits").toBeLessThan(
			5_000,
		);
		expect(run).toEqual({
			top: cut,
			curable: true,
			refused: expect.stringContaining(`${pipe} is a named pipe`),
		});
	});
});

// Council 000019 on #2693 (F19, F26): git starts its own tidying
// behind a commit, which rewrites records and the commit graph through
// locks that follow a link, long after the look (lab 31 on git 2.56.1).
describe("a repository git tidies after a commit", () => {
	it("isn't tidied behind a git of pi's, and is behind git's own", async () => {
		// The fixture's repositories start none, so this one is told to,
		// and to wait for it, so none outlives the case.
		await git(repo, "config", "maintenance.auto", "true");
		await git(repo, "config", "maintenance.autoDetach", "false");
		const run = gitRun(cut, ["commit", "-q", "-m", "pi's"], fenced());
		/** How git ended as it ran `args`, and what it says it started. */
		const started = (args: readonly string[]) => {
			const trace = join(home, `trace-${args.length}`);
			const { status } = spawnSync("git", args, {
				cwd: cut,
				env: { ...bare(), GIT_TRACE: trace },
			});
			return { status, trace: readFileSync(trace, "utf8") };
		};

		const pis = started("args" in run ? run.args : ["refused"]);
		writeFileSync(join(cut, "f"), "again\n");
		const plain = started(["commit", "-q", "-a", "-m", "git's own"]);

		expect(plain.trace, "git's own, which the case rests on").toContain(
			"git maintenance run --auto",
		);
		expect(pis.status, "pi's commit").toBe(0);
		expect(pis.trace, "pi's ran as a commit").toContain("commit -q -m");
		expect(pis.trace).not.toContain("maintenance");
		// Git before 2.29 starts `gc --auto` itself, which reads only the
		// first: no git here is that old, so it is held as given.
		expect("args" in run ? run.args : []).toEqual(
			expect.arrayContaining(["gc.auto=0", "maintenance.auto=false"]),
		);
	});
});

describe("a git that waits its turn where a sandboxed command writes", () => {
	it.skipIf(process.getuid?.() === 0)(
		"won't run once a folder there can't be listed, whatever it holds",
		() => {
			const run = gitRun(cut, ["commit", "-q", "-m", "words"], fenced());

			const heads = join(repo, ".git", "logs", "refs", "heads");
			rmSync(join(heads, "side"));
			symlinkSync(outside, join(heads, "side"));
			chmodSync(heads, 0o300);
			const ended = later(run);
			chmodSync(heads, 0o700);

			expect(ended.status, ended.said).toBe(126);
			expect(ended.said).toContain(
				`${join(repo, ".git", "logs")} couldn't be looked through`,
			);
			expect(ended.said, "no link was found to remove").not.toContain(
				"Remove it",
			);
			expect(readFileSync(outside, "utf8")).toBe("the person's own\n");
		},
	);

	// 67FEB45D's run on a Mac, 3 December: BSD find passes over what a
	// folder it can list and not enter holds, and ends well, so git ran.
	// The find here ends well whatever it met, as that one does.
	it.skipIf(process.getuid?.() === 0)(
		"won't run once a folder there can be listed and not entered, under a find that fails on none",
		() => {
			const run = gitRun(cut, ["commit", "-q", "-m", "words"], fenced());
			const bin = join(home, "bin");
			mkdirSync(bin);
			// The real one's place is read from a file, whatever it holds.
			writeFileSync(
				join(bin, "real"),
				execFileSync("sh", ["-c", "command -v find"], {
					encoding: "utf8",
				}).trim(),
			);
			writeFileSync(
				join(bin, "find"),
				'#!/bin/sh\n"$(cat "$(dirname "$0")/real")" "$@"\nexit 0\n',
				{ mode: 0o755 },
			);

			const heads = join(repo, ".git", "logs", "refs", "heads");
			chmodSync(heads, 0o600);
			const ended = later(run, `${bin}:${process.env.PATH}`);
			chmodSync(heads, 0o700);

			expect(ended.status, ended.said).toBe(126);
			expect(ended.said).toContain(
				`${join(repo, ".git", "logs")} couldn't be looked through`,
			);
		},
	);

	// Council 000020 on #2693 (F70): a count the shell can't compare
	// ended its looks before the first, and the command ran.
	// No folder follows the count here, so a shell that looked through
	// none runs the command: with one, it would try to run the folder
	// (round 000001 on #2697, F2, F9). A leading zero is octal to the
	// shell's sums, and a count past its integers is none (F3, F17).
	it.each(["", "x", "1x", "-1", "08", "99999999999999999999"])(
		"won't run where its folders weren't counted: %j",
		(count) => {
			const ran = join(home, "ran");

			const ended = looked([count, "touch", ran]);

			expect(ended.status, ended.said).toBe(126);
			expect(ended.said).toContain("Nothing ran");
			expect(existsSync(ran), "the command ran").toBe(false);
		},
	);

	it("runs its command where it was given no folder to look through", () => {
		const ran = join(home, "ran");

		const ended = looked(["0", "touch", ran]);

		expect(ended.status, ended.said).toBe(0);
		expect(existsSync(ran), "the command ran").toBe(true);
	});

	it("runs where no link was made while it waited", () => {
		const run = gitRun(cut, ["commit", "-q", "-m", "words"], fenced());

		const ended = later(run);

		expect(ended.status, ended.said).toBe(0);
		expect(readFileSync(outside, "utf8")).toBe("the person's own\n");
	});

	it.each([
		["in the tree's own git folder", () => join(own, "COMMIT_EDITMSG")],
		[
			"in the repository's records",
			() => join(repo, ".git", "logs", "refs", "heads", "side"),
		],
	])("won't run once a link was made while it waited: %s", (_, at) => {
		const run = gitRun(cut, ["commit", "-q", "-m", "words"], fenced());

		const path = at();
		rmSync(path, { force: true });
		symlinkSync(outside, path);
		const ended = later(run);

		expect(ended.status, ended.said).toBe(126);
		expect(ended.said).toContain(`${path} is a link`);
		expect(readFileSync(outside, "utf8")).toBe("the person's own\n");
	});

	it.each([
		["the tree's own", () => join(own, "logs")],
		["the repository's", () => join(repo, ".git", "logs")],
	])(
		"won't run once a part was swapped for a link while it waited: %s",
		(_, at) => {
			const run = gitRun(cut, ["commit", "-q", "-m", "words"], fenced());

			const logs = at();
			rmSync(logs, { recursive: true, force: true });
			symlinkSync(home, logs);
			const ended = later(run);

			expect(ended.status, ended.said).toBe(126);
			expect(ended.said).toContain(`${logs} is a link`);
		},
	);
});

/** Renames the index's entry `from` as `to`, of the same length, as a command writing its own index can. */
function renamed(index: string, from: string, to: string): void {
	const bytes = readFileSync(index);
	const at = bytes.indexOf(from, 0, "latin1");
	bytes.write(to, at, "latin1");
	// A closing hash of zeros is one git doesn't check.
	bytes.fill(0, bytes.length - 20);
	writeFileSync(index, bytes);
}

// Lab 29 on git 2.56.1; council 000017 on #2690 (F16).
describe("an index that names a path outside the tree", () => {
	beforeEach(async () => {
		mkdirSync(join(cut, "AA"));
		writeFileSync(join(cut, "AA", "out_s"), "old\n");
		await git(cut, "add", "AA/out_s");
		rmSync(join(cut, "AA"), { recursive: true });
		mkdirSync(join(trees, "out"));
		writeFileSync(join(trees, "out", "s"), "kept from the sandbox\n");
	});

	it("has git copy the file it names into the objects, and pi's git not run", async () => {
		renamed(join(own, "index"), "AA/out_s", "../out/s");
		const run = gitRun(cut, ["add", "--all"], fenced());
		const plain = runs(cut, ["add", "--all"]);
		const listed = await git(cut, "ls-files", "--stage", "--", ":/");
		const [, object] =
			/^100644 ([0-9a-f]+) 0\t\.\.\/out\/s$/m.exec(listed) ?? [];

		expect(plain, "git's own add").toBe(0);
		expect(
			await git(cut, "cat-file", "-p", object ?? "none"),
			"what git itself does",
		).toBe("kept from the sandbox");
		expect(run).toEqual({
			top: cut,
			refused: expect.stringContaining("leads out of the tree"),
		});
	});

	it.each([
		"../out/s",
		".git/aaa",
		".GIT/aaa",
		"AA/../zz",
		"AA/./zzz",
		"/abs/pth",
		"AA//zzzz",
		"AA/zzzz/",
	])("stops every git of pi's there: %j", (name) => {
		renamed(join(own, "index"), "AA/out_s", name);

		for (const words of [["status"], ["diff"], ["commit", "-a", "-m", "m"]]) {
			expect(gitRun(cut, words, fenced()), words.join(" ")).toEqual({
				top: cut,
				refused: expect.stringContaining("leads out of the tree"),
			});
		}
	});

	// 85PKB2's gate on #2693: a gitlink reaches pi whatever its name.
	it("stops every git of pi's where a gitlink is named into a git folder", async () => {
		const entry = `160000,${"1".repeat(40)},A0/out_s`;
		await git(cut, "update-index", "--add", "--cacheinfo", entry);
		renamed(join(own, "index"), "A0/out_s", ".git/aaa");

		expect(gitRun(cut, ["status"], fenced())).toEqual({
			top: cut,
			refused: expect.stringContaining("leads out of the tree"),
		});
	});

	// Council 000019 on #2693 (F7, F13): a wrong refusal here stops
	// every git in the repository.
	it.each([
		"..a/outs",
		".gitx/ab",
		".g/out_s",
		"AA/.gi/s",
		"AA/...zz",
		".gitkeep",
		".env/abc",
		"a\nb/cdef",
		"a\tb/cdef",
		"caf\xe9/abc",
	])(
		"leaves a git to run where a name only looks like one, or is odd: %j",
		(name) => {
			renamed(join(own, "index"), "AA/out_s", name);

			expect(gitRun(cut, ["status"], fenced())).toHaveProperty("args");
		},
	);
});
