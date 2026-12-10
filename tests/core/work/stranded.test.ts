/**
 * The trees standing where the broker cuts them that nothing can use,
 * against real folders and, where a cut is the claim, real git.
 *
 * Long because finding, splitting, setting aside and cutting again are
 * one sweep's four steps, each case building its trees through the
 * fixtures at the top, which a split would copy into every file
 * without making a case easier to find.
 */

import { execFile } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	readlinkSync,
	realpathSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../lib/core/exec/index.ts";
import { createTreeMemory } from "../../../lib/core/work/memory.ts";
import { readPlain } from "../../../lib/core/work/plain-file.ts";
import { createGitTreeProvider } from "../../../lib/core/work/providers/git.ts";
import {
	CANT_SAY,
	CUT_GRACE_MS,
	HAND_LOCKED,
	oneLine,
	plainWords,
	type StrandedRecords,
	StuckAside,
	setAside,
	setAsideWhole,
	splitStranded,
	strandedDir,
	strandedTrees,
	WORKED_IN,
} from "../../../lib/core/work/stranded.ts";
import { type TreeRequest, treeIdentity } from "../../../lib/core/work/tree.ts";
import {
	checkoutGitFolder,
	cutRunning,
	handLocked,
	handLockedIn,
	LOCK_STALE_MS,
	lockState,
	lockUnseen,
} from "../../../lib/core/work/tree-entries.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";
import {
	LATE_MS,
	type LateWriter,
	lateWriter,
	timed,
} from "../../support/late-writer.ts";

/** What the guard says of a tree whose repository it doesn't guard. */
const REFUSED = "it is a worktree of a repository the fence doesn't guard.";

let root = "";
let trees = "";
beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), "stranded-")));
	trees = join(root, "work", "trees");
	mkdirSync(trees, { recursive: true });
});
const writers: LateWriter[] = [];
afterEach(() => {
	for (const writer of writers.splice(0)) writer.stop();
	rmSync(root, { recursive: true, force: true });
});

/** A worktree's folder whose `.git` file names `gitDir`. */
function treeNaming(name: string, gitDir: string): string {
	const path = join(trees, name);
	mkdirSync(path);
	writeFileSync(join(path, ".git"), `gitdir: ${gitDir}\n`);
	writeFileSync(join(path, "notes.md"), "written by a reader\n");
	return path;
}

/** A git folder that is there, as a standing repository's would be. */
function standingGitDir(name: string): string {
	const repository = join(root, "elsewhere", ".git");
	const gitDir = join(repository, "worktrees", name);
	mkdirSync(gitDir, { recursive: true });
	mkdirSync(join(repository, "objects"), { recursive: true });
	return gitDir;
}

describe("strandedTrees", () => {
	it("names a tree nothing holds that git is refused in, with the refusal", () => {
		const path = treeNaming("snapshot-a", standingGitDir("snapshot-a"));

		expect(
			strandedTrees({ dir: trees, kept: new Set(), refusal: () => REFUSED }),
		).toEqual([{ path, why: REFUSED }]);
	});

	it("names a tree whose git folder is gone, without the path it names", () => {
		// The path in a `.git` file is anybody's to write, so it isn't said.
		const gone = join(root, "deleted-clone", ".git", "worktrees", "b");
		const path = treeNaming("snapshot-b", gone);

		expect(
			strandedTrees({ dir: trees, kept: new Set(), refusal: () => undefined }),
		).toEqual([{ path, why: "the git folder its .git file names is gone" }]);
	});

	it("leaves out a tree git reads", () => {
		treeNaming("snapshot-c", standingGitDir("snapshot-c"));

		expect(
			strandedTrees({ dir: trees, kept: new Set(), refusal: () => undefined }),
		).toEqual([]);
	});

	it("leaves out a tree something holds, whatever git says of it", () => {
		// Held by its real path, and listed through a link to the trees'
		// folder, so only a listing that resolves links matches the two.
		const path = treeNaming("snapshot-d", standingGitDir("snapshot-d"));
		const linked = join(root, "linked-trees");
		symlinkSync(trees, linked);

		expect(
			strandedTrees({
				dir: linked,
				kept: new Set([path]),
				refusal: () => REFUSED,
			}),
		).toEqual([]);
	});

	it("says what git said as one plain line, cut short when long", () => {
		const path = treeNaming("snapshot-h", standingGitDir("snapshot-h"));
		const forged = `fatal: nope\n\u001b[2Jinjected ${"x".repeat(500)}`;

		const [found] = strandedTrees({
			dir: trees,
			kept: new Set(),
			refusal: () => forged,
		});

		expect(found?.path).toBe(path);
		expect(found?.why).toBe(plainWords(forged));
		expect(found?.why).toMatch(/^fatal: nope \[2Jinjected x+\.\.\.$/);
		expect(found?.why.length).toBe(203);
	});

	it("says back no mark that moves a reader's cursor or turns text", () => {
		// A C1 escape, a bidi override and a line separator, each of which
		// some terminal or reader acts on.
		const said = plainWords("a\u009b2Jb\u202ec\u2028d\u2066e");

		expect(said).toBe("a 2Jb c d e");
	});

	it("says a name back on one line and whole, where plain words would cut it", () => {
		const long = `/trees/${"deep/".repeat(60)}src`;

		expect(oneLine(`${long}\n\u202eforged`)).toBe(`${long} forged`);
		expect(plainWords(long)).toBe(`${long.slice(0, 200)}...`);
	});

	it("leaves out what is no worktree, and what the sweep is removing", () => {
		mkdirSync(join(trees, "no-git-here"));
		writeFileSync(join(trees, "check.log"), "a log beside the trees\n");
		treeNaming("snapshot-e.going-0a1b2c3d", standingGitDir("snapshot-e"));

		expect(
			strandedTrees({ dir: trees, kept: new Set(), refusal: () => REFUSED }),
		).toEqual([]);
	});

	it("finds none where no tree was ever cut", () => {
		expect(
			strandedTrees({
				dir: join(root, "never-made"),
				kept: new Set(),
				refusal: () => REFUSED,
			}),
		).toEqual([]);
	});
});

describe("splitStranded", () => {
	/** A stranded tree whose `.git` was written `ageMs` ago. */
	function aged(name: string, ageMs: number): string {
		const path = treeNaming(name, standingGitDir(name));
		const at = (Date.now() - ageMs) / 1000;
		utimesSync(join(path, ".git"), at, at);
		return path;
	}
	const LONG_AGO = 2 * CUT_GRACE_MS;
	const nobody = async () => new Set<string>();

	it("frees a tree nothing makes or works in", async () => {
		const path = aged("snapshot-i", LONG_AGO);

		const split = await splitStranded([{ path, why: REFUSED }], {
			busyAmong: nobody,
		});

		expect(split).toEqual({ free: [{ path, why: REFUSED }], kept: [] });
	});

	it("keeps a tree a process works in, saying so", async () => {
		// Listed through a link, while the machine names the real path, as
		// the kernel does, so only a split that resolves links keeps it.
		const path = aged("snapshot-j", LONG_AGO);
		const linked = join(root, "linked-trees");
		symlinkSync(trees, linked);
		const listed = join(linked, "snapshot-j");

		const split = await splitStranded([{ path: listed, why: REFUSED }], {
			busyAmong: async () => new Set([path]),
		});

		expect(split).toEqual({
			free: [],
			kept: [{ path: listed, why: WORKED_IN }],
		});
	});

	it("frees a tree its machine names no process in", async () => {
		const path = aged("snapshot-q", LONG_AGO);
		const other = aged("snapshot-r", LONG_AGO);

		const split = await splitStranded(
			[
				{ path, why: REFUSED },
				{ path: other, why: REFUSED },
			],
			{ busyAmong: async () => new Set([other]) },
		);

		expect(split).toEqual({
			free: [{ path, why: REFUSED }],
			kept: [{ path: other, why: WORKED_IN }],
		});
	});

	it("keeps every tree where the machine can't say what works in it", async () => {
		const path = aged("snapshot-k", LONG_AGO);

		const split = await splitStranded([{ path, why: REFUSED }], {});

		expect(split).toEqual({ free: [], kept: [{ path, why: CANT_SAY }] });
	});

	it("keeps a tree git marks locked, as it does while a cut runs", async () => {
		const gitDir = standingGitDir("snapshot-l");
		const path = treeNaming("snapshot-l", gitDir);
		const at = (Date.now() - LONG_AGO) / 1000;
		utimesSync(join(path, ".git"), at, at);
		writeFileSync(join(gitDir, "locked"), "initializing\n");

		const split = await splitStranded([{ path, why: REFUSED }], {
			busyAmong: nobody,
		});

		expect(split.free).toEqual([]);
		expect(split.kept[0]?.why).toMatch(/git marks it locked/);
		// A process left running in the tree can keep that lock fresh.
		expect(split.kept[0]?.why).toMatch(
			/something still running in it may be writing the lock/,
		);
	});

	it("frees a tree whose lock a killed cut left long ago", async () => {
		// A cut killed outright never takes its lock away, and a lock read
		// as running for ever would keep the tree for ever.
		const gitDir = standingGitDir("snapshot-s");
		const path = treeNaming("snapshot-s", gitDir);
		const at = (Date.now() - 2 * LOCK_STALE_MS) / 1000;
		utimesSync(join(path, ".git"), at, at);
		writeFileSync(join(gitDir, "locked"), "initializing\n");
		utimesSync(join(gitDir, "locked"), at, at);

		const split = await splitStranded([{ path, why: REFUSED }], {
			busyAmong: nobody,
		});

		expect(cutRunning(path), "the lock is long past").toBe(false);
		expect(split).toEqual({ free: [{ path, why: REFUSED }], kept: [] });
	});

	it("keeps a tree somebody locked by hand, however old", async () => {
		// A re-cut never forgets a hand lock, so setting the tree aside
		// would only leave its name uncuttable.
		const gitDir = standingGitDir("snapshot-h");
		const path = treeNaming("snapshot-h", gitDir);
		const at = (Date.now() - 2 * LOCK_STALE_MS) / 1000;
		utimesSync(join(path, ".git"), at, at);
		writeFileSync(join(gitDir, "locked"), "on a drive away\n");
		utimesSync(join(gitDir, "locked"), at, at);

		const split = await splitStranded([{ path, why: REFUSED }], {
			busyAmong: nobody,
		});

		expect(split.free).toEqual([]);
		expect(split.kept[0]?.why).toBe(HAND_LOCKED);
	});

	it("sets aside a tree nothing holds whose repository isn't there", async () => {
		// Its clone may be gone for good, or moved, or on a volume not
		// mounted, which nothing here can tell apart; release keeps one its
		// session holds for a repair, but one nothing holds is set aside
		// whole, its `.git` kept, so its name can be cut again.
		const path = treeNaming(
			"snapshot-v",
			join(root, "unmounted", ".git", "worktrees", "snapshot-v"),
		);
		const at = (Date.now() - LONG_AGO) / 1000;
		utimesSync(join(path, ".git"), at, at);

		const split = await splitStranded([{ path, why: REFUSED }], {
			busyAmong: nobody,
		});

		expect(split).toEqual({ free: [{ path, why: REFUSED }], kept: [] });
	});

	it("frees a tree whose entry went from a repository that stands", async () => {
		// Pruned or removed: no repair brings the entry back.
		const repository = join(root, "pruned", ".git");
		mkdirSync(join(repository, "objects"), { recursive: true });
		const path = treeNaming(
			"snapshot-w",
			join(repository, "worktrees", "snapshot-w"),
		);
		const at = (Date.now() - LONG_AGO) / 1000;
		utimesSync(join(path, ".git"), at, at);

		const split = await splitStranded([{ path, why: REFUSED }], {
			busyAmong: nobody,
		});

		expect(split).toEqual({ free: [{ path, why: REFUSED }], kept: [] });
	});

	it("keeps an old cut's lock git wrote in French, saying a cut may have", async () => {
		// A cut killed before git was told English left its reason translated,
		// which reads as no cut's, so the reason kept says a cut may have.
		const gitDir = standingGitDir("snapshot-f");
		const path = treeNaming("snapshot-f", gitDir);
		const at = (Date.now() - 2 * LOCK_STALE_MS) / 1000;
		utimesSync(join(path, ".git"), at, at);
		writeFileSync(join(gitDir, "locked"), "initialisation\n");
		utimesSync(join(gitDir, "locked"), at, at);

		const split = await splitStranded([{ path, why: REFUSED }], {
			busyAmong: nobody,
		});

		expect(split.free).toEqual([]);
		expect(split.kept[0]?.why).toContain(
			"a cut killed before git here was told English",
		);
	});

	it("reads a fifo where a lock should be as a hand lock, never waiting", async () => {
		// What ran in the tree chooses where its `.git` points, and a read
		// waiting on a fifo's writer would hold reclaim for good. One that
		// waits takes as long as the writer is late, and reads a cut's word.
		// Git writes no fifo, so it's no cut running, which would only say
		// to ask again in a minute for as long as it stands.
		const gitDir = standingGitDir("snapshot-p");
		const path = treeNaming("snapshot-p", gitDir);
		const at = (Date.now() - LONG_AGO) / 1000;
		utimesSync(join(path, ".git"), at, at);
		writers.push(lateWriter(join(gitDir, "locked"), "initializing"));

		const started = performance.now();
		const split = await splitStranded([{ path, why: REFUSED }], {
			busyAmong: nobody,
		});

		expect(performance.now() - started, "no read waited").toBeLessThan(
			LATE_MS / 2,
		);
		expect(split.kept[0]?.why).toBe(HAND_LOCKED);
		expect(cutRunning(path), "a fifo is no cut's lock").toBe(false);
	});

	it("reads a link where a lock should be as a hand lock", async () => {
		// Git writes no link either, though the file it leads to says a
		// cut's word.
		const gitDir = standingGitDir("snapshot-k");
		const path = treeNaming("snapshot-k", gitDir);
		const at = (Date.now() - LONG_AGO) / 1000;
		utimesSync(join(path, ".git"), at, at);
		writeFileSync(join(root, "cut-word"), "initializing\n");
		symlinkSync(join(root, "cut-word"), join(gitDir, "locked"));

		const split = await splitStranded([{ path, why: REFUSED }], {
			busyAmong: nobody,
		});

		expect(split.kept[0]?.why).toBe(HAND_LOCKED);
		expect(cutRunning(path), "a link is no cut's lock").toBe(false);
	});

	it("reads a folder where a lock should be as a hand lock", async () => {
		// Git writes no folder there either, and one can't be read as a word.
		const gitDir = standingGitDir("snapshot-d");
		const path = treeNaming("snapshot-d", gitDir);
		const at = (Date.now() - LONG_AGO) / 1000;
		utimesSync(join(path, ".git"), at, at);
		mkdirSync(join(gitDir, "locked"));

		const split = await splitStranded([{ path, why: REFUSED }], {
			busyAmong: nobody,
		});

		expect(split.kept[0]?.why).toBe(HAND_LOCKED);
		expect(cutRunning(path), "a folder is no cut's lock").toBe(false);
	});

	it("finds a clone's lock whichever of two entries naming the tree holds it", () => {
		// Git leaves a second entry naming the tree when its folder is cut
		// again after a move by hand, and one unlocked must hide no lock,
		// whichever git lists first.
		const clone = join(root, "two", ".git");
		const path = treeNaming("snapshot-two", join(root, "gone", "snapshot-two"));
		for (const name of ["a", "b"]) {
			const entry = join(clone, "worktrees", name);
			mkdirSync(entry, { recursive: true });
			writeFileSync(join(entry, "gitdir"), `${join(path, ".git")}\n`);
		}
		writeFileSync(join(clone, "worktrees", "b", "locked"), "initializing\n");

		expect(handLockedIn(clone, path), "neither, one a cut's").toBe(false);

		rmSync(join(clone, "worktrees", "b", "locked"));

		writeFileSync(join(clone, "worktrees", "a", "locked"), "on a drive\n");

		expect(handLockedIn(clone, path), "the first locked").toBe(true);

		rmSync(join(clone, "worktrees", "a", "locked"));
		writeFileSync(join(clone, "worktrees", "b", "locked"), "on a drive\n");

		expect(handLockedIn(clone, path), "the second locked").toBe(true);
	});

	it("reads a link to nothing where a lock should be as a hand lock", async () => {
		// Asking whether the lock exists through the link would say no,
		// and set aside a tree somebody locked.
		const gitDir = standingGitDir("snapshot-n");
		const path = treeNaming("snapshot-n", gitDir);
		const at = (Date.now() - LONG_AGO) / 1000;
		utimesSync(join(path, ".git"), at, at);
		symlinkSync(join(root, "nothing-here"), join(gitDir, "locked"));

		const split = await splitStranded([{ path, why: REFUSED }], {
			busyAmong: nobody,
		});

		expect(split.free).toEqual([]);
		expect(split.kept[0]?.why).toBe(HAND_LOCKED);
	});

	it.skipIf(process.getuid?.() === 0)(
		"keeps a tree whose entry it may not look in, saying so rather than that it is locked",
		async () => {
			// Read as nothing there, a lock git can't be asked about would let
			// reclaim set aside a tree somebody locked; read as a hand lock,
			// it would send Joel to an unlock with nothing to take away.
			const gitDir = standingGitDir("snapshot-x");
			const path = treeNaming("snapshot-x", gitDir);
			chmodSync(gitDir, 0o600);
			try {
				expect(handLocked(path), "kept, as a lock may stand").toBe(true);
				expect(lockUnseen(path)).toBe("EACCES");
				const split = await splitStranded([{ path, why: REFUSED }], {
					busyAmong: nobody,
				});
				expect(split.kept[0]?.why).toMatch(
					/couldn't be looked at \(EACCES\), so whether it is locked can't be told/,
				);
				expect(split.kept[0]?.why).not.toContain("git worktree unlock");
			} finally {
				chmodSync(gitDir, 0o700);
			}
		},
	);

	it.skipIf(process.getuid?.() === 0)(
		"keeps a tree whose .git won't read, as one whose lock can't be looked at",
		async () => {
			// Read as naming no entry, a .git that fails to read, as one does
			// with too many files open, would let a tree somebody locked be moved.
			const gitDir = standingGitDir("snapshot-g");
			const path = treeNaming("snapshot-g", gitDir);
			writeFileSync(join(gitDir, "locked"), "on a drive\n");
			const dotGit = join(path, ".git");
			chmodSync(dotGit, 0o000);
			try {
				expect(handLocked(path), "kept, as a lock may stand").toBe(true);
				expect(lockUnseen(path)).toBe("EACCES");
				expect(lockState(path)).toEqual({
					kind: "unseen",
					code: "EACCES",
					of: "git file",
				});
				const split = await splitStranded([{ path, why: REFUSED }], {
					busyAmong: nobody,
				});
				// Its entry reads fine, so that isn't where it sends anyone.
				expect(split.kept[0]?.why).toMatch(
					/its \.git couldn't be read \(EACCES\)/,
				);
				expect(split.kept[0]?.why).not.toContain("git's entry");
			} finally {
				chmodSync(dotGit, 0o600);
			}
		},
	);

	it.skipIf(process.getuid?.() === 0)(
		"keeps a tree whose plain lock won't read, saying so rather than that it is locked by hand",
		async () => {
			// A lock that fails to read, as one does with too many files open,
			// may be a cut's still running, so unlocking it by hand is wrong.
			const gitDir = standingGitDir("snapshot-x");
			const path = treeNaming("snapshot-x", gitDir);
			const lock = join(gitDir, "locked");
			writeFileSync(lock, "initializing\n");
			chmodSync(lock, 0o000);
			try {
				expect(handLocked(path), "kept, as a lock stands").toBe(true);
				expect(lockUnseen(path)).toBe("EACCES");
				const split = await splitStranded([{ path, why: REFUSED }], {
					busyAmong: nobody,
				});
				expect(split.kept[0]?.why).toMatch(/couldn't be looked at \(EACCES\)/);
				expect(split.kept[0]?.why).not.toBe(HAND_LOCKED);
			} finally {
				chmodSync(lock, 0o600);
			}
		},
	);

	it("reads no git folder from a fifo where a tree's .git should be", async () => {
		// A read that waits takes as long as the writer is late, and gets a
		// `.git` naming a hand lock.
		const gitDir = standingGitDir("snapshot-g");
		writeFileSync(join(gitDir, "locked"), "on a drive away\n");
		const path = join(trees, "snapshot-g");
		mkdirSync(path);
		writers.push(lateWriter(join(path, ".git"), `gitdir: ${gitDir}\n`));

		const started = performance.now();
		const split = await splitStranded([{ path, why: REFUSED }], {
			busyAmong: nobody,
		});

		expect(performance.now() - started, "no read waited").toBeLessThan(
			LATE_MS / 2,
		);
		expect(split.kept[0]?.why).toMatch(/cut in the last ten minutes/);
	});

	it("reads a fresh hand lock as no cut running", () => {
		const gitDir = standingGitDir("snapshot-f");
		const path = treeNaming("snapshot-f", gitDir);
		writeFileSync(join(gitDir, "locked"), "");

		expect(cutRunning(path), "a hand lock is no cut running").toBe(false);
	});

	it("keeps a tree cut lately, whose record may not be written yet", async () => {
		const path = aged("snapshot-m", CUT_GRACE_MS / 2);

		const split = await splitStranded([{ path, why: REFUSED }], {
			busyAmong: nobody,
		});

		expect(split.free).toEqual([]);
		expect(split.kept[0]?.why).toMatch(/cut in the last ten minutes/);
	});
});

/** Records naming `recorded`, whose lock lets a take run when `spent`. */
function recordsOf(recorded: string, spent: boolean) {
	const asked: string[] = [];
	const records: StrandedRecords = {
		recall: () => [{ path: recorded }],
		whileUnheld: async (path, take) => {
			asked.push(path);
			return spent && (await take()) ? { path } : undefined;
		},
	};
	return { records, asked };
}

describe("setAside", () => {
	it("moves each tree whole beside the trees' folder, freeing its name", async () => {
		const path = treeNaming("snapshot-f", standingGitDir("snapshot-f"));
		const into = strandedDir(trees);

		const [moved] = await setAside([{ path, why: REFUSED }], { into });

		expect(into).toBe(join(dirname(trees), "stranded"));
		expect(moved?.kind).toBe("set-aside");
		const aside = moved?.kind === "set-aside" ? moved.aside : "";
		expect(dirname(aside)).toBe(into);
		expect(existsSync(path), "its name is free to cut again").toBe(false);
		expect(
			readFileSync(join(aside, "notes.md"), "utf8"),
			"every file it held goes with it",
		).toBe("written by a reader\n");
		expect(
			existsSync(join(aside, ".git")),
			"it no longer names git's entry",
		).toBe(false);
		expect(readFileSync(join(aside, ".git-was"), "utf8")).toContain("gitdir:");
	});

	it("refuses a tree that is a link, leaving the link and what it names", async () => {
		const real = treeNaming("snapshot-real", standingGitDir("snapshot-real"));
		const path = join(trees, "snapshot-linked");
		symlinkSync(real, path);

		const [linked] = await setAside([{ path, why: REFUSED }], {
			into: strandedDir(trees),
		});

		expect(linked?.kind).toBe("refused");
		expect(readlinkSync(path), "the link stays").toBe(real);
		expect(existsSync(join(real, ".git")), "what it names keeps its .git").toBe(
			true,
		);
	});

	it("puts a tree back where it was when its .git can't be parted", () => {
		const path = treeNaming("snapshot-stuck", standingGitDir("snapshot-stuck"));
		const into = strandedDir(trees);

		expect(() =>
			setAsideWhole(path, into, () => {
				throw new Error("EBUSY: resource busy");
			}),
		).toThrow(/EBUSY/);
		expect(readFileSync(join(path, ".git"), "utf8")).toContain("gitdir:");
		expect(readdirSync(into), "nothing is left aside").toEqual([]);
	});

	it("says where a tree stands when it can be neither parted nor put back", () => {
		const path = treeNaming("snapshot-held", standingGitDir("snapshot-held"));
		const into = strandedDir(trees);

		let thrown: unknown;
		try {
			setAsideWhole(path, into, () => {
				// Something takes the name back before it can go back.
				mkdirSync(path);
				writeFileSync(join(path, "new"), "a new cut\n");
				throw new Error("EBUSY: resource busy");
			});
		} catch (error) {
			thrown = error;
		}

		if (!(thrown instanceof StuckAside)) throw thrown;
		expect(dirname(thrown.aside)).toBe(into);
		expect(readFileSync(join(thrown.aside, "notes.md"), "utf8")).toBe(
			"written by a reader\n",
		);
		expect(
			thrown.message.startsWith(`It is at ${thrown.aside}`),
			`the message opens with where the tree stands: ${thrown.message}`,
		).toBe(true);
		expect(thrown.reasons).toContain("EBUSY");
	});

	it("says a tree another reclaim took as it was asked about is gone", async () => {
		const path = treeNaming("snapshot-raced", standingGitDir("snapshot-raced"));
		const records: StrandedRecords = {
			recall: () => [{ path }],
			whileUnheld: async (_at, take) => {
				// The other reclaim moves it in the moment before this one.
				rmSync(path, { recursive: true, force: true });
				return (await take()) ? {} : undefined;
			},
		};

		const [raced] = await setAside([{ path, why: REFUSED }], {
			into: strandedDir(trees),
			records,
		});

		expect(raced?.kind).toBe("gone");
	});

	it("says a tree went before its turn and goes on with the rest", async () => {
		// Another reclaim or the sweep may take one first.
		const missing = join(trees, "snapshot-gone-already");
		const path = treeNaming("snapshot-g", standingGitDir("snapshot-g"));

		const done = await setAside(
			[
				{ path: missing, why: REFUSED },
				{ path, why: REFUSED },
			],
			{ into: strandedDir(trees) },
		);

		expect(done.map((one) => one.kind)).toEqual(["gone", "set-aside"]);
	});

	it("says why a move was refused, leaving the tree where it was", async () => {
		const path = treeNaming("snapshot-n", standingGitDir("snapshot-n"));
		const into = strandedDir(trees);
		writeFileSync(into, "a file where the folder would go\n");

		const [done] = await setAside([{ path, why: REFUSED }], { into });

		expect(done?.kind).toBe("refused");
		expect(done?.kind === "refused" ? done.why : "").toMatch(/EEXIST|ENOTDIR/);
		expect(existsSync(path), "it stays where it was").toBe(true);
	});

	it("moves a recorded tree under its record's lock once its holders end", async () => {
		const path = treeNaming("snapshot-o", standingGitDir("snapshot-o"));
		const { records, asked } = recordsOf(path, true);

		const [moved] = await setAside([{ path, why: REFUSED }], {
			into: strandedDir(trees),
			records,
		});

		expect(asked, "asked under the record's lock").toEqual([path]);
		expect(moved?.kind).toBe("set-aside");
		expect(existsSync(path), "its name is free to cut again").toBe(false);
	});

	it("keeps a recorded tree a session may still hold", async () => {
		const path = treeNaming("snapshot-p", standingGitDir("snapshot-p"));
		const { records } = recordsOf(path, false);

		const [kept] = await setAside([{ path, why: REFUSED }], {
			into: strandedDir(trees),
			records,
		});

		expect(kept?.kind).toBe("kept");
		expect(kept?.kind === "kept" ? kept.why : "").toMatch(/may still hold/);
		expect(existsSync(path), "it stays where it was").toBe(true);
	});

	it("sets aside a tree the broker recorded for a session that ended", async () => {
		// The broker's own records, not a stand-in, so the lock and the
		// forgetting are the ones reclaim really takes.
		const path = treeNaming("snapshot-t", standingGitDir("snapshot-t"));
		const memory = createTreeMemory(join(root, "work", "cut"));
		memory.remember({
			identity: { key: "snapshot-t", shareable: true },
			path,
			providerId: "git",
			// Above the system's highest pid and of an earlier boot, so
			// nothing can be wearing it, in any pid namespace.
			owners: [{ pid: 0x7f_ff_ff_ff, startedAt: 1, bootId: "a boot before" }],
		});

		const [moved] = await setAside([{ path, why: REFUSED }], {
			into: strandedDir(trees),
			records: memory,
		});

		expect(moved?.kind).toBe("set-aside");
		expect(existsSync(path), "its name is free to cut again").toBe(false);
		expect(
			memory.recall().map((one) => one.path),
			"its record went with it",
		).toEqual([]);
	});

	it("forgets a stuck tree's record and says where it stands, whole", async () => {
		// A long name, so words cut short would lose the folder's.
		const key = `snapshot-${"s".repeat(150)}`;
		const path = treeNaming(key, standingGitDir(key));
		const memory = createTreeMemory(join(root, "work", "cut"));
		memory.remember({
			identity: { key, shareable: true },
			path,
			providerId: "git",
			// Of an earlier boot, so it has ended in any pid namespace.
			owners: [{ pid: 0x7f_ff_ff_ff, startedAt: 1, bootId: "a boot before" }],
		});

		const [moved] = await setAside([{ path, why: REFUSED }], {
			into: strandedDir(trees),
			records: memory,
			part: () => {
				// Something takes the name back before it can go back.
				mkdirSync(path);
				writeFileSync(join(path, "new"), "a new cut\n");
				throw new Error("EBUSY: resource busy");
			},
		});

		if (moved?.kind !== "stuck") throw new Error(`got ${moved?.kind}`);
		expect(dirname(moved.aside)).toBe(strandedDir(trees));
		expect(
			basename(moved.aside).startsWith(key),
			`the aside's name starts with the key: ${moved.aside}`,
		).toBe(true);
		expect(moved.why).toContain("EBUSY");
		expect(
			memory.recall().map((one) => one.path),
			"a kept record would name what stands there now",
		).toEqual([]);
	});

	it("keeps a tree the broker recorded for nobody it can name", async () => {
		// A record from before owners were written: nothing can say its
		// holder ended, so the tree stays.
		const path = treeNaming("snapshot-u", standingGitDir("snapshot-u"));
		const memory = createTreeMemory(join(root, "work", "cut"));
		memory.remember({
			identity: { key: "snapshot-u", shareable: true },
			path,
			providerId: "git",
		});

		const [kept] = await setAside([{ path, why: REFUSED }], {
			into: strandedDir(trees),
			records: memory,
		});

		expect(kept?.kind).toBe("kept");
		expect(existsSync(path), "it stays where it was").toBe(true);
	});
});

describe("a snapshot at a stranded tree's commit", () => {
	let source = "";
	let clone = "";
	afterEach(() => {
		disposeRepo(source);
		disposeRepo(clone);
	});

	/** Real git, but refused in `refusedIn` as the fence's guard refuses it. */
	function guarded(refusedIn: string): Exec {
		return (command, args) =>
			new Promise((done) => {
				if (args[0] === "-C" && args[1] === refusedIn) {
					done({ code: 126, stdout: "", stderr: REFUSED });
					return;
				}
				execFile(command, [...args], (error, stdout, stderr) =>
					done({
						code:
							error === null
								? 0
								: typeof error.code === "number"
									? error.code
									: 1,
						stdout: stdout ?? "",
						stderr: stderr ?? "",
					}),
				);
			});
	}

	it("is cut once the stranded tree is set aside", async () => {
		source = await freshRepo("stranded-source");
		clone = await freshRepo("stranded-clone");
		const commit = await git(source, "rev-parse", "HEAD");
		const request: TreeRequest = {
			intent: "snapshot",
			repo: { key: "github:o/r", localPath: source },
			purpose: "review",
			commit,
		};
		const path = join(trees, treeIdentity(request).key);
		// Cut from another clone, as a council's snapshot was, which this
		// checkout's git doesn't list and the guard won't run git in.
		await git(clone, "worktree", "add", "--detach", path, commit);
		const provider = createGitTreeProvider({
			exec: guarded(path),
			stateDir: trees,
			subvolumes: async () => false,
		});
		await expect(provider.ensure(request)).rejects.toThrow(
			"which git here won't read",
		);

		const stranded = strandedTrees({
			dir: trees,
			kept: new Set(),
			refusal: (at) => (at === path ? REFUSED : undefined),
		});
		expect(stranded.map((one) => one.path)).toEqual([path]);
		await setAside(stranded, { into: strandedDir(trees) });

		await expect(provider.ensure(request)).resolves.toEqual({ path });
		expect(await git(path, "rev-parse", "HEAD")).toBe(commit);
	});

	it("is cut again from the very clone that cut the stranded tree", async () => {
		// That clone still lists the tree it cut, by a folder now gone,
		// and git refuses the name until the entry is pruned.
		clone = await freshRepo("stranded-same-clone");
		const commit = await git(clone, "rev-parse", "HEAD");
		const request: TreeRequest = {
			intent: "snapshot",
			repo: { key: "github:o/r", localPath: clone },
			purpose: "review",
			commit,
		};
		const path = join(trees, treeIdentity(request).key);
		await git(clone, "worktree", "add", "--detach", path, commit);
		const provider = createGitTreeProvider({
			exec: guarded(path),
			stateDir: trees,
			subvolumes: async () => false,
		});
		// Another tree that clone cut, gone by other means, whose entry
		// is git's own prune's to forget rather than this cut's.
		const other = join(trees, "snapshot-other");
		await git(clone, "worktree", "add", "--detach", other, commit);
		rmSync(other, { recursive: true, force: true });
		await setAside([{ path, why: REFUSED }], { into: strandedDir(trees) });

		await expect(provider.ensure(request)).resolves.toEqual({ path });
		expect(await git(path, "rev-parse", "HEAD")).toBe(commit);
		expect(
			await git(clone, "worktree", "list", "--porcelain"),
			"the other gone tree's entry stays",
		).toContain("snapshot-other");
	});

	it("is cut again whatever language git refuses the name in", async () => {
		const cut = await killedCut(LOCK_STALE_MS + 60_000);
		await setAside([{ path: cut.path, why: REFUSED }], {
			into: strandedDir(trees),
		});
		const inEnglish = guarded(cut.path);
		// As a git in another language says it: none of git's English.
		const elsewhere: Exec = async (command, args) => {
			const ran = await inEnglish(command, args);
			return args.includes("add") && ran.code !== 0
				? { ...ran, stderr: "fatal: «arbre déjà inscrit»\n" }
				: ran;
		};
		const provider = createGitTreeProvider({
			exec: elsewhere,
			stateDir: trees,
			subvolumes: async () => false,
		});

		await expect(provider.ensure(cut.request)).resolves.toEqual({
			path: cut.path,
		});
	});

	it("is cut again into the empty folder a subvolume makes first", async () => {
		// Where each tree is a subvolume, the cut makes it at the tree's
		// name before git runs, so git's gone entry meets an empty folder.
		const cut = await killedCut(LOCK_STALE_MS + 60_000);
		await setAside([{ path: cut.path, why: REFUSED }], {
			into: strandedDir(trees),
		});
		mkdirSync(cut.path);

		await expect(cut.provider.ensure(cut.request)).resolves.toEqual({
			path: cut.path,
		});
		expect(await git(cut.path, "rev-parse", "HEAD")).toBe(cut.commit);
	});

	/**
	 * Cut a snapshot from one clone, killed as git marked it locked, or
	 * locked by hand for `reason`.
	 */
	async function killedCut(lockedAgo: number, reason = "initializing") {
		clone = await freshRepo("stranded-locked-clone");
		const commit = await git(clone, "rev-parse", "HEAD");
		const request: TreeRequest = {
			intent: "snapshot",
			repo: { key: "github:o/r", localPath: clone },
			purpose: "review",
			commit,
		};
		const path = join(trees, treeIdentity(request).key);
		await git(clone, "worktree", "add", "--detach", path, commit);
		const entry = join(clone, ".git", "worktrees", treeIdentity(request).key);
		const lock = join(entry, "locked");
		writeFileSync(lock, `${reason}\n`);
		const at = new Date(Date.now() - lockedAgo);
		utimesSync(lock, at, at);
		const provider = createGitTreeProvider({
			exec: guarded(path),
			stateDir: trees,
			subvolumes: async () => false,
		});
		return { commit, entry, path, provider, request };
	}

	it("is cut again where a killed cut's lock is an hour old", async () => {
		// git won't forget a locked entry, and reclaim sets aside a tree
		// whose lock is this old, so the cut has to forget it itself.
		const cut = await killedCut(LOCK_STALE_MS + 60_000);
		await setAside([{ path: cut.path, why: REFUSED }], {
			into: strandedDir(trees),
		});

		await expect(cut.provider.ensure(cut.request)).resolves.toEqual({
			path: cut.path,
		});
		expect(await git(cut.path, "rev-parse", "HEAD")).toBe(cut.commit);
	});

	it("leaves a lock put there by hand alone, however old", async () => {
		const cut = await killedCut(LOCK_STALE_MS + 60_000, "on a drive away");
		rmSync(cut.path, { recursive: true, force: true });

		await expect(cut.provider.ensure(cut.request)).rejects.toThrow(
			"missing but locked worktree",
		);
		expect(existsSync(join(cut.entry, "locked")), "git's entry stays").toBe(
			true,
		);
	});

	it("leaves a fresh lock alone, as its cut may still be running", async () => {
		const cut = await killedCut(60_000);
		rmSync(cut.path, { recursive: true, force: true });

		await expect(cut.provider.ensure(cut.request)).rejects.toThrow(
			"missing but locked worktree",
		);
		expect(existsSync(join(cut.entry, "locked")), "git's entry stays").toBe(
			true,
		);
	});
});

// Every git file a stranded tree names is read this way, at a path
// whatever ran in the tree could choose.
describe("readPlain", () => {
	it("reads a plain file", () => {
		writeFileSync(join(root, "locked"), "initializing\n");

		expect(readPlain(join(root, "locked"))).toBe("initializing\n");
	});

	it("reads nothing where nothing stands", () => {
		expect(readPlain(join(root, "locked"))).toBeUndefined();
	});

	it("reads nothing through a link, which git never writes", () => {
		writeFileSync(join(root, "elsewhere"), "on a drive away\n");
		symlinkSync(join(root, "elsewhere"), join(root, "locked"));

		expect(readPlain(join(root, "locked"))).toBeUndefined();
	});

	it("reads nothing from a folder", () => {
		mkdirSync(join(root, "locked"));

		expect(readPlain(join(root, "locked"))).toBeUndefined();
	});

	it("reads nothing from a fifo, never waiting for its writer", () => {
		writers.push(lateWriter(join(root, "locked"), "on a drive away"));

		const read = timed(() => readPlain(join(root, "locked")));

		expect(read.tookMs, "the read never waited").toBeLessThan(LATE_MS / 2);
		expect(read.value).toBeUndefined();
	});

	it("reads no more than the start of a file grown huge", () => {
		writeFileSync(join(root, "gitdir"), "x".repeat(1 << 20));

		expect(readPlain(join(root, "gitdir"))).toHaveLength(4096);
	});
});

describe("checkoutGitFolder", () => {
	it("names a main checkout's git folder", () => {
		mkdirSync(join(root, "main", ".git"), { recursive: true });

		expect(checkoutGitFolder(join(root, "main"))).toBe(
			join(root, "main", ".git"),
		);
	});

	it("names none where .git is a link or a file, which another could write", () => {
		mkdirSync(join(root, "real", ".git"), { recursive: true });
		mkdirSync(join(root, "linked"));
		symlinkSync(join(root, "real", ".git"), join(root, "linked", ".git"));
		mkdirSync(join(root, "filed"));
		writeFileSync(join(root, "filed", ".git"), "gitdir: ../real/.git\n");

		expect(checkoutGitFolder(join(root, "linked"))).toBeUndefined();
		expect(checkoutGitFolder(join(root, "filed"))).toBeUndefined();
		expect(checkoutGitFolder(join(root, "none"))).toBeUndefined();
	});
});
