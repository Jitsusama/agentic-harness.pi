/**
 * The turns a sweep gives ended sessions' worktrees: a run bounded in
 * the time it asks begins with the trees the run before it left, then
 * those judged longest ago, whichever repository holds them and
 * whatever start chance draws.
 *
 * On 8 December two runs five minutes long each judged about half of
 * some 300 ended trees, 199 and then 156, each begun at a start drawn
 * by chance, so which trees a run reached was chance too and none had
 * a run it was sure of.
 */

import {
	existsSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { sweepEndedTrees } from "../../../../lib/core/work/sweep.ts";
import { ENDED_JUDGED } from "../../../../lib/core/work/sweep-turns.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	disposeAll,
	ENDED,
	exec,
	landed,
	listedByKey,
	machine,
	settle,
	setUp,
} from "../support/sweep-live.ts";

afterEach(disposeAll);

/** The tree a git command is run in. */
const treeOf = (args: readonly string[]) => args[args.indexOf("-C") + 1] ?? "";

/** Whether a command asks one of `trees` its status. */
const asksStatus = (
	command: string,
	args: readonly string[],
	trees: readonly string[],
) =>
	command === "git" && args.includes("status") && trees.includes(treeOf(args));

/** How one run of {@link fiveKept} differs from the rest. */
interface Run {
	/** How long it asks for; ninety seconds, two trees, when absent. */
	asksWithinMs?: number;
	/** Hears each tree just before its status is asked. */
	asking?: (tree: string) => void;
}

/**
 * Five ended trees in two repositories, each changed so every run keeps
 * it, and a sweep of them whose every status takes a minute of the
 * ninety seconds it asks for: two trees a run, the runs an hour apart.
 */
async function fiveKept() {
	const setup = await setUp();
	const { memory, lockPath, cut, state } = setup;
	listedByKey(setup);
	const ended: string[] = [];
	/** A tree of the first repository, changed so it is kept. */
	const more = async (key: string): Promise<string> => {
		const tree = await cut(key, ["-b", key, "@", "main"]);
		writeFileSync(join(tree, "notes.txt"), "x\n");
		ended.push(tree);
		return tree;
	};
	for (const key of ["a-one", "a-two", "a-three"]) await more(key);
	const second = join(state, "second-repository");
	await exec("git", ["init", "-q", "-b", "main", second]);
	await exec("git", [
		"-C",
		second,
		"-c",
		"user.name=t",
		"-c",
		"user.email=t@example.com",
		"-c",
		"commit.gpgsign=false",
		"commit",
		"-q",
		"--allow-empty",
		"-m",
		"begin",
	]);
	const others: string[] = [];
	for (const key of ["b-four", "b-five"]) {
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
		writeFileSync(join(path, "notes.txt"), "x\n");
		ended.push(path);
		others.push(path);
	}
	let clock = Date.UTC(2026, 11, 8);
	/** The trees one run asked, begun where `walkFrom` says. */
	const run = async (walkFrom: number, how: Run = {}): Promise<string[]> => {
		const began = 10 * 60 * 60 * 1000;
		let awake = began;
		const at = clock;
		clock += 60 * 60 * 1000;
		const asked: string[] = [];
		const slow: Exec = async (command, args) => {
			if (asksStatus(command, args, ended)) how.asking?.(treeOf(args));
			const answer = await exec(command, args);
			if (asksStatus(command, args, ended)) {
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
			now: () => at + awake - began,
			asksWithinMs: how.asksWithinMs ?? 90_000,
			judgesWithinMs: 10 * 60_000,
			walkFrom,
		});
		return asked;
	};
	/** The file the turns are kept in. */
	const turns = join(dirname(lockPath), ENDED_JUDGED);
	return { ended, others, run, more, turns, lockPath, now: () => clock };
}

/** The paths a turns file holds. */
const keptIn = (file: string): string[] =>
	Object.keys(JSON.parse(readFileSync(file, "utf8")));

const STARTS = [0, 1, 2, 3, 4];

describe("the turns of ended sessions' trees", () => {
	it.each(STARTS)(
		"asks first the trees the run before left, though chance draws start %i twice",
		async (start) => {
			const { run } = await fiveKept();

			const first = await run(start);
			const second = await run(start);

			expect(first, "the trees a run asks").toHaveLength(2);
			expect(
				second.filter((tree) => first.includes(tree)),
				"the trees the second run asked again",
			).toEqual([]);
		},
	);

	it.each(STARTS)(
		"reaches every tree in as few runs as hold them, each begun at start %i",
		async (start) => {
			const { ended, run } = await fiveKept();

			const asked = [
				...(await run(start)),
				...(await run(start)),
				...(await run(start)),
			];

			expect([...new Set(asked)].sort(), "the trees three runs asked").toEqual(
				[...ended].sort(),
			);
		},
	);

	it("asks again, longest ago first, once every tree has had its run", async () => {
		const { run } = await fiveKept();
		await run(0);
		await run(0);
		const third = await run(0);

		const fourth = await run(0);

		expect(fourth, "the trees it asks").toHaveLength(2);
		expect(
			fourth.filter((tree) => third.includes(tree)),
			"the trees of the run before that it asks again",
		).toEqual([]);
	});

	it("asks first a tree of the start's choosing where none was judged before", async () => {
		const firsts: string[] = [];
		for (const start of STARTS) {
			const { run } = await fiveKept();
			firsts.push((await run(start))[0] ?? "none");
			disposeAll();
		}

		expect(
			new Set(firsts).size,
			"how many trees five starts asked first, none judged before",
		).toBe(5);
	});

	it("asks a tree made since the last run before any it has judged", async () => {
		const { run, more } = await fiveKept();
		for (const _ of [1, 2, 3]) await run(0);
		const fresh = await more("a-fresh");

		const asked = await run(0);

		expect(asked[0], "the tree asked first").toBe(fresh);
	});

	it("passes over the trees a run before kept at a commit only they hold, so a bounded run asks the rest every time", async () => {
		// On 9 December a run asked for its two minutes, kept 14 trees at
		// a commit only they held, as the runs before had, and left 196
		// unjudged.
		const { ended, others, run } = await fiveKept();
		const alone = ended.filter((tree) => !others.includes(tree));
		for (const tree of alone) {
			rmSync(join(tree, "notes.txt"));
			await git(tree, "checkout", "-q", "--detach");
			await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
		}
		// Three runs of two trees each judge all five once.
		for (const _ of [1, 2, 3]) await run(0);

		const fourth = await run(0);
		const fifth = await run(0);

		expect([...fourth].sort(), "the trees the fourth run asked").toEqual(
			[...others].sort(),
		);
		expect([...fifth].sort(), "the trees the fifth run asked").toEqual(
			[...others].sort(),
		);
	});
});

describe("a repository given a fresh tree each run", () => {
	it("doesn't keep another repository's trees unasked", async () => {
		// Ordered by its one oldest tree and walked whole, the repository
		// with a tree never judged went first each run and spent the
		// asking, on trees judged a run or two ago.
		const { run, more, others } = await fiveKept();
		for (const _ of [1, 2, 3]) await run(0);
		const asked: string[] = [];

		for (const key of ["a-new-one", "a-new-two", "a-new-three", "a-new-four"]) {
			await more(key);
			asked.push(...(await run(0)));
		}

		expect(
			others.filter((tree) => !asked.includes(tree)),
			"the other repository's trees four runs never asked",
		).toEqual([]);
	});
});

describe("what a run remembers of its turns", () => {
	it("writes the trees it judged as it goes, so a run killed later keeps them", async () => {
		// Written once at its end, a run its unit stopped remembered
		// nothing, and the next began with the same trees.
		const { run, turns } = await fiveKept();
		const written: string[][] = [];

		const asked = await run(0, {
			asking: () => written.push(existsSync(turns) ? keptIn(turns) : []),
		});

		expect(asked, "the trees it asked").toHaveLength(2);
		expect(written[1], "what was written as the second was asked").toEqual(
			asked.slice(0, 1),
		);
	});

	it("writes nothing once another sweep holds its lock", async () => {
		const { run, turns, lockPath } = await fiveKept();
		let taken = false;

		await run(0, {
			asking: () => {
				if (taken) return;
				taken = true;
				// Another sweep's lock is a new file where this one's stood.
				renameSync(lockPath, `${lockPath}.aside`);
				writeFileSync(lockPath, "1");
			},
		});

		expect(existsSync(turns), "a turns file was written").toBe(false);
	});

	it("gives a tree its turn though the file says it was judged years from now", async () => {
		const { ended, run, turns, now } = await fiveKept();
		const ahead = ended[0] ?? "";
		writeFileSync(
			turns,
			JSON.stringify({ [ahead]: now() + 10 * 365 * 24 * 60 * 60 * 1000 }),
		);

		const asked = [...(await run(0)), ...(await run(0)), ...(await run(0))];

		expect(asked, "the trees three runs asked").toContain(ahead);
	});
});

describe("a take that throws", () => {
	/** Three ended trees a paced run takes, in the order of their keys. */
	async function threeTaken() {
		const setup = await setUp();
		listedByKey(setup);
		const trees: string[] = [];
		for (const branch of ["t-one", "t-two", "t-three"]) {
			const tree = await landed(setup.cut, branch);
			await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
			await settle(tree);
			trees.push(tree);
		}
		/** A run, saying which trees it asked and in what order. */
		const run = async (betweenIdleTakes: () => Promise<void>) => {
			const asked: string[] = [];
			const heard: Exec = async (command, args) => {
				if (asksStatus(command, args, trees)) asked.push(treeOf(args));
				return exec(command, args);
			};
			const ended = sweepEndedTrees({
				exec: heard,
				memory: setup.memory,
				claims: [],
				lockPath: setup.lockPath,
				facts: machine,
				betweenIdleTakes,
			});
			return { ended, asked: () => [...new Set(asked)] };
		};
		return {
			trees,
			run,
			turns: join(dirname(setup.lockPath), ENDED_JUDGED),
		};
	}

	it("sends only the tree that threw to the back, so those behind it go before it", async () => {
		// Given the thrower's own time, the trees behind it stood behind
		// it again wherever the listing put it first.
		const { trees, run, turns } = await threeTaken();
		// By key, the third made is listed second, so it is the one a
		// pause before the second take fails on.
		const [taken, behind, thrower] = trees;
		const failing = await run(async () => {
			throw new Error("the pause failed");
		});
		await expect(failing.ended, "the fault went unsaid").rejects.toThrow(
			"the pause failed",
		);

		const next = await run(async () => {});
		await next.ended;

		expect(existsSync(taken ?? ""), "the first tree stands").toBe(false);
		expect(next.asked(), "the trees the next run asked, in order").toEqual([
			behind,
			thrower,
		]);
		expect(keptIn(turns), "the trees remembered once both went").toEqual([]);
	});

	it("forgets a tree it took and remembers the one that threw", async () => {
		const { trees, run, turns } = await threeTaken();
		const failing = await run(async () => {
			throw new Error("the pause failed");
		});

		await expect(failing.ended, "the fault went unsaid").rejects.toThrow(
			"the pause failed",
		);

		expect(keptIn(turns), "the trees remembered").toEqual([trees[2]]);
	});
});
