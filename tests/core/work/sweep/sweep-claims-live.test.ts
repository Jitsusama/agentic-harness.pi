/**
 * Sweeping the trees a live quest claims only while they are still work,
 * out of a real repository: taken by reclaim's rules once their sessions
 * have ended, but never with work in them that exists nowhere else.
 */

import { existsSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	PUSHED_SETTLE_MS,
	sweepEndedTrees,
} from "../../../../lib/core/work/sweep.ts";
import {
	ENDED_AT_HELD_COMMIT,
	ENDED_ON_BRANCH,
	endedByProvider,
	stoppedRemoval,
} from "../../../../lib/core/work/sweep-why.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	disposeAll,
	ENDED,
	elsewhere,
	exec,
	machine,
	machineWithUs,
	settle,
	settleFolder,
	setUp,
} from "../support/sweep-live.ts";

afterEach(disposeAll);

/** Claims holding `paths` only until they are spent. */
const untilSpent = (...paths: string[]) => ({ held: [], untilSpent: paths });

/** A key as a snapshot's record has it: pinned to a whole commit. */
const PIN = `snapshot-world-${"a".repeat(40)}`;

/** Put the record under `key` two days back, as one nobody asked for since. */
function unasked(state: string, key: string): void {
	const then = new Date(Date.now() - 2 * PUSHED_SETTLE_MS);
	utimesSync(join(state, "cut", `${key}.json`), then, then);
}

// 6 December: a quest lists every snapshot a review round of its cut,
// and those lists alone kept 131 of one machine's 140 World snapshots,
// each as it was cut.
describe("another provider's snapshot a live quest lists until spent", () => {
	/** A settled snapshot nobody asked for in a day, and what a case needs of it. */
	async function listedSnapshot() {
		const all = await setUp();
		const tree = all.elsewhereTree(PIN, { shareable: true });
		settleFolder(tree);
		unasked(all.state, PIN);
		return { ...all, tree };
	}

	it("goes once its provider calls it spent and nobody asked for it in a day", async () => {
		const { memory, tree, sweepWith } = await listedSnapshot();

		const outcome = await sweepWith(
			elsewhere(undefined),
			untilSpent(join(tree, "src")),
		);

		expect(outcome.taken, "what the sweep took").toEqual([
			{ path: tree, why: endedByProvider("elsewhere") },
		]);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
		expect(memory.recall().map((one) => one.path)).not.toContain(tree);
	});

	it("is kept for what its provider says would be lost", async () => {
		const { tree, sweepWith } = await listedSnapshot();

		const outcome = await sweepWith(
			elsewhere("it has uncommitted changes"),
			untilSpent(tree),
		);

		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "it has uncommitted changes",
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("is kept while asked for within the day, as any snapshot is", async () => {
		const { elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree(PIN, { shareable: true });
		settleFolder(tree);

		const outcome = await sweepWith(elsewhere(undefined), untilSpent(tree));

		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "it is shareable and was asked for within the last day, so a session may join it again",
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("is kept where something holds it for good", async () => {
		const { tree, sweepWith } = await listedSnapshot();

		const outcome = await sweepWith(elsewhere(undefined), {
			held: [join(tree, "src")],
			untilSpent: [tree],
		});

		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "something still holds it",
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("is kept where its record says shareable but names no commit it is pinned to", async () => {
		const { state, elsewhereTree, sweepWith } = await setUp();
		const tree = elsewhereTree("dev-snapshot", { shareable: true });
		settleFolder(tree);
		unasked(state, "dev-snapshot");

		const outcome = await sweepWith(elsewhere(undefined), untilSpent(tree));

		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "something still holds it",
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("is kept where another record of its folder says it is no snapshot", async () => {
		const { state, memory, tree, sweepWith } = await listedSnapshot();
		const [record] = memory.recall();
		if (record === undefined) throw new Error("no record was written");
		memory.remember({
			...record,
			identity: { key: "tree-dev", shareable: false },
		});
		unasked(state, "tree-dev");
		// The snapshot's record is judged first, whatever order the folder
		// lists its files in.
		const recall = memory.recall.bind(memory);
		memory.recall = () =>
			[...recall()].sort((one, two) =>
				one.identity.key < two.identity.key ? -1 : 1,
			);

		const outcome = await sweepWith(elsewhere(undefined), untilSpent(tree));

		expect(outcome.taken, "what the sweep took").toEqual([]);
		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "something still holds it",
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("is kept while a process works in it, read again before it goes", async () => {
		// Nothing at the run's start says so: its record's sessions ended.
		const { memory, lockPath, tree } = await listedSnapshot();

		const outcome = await sweepEndedTrees({
			exec,
			memory,
			claims: untilSpent(tree),
			lockPath,
			facts: machineWithUs,
			providers: () => [elsewhere(undefined)],
			busyAmong: async (paths) => new Set(paths),
		});

		expect(outcome.taken, "what the sweep took").toEqual([]);
		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "a session or a process works in it",
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("is kept where the machine can't say whether a process works in it", async () => {
		const { memory, lockPath, tree } = await listedSnapshot();

		const outcome = await sweepEndedTrees({
			exec,
			memory,
			claims: untilSpent(tree),
			lockPath,
			facts: machineWithUs,
			providers: () => [elsewhere(undefined)],
			busyAmong: async () => undefined,
		});

		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "the machine couldn't say whether a process works in it",
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});

	it("has a removal that stopped partway finished, as an unlisted one's is", async () => {
		const { memory, tree, sweepWith } = await listedSnapshot();
		const [record] = memory.recall();
		if (record === undefined) throw new Error("no record was written");
		memory.remember({ ...record, going: { at: Date.now(), by: ENDED } });

		const outcome = await sweepWith(
			elsewhere("it has uncommitted changes"),
			untilSpent(tree),
		);

		expect(outcome.taken, "what the sweep took").toEqual([
			{ path: tree, why: stoppedRemoval("elsewhere") },
		]);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
	});

	it("keeps a removal that stopped partway where something holds it for good", async () => {
		const { memory, tree, sweepWith } = await listedSnapshot();
		const [record] = memory.recall();
		if (record === undefined) throw new Error("no record was written");
		memory.remember({ ...record, going: { at: Date.now(), by: ENDED } });

		const outcome = await sweepWith(elsewhere(undefined), [tree]);

		expect(outcome.kept).toContainEqual({
			path: tree,
			why: "something still holds it",
		});
		expect(existsSync(tree), `${tree} is kept`).toBe(true);
	});
});

describe("trees a live quest claims until spent", () => {
	it("takes an ended session's merged tree its quest claims, and keeps one held for good", async () => {
		const { cut, sweep } = await setUp();
		const spent = await cut("spent", ["-b", "spent", "@", "main"]);
		const kept = await cut("kept", ["-b", "kept", "@", "main"]);

		const outcome = await sweep({ held: [kept], untilSpent: [spent] });

		// Its branch is at origin's trunk, so it goes with the tree.
		expect(outcome.taken, "what the sweep took").toEqual([
			{ path: spent, branch: "spent", branchGone: true, why: ENDED_ON_BRANCH },
		]);
		expect(existsSync(spent), `${spent}, spent, is taken`).toBe(false);
		expect(existsSync(kept), `${kept}, held for good, is kept`).toBe(true);
	});

	it("keeps a claimed tree a live session works in by its own record", async () => {
		// A hosted conversation's folder is no process's working folder, and
		// its tree's record may name only sessions that ended: on 11 November
		// one sweep took such a folder while its host held it open.
		const { cut, sweep } = await setUp();
		const hosted = await cut("hosted", ["-b", "hosted", "@", "main"]);

		const outcome = await sweep(untilSpent(hosted), undefined, {
			sessionFolders: async () => [hosted],
		});

		expect(outcome.taken, "what the sweep took").toEqual([]);
		// Held by the census the sweep began with, so never judged, rather
		// than offered and then kept by the second look.
		const judged = outcome.kept.find((one) => one.path === hosted);
		expect(judged, "the tree was held from the start, not judged").toBe(
			undefined,
		);
		expect(existsSync(hosted), `${hosted}, worked in, is kept`).toBe(true);
	});

	it("keeps a claimed tree a process works in under its lock, saying a session took it up", async () => {
		const { cut, sweep } = await setUp();
		const busy = await cut("busy", ["-b", "busy", "@", "main"]);

		const outcome = await sweep(untilSpent(busy), undefined, {
			busyAmong: async (paths) => new Set(paths),
		});

		expect(outcome.taken, "a claimed tree in use was taken").toEqual([]);
		expect(existsSync(busy), "a claimed tree in use went").toBe(true);
		expect(
			outcome.kept.find((one) => one.path === busy)?.why,
			"a tree a process works in was blamed on the reading",
		).toBe("a session took it up again");
	});

	it("keeps a claimed tree a session takes up while the sweep takes another", async () => {
		const { cut, sweep } = await setUp();
		const first = await cut("first", ["-b", "first", "@", "main"]);
		const second = await cut("second", ["-b", "second", "@", "main"]);
		// Nobody in either while both stand, and a conversation in whichever
		// is left once the sweep has taken one, so a look before the takes
		// began can't keep it.
		const outcome = await sweep(untilSpent(first, second), undefined, {
			sessionFolders: async () => {
				const left = [first, second].filter((path) => existsSync(path));
				return left.length === 2 ? [] : left;
			},
		});

		expect(outcome.taken, "what the sweep took").toHaveLength(1);
		const back = [first, second].find((path) => existsSync(path));
		expect(back, "the tree taken up is still there").toBeDefined();
		const why = outcome.kept.find((one) => one.path === back)?.why;
		expect(why, "why the tree was kept").toMatch(/took it up/);
	});

	it("keeps a claimed tree whose reading under its lock can't say, and says so", async () => {
		const { cut, sweep } = await setUp();
		const blind = await cut("blind", ["-b", "blind", "@", "main"]);
		let asked = 0;

		// Blind under the tree's lock, the one place a claimed tree's
		// processes are read, as when lsof is cut at its limit.
		const outcome = await sweep(untilSpent(blind), undefined, {
			busyAmong: async () => {
				asked += 1;
				return undefined;
			},
		});

		expect(asked, "the processes weren't read under the lock").toBe(1);

		expect(
			outcome.taken,
			"a claimed tree was taken on a blind reading",
		).toEqual([]);
		expect(existsSync(blind), "a claimed tree went on a blind reading").toBe(
			true,
		);
		expect(
			outcome.kept.find((one) => one.path === blind)?.why,
			"a reading that couldn't say was logged as a session taking it up",
		).toBe("the machine can't say which processes hold it");
	});

	it("keeps an ended session's claimed tree holding one untracked file", async () => {
		const { cut, sweep } = await setUp();
		const noted = await cut("noted", ["-b", "noted", "@", "main"]);
		writeFileSync(join(noted, "notes.txt"), "written here\n");

		const outcome = await sweep(untilSpent(noted));

		expect(outcome.taken, "what the sweep took").toEqual([]);
		const why = outcome.kept.find((one) => one.path === noted)?.why;
		expect(why, "why the tree was kept").toMatch(/uncommitted changes/);
		expect(existsSync(noted), `${noted}, with a file of its own, is kept`).toBe(
			true,
		);
	});

	it("keeps a claimed tree a stash was made on, at its commit or on its branch, though the tree is clean", async () => {
		const { cut, sweep } = await setUp();
		// A snapshot whose commit trunk holds, stashed at that commit.
		const snap = await cut("snap", ["--detach", "@", "main"]);
		writeFileSync(join(snap, ".gitignore"), "target/\nsnap\n");
		await git(snap, "stash", "-q");
		// A branch stashed on, then moved on, pushed and left a day, which
		// would go but for the stash.
		const moved = await cut("moved", ["-b", "moved", "@", "main"]);
		writeFileSync(join(moved, ".gitignore"), "target/\nmoved\n");
		await git(moved, "stash", "-q");
		await git(moved, "commit", "-q", "--allow-empty", "-m", "on past it");
		await git(moved, "push", "-q", "origin", "moved");
		await settle(moved);

		const outcome = await sweep(untilSpent(snap, moved));

		expect(outcome.taken, "what the sweep took").toEqual([]);
		const why = new Map(outcome.kept.map((one) => [one.path, one.why]));
		expect(why.get(snap), "why the snapshot was kept").toMatch(/stash/);
		expect(why.get(moved), "why the branch was kept").toMatch(/stash/);
	});

	it("takes a claimed snapshot only once a remote holds its commit", async () => {
		const { main, cut, sweep } = await setUp();
		// A commit a session made on a branch it never pushed.
		await git(main, "branch", "-q", "unpushed", "main");
		await git(main, "checkout", "-q", "unpushed");
		await git(main, "commit", "-q", "--allow-empty", "-m", "only here");
		await git(main, "checkout", "-q", "main");
		const local = await cut("local", ["--detach", "@", "unpushed"]);
		const pushed = await cut("pushed", ["--detach", "@", "main"]);

		const outcome = await sweep(untilSpent(local, pushed));

		expect(outcome.taken, "what the sweep took").toEqual([
			{ path: pushed, why: ENDED_AT_HELD_COMMIT },
		]);
		const why = outcome.kept.find((one) => one.path === local)?.why;
		expect(why, "why the snapshot was kept").toMatch(
			/no remote holds the commit it sits at/,
		);
	});

	it("keeps a claimed snapshot that made a commit and went back to a pushed one", async () => {
		const { cut, sweep } = await setUp();
		const back = await cut("back", ["--detach", "@", "main"]);
		await git(back, "commit", "-q", "--allow-empty", "-m", "made here");
		await git(back, "checkout", "-q", "--detach", "main");

		const outcome = await sweep(untilSpent(back));

		expect(outcome.taken, "what the sweep took").toEqual([]);
		const why = outcome.kept.find((one) => one.path === back)?.why;
		expect(why, "why the snapshot was kept").toMatch(/history holds a commit/);
	});

	it("keeps every claimed tree when the stash read never starts", async () => {
		// An exec reports a git that never started as a failure with nothing
		// said, as git saying a ref isn't there once looked.
		const { memory, lockPath, cut } = await setUp();
		const spent = await cut("spent", ["-b", "spent", "@", "main"]);
		const failing = (command: string, args: readonly string[]) =>
			args.includes("refs/stash")
				? Promise.resolve({ code: 1, stdout: "", stderr: "" })
				: exec(command, args);

		const outcome = await sweepEndedTrees({
			exec: failing,
			memory,
			claims: untilSpent(spent),
			lockPath,
			facts: machine,
		});

		expect(outcome.taken, "what the sweep took").toEqual([]);
		const why = outcome.kept.find((one) => one.path === spent)?.why;
		expect(why, "why the tree was kept").toMatch(/stash/);
		expect(existsSync(spent), `${spent} is kept`).toBe(true);
	});

	it("leaves another provider's tree that is no snapshot, claimed until spent, held for good", async () => {
		const { memory, lockPath, elsewhereTree } = await setUp();
		const world = elsewhereTree("world");
		settleFolder(world);

		const outcome = await sweepEndedTrees({
			exec,
			memory,
			claims: untilSpent(world),
			lockPath,
			facts: machineWithUs,
			providers: () => [elsewhere(undefined)],
		});

		expect(outcome.taken, "what the sweep took").toEqual([]);
		expect(outcome.kept).toContainEqual({
			path: world,
			why: "something still holds it",
		});
		expect(
			existsSync(world),
			`${world}, its provider calling it spent, is kept`,
		).toBe(true);
	});
});
