/**
 * A tree git is refused in because it holds a repository a command
 * made inside it (`nested-gits.ts`) is one its own session can put
 * right, so reclaim and release leave it where it is, work and all,
 * rather than set it aside as a tree nothing can read.
 */

import {
	cpSync,
	existsSync,
	mkdirSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { treeDir } from "../../../extensions/work-integration/broker.ts";
import { gitRules } from "../../../lib/internal/sandbox/sandbox.ts";
import { gitRun } from "../../../lib/internal/sandbox/tree-git.ts";
import { displayPath } from "../../../lib/ui/path.ts";
import { git } from "../../support/git-fixture.ts";
import {
	checkout,
	cut,
	cutWhereTheToolCuts,
	scratchDir,
	work,
} from "./worked.ts";

afterEach(() => {
	vi.unstubAllEnvs();
});

/** An hour, well past the grace a cut in progress is given. */
const AN_HOUR = 60 * 60 * 1000;

/**
 * A repository under a home folder of this test's own, where the fence
 * would keep it read-only, so a tree of it is one git runs in.
 */
function guarded(): string {
	vi.stubEnv("HOME", scratchDir());
	const repository = join(scratchDir(), "src", "guarded");
	mkdirSync(repository, { recursive: true });
	cpSync(checkout(), repository, { recursive: true });
	return repository;
}

/** A worktree of `repository` at `path`, cut an hour ago. */
async function worktree(repository: string, path: string): Promise<void> {
	await git(repository, "worktree", "add", "-q", "--detach", path);
	const at = (Date.now() - AN_HOUR) / 1000;
	utimesSync(join(path, ".git"), at, at);
}

/** A repository of its own inside `tree`, which its index then names. */
async function nested(tree: string): Promise<void> {
	const inner = join(tree, "inner");
	mkdirSync(inner);
	cpSync(checkout(), inner, { recursive: true });
	await git(tree, "add", "inner");
}

describe("a tree holding a repository a command made inside it", () => {
	it("isn't one reclaim's survey counts as unreadable", async () => {
		const path = join(treeDir(), "snapshot-nested");
		mkdirSync(treeDir(), { recursive: true });
		await worktree(guarded(), path);
		await nested(path);
		expect(
			gitRun(path, ["status"], gitRules()),
			"git is refused there, in words its session can act on",
		).toMatchObject({ curable: true });

		const answer = await work({ action: "tidy", tree: checkout() });

		expect(answer.details).toMatchObject({ stranded: 0 });
		expect(answer.text).not.toContain(displayPath(path));
	});

	it("isn't set aside whole by a release, which says git's refusal instead", async () => {
		cutWhereTheToolCuts();
		const { key, path } = await cut();
		rmSync(path, { recursive: true });
		await worktree(guarded(), path);
		await nested(path);
		writeFileSync(join(path, "notes.txt"), "work\n");

		const released = await work({ action: "release", tree: key });

		expect(released.details.aside, released.text).toBeUndefined();
		expect(released.text).toContain("holds a repository of its own at inner");
		expect(
			existsSync(join(path, "notes.txt")),
			"the work is where it was",
		).toBe(true);
	});
});
