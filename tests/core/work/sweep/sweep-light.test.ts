/**
 * What keeps a sweep's reads light: a tree whose index is too large to
 * read for one tree is asked nothing that reads it, the walk is bounded
 * from when its turn came, and each tree asked is said.
 *
 * On 8 December a sweep read 53.8 GB in 33 minutes, most of it the
 * 546 MB index of one repository's trees, a hundred times over.
 */

import { existsSync, statSync, writeFileSync } from "node:fs";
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
import { disposeAll, exec, machine, setUp } from "../support/sweep-live.ts";

afterEach(disposeAll);

const MIB = 1024 * 1024;

/** Why a tree of 546 MiB of index is kept. */
const KEPT_HEAVY =
	"its index is 546 MB, more than a sweep reads to judge one tree, so it is kept unjudged";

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

		const short = await sweep(60_000);

		expect(short.taken, "what a run of one minute took").toEqual([]);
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
			// Changed, so each is kept and the next sweep meets all three.
			writeFileSync(join(tree, "notes.txt"), "unsaved\n");
			ended.push(tree);
		}
		const walk = async (walkFrom: number): Promise<string[]> => {
			const asked: string[] = [];
			await sweepEndedTrees({
				exec,
				memory,
				claims: [],
				lockPath,
				facts: machine,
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
});
