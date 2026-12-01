/**
 * Judging a worktree entry before git reads it, so git is never asked
 * of one holding a file it would wait on.
 *
 * Whatever ran in a tree can write its own entry, and a fenced command
 * a repository's refs, so each case plants an entry beside a repository,
 * as git writes one or as git never would, and asks what is found. A
 * fifo's writer here is late and says what a good file would, so a read
 * that waits is slow rather than held for good.
 */
import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { oddLockIn, oddLockWords } from "../../../lib/core/work/odd-entries.ts";
import { type LateWriter, lateWriter } from "../../support/late-writer.ts";

let root = "";
const writers: LateWriter[] = [];

beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), "odd-entries-")));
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

describe("judging an entry before git reads it", () => {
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

	it.each([
		["first", "0-stray"],
		["last", "stray"],
	])(
		"finds a fifo HEAD made %s in an entry holding more names than it lists",
		(when, kind) => {
			// Past its bound, an entry's listing gives way to looking at each name
			// alone, which still finds what git would wait on. A listing cut at
			// the bound rather than given up leaves HEAD out only where it lists
			// past the first thousand names: HEAD made first follows strays
			// named to sort before it, for a file system listing by name, and
			// HEAD made last follows the rest, for one listing by when.
			const { repo, own, tree } = layout("wide");
			writeFileSync(join(own, "gitdir"), `${join(tree, ".git")}\n`);
			if (when === "first")
				writers.push(lateWriter(join(own, "HEAD"), ON_MAIN));
			for (const at of Array.from({ length: 3_000 }, (_, index) => index)) {
				writeFileSync(join(own, `${kind}-${at}`), "");
			}
			if (when === "last") writers.push(lateWriter(join(own, "HEAD"), ON_MAIN));

			expect(oddAt(repo), "the wide entry's HEAD").toBe(own);
		},
	);

	it.each([
		["first", "e-0"],
		["last", "e-5"],
	])(
		"finds an entry on a fifo branch made %s among entries on a sound one, in one call",
		(when, fifoName) => {
			// What a branch reads in the repository's refs is judged once a call
			// for each branch, so a sound branch's answer is never another's. A
			// sound entry judged first shows a memo keyed wrongly, so the entry on
			// the fifo is made first and last, under names apart, for a file
			// system listing by when or by name.
			const { repo } = layout("held");
			rmSync(join(repo, "worktrees", "held"), { recursive: true });
			const onBranch = (name: string, branch: string) => {
				const own = join(repo, "worktrees", name);
				mkdirSync(own, { recursive: true });
				writeFileSync(join(own, "HEAD"), `ref: refs/heads/${branch}\n`);
				writeFileSync(join(own, "commondir"), "../..\n");
				writeFileSync(join(own, "gitdir"), `${join(root, name)}\n`);
				return own;
			};
			const sound = ["e-0", "e-1", "e-2", "e-3", "e-4", "e-5"].filter(
				(name) => name !== fifoName,
			);
			const onFifo = when === "first" ? onBranch(fifoName, "joel/fix") : "";
			for (const name of sound) onBranch(name, "main");
			const held = when === "last" ? onBranch(fifoName, "joel/fix") : onFifo;
			mkdirSync(join(repo, "refs", "heads", "joel"), { recursive: true });
			writeFileSync(join(repo, "refs", "heads", "main"), `${"c".repeat(40)}\n`);
			writers.push(
				lateWriter(join(repo, "refs", "heads", "joel", "fix"), ON_MAIN),
			);

			expect(oddAt(repo), "the entry on the fifo branch").toBe(held);
		},
	);

	it("refuses a branch made a fifo after a call that found it sound", () => {
		// Nothing judged is kept from one call to the next.
		const { repo, own } = layout("later");
		writeFileSync(join(own, "HEAD"), "ref: refs/heads/main\n");
		writeFileSync(join(own, "commondir"), "../..\n");
		writeFileSync(join(own, "gitdir"), `${join(root, "later")}\n`);
		mkdirSync(join(repo, "refs", "heads"), { recursive: true });
		const branch = join(repo, "refs", "heads", "main");
		writeFileSync(branch, `${"c".repeat(40)}\n`);

		expect(oddAt(repo), "the sound branch").toBeUndefined();
		rmSync(branch);
		writers.push(lateWriter(branch, `${"c".repeat(40)}\n`));
		expect(oddAt(repo), "the branch made a fifo").toBe(own);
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
