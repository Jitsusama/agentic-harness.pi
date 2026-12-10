/**
 * The ended worktrees a sweep kept for work only they held, which a
 * runner that paces its takes now puts aside whole and takes: a
 * change nobody committed, a commit only the tree's HEAD stood at, a
 * file git ignores beside a branch no remote holds. And the ones it
 * keeps all the same, each saying both reasons: one a quest claims,
 * one a session took up, one still changing, one whose work no
 * putting aside holds.
 * Against a real repository and remote, as the other ended cases are;
 * what is put aside and how it comes back is in
 * `../sweep-put-aside.test.ts`.
 */

import {
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ENDED_KEPT } from "../../../../lib/core/work/sweep-idle-kept.ts";
import { ENDED_PUT_ASIDE } from "../../../../lib/core/work/sweep-why.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	disposeAll,
	exec,
	landed,
	settleWork,
	setUp,
} from "../support/sweep-live.ts";

afterEach(disposeAll);

/** A runner that paces its takes, as the one outside every host does. */
const paced = { betweenIdleTakes: async () => {} };

/** Why an ended tree holding a change is kept. */
const UNCOMMITTED_KEPT = "it has uncommitted changes, which exist nowhere else";

/** Why an ended tree at a commit nothing else holds is kept. */
const UNHELD_KEPT =
	"nothing holds it, but no branch or tag holds the commit it sits at, so the tree may be all that keeps that commit";

/** What a keep says after its reason where the sweep paces no removals. */
const UNPACED =
	"; not put aside: this sweep paces no removals, as one inside a session's host doesn't";

/** What it says where a quest claims the tree. */
const CLAIMED =
	"; not put aside: a quest claimed it, so its work may be wanted still";

/** What it says where the tree's HEAD has not stood still a day. */
const UNSETTLED =
	"; not put aside: its HEAD is not known to have stood still a day";

/** A pushed, settled ended tree with a change and a file git doesn't know. */
async function leftWithWork(
	cut: Parameters<typeof landed>[0],
	branch: string,
): Promise<string> {
	const tree = await landed(cut, branch);
	writeFileSync(join(tree, "README.md"), "changed and never committed\n");
	writeFileSync(join(tree, "notes.txt"), "only here\n");
	await settleWork(tree, "README.md", "notes.txt");
	return tree;
}

/** What a run remembers of the ended trees it kept, by path. */
const remembered = (state: string): Record<string, unknown> =>
	existsSync(join(state, ENDED_KEPT))
		? JSON.parse(readFileSync(join(state, ENDED_KEPT), "utf8"))
		: {};

/** Git, cut off at its limit where it is asked `word` of a tree aside. */
const cutOffAside =
	(word: string): typeof exec =>
	(command, args) =>
		args.includes(word) && args.some((arg) => arg.includes(".going-"))
			? Promise.resolve({ code: 124, stdout: "", stderr: "" })
			: exec(command, args);

/** The refs under refs/pi-aside in `main`. */
const asides = async (main: string) =>
	(await git(main, "for-each-ref", "--format=%(refname)", "refs/pi-aside"))
		.split("\n")
		.filter((line) => line !== "");

describe("putting an ended tree's work aside before it goes", () => {
	it("takes one holding changes nobody committed, its work under a ref", async () => {
		const { main, cut, sweep } = await setUp();
		const tree = await leftWithWork(cut, "left-changed");

		const outcome = await sweep([], undefined, paced);

		const [ref] = await asides(main);
		expect(outcome.kept).toEqual([]);
		expect(outcome.taken).toEqual([
			{
				path: tree,
				branch: "left-changed",
				why: ENDED_PUT_ASIDE,
				aside: ref,
				// The checkout whose repository holds the ref.
				asideIn: main,
			},
		]);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
		expect(await git(main, "show", `${ref}:notes.txt`)).toBe("only here");
		expect(await git(main, "show", `${ref}:README.md`)).toBe(
			"changed and never committed",
		);
		expect(
			await git(main, "rev-parse", "--verify", "refs/heads/left-changed"),
			"its branch stays to cut it again at",
		).toMatch(/^[0-9a-f]{40}$/);
	});

	it("takes one at a commit only it held, the commit kept by the ref", async () => {
		const { main, cut, sweep } = await setUp();
		const tree = await cut("left-alone", ["--detach", "@", "main"]);
		await git(
			tree,
			"commit",
			"-q",
			"--allow-empty",
			"-m",
			"only in left-alone",
		);
		const commit = await git(tree, "rev-parse", "HEAD");
		await settleWork(tree);

		const outcome = await sweep([], undefined, paced);

		const [ref] = await asides(main);
		expect(outcome.taken).toEqual([
			{ path: tree, commit, why: ENDED_PUT_ASIDE, aside: ref, asideIn: main },
		]);
		await git(main, "worktree", "prune");
		await git(main, "reflog", "expire", "--expire=now", "--all");
		await git(main, "gc", "-q", "--prune=now");
		expect(await git(main, "cat-file", "-t", commit)).toBe("commit");
	});

	it("takes one on a branch no remote holds whose ignored file its branch can't keep", async () => {
		// A git-ignored secret or note is in no commit, so it would go with
		// the tree; only what is made again, as build output, may.
		const { main, cut, sweep } = await setUp();
		const tree = await cut("left-unpushed", [
			"-b",
			"left-unpushed",
			"@",
			"main",
		]);
		writeFileSync(join(tree, ".gitignore"), ".env\n");
		await git(tree, "add", ".gitignore");
		await git(tree, "commit", "-q", "-m", "ignore .env");
		writeFileSync(join(tree, ".env"), "only here\n");
		await settleWork(tree, ".env");

		const outcome = await sweep([], undefined, paced);

		const [ref] = await asides(main);
		expect(outcome.taken).toEqual([
			{
				path: tree,
				branch: "left-unpushed",
				unpushed: true,
				why: ENDED_PUT_ASIDE,
				aside: ref,
				asideIn: main,
			},
		]);
		expect(await git(main, "show", `${ref}:.env`)).toBe("only here");
	});

	it("takes one on a branch no remote holds whose reflog alone holds a commit it stood at", async () => {
		const { main, cut, sweep } = await setUp();
		const tree = await cut("left-reset", ["-b", "left-reset", "@", "main"]);
		await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
		await git(tree, "commit", "-q", "--allow-empty", "-m", "reset away");
		const away = await git(tree, "rev-parse", "HEAD");
		await git(tree, "reset", "-q", "--hard", "HEAD~1");
		await settleWork(tree);

		const outcome = await sweep([], undefined, paced);

		const [ref] = await asides(main);
		expect(outcome.taken.map((one) => one.aside)).toEqual([ref]);
		expect(existsSync(tree), `${tree} is taken`).toBe(false);
		expect(
			await git(main, "rev-list", "--parents", "-1", ref ?? "no ref"),
			"the commit reset away is a parent of the record",
		).toContain(away);
	});

	it("keeps one where no runner paces its takes", async () => {
		const { main, cut, sweep } = await setUp();
		const tree = await leftWithWork(cut, "left-unpaced");

		const outcome = await sweep();

		expect(outcome.kept).toEqual([
			{ path: tree, why: `${UNCOMMITTED_KEPT}${UNPACED}` },
		]);
		expect(await asides(main)).toEqual([]);
	});

	it("keeps one a quest claims until its work is spent", async () => {
		const { main, cut, sweep } = await setUp();
		const tree = await leftWithWork(cut, "left-claimed");

		const outcome = await sweep(
			{ held: [], untilSpent: [tree] },
			undefined,
			paced,
		);

		expect(outcome.kept).toEqual([
			{ path: tree, why: `${UNCOMMITTED_KEPT}${CLAIMED}` },
		]);
		expect(await asides(main)).toEqual([]);
	});

	it("says every reason where more than one keeps its work from going aside", async () => {
		const { main, cut, sweep } = await setUp();
		const tree = await cut("left-twice-over", ["--detach", "@", "main"]);
		writeFileSync(join(tree, "notes.txt"), "written today\n");

		const outcome = await sweep({ held: [], untilSpent: [tree] });

		expect(outcome.kept).toEqual([
			{
				path: tree,
				why: `${UNCOMMITTED_KEPT}${UNPACED}; and a quest claimed it, so its work may be wanted still; and its HEAD is not known to have stood still a day`,
			},
		]);
		expect(await asides(main)).toEqual([]);
	});

	it("keeps one whose HEAD moved within the day", async () => {
		const { main, cut, sweep } = await setUp();
		const tree = await cut("left-today", ["--detach", "@", "main"]);
		await git(
			tree,
			"commit",
			"-q",
			"--allow-empty",
			"-m",
			"only in left-today",
		);

		const outcome = await sweep([], undefined, paced);

		expect(outcome.kept).toEqual([
			{ path: tree, why: `${UNHELD_KEPT}${UNSETTLED}` },
		]);
		expect(await asides(main)).toEqual([]);
	});

	it("keeps one a file of which changed within the day, and remembers nothing", async () => {
		const { main, state, cut, sweep } = await setUp();
		const tree = await landed(cut, "left-changing");
		writeFileSync(join(tree, "notes.txt"), "written today\n");
		await settleWork(tree);

		const outcome = await sweep([], undefined, paced);

		expect(outcome.taken).toEqual([]);
		expect(outcome.kept).toEqual([
			{
				path: tree,
				why: `${UNCOMMITTED_KEPT}; not put aside: a file of it changed within the day`,
			},
		]);
		expect(readFileSync(join(tree, "notes.txt"), "utf8")).toBe(
			"written today\n",
		);
		expect(await asides(main)).toEqual([]);
		expect(
			existsSync(join(state, ENDED_KEPT))
				? JSON.parse(readFileSync(join(state, ENDED_KEPT), "utf8"))
				: {},
			"time alone lifts it, so no run remembers it",
		).toEqual({});
	});

	it("keeps one a process works in, asked again before it moves", async () => {
		const { main, cut, sweep } = await setUp();
		const tree = await leftWithWork(cut, "left-busy");
		const before = await git(tree, "status", "--porcelain");

		const outcome = await sweep([], undefined, {
			...paced,
			busyAmong: async (paths) => new Set(paths),
		});

		expect(outcome.kept).toEqual([
			{ path: tree, why: "a session took it up again" },
		]);
		expect(await git(tree, "status", "--porcelain")).toBe(before);
		expect(await asides(main)).toEqual([]);
	});

	it("keeps one whose work no putting aside holds, moving nothing the next run", async () => {
		const { main, cut, sweep } = await setUp();
		const tree = await leftWithWork(cut, "left-part-way");
		const gitDir = await git(tree, "rev-parse", "--absolute-git-dir");
		writeFileSync(join(gitDir, "MERGE_HEAD"), "");
		const before = await git(tree, "status", "--porcelain");
		const why = `${UNCOMMITTED_KEPT}; not put aside: a rebase, merge, pick, revert or bisect is part way in it, which no commit records`;

		const first = await sweep([], undefined, paced);
		const second = await sweep([], undefined, paced);

		expect(first.kept).toEqual([{ path: tree, why }]);
		expect(first.refused).toEqual([]);
		expect(second.kept).toEqual([{ path: tree, why }]);
		expect(second.endedStood, "passed over as kept before").toBe(1);
		expect(await git(tree, "status", "--porcelain")).toBe(before);
		expect(await asides(main)).toEqual([]);
	});

	it("keeps one whose reflog git was cut off reading, and takes it the next run", async () => {
		const { main, state, cut, sweep } = await setUp();
		const tree = await leftWithWork(cut, "left-unread");
		// Read without writing its index, which a write would make new.
		const status = () =>
			git(tree, "--no-optional-locks", "status", "--porcelain");
		const before = await status();

		const first = await sweep([], undefined, {
			...paced,
			exec: cutOffAside("reflog"),
		});

		expect(first.taken, "a reflog unread is not an empty one").toEqual([]);
		expect(first.kept.map((kept) => kept.path)).toEqual([tree]);
		expect(first.kept[0]?.why).toContain(
			`${UNCOMMITTED_KEPT}; not put aside: `,
		);
		expect(await status()).toBe(before);
		expect(await asides(main)).toEqual([]);
		expect(remembered(state), "no verdict, so none is remembered").toEqual({});

		const second = await sweep([], undefined, paced);

		expect(second.kept, "nothing keeps it now").toEqual([]);
		expect(second.taken.map((taken) => taken.path)).toEqual([tree]);
	});

	it("takes one an unpaced run kept before, once a runner paces its takes", async () => {
		const { main, cut, sweep } = await setUp();
		const tree = await leftWithWork(cut, "left-for-the-paced");

		const first = await sweep([]);
		const second = await sweep([], undefined, paced);

		expect(first.kept).toEqual([
			{ path: tree, why: `${UNCOMMITTED_KEPT}${UNPACED}` },
		]);
		expect(second.taken.map((taken) => taken.path)).toEqual([tree]);
		expect(await asides(main)).toHaveLength(1);
	});

	it("takes one at a commit only it held that an unpaced run kept and remembered", async () => {
		const { main, state, cut, sweep } = await setUp();
		const tree = await cut("left-remembered", ["--detach", "@", "main"]);
		await git(tree, "commit", "-q", "--allow-empty", "-m", "only here");
		await settleWork(tree);

		const first = await sweep([]);
		const kept = JSON.stringify(remembered(state));
		const second = await sweep([], undefined, paced);

		expect(first.kept).toEqual([
			{ path: tree, why: `${UNHELD_KEPT}${UNPACED}` },
		]);
		expect(kept, "what the unpaced run remembers is the keep alone").toContain(
			`"${UNHELD_KEPT}"`,
		);
		expect(second.taken.map((taken) => taken.path)).toEqual([tree]);
		expect(await asides(main)).toHaveLength(1);
	});

	it("says which ref holds its work where the tree then can't be removed", async () => {
		const { main, cut, sweep } = await setUp();
		const tree = await leftWithWork(cut, "left-read-only");
		mkdirSync(join(tree, "locked"));
		writeFileSync(join(tree, "locked", "held.txt"), "can't be removed\n");
		await settleWork(tree, "README.md", "notes.txt", "locked/held.txt");
		chmodSync(join(tree, "locked"), 0o555);

		const outcome = await sweep([], undefined, paced);

		const [left] = readdirSync(dirname(tree)).filter((name) =>
			name.startsWith(`${basename(tree)}.going-`),
		);
		if (left !== undefined)
			chmodSync(join(dirname(tree), left, "locked"), 0o755);
		const [ref] = await asides(main);
		expect(ref, "its work was put aside first").toBeDefined();
		expect(outcome.taken).toEqual([]);
		expect(outcome.refused.map((refused) => refused.path)).toEqual([tree]);
		expect(outcome.refused[0]?.why).toContain(`; its work is held by ${ref}`);
		// Said apart from the words, so whoever listed the tree is told.
		expect(outcome.refused[0]).toMatchObject({ aside: ref, asideIn: main });
	});
});
