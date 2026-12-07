/**
 * `work record` with no paths named refuses to sweep in build output.
 *
 * On 12 October a branch without its sibling's `.gitignore` had a Rust
 * `target/` directory committed and pushed by a record that named no
 * paths. A build's output is never work, and taking it back out means
 * rewriting a pushed branch, so such a sweep is refused before anything
 * is staged, and naming the paths is the way on.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { forgetTreeBroker } from "../../../extensions/work-integration/broker.ts";
import workIntegration from "../../../extensions/work-integration/index.ts";
import {
	SWEEP_LIMIT,
	sweepObjection,
} from "../../../extensions/work-integration/tools/sweep.ts";
import type { ChangedPath } from "../../../lib/core/work/index.ts";
import {
	type TreeClaims,
	WORK_TREE_CLAIMS,
} from "../../../lib/core/work/index.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";
import {
	activateWith,
	HEADLESS,
	toolNamed,
} from "../support/review-extension.ts";

/** Untracked files at these paths. */
function untracked(...paths: string[]): ChangedPath[] {
	return paths.map((path) => ({ path, staged: false, kind: "untracked" }));
}

describe("what a sweep would take in", () => {
	it("is fine for ordinary new and changed files", () => {
		expect(
			sweepObjection([
				...untracked("src/new.rs", "docs/target-audience.md"),
				{ path: "target/kept.txt", staged: false, kind: "modified" },
			]),
		).toBeUndefined();
	});

	it("names each build-output directory with how many files it holds", () => {
		const said = sweepObjection(
			untracked(
				"modules/disk-guard/target/debug/a",
				"modules/disk-guard/target/debug/b",
				"web/node_modules/x/index.js",
				"src/main.rs",
			),
		);

		expect(said).toContain("modules/disk-guard/target/ (2 files)");
		expect(said).toContain("web/node_modules/ (1 file)");
		expect(said).toContain(".gitignore");
		expect(said).toContain("name the paths");
	});

	it("does not read a file named like a build directory as one", () => {
		expect(sweepObjection(untracked("docs/target"))).toBeUndefined();
	});

	it("refuses a pile of untracked files past the limit, naming where", () => {
		const many = Array.from({ length: SWEEP_LIMIT + 1 }, (_, i) =>
			i === 0 ? "README.extra" : `vendor/lib/f${i}.c`,
		);

		const said = sweepObjection(untracked(...many));

		expect(said).toContain(`${SWEEP_LIMIT + 1} untracked files`);
		expect(said).toContain(`vendor/ (${SWEEP_LIMIT} files)`);
		expect(said).toContain('paths ["."]');
	});

	it("lets exactly the limit through", () => {
		const many = Array.from({ length: SWEEP_LIMIT }, (_, i) => `v/f${i}`);

		expect(sweepObjection(untracked(...many))).toBeUndefined();
	});
});

let repo: string;
let savedState: string | undefined;

beforeEach(async () => {
	savedState = process.env.XDG_STATE_HOME;
	forgetTreeBroker();
	repo = await freshRepo("record-sweep");
	process.env.XDG_STATE_HOME = join(repo, ".git", "state");
});

afterEach(() => {
	forgetTreeBroker();
	if (savedState === undefined) delete process.env.XDG_STATE_HOME;
	else process.env.XDG_STATE_HOME = savedState;
	disposeRepo(repo);
});

/** The work tool, holding the repo as a quest's tree. */
function workTool() {
	const stub = activateWith(workIntegration);
	stub.pi.events.on(WORK_TREE_CLAIMS, (data) => {
		(data as TreeClaims).paths.push(repo);
	});
	const work = toolNamed(stub, "work");
	// Record reads the session's gate history for the prose gate.
	const ctx = { ...HEADLESS, sessionManager: { getEntries: () => [] } };
	return (args: Record<string, unknown>) =>
		work.execute("call", args, undefined, undefined, ctx) as Promise<{
			content: { text: string }[];
			details?: { ok?: boolean; recorded?: number };
		}>;
}

/** A source change beside a build's output directory. */
function workBesideTarget(): void {
	writeFileSync(join(repo, "lib.rs"), "fn main() {}\n");
	mkdirSync(join(repo, "target", "debug"), { recursive: true });
	writeFileSync(join(repo, "target", "debug", "lib"), "binary\n");
}

describe("recording through the work tool", () => {
	it("stages nothing and commits nothing when the sweep takes build output", async () => {
		workBesideTarget();
		const before = await git(repo, "rev-parse", "HEAD");

		const answer = await workTool()({
			action: "record",
			tree: repo,
			subject: "feat(lib): add the library",
		});

		expect(answer.content[0]?.text).toContain("target/ (1 file)");
		expect(await git(repo, "rev-parse", "HEAD")).toBe(before);
		expect(await git(repo, "diff", "--cached", "--name-only")).toBe("");
	});

	// A seat's first commit on a branch undid 151 files of main on
	// 7 December: its index stood at the commit the branch was started
	// from, and the branch at a newer one.
	/**
	 * The repo sparse on `in/`, its branch at the newer of two commits
	 * and its index at the older, the newer having changed `out/b.txt`
	 * and `in/theirs.txt`; answers the newer.
	 */
	async function behindItsBranch(): Promise<string> {
		mkdirSync(join(repo, "in"));
		mkdirSync(join(repo, "out"));
		writeFileSync(join(repo, "in", "a.txt"), "one\n");
		writeFileSync(join(repo, "in", "theirs.txt"), "one\n");
		writeFileSync(join(repo, "out", "b.txt"), "one\n");
		await git(repo, "add", "-A");
		await git(repo, "commit", "-q", "-m", "older");
		const older = await git(repo, "rev-parse", "HEAD");
		writeFileSync(join(repo, "in", "theirs.txt"), "two\n");
		writeFileSync(join(repo, "out", "b.txt"), "two\n");
		await git(repo, "commit", "-q", "-am", "newer");
		const newer = await git(repo, "rev-parse", "HEAD");
		await git(repo, "sparse-checkout", "set", "--cone", "in");
		await git(repo, "checkout", "-q", "-b", "topic", older);
		await git(repo, "update-ref", "refs/heads/topic", newer);
		return newer;
	}

	it("brings an index that stands behind its branch up to it, and records the tree's own edit alone", async () => {
		const newer = await behindItsBranch();
		writeFileSync(join(repo, "in", "a.txt"), "mine\n");

		const answer = await workTool()({
			action: "record",
			tree: repo,
			subject: "feat(in): say mine",
		});

		expect(answer.content[0]?.text).toContain("Recorded 1 path");
		expect(answer.content[0]?.text).toContain(
			"stood 1 commit behind its branch",
		);
		expect(answer.content[0]?.text).toContain(
			'1 file this sparse tree doesn\'t hold ("out/b.txt")',
		);
		expect(await git(repo, "rev-parse", "HEAD~1")).toBe(newer);
		expect(await git(repo, "diff", "--name-only", "HEAD~1", "HEAD")).toBe(
			"in/a.txt",
		);
		expect(await git(repo, "status", "--porcelain")).toBe("");
	});

	it("says the tree is clean, and that its index was brought up, where that was all there was", async () => {
		const newer = await behindItsBranch();

		const answer = await workTool()({
			action: "record",
			tree: repo,
			subject: "feat(in): say nothing",
		});

		expect(answer.content[0]?.text).toContain("the tree is clean");
		expect(answer.content[0]?.text).toContain(
			"stood 1 commit behind its branch",
		);
		expect(await git(repo, "rev-parse", "HEAD")).toBe(newer);
		expect(await git(repo, "status", "--porcelain")).toBe("");
	});

	it("commits and stages nothing where the tree's edit is to a file the branch changed too", async () => {
		const newer = await behindItsBranch();
		writeFileSync(join(repo, "in", "theirs.txt"), "mine\n");

		const answer = await workTool()({
			action: "record",
			tree: repo,
			subject: "feat(in): say mine",
			paths: ["in/theirs.txt"],
		});

		expect(answer.content[0]?.text).toContain(
			'changes 1 file this sparse tree doesn\'t hold ("out/b.txt")',
		);
		expect(answer.content[0]?.text).toContain(
			"Nothing was changed, staged or committed.",
		);
		expect(await git(repo, "rev-parse", "HEAD")).toBe(newer);
		expect(
			await git(repo, "diff", "--name-only"),
			"its own edit is left unstaged, apart from what the index was behind by",
		).toBe("in/theirs.txt");
	});

	it("records the paths named, and counts only what it committed", async () => {
		workBesideTarget();

		const answer = await workTool()({
			action: "record",
			tree: repo,
			subject: "feat(lib): add the library",
			paths: ["lib.rs"],
		});

		expect(await git(repo, "show", "--name-only", "--format=", "HEAD")).toBe(
			"lib.rs",
		);
		expect(answer.details?.recorded).toBe(1);
		expect(answer.content[0]?.text).toContain("Recorded 1 path in");
	});
});
