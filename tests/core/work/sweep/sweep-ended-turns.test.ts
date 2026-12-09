/**
 * The turns a sweep gives ended sessions' worktrees: a run bounded in
 * the time it asks begins with the trees the run before it left, then
 * those judged longest ago, whatever start chance draws.
 *
 * On 8 December two runs five minutes long each judged about half of
 * some 300 ended trees, 199 and then 156, each begun at a start drawn
 * by chance, so which trees a run reached was chance too and none had
 * a run it was sure of.
 */

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../../lib/core/exec/index.ts";
import { sweepEndedTrees } from "../../../../lib/core/work/sweep.ts";
import {
	disposeAll,
	ENDED,
	exec,
	machine,
	setUp,
} from "../support/sweep-live.ts";

afterEach(disposeAll);

/** The tree a git command is run in. */
const treeOf = (args: readonly string[]) => args[args.indexOf("-C") + 1] ?? "";

/**
 * Five ended trees in two repositories, each changed so every run keeps
 * it, and a sweep of them whose every status takes a minute of the
 * ninety seconds it asks for: two trees a run.
 */
async function fiveKept() {
	const { memory, lockPath, cut, state } = await setUp();
	const ended: string[] = [];
	for (const key of ["one", "two", "three"]) {
		ended.push(await cut(key, ["-b", key, "@", "main"]));
	}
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
	for (const tree of ended) writeFileSync(join(tree, "notes.txt"), "x\n");
	/** The trees one run asked, begun where `walkFrom` says. */
	const run = async (walkFrom: number): Promise<string[]> => {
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
			walkFrom,
		});
		expect(outcome.kept, "every tree kept, asked or left").toHaveLength(5);
		return asked;
	};
	return { ended, run };
}

describe("the turns of ended sessions' trees", () => {
	it("asks first the trees the run before left, though chance draws the same start", async () => {
		const { run } = await fiveKept();

		const first = await run(0);
		const second = await run(0);

		expect(first, "the trees a run asks").toHaveLength(2);
		expect(
			second.filter((tree) => first.includes(tree)),
			"the trees the second run asked again",
		).toEqual([]);
	});

	it("reaches every tree in as few runs as hold them, whatever start each draws", async () => {
		const { ended, run } = await fiveKept();

		const asked = [...(await run(3)), ...(await run(3)), ...(await run(3))];

		expect([...new Set(asked)].sort(), "the trees three runs asked").toEqual(
			[...ended].sort(),
		);
	});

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
});
