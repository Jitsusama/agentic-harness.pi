/**
 * What keeps a sweep's reads light: a tree whose index is too large to
 * read for one tree is asked nothing that reads it, the walk is bounded
 * from when its turn came, and each tree asked is said.
 *
 * On 8 December a sweep read 53.8 GB in 33 minutes, most of it the
 * 546 MB index of one repository's trees, a hundred times over.
 */

import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { sweepEndedTrees } from "../../../../lib/core/work/sweep.ts";
import {
	HEAVY_INDEX_BYTES,
	indexBytes,
	lightReads,
	type Walked,
	walkedLine,
	whyTooHeavy,
} from "../../../../lib/core/work/sweep-light.ts";
import { restingSince } from "../../../../lib/core/work/sweep-rest.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	disposeAll,
	ENDED,
	exec,
	machine,
	REST_MS,
	setUp,
} from "../support/sweep-live.ts";

afterEach(disposeAll);

const MIB = 1024 * 1024;

/** Why a tree of 546 MiB of index is kept. */
const KEPT_HEAVY =
	"its index is 546 MB, more than a sweep reads to judge one tree, so it is kept unjudged";

/** Why a tree whose index can't be found plainly is kept. */
const KEPT_UNPLAIN =
	"where its index lies can't be read plainly, so it is kept unjudged";

/** The tree a git command is run in. */
const treeOf = (args: readonly string[]) => args[args.indexOf("-C") + 1] ?? "";

/** Whether a git command reads its tree's index. */
const readsIndex = (args: readonly string[]) =>
	args.includes("status") || args.includes("ls-files");

describe("a tree's index size", () => {
	it("is read from the index file of a checkout and of a linked worktree, without git", async () => {
		const { main, cut } = await setUp();
		const linked = await cut("linked", ["-b", "linked", "@", "main"]);

		expect(indexBytes(main), "the checkout's").toBe(
			statSync(join(main, ".git", "index")).size,
		);
		const gitDir = (
			await exec("git", ["-C", linked, "rev-parse", "--absolute-git-dir"])
		).stdout.trim();
		expect(indexBytes(linked), "the linked worktree's").toBe(
			statSync(join(gitDir, "index")).size,
		);
		expect(indexBytes(linked), "a real index's size").toBeGreaterThan(0);
	});

	it("is nothing for a folder with no git in it, or whose git file names nothing", async () => {
		const { state } = await setUp();

		expect(indexBytes(join(state, "nowhere")), "no folder").toBeUndefined();
		expect(indexBytes(state), "a folder of no repository").toBeUndefined();
		writeFileSync(join(state, ".git"), "not a gitdir line\n");
		expect(indexBytes(state), "a git file that names none").toBeUndefined();
	});

	it("counts a split index's shared file beside it", async () => {
		const { main, cut } = await setUp();
		const linked = await cut("linked", ["-b", "linked", "@", "main"]);
		const gitDir = (
			await exec("git", ["-C", linked, "rev-parse", "--absolute-git-dir"])
		).stdout.trim();
		const own = statSync(join(gitDir, "index")).size;
		writeFileSync(join(gitDir, "sharedindex.0a1b2c"), "x".repeat(5_000));
		writeFileSync(join(main, ".git", "sharedindex.0a1b2c"), "x".repeat(7_000));

		expect(indexBytes(linked), "a linked worktree's").toBe(own + 5_000);
		expect(indexBytes(main), "the checkout's").toBe(
			statSync(join(main, ".git", "index")).size + 7_000,
		);
	});

	it("keeps a tree whose git folder can't be read plainly, rather than ask git", async () => {
		const { main, state } = await setUp();
		const linked = join(state, "by-a-link");
		mkdirSync(linked);
		symlinkSync(join(main, ".git"), join(linked, ".git"));
		const padded = join(state, "padded");
		mkdirSync(padded);
		writeFileSync(
			join(padded, ".git"),
			`gitdir: ${join(main, ".git")}${"\n".repeat(5_000)}`,
		);
		const piped = join(state, "piped");
		mkdirSync(piped);
		execFileSync("mkfifo", [join(piped, ".git")]);
		const linkedIndex = join(state, "linked-index");
		mkdirSync(join(linkedIndex, ".git"), { recursive: true });
		symlinkSync(
			join(main, ".git", "index"),
			join(linkedIndex, ".git", "index"),
		);

		for (const [tree, what] of [
			[linked, "a .git that is a link"],
			[padded, "a .git file past what is read"],
			[piped, "a .git that is a pipe"],
			[linkedIndex, "an index that is a link"],
		] as const) {
			expect(whyTooHeavy(tree), what).toBe(KEPT_UNPLAIN);
		}
	});

	it("is heavy past the bound and at no size under it", () => {
		expect(
			whyTooHeavy("/a/tree", () => 546 * MIB),
			"a tree of 546 MiB of index",
		).toBe(KEPT_HEAVY);
		expect(
			whyTooHeavy("/a/tree", () => HEAVY_INDEX_BYTES),
			"one at the bound itself",
		).toBeUndefined();
		expect(
			whyTooHeavy("/a/tree", () => undefined),
			"one whose index can't be found",
		).toBeUndefined();
	});
});

describe("reads kept light", () => {
	it("refuse every command that reads a heavy tree's index, unrun, and run the rest", async () => {
		const ran: string[] = [];
		const under: Exec = async (_command, args) => {
			ran.push(args.join(" "));
			return { code: 0, stdout: "", stderr: "" };
		};
		const walked: Walked[] = [];
		const light = lightReads(under, {
			bytes: (tree) => (tree === "/heavy" ? 546 * MIB : 4096),
			walked: (tree) => walked.push(tree),
			clock: () => 0,
		});

		const status = await light("git", [
			"-C",
			"/heavy",
			"-c",
			"core.fsmonitor=false",
			"--no-optional-locks",
			"status",
			"--porcelain=v1",
		]);
		const staged = await light("git", ["-C", "/heavy", "ls-files", "--stage"]);
		await light("git", ["-C", "/heavy", "rev-parse", "HEAD"]);
		await light("git", ["-C", "/light", "status", "--porcelain"]);
		await light("ls", ["/heavy"]);

		expect(status, "the status's answer").toEqual({
			code: 1,
			stdout: "",
			stderr: KEPT_HEAVY,
		});
		expect(staged.code, "the listing of its index").toBe(1);
		expect(ran, "what ran").toEqual([
			"-C /heavy rev-parse HEAD",
			"-C /light status --porcelain",
			"/heavy",
		]);
		expect(walked, "what it said of each tree, a heavy one once").toEqual([
			{ path: "/heavy", passed: KEPT_HEAVY },
			{ path: "/light", said: "clean", ms: 0 },
		]);
	});

	it("refuse a heavy tree every other git command that reads an index, wherever its options stand", async () => {
		const ran: string[] = [];
		const under: Exec = async (_command, args) => {
			ran.push(args.join(" "));
			return { code: 0, stdout: "", stderr: "" };
		};
		const light = lightReads(under, { bytes: () => 546 * MIB });
		const readers = [
			["--attr-source=0a1b2c", "check-attr", "-z", "merge", "--", "a.ts"],
			["check-ignore", "a.ts"],
			["diff", "--quiet"],
			["diff-index", "HEAD"],
			["diff-files"],
			["read-tree", "HEAD"],
			["update-index", "--refresh"],
			["write-tree"],
			["add", "-A"],
			["reset", "--mixed"],
			["clean", "-n"],
			["grep", "x"],
		];
		const others = [
			["rev-parse", "HEAD"],
			["reflog", "show", "HEAD"],
			["for-each-ref"],
			["config", "--get", "remote.origin.url"],
			["stash", "list"],
			["rev-list", "-1", "HEAD"],
			["symbolic-ref", "HEAD"],
			["worktree", "list", "--porcelain"],
			["merge-base", "HEAD", "main"],
			["log", "-1"],
		];

		const refused: string[] = [];
		for (const args of readers) {
			const answer = await light("git", ["-C", "/heavy", ...args]);
			if (answer.code === 1 && answer.stderr === KEPT_HEAVY) {
				refused.push(args.join(" "));
			}
		}
		for (const args of others) await light("git", ["-C", "/heavy", ...args]);

		expect(refused, "the index readers refused").toEqual(
			readers.map((args) => args.join(" ")),
		);
		expect(ran, "what ran").toEqual(
			others.map((args) => ["-C", "/heavy", ...args].join(" ")),
		);
	});

	it("say a tree's path on one line, whatever its name holds", () => {
		expect(
			walkedLine({ path: "/trees/a\nasked /etc: clean\u001b[2K", passed: "x" }),
		).toBe("passed over /trees/a?asked /etc: clean?[2K: x");
	});

	it("say what each status answered and how long it took", async () => {
		let now = 0;
		const answers = new Map([
			["/changed", { code: 0, stdout: "?? notes.txt\n" }],
			["/unread", { code: 128, stdout: "" }],
		]);
		const walked: Walked[] = [];
		const light = lightReads(
			async (_command, args) => {
				now += 120;
				return {
					...(answers.get(treeOf(args)) ?? { code: 0, stdout: "" }),
					stderr: "",
				};
			},
			{
				bytes: () => 4096,
				walked: (tree) => walked.push(tree),
				clock: () => now,
			},
		);

		for (const tree of ["/clean", "/changed", "/unread"]) {
			await light("git", ["-C", tree, "status", "--porcelain"]);
		}

		expect(walked, "what it said of each").toEqual([
			{ path: "/clean", said: "clean", ms: 120 },
			{ path: "/changed", said: "changed", ms: 120 },
			{ path: "/unread", said: "unread", ms: 120 },
		]);
		expect(walked.map(walkedLine), "each as a line").toEqual([
			"asked /clean: clean, in 120 ms",
			"asked /changed: changed, in 120 ms",
			"asked /unread: unread, in 120 ms",
		]);
		expect(
			walkedLine({ path: "/heavy", passed: KEPT_HEAVY }),
			"a tree passed over, as a line",
		).toBe(`passed over /heavy: ${KEPT_HEAVY}`);
	});
});

describe("a sweep of ended trees", () => {
	it("asks a heavy tree nothing that reads its index, keeps it saying why, and takes the light one beside it", async () => {
		const { memory, lockPath, cut } = await setUp();
		const heavy = await cut("heavy", ["-b", "heavy", "@", "main"]);
		const light = await cut("light", ["-b", "light", "@", "main"]);
		const read: string[] = [];
		const watched: Exec = async (command, args) => {
			if (command === "git" && readsIndex(args)) read.push(treeOf(args));
			return await exec(command, args);
		};
		const walked: Walked[] = [];

		const outcome = await sweepEndedTrees({
			exec: watched,
			memory,
			claims: [],
			lockPath,
			facts: machine,
			indexBytes: (tree) => (tree.includes("heavy") ? 546 * MIB : 4096),
			walked: (tree) => walked.push(tree),
		});

		expect(
			read.filter((tree) => tree.includes("heavy")),
			"the index reads asked of the heavy tree",
		).toEqual([]);
		expect(
			outcome.taken.map((tree) => tree.path),
			"the trees it took",
		).toEqual([light]);
		expect(outcome.kept, "the trees it kept, and why").toEqual([
			{ path: heavy, why: KEPT_HEAVY },
		]);
		expect(existsSync(heavy), "the heavy tree still stands").toBe(true);
		expect(
			walked.filter((tree) => tree.path === heavy),
			"what it said of the heavy tree",
		).toEqual([{ path: heavy, passed: KEPT_HEAVY }]);
		expect(
			walked.filter((tree) => tree.path === light),
			"what it said of the light tree",
		).toEqual([{ path: light, said: "clean", ms: expect.any(Number) }]);
	});

	it("asks no more trees their status once its asking time is up, and still takes those it asked", async () => {
		const { memory, lockPath, cut } = await setUp();
		const ended: string[] = [];
		for (const key of ["one", "two", "three"]) {
			ended.push(await cut(key, ["-b", key, "@", "main"]));
		}
		// The run's clock: a minute passes with each tree's status.
		let awake = 10 * 60 * 60 * 1000;
		const asked: string[] = [];
		const slow: Exec = async (command, args) => {
			const answer = await exec(command, args);
			if (
				command === "git" &&
				args.includes("status") &&
				ended.includes(treeOf(args))
			) {
				asked.push(treeOf(args));
				awake += 60_000;
			}
			return answer;
		};

		const outcome = await sweepEndedTrees({
			exec: slow,
			memory,
			claims: [],
			lockPath,
			facts: machine,
			awake: () => awake,
			asksWithinMs: 90_000,
			judgesWithinMs: 10 * 60_000,
		});

		expect(asked, "the trees asked their status").toHaveLength(2);
		expect(
			outcome.taken.map((tree) => tree.path).sort(),
			"the trees it took",
		).toEqual([...asked].sort());
		const unasked = ended.filter((tree) => !asked.includes(tree));
		expect(outcome.kept, "the tree it left, and why").toEqual([
			{
				path: unasked[0],
				why: "the run stopped judging to end inside its unit, so the next run judges it",
			},
		]);
		expect(outcome.endedLeft, "how many it says it left").toBe(1);
	});

	it("takes nothing more once its judging time is up, counted from when its turn came", async () => {
		const { memory, lockPath, cut } = await setUp();
		const ended: string[] = [];
		for (const key of ["one", "two", "three"]) {
			ended.push(await cut(key, ["-b", key, "@", "main"]));
		}
		// A process ten hours old, whose every status takes half a minute.
		let awake = 10 * 60 * 60 * 1000;
		const slow: Exec = async (command, args) => {
			const answer = await exec(command, args);
			if (
				command === "git" &&
				args.includes("status") &&
				ended.includes(treeOf(args))
			) {
				awake += 30_000;
			}
			return answer;
		};
		const sweep = (judgesWithinMs: number) =>
			sweepEndedTrees({
				exec: slow,
				memory,
				claims: [],
				lockPath,
				facts: machine,
				awake: () => awake,
				judgesWithinMs,
			});

		// Less than one status takes, so the first tree asked is past it.
		const short = await sweep(20_000);

		expect(short.taken, "what a run of twenty seconds took").toEqual([]);
		expect(short.endedLeft, "how many it left").toBe(3);
		expect(
			ended.map((tree) => existsSync(tree)),
			"the trees still standing",
		).toEqual([true, true, true]);

		const long = await sweep(10 * 60_000);

		expect(
			long.taken.map((tree) => tree.path).sort(),
			"what a run of ten minutes took, its process older still",
		).toEqual([...ended].sort());
	});

	it("waits on its runner before each tree's status", async () => {
		const { memory, lockPath, cut } = await setUp();
		const ended: string[] = [];
		for (const key of ["one", "two", "three"]) {
			ended.push(await cut(key, ["-b", key, "@", "main"]));
		}
		const events: string[] = [];
		const watched: Exec = async (command, args) => {
			if (
				command === "git" &&
				args.includes("status") &&
				ended.includes(treeOf(args))
			) {
				events.push("status");
			}
			return await exec(command, args);
		};

		await sweepEndedTrees({
			exec: watched,
			memory,
			claims: [],
			lockPath,
			facts: machine,
			betweenTrees: async () => {
				events.push("wait");
			},
		});

		expect(events, "its waits and its statuses, in order").toEqual([
			"wait",
			"status",
			"wait",
			"status",
			"wait",
			"status",
		]);
	});

	it("begins its walk at the tree it is told to, and goes round", async () => {
		const { memory, lockPath, cut } = await setUp();
		const ended: string[] = [];
		for (const key of ["one", "two", "three"]) {
			const tree = await cut(key, ["-b", key, "@", "main"]);
			// Holding a commit no remote has, so each is kept and the next
			// sweep asks all three again.
			await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
			ended.push(tree);
		}
		// One moment for every walk, so each tree is judged as long ago as
		// the others and the start alone orders them.
		const moment = Date.now();
		const walk = async (walkFrom: number): Promise<string[]> => {
			const asked: string[] = [];
			await sweepEndedTrees({
				exec,
				memory,
				claims: [],
				lockPath,
				facts: machine,
				now: () => moment,
				walkFrom,
				walked: (tree) => asked.push(tree.path),
			});
			return asked;
		};

		const fromFirst = await walk(0);
		const fromSecond = await walk(1);
		const round = await walk(4);

		expect([...fromFirst].sort(), "the trees a walk asks").toEqual(
			[...ended].sort(),
		);
		expect(fromSecond, "a walk begun at the second").toEqual([
			...fromFirst.slice(1),
			...fromFirst.slice(0, 1),
		]);
		expect(round, "a walk begun past the last goes round").toEqual(fromSecond);
	});

	it("gives each repository its turn at the front, so one that fills the asking time never hides the next", async () => {
		const { memory, lockPath, cut, state } = await setUp();
		const ended: string[] = [];
		for (const key of ["one", "two", "three"]) {
			ended.push(await cut(key, ["-b", key, "@", "main"]));
		}
		const second = join(state, "second-repository");
		const quiet = ["-c", "user.name=t", "-c", "user.email=t@example.com"];
		await exec("git", ["init", "-q", "-b", "main", second]);
		await exec("git", [
			"-C",
			second,
			...quiet,
			"-c",
			"commit.gpgsign=false",
			"commit",
			"-q",
			"--allow-empty",
			"-m",
			"begin",
		]);
		for (const key of ["four", "five"]) {
			const path = join(state, key);
			await exec("git", [
				"-C",
				second,
				"worktree",
				"add",
				"-q",
				"-b",
				key,
				path,
				"main",
			]);
			memory.remember({
				identity: { key, shareable: false },
				path,
				providerId: "git-worktree",
				owners: [ENDED],
			});
			ended.push(path);
		}
		// Holding a commit no remote has, so each is kept and every walk
		// asks all five.
		for (const tree of ended) {
			await exec("git", [
				"-C",
				tree,
				...quiet,
				"-c",
				"commit.gpgsign=false",
				"commit",
				"-q",
				"--allow-empty",
				"-m",
				"only here",
			]);
		}
		const walk = async (walkFrom: number): Promise<string[]> => {
			// A minute passes with each status, and a run asks for ninety seconds.
			let awake = 10 * 60 * 60 * 1000;
			const asked: string[] = [];
			const slow: Exec = async (command, args) => {
				const answer = await exec(command, args);
				if (
					command === "git" &&
					args.includes("status") &&
					ended.includes(treeOf(args))
				) {
					asked.push(treeOf(args));
					awake += 60_000;
				}
				return answer;
			};
			await sweepEndedTrees({
				exec: slow,
				memory,
				claims: [],
				lockPath,
				facts: machine,
				awake: () => awake,
				asksWithinMs: 90_000,
				judgesWithinMs: 10 * 60_000,
				walkFrom,
			});
			return asked;
		};

		const asked = new Set<string>();
		for (const from of [0, 1, 2, 3, 4, 5]) {
			for (const tree of await walk(from)) asked.add(tree);
		}

		expect([...asked].sort(), "the trees six runs asked between them").toEqual(
			[...ended].sort(),
		);
	});

	it("counts its asking time from the first tree it asks, not from what came before", async () => {
		const { memory, lockPath, cut } = await setUp();
		const ended: string[] = [];
		for (const key of ["one", "two"]) {
			ended.push(await cut(key, ["-b", key, "@", "main"]));
		}
		// Finding each tree's repository takes two minutes of the run's
		// clock; a tree's stamp, which names its own git folder too, none.
		let awake = 10 * 60 * 60 * 1000;
		const asked: string[] = [];
		const slow: Exec = async (command, args) => {
			if (
				command === "git" &&
				args.includes("--git-common-dir") &&
				!args.includes("--absolute-git-dir")
			) {
				awake += 2 * 60_000;
			}
			if (command === "git" && args.includes("status")) {
				asked.push(treeOf(args));
			}
			return await exec(command, args);
		};

		const outcome = await sweepEndedTrees({
			exec: slow,
			memory,
			claims: [],
			lockPath,
			facts: machine,
			awake: () => awake,
			asksWithinMs: 90_000,
			judgesWithinMs: 10 * 60_000,
		});

		expect(
			ended.filter((tree) => asked.includes(tree)),
			"the trees asked their status",
		).toEqual(ended);
		expect(outcome.endedLeft, "how many it left").toBeUndefined();
	});

	it("rests the machine ten minutes, not the whole rest, after a run that stood down part way", async () => {
		const { memory, lockPath, cut } = await setUp();
		for (const key of ["one", "two"]) {
			await cut(key, ["-b", key, "@", "main"]);
		}
		let stood: string | undefined;
		const callBegins: Exec = async (command, args) => {
			if (command === "git" && args.includes("status")) stood = "a call";
			return await exec(command, args);
		};
		const now = Date.now();

		const outcome = await sweepEndedTrees({
			exec: callBegins,
			memory,
			claims: [],
			lockPath,
			facts: machine,
			now: () => now,
			restMs: REST_MS * 5,
			standsDownFor: () => stood,
		});

		expect(outcome.stoodDownFor, "why it stood down").toBe("a call");
		expect(
			restingSince(lockPath, now + 9 * 60_000, REST_MS * 5),
			"nine minutes on",
		).toBeDefined();
		expect(
			restingSince(lockPath, now + 11 * 60_000, REST_MS * 5),
			"eleven minutes on",
		).toBeUndefined();
		rmSync(`${lockPath}.ended`, { force: true });
	});
});
