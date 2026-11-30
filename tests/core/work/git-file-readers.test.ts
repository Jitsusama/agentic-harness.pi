/**
 * The work tool's readers of a tree's git files never wait on a fifo.
 *
 * Whatever ran in a tree chooses what stands at its `.git`, and so at
 * every git file that names. The in-use check, the orphan check, the
 * branch sweep, a re-cut's cleanup and a replay's notes each read such
 * a file, and a read waiting on a fifo's writer would hold the work tool
 * for good. Each writer here is late and says what a good tree's file
 * would, so a read that waits is slow and finds what the plain file
 * would have given. A replay writes its notes there too, and each late
 * reader here holds a write that waits on its open just as long.
 * The guard's own reads are held in tree-git.test.ts and reclaim's in
 * stranded.test.ts.
 */
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../lib/core/exec/index.ts";
import { markedMarkdown } from "../../../lib/core/work/appends.ts";
import type { HeldTree } from "../../../lib/core/work/broker.ts";
import { createGitHistory } from "../../../lib/core/work/history.ts";
import { gitMovedAt } from "../../../lib/core/work/in-use.ts";
import { createGitRebaser, recordOnto } from "../../../lib/core/work/rebase.ts";
import { dropSettledBranches } from "../../../lib/core/work/sweep-branches.ts";
import { goneGitDir } from "../../../lib/core/work/sweep-orphan.ts";
import {
	forgetGoneEntry,
	LOCK_STALE_MS,
	oddLockIn,
	oddLockWords,
} from "../../../lib/core/work/tree-entries.ts";
import {
	LATE_MS,
	type LateWriter,
	lateReader,
	lateWriter,
	timed,
} from "../../support/late-writer.ts";

let root = "";
const writers: LateWriter[] = [];

beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), "git-file-readers-")));
});

afterEach(() => {
	for (const writer of writers.splice(0)) writer.stop();
	rmSync(root, { recursive: true, force: true });
});

/** A repository's git folder, and a tree's own folder within it. */
function layout(name: string): { repo: string; own: string; tree: string } {
	const repo = join(root, "src", name, ".git");
	const own = join(repo, "worktrees", name);
	const tree = join(root, "trees", name);
	mkdirSync(own, { recursive: true });
	mkdirSync(tree, { recursive: true });
	return { repo, own, tree };
}

/** A held git worktree at `path`. */
function held(path: string): HeldTree {
	return {
		identity: { key: "worktree-fifo", shareable: false },
		path,
		providerId: "git-worktree",
	};
}

/** An exec that fails every command, keeping each it was asked. */
function failingExec(): { exec: Exec; asked: string[][] } {
	const asked: string[][] = [];
	return {
		exec: (command, args) => {
			asked.push([command, ...args]);
			return Promise.resolve({ code: 1, stdout: "", stderr: "" });
		},
		asked,
	};
}

/**
 * An exec that answers where a replay keeps its notes, `first` the
 * first `firstAsks` times and `later` after, says `conflicted` is
 * unmerged, and fails every other command.
 */
function replayExec(
	first: string,
	later: string,
	firstAsks: number,
	conflicted: string,
): Exec {
	let asks = 0;
	return (_command, args) => {
		const said = (stdout: string) =>
			Promise.resolve({ code: 0, stdout: `${stdout}\n`, stderr: "" });
		const at = args.indexOf("--git-path");
		const what = at < 0 ? undefined : args[at + 1];
		if (what === "rebase-merge") {
			asks += 1;
			return said(asks <= firstAsks ? first : later);
		}
		if (what?.startsWith("rebase-merge/")) {
			return said(join(first, what.slice("rebase-merge/".length)));
		}
		if (args.includes("--diff-filter=U")) return said(conflicted);
		return Promise.resolve({ code: 1, stdout: "", stderr: "" });
	};
}

describe("a replay's notes", () => {
	it("reads none from a fifo and writes none into one, at once", async () => {
		// The resume asks twice before its first note is read, and a
		// third time where it writes the moves note back.
		const first = join(root, "rebase-merge");
		const later = join(root, "rebase-merge-later");
		mkdirSync(first);
		mkdirSync(later);
		writeFileSync(
			join(first, "agentic-harness-moves.json"),
			JSON.stringify([{ path: "LOG.md", prefix: "#", from: 1, to: 2 }]),
		);
		for (const [name, words] of [
			["onto", "0123456789abcdef\n"],
			["head-name", "refs/heads/feature\n"],
			["agentic-harness-onto", "main\n"],
		] as const) {
			writers.push(lateWriter(join(first, name), words));
		}
		writers.push(lateReader(join(later, "agentic-harness-moves.json")));
		const rebaser = createGitRebaser({
			exec: replayExec(first, later, 2, "LOG.md"),
		});

		const started = performance.now();
		const halt = await rebaser.resume(join(root, "tree"));

		expect(performance.now() - started, "nothing waited").toBeLessThan(
			LATE_MS / 2,
		);
		expect(halt, "halted, no fifo read for its names").toEqual({
			kind: "halted",
			conflicted: ["LOG.md"],
		});
	});

	it("writes the moves note back where git's third answer names, as the fifo test counts on", async () => {
		// The test above holds a write that waits only if the resume writes
		// at its third ask, so this one fails once that count moves.
		const first = join(root, "rebase-merge");
		const later = join(root, "rebase-merge-later");
		mkdirSync(first);
		mkdirSync(later);
		const moves = [{ path: "LOG.md", prefix: "#", from: 1, to: 2 }];
		writeFileSync(
			join(first, "agentic-harness-moves.json"),
			JSON.stringify(moves),
		);
		const rebaser = createGitRebaser({
			exec: replayExec(first, later, 2, "LOG.md"),
		});

		await rebaser.resume(join(root, "tree"));

		expect(
			JSON.parse(
				readFileSync(join(later, "agentic-harness-moves.json"), "utf8"),
			),
			"the note, where the third answer named",
		).toEqual(moves);
	});

	it("settles no conflicted file a fifo stands at, nor waits on it", async () => {
		// Read waiting, the fifo's late words, with no marker in them,
		// would have had the replay stage the file as settled.
		const first = join(root, "rebase-merge");
		const tree = join(root, "tree");
		mkdirSync(first);
		mkdirSync(tree);
		writers.push(lateWriter(join(tree, "LOG.md"), "both sides, joined\n"));
		const replay = replayExec(first, first, Number.POSITIVE_INFINITY, "LOG.md");
		const asked: string[][] = [];
		const exec: Exec = (command, args) => {
			asked.push(args);
			const said = (stdout: string) =>
				Promise.resolve({ code: 0, stdout, stderr: "" });
			if (args.includes("--show-toplevel")) return said(`${tree}\n`);
			if (args.includes("ls-files") && args.includes("-u")) {
				return said("100644 1111 2\tLOG.md\u0000100644 2222 3\tLOG.md\u0000");
			}
			return replay(command, args);
		};

		const started = performance.now();
		await createGitRebaser({ exec }).resume(tree);

		expect(performance.now() - started, "nothing waited").toBeLessThan(
			LATE_MS / 2,
		);
		expect(
			asked.some((args) => args.includes("add")),
			"nothing was staged",
		).toBe(false);
	});

	it("settles no conflicted file reached through a folder that is a link", async () => {
		// Read through the link, the outside file, with no marker in it,
		// would have had the replay stage the tree's file as settled.
		const first = join(root, "rebase-merge");
		const tree = join(root, "tree");
		const outside = join(root, "outside");
		mkdirSync(first);
		mkdirSync(tree);
		mkdirSync(outside);
		writeFileSync(join(outside, "LOG.md"), "both sides, joined\n");
		symlinkSync(outside, join(tree, "docs"));
		const replay = replayExec(
			first,
			first,
			Number.POSITIVE_INFINITY,
			"docs/LOG.md",
		);
		const asked: string[][] = [];
		const exec: Exec = (command, args) => {
			asked.push(args);
			const said = (stdout: string) =>
				Promise.resolve({ code: 0, stdout, stderr: "" });
			if (args.includes("--show-toplevel")) return said(`${tree}\n`);
			if (args.includes("ls-files") && args.includes("-u")) {
				return said(
					"100644 1111 2\tdocs/LOG.md\u0000100644 2222 3\tdocs/LOG.md\u0000",
				);
			}
			return replay(command, args);
		};

		await createGitRebaser({ exec }).resume(tree);

		expect(
			asked.some((args) => args.includes("add")),
			"nothing was staged",
		).toBe(false);
	});

	it("marks no conflicted file reached through a folder that is a link", async () => {
		// Read through the link, the outside file's markers would have had
		// the replay rewrite and stage what stands outside the tree.
		const tree = join(root, "tree");
		const outside = join(root, "outside");
		mkdirSync(tree);
		mkdirSync(outside);
		writeFileSync(
			join(outside, "LOG.md"),
			"<<<<<<< ours\na\n=======\nb\n>>>>>>> theirs\n",
		);
		symlinkSync(outside, join(tree, "docs"));
		const exec: Exec = (_command, args) => {
			const said = (stdout: string) =>
				Promise.resolve({ code: 0, stdout, stderr: "" });
			if (args.includes("--show-toplevel")) return said(`${tree}\n`);
			if (args.includes("ls-files") && args.includes("-u")) {
				return said(
					[1, 2, 3]
						.map((stage) => `100644 111${stage} ${stage}\tdocs/LOG.md\u0000`)
						.join(""),
				);
			}
			return Promise.resolve({ code: 1, stdout: "", stderr: "not asked" });
		};

		expect(await markedMarkdown(exec, tree)).toEqual([]);
		// The same file in the tree itself is marked, so the guard, not the
		// fake, is what keeps it out.
		rmSync(join(tree, "docs"));
		mkdirSync(join(tree, "docs"));
		writeFileSync(
			join(tree, "docs", "LOG.md"),
			readFileSync(join(outside, "LOG.md")),
		);
		expect(await markedMarkdown(exec, tree)).toEqual(["docs/LOG.md"]);
	});

	it("writes no onto name into a fifo, at once", async () => {
		const directory = join(root, "rebase-merge");
		mkdirSync(directory);
		writers.push(lateReader(join(directory, "agentic-harness-onto")));

		const started = performance.now();
		await recordOnto(
			replayExec(directory, directory, 1, ""),
			join(root, "tree"),
			"main",
		);

		expect(performance.now() - started, "no write waited").toBeLessThan(
			LATE_MS / 2,
		);
	});

	it("still writes the onto name into a plain file", async () => {
		const directory = join(root, "rebase-merge");
		mkdirSync(directory);
		writeFileSync(
			join(directory, "agentic-harness-onto"),
			"a much longer name\n",
		);

		await recordOnto(
			replayExec(directory, directory, 1, ""),
			join(root, "tree"),
			"main",
		);

		expect(
			readFileSync(join(directory, "agentic-harness-onto"), "utf8"),
			"the whole note, cut to the new name",
		).toBe("main\n");
	});
});

describe("the in-use check", () => {
	it("reads no git from a fifo at a tree's .git, at once", () => {
		// A read that waits finds the tree's git, whose HEAD moved just now.
		const { own, tree } = layout("in-use");
		writeFileSync(join(own, "HEAD"), "ref: refs/heads/main\n");
		writers.push(lateWriter(join(tree, ".git"), `gitdir: ${own}\n`));

		const read = timed(() => gitMovedAt(tree));

		expect(read.tookMs, "no read waited").toBeLessThan(LATE_MS / 2);
		expect(read.value, "no git to say when it moved").toBe(0);
	});
});

describe("the orphan check", () => {
	it("reads no gone repository from a fifo at a tree's .git, at once", () => {
		// A read that waits finds a git folder that isn't there.
		const { tree } = layout("orphan");
		writers.push(
			lateWriter(join(tree, ".git"), `gitdir: ${join(root, "gone")}\n`),
		);

		const read = timed(() => goneGitDir(tree));

		expect(read.tookMs, "no read waited").toBeLessThan(LATE_MS / 2);
		expect(read.value, "no worktree of a lost clone").toBeUndefined();
	});
});

describe("the branch sweep", () => {
	it("asks git for the checkout of a tree whose .git is a fifo, at once", async () => {
		// A read that waits names the checkout without asking git.
		const { own, tree } = layout("branches-dot-git");
		writeFileSync(join(own, "commondir"), "../..\n");
		writers.push(lateWriter(join(tree, ".git"), `gitdir: ${own}\n`));
		const { exec, asked } = failingExec();

		const started = performance.now();
		await dropSettledBranches({ exec }, [], [held(tree)], 0, {
			branches: [],
		});

		expect(performance.now() - started, "no read waited").toBeLessThan(
			LATE_MS / 2,
		);
		expect(asked[0], "git was asked instead").toContain(tree);
	});

	it("asks git for the checkout of a tree whose commondir is a fifo, at once", async () => {
		const { own, tree } = layout("branches-commondir");
		writeFileSync(join(tree, ".git"), `gitdir: ${own}\n`);
		writers.push(lateWriter(join(own, "commondir"), "../..\n"));
		const { exec, asked } = failingExec();

		const started = performance.now();
		await dropSettledBranches({ exec }, [], [held(tree)], 0, {
			branches: [],
		});

		expect(performance.now() - started, "no read waited").toBeLessThan(
			LATE_MS / 2,
		);
		expect(asked[0], "git was asked instead").toContain(tree);
	});
});

describe("a re-cut's cleanup", () => {
	it("forgets no entry whose way back is a fifo, at once", () => {
		// A read that waits finds the entry names the gone tree, and forgets it.
		const { repo, own } = layout("recut");
		const gone = join(root, "trees", "gone");
		writers.push(lateWriter(join(own, "gitdir"), `${join(gone, ".git")}\n`));

		const read = timed(() => forgetGoneEntry(repo, gone));

		expect(read.tookMs, "no read waited").toBeLessThan(LATE_MS / 2);
		expect(read.value, "none was forgotten").toBe(false);
		expect(existsSync(own), "the entry stays").toBe(true);
	});

	it("forgets no entry whose lock is a link, however old", () => {
		// Git writes its lock as a plain file, so a link is somebody's own
		// and kept, though the file it leads to says a cut's word.
		const { repo, own } = layout("recut-link");
		const gone = join(root, "trees", "gone-link");
		writeFileSync(join(own, "gitdir"), `${join(gone, ".git")}\n`);
		writeFileSync(join(root, "cut-word"), "initializing\n");
		symlinkSync(join(root, "cut-word"), join(own, "locked"));

		const later = Date.now() + 2 * LOCK_STALE_MS;

		expect(forgetGoneEntry(repo, gone, later), "none was forgotten").toBe(
			false,
		);
		expect(existsSync(own), "the entry stays").toBe(true);
	});

	it("keeps every entry naming a gone tree while one is locked, else forgets all", () => {
		// Forgetting the unlocked one alone would let a cut go over a tree
		// somebody locked, and forgetting only one would leave git a second.
		const { repo, own } = layout("recut-two");
		const other = join(repo, "worktrees", "recut-two-1");
		mkdirSync(other, { recursive: true });
		const gone = join(root, "trees", "gone-two");
		for (const entry of [own, other]) {
			writeFileSync(join(entry, "gitdir"), `${join(gone, ".git")}\n`);
		}
		writeFileSync(join(other, "locked"), "on a drive\n");

		expect(forgetGoneEntry(repo, gone), "kept while one is locked").toBe(false);
		expect([existsSync(own), existsSync(other)]).toEqual([true, true]);

		rmSync(join(other, "locked"));

		expect(forgetGoneEntry(repo, gone), "forgotten once none is").toBe(true);
		expect([existsSync(own), existsSync(other)]).toEqual([false, false]);
	});

	it("lists no worktrees beside a checkout one of whose entries a fifo locks, asking git nothing of them", async () => {
		// git reads each entry's lock waiting, so its listing would hold
		// every tidy, reclaim and sweep of the checkout.
		const { repo, own, tree } = layout("listed");
		writers.push(lateWriter(join(own, "locked"), "on a drive away\n"));
		const asked: string[][] = [];
		const exec: Exec = (command, args) => {
			asked.push([command, ...args]);
			const common = args.includes("--git-common-dir");
			return Promise.resolve({
				code: 0,
				stdout: common ? `${repo}\n` : "",
				stderr: "",
			});
		};

		const listing = createGitHistory({ exec }).worktrees(tree, "main");

		await expect(listing).rejects.toThrow(
			/locked by something other than a plain file/,
		);
		expect(
			asked.some((one) => one.includes("list")),
			"git was asked for no listing",
		).toBe(false);
	});

	it("finds the fifo lock of an entry naming a path, and only of one naming it", () => {
		// git reads only the entry naming the path it cuts at, so another
		// entry's lock is no reason to refuse the cut.
		const { repo, own, tree } = layout("cut-at");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writers.push(lateWriter(join(own, "locked"), "on a drive away\n"));

		expect(oddLockIn(repo, tree)).toBe(own);
		expect(oddLockIn(repo, join(root, "trees", "elsewhere"))).toBeUndefined();
		expect(oddLockIn(repo), "every entry, for a listing").toBe(own);
	});

	it("finds a fifo HEAD in any entry, which every listing and cut reads", () => {
		// git lists every entry, reading its HEAD, before it cuts at any path.
		const { repo, own, tree } = layout("odd-head");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writers.push(lateWriter(join(own, "HEAD"), "ref: refs/heads/main\n"));

		expect(oddLockIn(repo), "every entry, for a listing").toBe(own);
		expect(oddLockIn(repo, join(root, "trees", "elsewhere"))).toBe(own);
		expect(oddLockWords(own)).toMatch(/holds its HEAD as something other/);
	});

	it("finds a fifo where a rebase in any entry names its branch, which a cut reads", () => {
		// A cut asks whether its branch is checked out in every entry, reading
		// what a rebase running there names.
		const { repo, own, tree } = layout("odd-rebase");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		mkdirSync(join(own, "rebase-merge"));
		writers.push(
			lateWriter(join(own, "rebase-merge", "head-name"), "refs/heads/main\n"),
		);

		expect(oddLockIn(repo, join(root, "trees", "elsewhere"))).toBe(own);
		expect(oddLockWords(own)).toMatch(
			/holds its rebase-merge\/head-name as something other/,
		);
		expect(oddLockWords(own)).toMatch(/move that entry's .* aside by hand/);
	});

	it("finds a fifo at the entry's own ref its HEAD names, which git resolves", () => {
		const { repo, own, tree } = layout("odd-own-ref");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "HEAD"), "ref: refs/worktree/mine\n");
		mkdirSync(join(own, "refs", "worktree"), { recursive: true });
		writers.push(
			lateWriter(join(own, "refs", "worktree", "mine"), `${"0".repeat(40)}\n`),
		);

		expect(oddLockIn(repo), "every entry, for a listing").toBe(own);
		expect(oddLockWords(own)).toMatch(
			/holds the ref its HEAD names as.*move that ref aside/,
		);
		expect(
			oddLockWords(own),
			"the ref's name, which the tree chose, isn't repeated",
		).not.toContain("refs/worktree/mine");
	});

	it("follows the entry's own refs as git does, finding a fifo a symbolic ref names", () => {
		// Git resolves a symbolic ref within the entry up to five deep, so a
		// plain first hop doesn't keep it from waiting on the second.
		const { repo, own, tree } = layout("odd-chain");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "commondir"), "../..\n");
		writeFileSync(join(own, "HEAD"), "ref: refs/worktree/a\n");
		mkdirSync(join(own, "refs", "worktree"), { recursive: true });
		writeFileSync(join(own, "refs", "worktree", "a"), "ref: refs/worktree/b\n");
		writers.push(
			lateWriter(join(own, "refs", "worktree", "b"), `${"0".repeat(40)}\n`),
		);

		expect(oddLockIn(repo), "every entry, for a listing").toBe(own);
		expect(oddLockWords(own)).toMatch(/holds the ref its HEAD names as/);
	});

	it("finds a fifo at a root ref its HEAD names, which git keeps in the entry", () => {
		const { repo, own, tree } = layout("odd-root-ref");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "commondir"), "../..\n");
		writeFileSync(join(own, "HEAD"), "ref: ORIG_HEAD\n");
		writers.push(lateWriter(join(own, "ORIG_HEAD"), `${"0".repeat(40)}\n`));

		expect(oddLockIn(repo)).toBe(own);
	});

	it("finds an entry whose commondir sends git's refs to a folder of its own", () => {
		// Git reads an entry's shared refs, and packed-refs, from the folder
		// its commondir names, which whatever ran in the tree may choose.
		const { repo, own, tree } = layout("odd-common");
		const elsewhere = join(root, "elsewhere");
		mkdirSync(join(elsewhere, "refs", "heads"), { recursive: true });
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "commondir"), `${elsewhere}\n`);
		writeFileSync(join(own, "HEAD"), "ref: refs/heads/main\n");
		writers.push(
			lateWriter(
				join(elsewhere, "refs", "heads", "main"),
				`${"0".repeat(40)}\n`,
			),
		);

		expect(oddLockIn(repo), "every entry, for a listing").toBe(own);
		expect(oddLockWords(own)).toMatch(
			/says, in its commondir, something other than the \.\.\/\.\. git writes.*write \.\.\/\.\. into/,
		);
		expect(
			oddLockWords(own),
			"the folder it chose isn't repeated",
		).not.toContain(elsewhere);
	});

	it.each([
		["a leading space", " ../..\n"],
		["a way round through a folder of its own", "x/../../..\n"],
		["the repository's folder by its whole path", ""],
	])(
		"takes a commondir saying %s as naming another folder, as git may read it",
		(_, said) => {
			// Git reads the folder physically, past a link the tree chose, and
			// only ever writes ../.., so any other text is judged, never followed.
			const { repo, own, tree } = layout("odd-common-text");
			writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
			writeFileSync(join(own, "commondir"), said === "" ? `${repo}\n` : said);
			writeFileSync(join(own, "HEAD"), "ref: refs/heads/main\n");

			expect(oddLockIn(repo)).toBe(own);
		},
	);

	it("takes a commondir of ../.. ending a Windows line as git's own", () => {
		const { repo, own, tree } = layout("crlf-common");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "commondir"), "../..\r\n");
		writeFileSync(join(own, "HEAD"), "ref: refs/heads/main\n");

		expect(oddLockIn(repo)).toBeUndefined();
	});

	it.each([
		[
			"no space after ref:",
			"ref:refs/worktree/b\n",
			join("refs", "worktree", "b"),
		],
		["a root ref with a dash", "ref: A-B\n", "A-B"],
		[
			"the entry's own worktrees/ name",
			"ref: worktrees/spelt/refs/worktree/b\n",
			join("refs", "worktree", "b"),
		],
	])(
		"finds a fifo a HEAD spelt with %s names, as git reads it",
		(_, head, at) => {
			// Each spelling hung `git worktree list` on a fifo where it points.
			const { repo, own, tree } = layout("spelt");
			writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
			writeFileSync(join(own, "commondir"), "../..\n");
			writeFileSync(join(own, "HEAD"), head);
			mkdirSync(join(own, "refs", "worktree"), { recursive: true });
			writers.push(lateWriter(join(own, at), `${"0".repeat(40)}\n`));

			expect(oddLockIn(repo)).toBe(own);
		},
	);

	it("finds an entry whose HEAD names another worktree's ref, which git reads there", () => {
		const { repo, own, tree } = layout("names-another");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "commondir"), "../..\n");
		writeFileSync(join(own, "HEAD"), "ref: worktrees/other/refs/worktree/b\n");

		expect(oddLockIn(repo)).toBe(own);
		expect(oddLockWords(own)).toMatch(
			/has its HEAD name a ref of another worktree.*into that entry's HEAD by hand/,
		);
		expect(
			oddLockWords(own),
			"the name the tree chose isn't repeated",
		).not.toContain("worktrees/other");
	});

	it("follows a chain only as deep as git does, and ends one that loops", () => {
		// Git reads HEAD and four refs past it; one deeper is never read,
		// and a ref naming itself would otherwise be followed for good.
		const { repo, own, tree } = layout("deep-chain");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "commondir"), "../..\n");
		const refs = join(own, "refs", "worktree");
		mkdirSync(refs, { recursive: true });
		writeFileSync(join(own, "HEAD"), "ref: refs/worktree/r1\n");
		for (const hop of [1, 2, 3, 4, 5]) {
			writeFileSync(join(refs, `r${hop}`), `ref: refs/worktree/r${hop + 1}\n`);
		}
		writers.push(lateWriter(join(refs, "r6"), `${"0".repeat(40)}\n`));

		expect(oddLockIn(repo), "a fifo past git's depth").toBeUndefined();

		rmSync(join(refs, "r4"));
		writers.push(lateWriter(join(refs, "r4"), `${"0".repeat(40)}\n`));

		expect(oddLockIn(repo), "a fifo at the fourth ref, which git reads").toBe(
			own,
		);

		rmSync(join(refs, "r4"));
		writeFileSync(join(refs, "r1"), "ref: refs/worktree/r1\n");

		expect(oddLockIn(repo), "a ref naming itself").toBeUndefined();
	});

	it("never climbs out of an entry for a ref a ref names", () => {
		const { repo, own, tree } = layout("climbing-hop");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "commondir"), "../..\n");
		mkdirSync(join(own, "refs", "worktree"), { recursive: true });
		writeFileSync(join(own, "HEAD"), "ref: refs/worktree/a\n");
		writeFileSync(
			join(own, "refs", "worktree", "a"),
			"ref: refs/worktree/../../../outside\n",
		);
		writers.push(lateWriter(join(repo, "worktrees", "outside"), "anything\n"));

		expect(oddLockIn(repo)).toBeUndefined();
	});

	it("reads every ref from an entry that names no common folder, as git does", () => {
		const { repo, own, tree } = layout("odd-no-common");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "HEAD"), "ref: refs/heads/main\n");
		mkdirSync(join(own, "refs", "heads"), { recursive: true });
		writers.push(
			lateWriter(join(own, "refs", "heads", "main"), `${"0".repeat(40)}\n`),
		);

		expect(oddLockIn(repo), "its branch, read from the entry").toBe(own);
	});

	it("finds a fifo packed-refs in an entry that names no common folder", () => {
		const { repo, own, tree } = layout("odd-packed");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "HEAD"), "ref: refs/heads/main\n");
		writers.push(lateWriter(join(own, "packed-refs"), "# pack-refs\n"));

		expect(oddLockIn(repo)).toBe(own);
		expect(oddLockWords(own)).toMatch(
			/holds its packed-refs as something other/,
		);
	});

	it("never climbs out of an entry for a ref its HEAD names", () => {
		// Git refuses such a ref, and following it would look outside.
		const { repo, own, tree } = layout("climbing-ref");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "HEAD"), "ref: refs/worktree/../../../outside\n");
		// Where the climbing ref leads, so only the guard keeps it unread.
		writers.push(lateWriter(join(repo, "worktrees", "outside"), "anything\n"));

		expect(oddLockIn(repo)).toBeUndefined();
	});

	it("finds no odd lock where each is a plain file or none", () => {
		const { repo, own, tree } = layout("plain-lock");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "locked"), "on a drive away\n");
		// The common folder as git writes it, whose shared refs are the
		// repository's own and so aren't looked at.
		writeFileSync(join(own, "commondir"), "../..\n");
		writeFileSync(join(own, "HEAD"), "ref: refs/heads/main\n");
		mkdirSync(join(repo, "worktrees", "unlocked"));

		expect(oddLockIn(repo)).toBeUndefined();
		expect(oddLockIn(repo, tree)).toBeUndefined();
	});
});
