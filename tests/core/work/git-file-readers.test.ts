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
 *
 * Long because every case here plants the same entries, fifos and late
 * writers beside a repository, and judging an entry before a cut asks
 * git is one more reader of those files, so its many spellings share
 * this file's layouts rather than copying them.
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
import { dirname, join } from "node:path";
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

/**
 * A {@link layout} whose branch `joel/fix`, a commit, is reached in the
 * repository's refs, or the entry's when `inEntry`, through `linked`, a
 * folder on its way that is a link to one outside holding the rest.
 */
function linkedOnTheWay(
	name: string,
	linked: string,
	inEntry = false,
): { repo: string; own: string; tree: string } {
	const made = layout(name);
	const top = inEntry ? made.own : made.repo;
	const outside = join(root, `outside-${name}-${linked.replaceAll("/", "-")}`);
	const rest = "refs/heads/joel/fix".slice(linked.length + 1);
	mkdirSync(dirname(join(outside, rest)), { recursive: true });
	writeFileSync(join(outside, rest), `${"c".repeat(40)}\n`);
	mkdirSync(dirname(join(top, linked)), { recursive: true });
	rmSync(join(top, linked), { recursive: true, force: true });
	symlinkSync(outside, join(top, linked));
	return made;
}

/** The entry {@link oddLockIn} finds git would wait on, or nothing. */
function oddAt(repo: string, path?: string): string | undefined {
	return oddLockIn(repo, path)?.entry;
}

/** What is said of the entry {@link oddLockIn} finds in `repo`. */
function wordsOf(repo: string): string {
	const odd = oddLockIn(repo);
	if (odd === undefined) throw new Error(`nothing odd in ${repo}`);
	return oddLockWords(odd);
}

/** A HEAD as git writes it, naming the branch `main`. */
const ON_MAIN = "ref: refs/heads/main\n";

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

		expect(oddAt(repo, tree)).toBe(own);
		expect(oddAt(repo, join(root, "trees", "elsewhere"))).toBeUndefined();
		expect(oddAt(repo), "every entry, for a listing").toBe(own);
	});

	it("finds a fifo HEAD in any entry, which every listing and cut reads", () => {
		// git lists every entry, reading its HEAD, before it cuts at any path.
		const { repo, own, tree } = layout("odd-head");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writers.push(lateWriter(join(own, "HEAD"), "ref: refs/heads/main\n"));

		expect(oddAt(repo), "every entry, for a listing").toBe(own);
		expect(oddAt(repo, join(root, "trees", "elsewhere"))).toBe(own);
		expect(wordsOf(repo)).toMatch(/holds its HEAD as something other/);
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

		expect(oddAt(repo, join(root, "trees", "elsewhere"))).toBe(own);
		expect(wordsOf(repo)).toMatch(
			/holds its rebase-merge\/head-name as something other/,
		);
		expect(wordsOf(repo)).toMatch(/move that entry's .* aside by hand/);
	});

	it.each([
		["an entry's own ref", "ref: refs/worktree/mine\n"],
		["no space after ref:", "ref:refs/heads/main\n"],
		["a root ref", "ref: ORIG_HEAD\n"],
		["another worktree's name", "ref: worktrees/other/refs/heads/main\n"],
		["its own worktrees/ name", "ref: worktrees/unlike/refs/heads/main\n"],
		["a name in other letters' case", "ref: Refs/heads/main\n"],
		["padding after ref:", `ref:${" ".repeat(5000)}refs/heads/main\n`],
		["a climb out", "ref: refs/heads/../../../outside\n"],
		["no line's end", "ref: refs/heads/main"],
		["a second line", "ref: refs/heads/main\nref: refs/worktree/b\n"],
		["a NUL ending the name early", "ref: refs/heads/main\0junk\n"],
		[
			"a byte that isn't UTF-8",
			Buffer.from("ref: refs/heads/ma\xffn\n", "latin1"),
		],
		["a control character", "ref: refs/heads/ma\tin\n"],
		["a part of only a dot", "ref: refs/heads/./main\n"],
		["a part led by a dot", "ref: refs/heads/.main\n"],
		["an empty part", "ref: refs/heads/joel//main\n"],
		["a trailing slash", "ref: refs/heads/joel/\n"],
		["two dots within a part", "ref: refs/heads/a..b\n"],
		["a part ending .lock", "ref: refs/heads/main.lock\n"],
		["a name ending with a dot", "ref: refs/heads/main.\n"],
		...["~", "^", ":", "?", "*", "[", "\\", "@{"].map(
			(refused): [string, string] => [
				`a ${refused} git refuses in a name`,
				`ref: refs/heads/ma${refused}in\n`,
			],
		),
	])(
		"refuses an entry whose HEAD git never writes, as one with %s",
		(_, head) => {
			// Each such HEAD has git follow its name to a file the tree may have
			// made a fifo, and git's ways of reading a name are too many to follow.
			const { repo, own, tree } = layout("unlike");
			writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
			writeFileSync(join(own, "commondir"), "../..\n");
			writeFileSync(join(own, "HEAD"), head);

			expect(oddAt(repo), "every entry, for a listing").toBe(own);
			expect(oddAt(repo, join(root, "trees", "elsewhere")), "and a cut").toBe(
				own,
			);
			expect(wordsOf(repo)).toMatch(
				/holds its HEAD as git never writes it.*into that entry's HEAD by hand/,
			);
			expect(wordsOf(repo), "what the tree wrote isn't repeated").not.toContain(
				"refs/",
			);
		},
	);

	it.each([
		["a commit's hash", `${"a".repeat(40)}\n`],
		["a longer hash", `${"b".repeat(64)}\n`],
		["a branch", ON_MAIN],
		["a branch in a folder", "ref: refs/heads/joel/work\n"],
		// Git takes a name in any script, as `worktree add -b café` writes.
		["an accented branch", "ref: refs/heads/caf\u00e9\n"],
		["a branch in another script", "ref: refs/heads/\u679d\n"],
		// Git refuses a dot ending the whole name, never one ending a part.
		["a folder ending with a dot", "ref: refs/heads/v1./fix\n"],
		// What git writes in a reftable repository's entry, whose refs
		// are in its tables.
		["reftable's stub", "ref: refs/heads/.invalid\n"],
	])("passes an entry whose HEAD holds %s, as git writes it", (_, head) => {
		const { repo, own, tree } = layout("as-git");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "commondir"), "../..\n");
		writeFileSync(join(own, "HEAD"), head);
		mkdirSync(join(repo, "refs", "heads"), { recursive: true });
		writeFileSync(join(repo, "refs", "heads", "main"), `${"c".repeat(40)}\n`);

		expect(oddAt(repo)).toBeUndefined();
	});

	it.each([
		["a fifo", "fifo"],
		["a name of another ref", "ref: refs/worktree/b\n"],
		["a link to a fifo", "link"],
	])(
		"finds the branch an entry's HEAD names as %s in the repository's refs",
		(_, held) => {
			// Git reads the branch, and follows one naming another ref, so the
			// branch is what git writes, a commit, or the entry is refused. A
			// fenced command can write the repository's refs, a link among them.
			const { repo, own, tree } = layout("odd-branch");
			writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
			writeFileSync(join(own, "commondir"), "../..\n");
			writeFileSync(join(own, "HEAD"), ON_MAIN);
			mkdirSync(join(repo, "refs", "heads"), { recursive: true });
			const branch = join(repo, "refs", "heads", "main");
			const fifo = join(root, "branch-fifo");
			if (held === "fifo")
				writers.push(lateWriter(branch, `${"0".repeat(40)}\n`));
			else if (held === "link") {
				writers.push(lateWriter(fifo, `${"0".repeat(40)}\n`));
				symlinkSync(fifo, branch);
			} else writeFileSync(branch, held);

			expect(oddAt(repo)).toBe(own);
			expect(wordsOf(repo)).toMatch(
				/the branch git's entry at .* has its HEAD on.*put that entry's HEAD on another branch or a commit by hand/,
			);
			expect(wordsOf(repo), "no shared ref is moved").not.toMatch(/aside/);
		},
	);

	it.each(["refs/heads", "refs/heads/joel"])(
		"finds a branch reached through %s linked among the repository's refs",
		(linked) => {
			// A look at refs/heads/joel/fix follows a folder the tree linked to
			// a mount that may never answer.
			const { repo, own, tree } = linkedOnTheWay("linked-common", linked);
			writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
			writeFileSync(join(own, "commondir"), "../..\n");
			writeFileSync(join(own, "HEAD"), "ref: refs/heads/joel/fix\n");

			expect(oddAt(repo)).toBe(own);
			expect(wordsOf(repo)).toMatch(
				/the branch git's entry at .* has its HEAD on/,
			);
		},
	);

	it("finds a link at the repository's packed refs leading to a fifo", () => {
		const { repo, own, tree } = layout("linked-packed-fifo");
		const fifo = join(root, "packed-fifo");
		writers.push(lateWriter(fifo, "# pack-refs\n"));
		symlinkSync(fifo, join(repo, "packed-refs"));
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "commondir"), "../..\n");
		writeFileSync(join(own, "HEAD"), ON_MAIN);

		expect(oddAt(repo)).toBe(own);
		expect(wordsOf(repo)).toMatch(/the packed refs git reads for its entry/);
	});

	it.each([
		["a link to a link to a fifo", "chain"],
		["a link to a folder", "folder"],
	])(
		"finds the repository's packed refs as %s, which is no plain file",
		(_, reached) => {
			// Only a plain file at the link's end passes, however it is reached.
			const { repo, own, tree } = layout(`linked-packed-${reached}`);
			const end = join(root, `packed-end-${reached}`);
			if (reached === "chain") {
				const fifo = join(root, "packed-chain-fifo");
				writers.push(lateWriter(fifo, "# pack-refs\n"));
				symlinkSync(fifo, end);
			} else mkdirSync(end, { recursive: true });
			symlinkSync(end, join(repo, "packed-refs"));
			writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
			writeFileSync(join(own, "commondir"), "../..\n");
			writeFileSync(join(own, "HEAD"), ON_MAIN);

			expect(oddAt(repo)).toBe(own);
		},
	);

	it("leaves the repository's packed refs unread, whatever lines they hold", () => {
		// A line git's packed refs can't read fails git rather than holding
		// it, and moving them aside would hide every packed branch.
		const { repo, own, tree } = layout("packed-ref-line");
		writeFileSync(join(repo, "packed-refs"), "ref: refs/heads/other\n");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "commondir"), "../..\n");
		writeFileSync(join(own, "HEAD"), ON_MAIN);

		expect(oddAt(repo)).toBeUndefined();
	});

	it("finds a fifo at the repository's packed refs an entry's branch is read from", () => {
		const { repo, own, tree } = layout("odd-common-packed");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "commondir"), "../..\n");
		writeFileSync(join(own, "HEAD"), ON_MAIN);
		writers.push(lateWriter(join(repo, "packed-refs"), "# pack-refs\n"));

		expect(oddAt(repo)).toBe(own);
		expect(wordsOf(repo), "its own words, naming packed-refs").toMatch(
			/the packed refs git reads for its entry at .* move that packed-refs aside/,
		);
		expect(wordsOf(repo), "the branch, being sound, is left").not.toMatch(
			/the branch git's entry/,
		);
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

		expect(oddAt(repo), "every entry, for a listing").toBe(own);
		expect(wordsOf(repo)).toMatch(
			/says, in its commondir, something other than the \.\.\/\.\. git writes.*write \.\.\/\.\. into/,
		);
		expect(wordsOf(repo), "the folder it chose isn't repeated").not.toContain(
			elsewhere,
		);
	});

	it.each([
		["a leading space", " ../..\n"],
		["a way round through a folder of its own", "x/../../..\n"],
		["a whole path that isn't the repository's", "/elsewhere\n"],
		["the repository's path with more after it", "<repo>x\n"],
		["the folder above the repository", "<above>\n"],
		["the repository's path with two slashes after it", "<repo>//\n"],
	])(
		"takes a commondir saying %s as naming another folder, as git may read it",
		(_, written) => {
			// Git reads the folder physically, past a link the tree chose, so any
			// text but the repository's own is judged, never followed.
			const { repo, own, tree } = layout("odd-common-text");
			const said = written
				.replace("<repo>", repo)
				.replace("<above>", dirname(repo));
			writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
			writeFileSync(join(own, "commondir"), said);
			writeFileSync(join(own, "HEAD"), ON_MAIN);

			expect(oddAt(repo)).toBe(own);
		},
	);

	it.each([
		["", "as git writes it"],
		["/", "with a trailing slash, as libgit2 may write it"],
	])(
		"takes a commondir naming the repository's folder by its whole path%s, %s",
		(slash) => {
			const { repo, own, tree } = layout("whole-common");
			writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
			writeFileSync(join(own, "commondir"), `${repo}${slash}\n`);
			writeFileSync(join(own, "HEAD"), ON_MAIN);

			expect(oddAt(repo)).toBeUndefined();

			// Taken as the common folder, so the branch is judged there, not in
			// the entry as one naming none would be.
			mkdirSync(join(repo, "refs", "heads"), { recursive: true });
			writers.push(
				lateWriter(join(repo, "refs", "heads", "main"), `${"0".repeat(40)}\n`),
			);

			expect(oddAt(repo), "its branch, read from the repository").toBe(own);
		},
	);

	it("leaves to git a repository whose refs and packed refs are links to a store", () => {
		// A git-new-workdir checkout keeps its refs as links to the one it was
		// made from: the person's layout, which no tree wrote.
		const { repo, own, tree } = layout("new-workdir");
		const store = join(root, "store");
		mkdirSync(join(store, "refs", "heads"), { recursive: true });
		writeFileSync(join(store, "refs", "heads", "main"), `${"c".repeat(40)}\n`);
		writeFileSync(join(store, "packed-refs"), "# pack-refs\n");
		rmSync(join(repo, "refs"), { recursive: true, force: true });
		symlinkSync(join(store, "refs"), join(repo, "refs"));
		symlinkSync(join(store, "packed-refs"), join(repo, "packed-refs"));
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "commondir"), "../..\n");
		writeFileSync(join(own, "HEAD"), ON_MAIN);

		expect(oddAt(repo)).toBeUndefined();
	});

	it.each(["refs", "refs/heads", "refs/heads/joel"])(
		"refuses an entry whose branch is reached through %s linked in its own refs",
		(linked) => {
			// A look at the branch follows each folder on its way, and a link the
			// tree made there may lead to a mount that never answers.
			const { repo, own, tree } = linkedOnTheWay("linked-own", linked, true);
			writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
			writeFileSync(join(own, "HEAD"), "ref: refs/heads/joel/fix\n");

			expect(oddAt(repo)).toBe(own);
			expect(wordsOf(repo)).toMatch(
				/the branch git's entry at .* has its HEAD on/,
			);
		},
	);

	it("refuses an entry whose rebase folder is a link, naming the folder", () => {
		const { repo, own, tree } = layout("linked-rebase");
		const outside = join(root, "outside-rebase");
		mkdirSync(outside, { recursive: true });
		writeFileSync(join(outside, "head-name"), "refs/heads/main\n");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "HEAD"), ON_MAIN);
		symlinkSync(outside, join(own, "rebase-merge"));

		expect(oddAt(repo)).toBe(own);
		expect(wordsOf(repo)).toMatch(
			/holds its rebase-merge as something other.*move that entry's rebase-merge aside/,
		);
	});

	it("names a commondir that is a folder as its commondir, never as unread for now", () => {
		// A read here that fails for good fails git too, so its words say the
		// file to move rather than to ask again in a moment.
		const { repo, own, tree } = layout("folder-common");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		mkdirSync(join(own, "commondir"));
		writeFileSync(join(own, "HEAD"), ON_MAIN);

		expect(oddAt(repo)).toBe(own);
		expect(wordsOf(repo)).toMatch(/holds its commondir as something other/);
		expect(wordsOf(repo)).not.toMatch(/ask again in a moment/);
	});

	it.each([
		["HEAD", ON_MAIN],
		["commondir", "../..\n"],
	])(
		"says to ask again first, then to mend, of an entry whose %s is still empty",
		(file, whole) => {
			// A worktree add beside this one writes each file in turn, so for a
			// moment one is empty, and whole once asked again; one left empty for
			// good is mended by hand, so the words say both.
			const { repo, own, tree } = layout("being-made");
			writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
			writeFileSync(join(own, "commondir"), "../..\n");
			writeFileSync(join(own, "HEAD"), ON_MAIN);
			writeFileSync(join(own, file), "");

			expect(oddAt(repo)).toBe(own);
			expect(wordsOf(repo)).toMatch(
				/if a worktree is being cut beside it, ask again in a moment; otherwise write .* by hand/,
			);

			writeFileSync(join(own, file), whole);

			expect(oddAt(repo), "whole, once written").toBeUndefined();
		},
	);

	it("takes a commondir of ../.. ending a Windows line as git's own", () => {
		const { repo, own, tree } = layout("crlf-common");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "commondir"), "../..\r\n");
		writeFileSync(join(own, "HEAD"), "ref: refs/heads/main\n");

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

		expect(oddAt(repo), "its branch, read from the entry").toBe(own);
	});

	it("finds a fifo packed-refs in an entry that names no common folder", () => {
		const { repo, own, tree } = layout("odd-packed");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "HEAD"), "ref: refs/heads/main\n");
		writers.push(lateWriter(join(own, "packed-refs"), "# pack-refs\n"));

		expect(oddAt(repo)).toBe(own);
		expect(wordsOf(repo)).toMatch(/holds its packed-refs as something other/);
	});

	it("finds no odd lock where each is a plain file or none", () => {
		const { repo, own, tree } = layout("plain-lock");
		writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
		writeFileSync(join(own, "locked"), "on a drive away\n");
		// The common folder as git writes it, whose shared refs are the
		// repository's own and so aren't looked at.
		writeFileSync(join(own, "commondir"), "../..\n");
		writeFileSync(join(own, "HEAD"), ON_MAIN);
		mkdirSync(join(repo, "refs", "heads"), { recursive: true });
		writeFileSync(join(repo, "refs", "heads", "main"), `${"c".repeat(40)}\n`);
		writeFileSync(join(repo, "packed-refs"), "# pack-refs with: peeled\n");
		mkdirSync(join(repo, "worktrees", "unlocked"));

		expect(oddLockIn(repo)).toBeUndefined();
		expect(oddLockIn(repo, tree)).toBeUndefined();
	});
});
