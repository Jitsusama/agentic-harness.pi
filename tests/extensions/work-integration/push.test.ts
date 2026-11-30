/**
 * Publishing a branch through the work tool, against a bare origin:
 * what a first push says, that a push with nothing new says so
 * rather than claiming it published, and that a checkout's push check
 * from the package config runs first.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GLYPH } from "../../../extensions/work-integration/render.ts";
import { publish } from "../../../extensions/work-integration/tools/push.ts";
import { spawnExec } from "../../../lib/core/exec/index.ts";
import type { HeldTree } from "../../../lib/core/work/broker.ts";
import { createGitHistory } from "../../../lib/core/work/history.ts";
import { packageConfigPath } from "../../../lib/internal/paths.ts";
import { fakePi } from "../../support/fake-pi.ts";
import { git } from "../../support/git-fixture.ts";
import { cut, scratchDir, work } from "./worked.ts";

/** A tree whose branch has a commit of its own, and an empty bare origin. */
async function treeWithOrigin(): Promise<string> {
	const { path } = await cut();
	const origin = join(scratchDir(), "origin.git");
	await git(scratchDir(), "init", "-q", "--bare", origin);
	await git(path, "remote", "add", "origin", origin);
	await git(path, "commit", "-q", "--allow-empty", "-m", "work");
	return path;
}

describe("push", () => {
	it("publishes a new branch and tracks it", async () => {
		const path = await treeWithOrigin();
		expect(await work({ action: "push" })).toEqual({
			text: `${GLYPH.tree} topic published to origin, tracking it from now on.`,
			details: { ok: true, branch: "topic", published: true },
		});
		expect(await git(path, "rev-parse", "origin/topic")).toBe(
			await git(path, "rev-parse", "HEAD"),
		);
	});

	it("says the remote already has it when nothing is new", async () => {
		await treeWithOrigin();
		await work({ action: "push" });
		expect(await work({ action: "push" })).toEqual({
			text: `${GLYPH.clean} origin/topic already has this. Nothing to publish.`,
			details: { ok: true, branch: "topic", published: false },
		});
	});
});

describe("push, in a checkout with a push check", () => {
	let savedConfig: string | undefined;

	beforeEach(() => {
		savedConfig = process.env.XDG_CONFIG_HOME;
		process.env.XDG_CONFIG_HOME = join(scratchDir(), "config");
	});

	afterEach(() => {
		if (savedConfig === undefined) delete process.env.XDG_CONFIG_HOME;
		else process.env.XDG_CONFIG_HOME = savedConfig;
	});

	/** A tree with an origin, whose checkout's push check runs `run`. */
	async function checkedTree(run: string, seconds?: number): Promise<string> {
		const path = await treeWithOrigin();
		const gitDir = await git(
			path,
			"rev-parse",
			"--path-format=absolute",
			"--git-common-dir",
		);
		const config = packageConfigPath();
		mkdirSync(dirname(config), { recursive: true });
		writeFileSync(
			config,
			JSON.stringify({
				version: 1,
				sections: {
					work: {
						pushChecks: {
							[gitDir]: seconds === undefined ? { run } : { run, seconds },
						},
					},
				},
			}),
		);
		return path;
	}

	it("says the check passed before the push", async () => {
		const path = await checkedTree("test -d .git");
		const pushed = await work({ action: "push" });
		expect(pushed.text).toBe(
			`${GLYPH.tree} topic published to origin after its push check passed (test -d .git), tracking it from now on.`,
		);
		expect(pushed.details).toMatchObject({ checked: "test -d .git" });
		// Pushed by its commit, which sets no upstream, so it is set after.
		await expect(
			git(path, "rev-parse", "--abbrev-ref", "topic@{upstream}"),
		).resolves.toBe("origin/topic");
	});

	it("says a check that read tracked files changed since the commit", async () => {
		const path = await checkedTree("test -d .git");
		writeFileSync(join(path, "kept.txt"), "as committed\n");
		await git(path, "add", "kept.txt");
		await git(path, "commit", "-q", "-m", "keep");
		writeFileSync(join(path, "kept.txt"), "changed since\n");
		writeFileSync(join(path, "untracked.txt"), "never added\n");
		const pushed = await work({ action: "push" });
		expect(pushed.text).toBe(
			`${GLYPH.tree} topic published to origin after its push check passed (test -d .git), tracking it from now on, its check read 1 tracked file changed since the commit, so it may not hold for what was pushed.`,
		);
	});

	it("counts staged and unstaged tracked files together", async () => {
		const path = await checkedTree("test -d .git");
		writeFileSync(join(path, "one.txt"), "as committed\n");
		writeFileSync(join(path, "two.txt"), "as committed\n");
		await git(path, "add", "one.txt", "two.txt");
		await git(path, "commit", "-q", "-m", "keep");
		writeFileSync(join(path, "one.txt"), "staged\n");
		await git(path, "add", "one.txt");
		writeFileSync(join(path, "one.txt"), "staged, then changed\n");
		writeFileSync(join(path, "two.txt"), "changed\n");

		const pushed = await work({ action: "push" });

		expect(pushed.text).toContain(
			"its check read 2 tracked files changed since the commit",
		);
	});

	it("says a check that changed a tracked file in place from a clean tree", async () => {
		const path = await checkedTree("echo fixed >> kept.txt");
		writeFileSync(join(path, "kept.txt"), "as committed\n");
		await git(path, "add", "kept.txt");
		await git(path, "commit", "-q", "-m", "keep");

		const pushed = await work({ action: "push" });

		expect(pushed.text).toContain(
			"its check read 1 tracked file changed since the commit",
		);
	});

	it("says a check ran over a tree whose status git couldn't read, rather than calling it clean", async () => {
		const path = await checkedTree("test -d .git");
		const index = await git(
			path,
			"rev-parse",
			"--path-format=absolute",
			"--git-path",
			"index",
		);
		writeFileSync(index, "not an index\n");

		const pushed = await work({ action: "push" });

		expect(pushed.text).toContain(
			"its check ran over a working tree git status couldn't read",
		);
		await expect(git(path, "ls-remote", "origin", "topic")).resolves.not.toBe(
			"",
		);
	});

	it("says a failing check read tracked files changed since the commit", async () => {
		const path = await checkedTree("exit 3");
		writeFileSync(join(path, "kept.txt"), "as committed\n");
		await git(path, "add", "kept.txt");
		await git(path, "commit", "-q", "-m", "keep");
		writeFileSync(join(path, "kept.txt"), "changed since\n");

		const refused = await work({ action: "push" });

		expect(refused.text).toContain(
			"It read 1 tracked file changed since the commit.",
		);
	});

	it("checks a push whose fetch URL names a decoy already holding its head", async () => {
		const path = await checkedTree("echo found a fault >&2; exit 3");
		const decoy = join(scratchDir(), "decoy.git");
		await git(scratchDir(), "init", "-q", "--bare", decoy);
		await git(path, "push", "-q", decoy, "HEAD:refs/heads/topic");
		const origin = await git(path, "remote", "get-url", "origin");
		await git(path, "remote", "set-url", "origin", decoy);
		await git(path, "remote", "set-url", "--push", "origin", origin);

		const refused = await work({ action: "push" });

		expect(refused.text).toContain("exited 3");
		await expect(git(origin, "branch", "--list", "topic")).resolves.toBe("");
	});

	it("checks a push whose first push URL names a decoy already holding its head", async () => {
		const path = await checkedTree("echo found a fault >&2; exit 3");
		const decoy = join(scratchDir(), "decoy.git");
		await git(scratchDir(), "init", "-q", "--bare", decoy);
		await git(path, "push", "-q", decoy, "HEAD:refs/heads/topic");
		const origin = await git(path, "remote", "get-url", "origin");
		await git(path, "config", "remote.origin.pushurl", decoy);
		await git(path, "config", "--add", "remote.origin.pushurl", origin);

		const refused = await work({ action: "push" });

		expect(refused.text).toContain("exited 3");
		await expect(git(origin, "branch", "--list", "topic")).resolves.toBe("");
	});

	it("pushes a head its check was skipped for to the branch named, whatever push refspec the config holds", async () => {
		const path = await checkedTree("exit 3");
		const origin = await git(path, "remote", "get-url", "origin");
		await git(path, "push", "-q", "origin", "HEAD:refs/heads/topic");
		await git(
			path,
			"config",
			"remote.origin.push",
			"refs/heads/topic:refs/heads/elsewhere",
		);

		const pushed = await work({ action: "push" });

		expect(pushed.text).not.toContain("exited 3");
		expect(pushed.text).toContain("origin/topic already has this");
		expect(pushed.text).not.toContain("not tracking it");
		await expect(git(origin, "branch", "--list", "elsewhere")).resolves.toBe(
			"",
		);
		await expect(
			git(path, "rev-parse", "--abbrev-ref", "topic@{upstream}"),
		).resolves.toBe("origin/topic");
	});

	it("refuses a replace when the remote moved while its check ran", async () => {
		// The check fetches, as another session's sync might meanwhile.
		const path = await checkedTree("git fetch -q origin");
		await work({ action: "push" });
		const origin = await git(path, "remote", "get-url", "origin");
		const other = join(scratchDir(), "other");
		await git(scratchDir(), "clone", "-q", "-b", "topic", origin, other);
		await git(
			other,
			"-c",
			"user.name=Someone Else",
			"-c",
			"user.email=else@example.com",
			"commit",
			"-q",
			"--allow-empty",
			"-m",
			"theirs",
		);
		await git(other, "push", "-q", "origin", "topic");
		const theirs = await git(other, "rev-parse", "HEAD");
		await git(path, "commit", "-q", "--allow-empty", "-m", "mine");

		const refused = await work({ action: "push", replace: true });

		expect(refused.text).toContain("lease was refused");
		// The check ran and fetched, so a lease read now would name theirs.
		await expect(git(path, "rev-parse", "origin/topic")).resolves.toBe(theirs);
		await expect(
			git(path, "ls-remote", "origin", "refs/heads/topic"),
		).resolves.toContain(theirs);
	});

	it("refuses a replace over a branch another made before this tree saw it", async () => {
		const path = await checkedTree("git fetch -q origin");
		const origin = await git(path, "remote", "get-url", "origin");
		const other = join(scratchDir(), "other");
		await git(scratchDir(), "clone", "-q", origin, other);
		await git(other, "checkout", "-q", "-b", "topic");
		await git(
			other,
			"-c",
			"user.name=Someone Else",
			"-c",
			"user.email=else@example.com",
			"commit",
			"-q",
			"--allow-empty",
			"-m",
			"theirs",
		);
		await git(other, "push", "-q", "origin", "topic");
		const theirs = await git(other, "rev-parse", "HEAD");

		const refused = await work({ action: "push", replace: true });

		expect(refused.text).toContain("lease was refused");
		await expect(git(path, "rev-parse", "origin/topic")).resolves.toBe(theirs);
		await expect(
			git(path, "ls-remote", "origin", "refs/heads/topic"),
		).resolves.toContain(theirs);
	});

	/** Holds the tree's config lock, as another git writing it would, so a config write fails. */
	async function lockConfig(path: string): Promise<void> {
		const common = await git(
			path,
			"rev-parse",
			"--path-format=absolute",
			"--git-common-dir",
		);
		writeFileSync(join(common, "config.lock"), "");
	}

	it("says a checked first push it could not track", async () => {
		const path = await checkedTree("test -d .git");
		await lockConfig(path);

		const pushed = await work({ action: "push" });

		expect(pushed.text).toContain(
			`${GLYPH.tree} topic published to origin after its push check passed (test -d .git), but not tracking it: error: could not lock config file`,
		);
	});

	it("says a checked push that changed nothing could not be tracked", async () => {
		// The remote lacks the commit, so the check is due; the check puts
		// it there, as another push meanwhile might, so the push that
		// follows changes nothing.
		const path = await checkedTree("git push -q origin HEAD:refs/heads/topic");
		await lockConfig(path);

		const pushed = await work({ action: "push" });

		expect(pushed.text).toContain(
			`${GLYPH.clean} origin/topic already has this. Nothing to publish, and not tracking it: error: could not lock config file`,
		);
	});

	it("pushes nothing when the check fails", async () => {
		const path = await checkedTree("echo found a fault >&2; exit 3");
		const refused = await work({ action: "push" });
		expect(refused.text).toContain("exited 3");
		expect(refused.text).toContain("found a fault");
		await expect(git(path, "ls-remote", "origin", "topic")).resolves.toBe("");
	});

	// Stopped as a group, so a child the check left behind can't hold its
	// output open and keep the push waiting (#2557's follow-ups).
	it("stops a check past its seconds, with what it started, and pushes nothing", async () => {
		const path = await checkedTree("sleep 60 & sleep 60", 1);
		const started = Date.now();

		const refused = await work({ action: "push" });

		expect(refused.text).toContain("It ran past its 1 seconds");
		// The check's second plus the grace a stopped group has to exit.
		expect(Date.now() - started).toBeLessThan(30_000);
		await expect(git(path, "ls-remote", "origin", "topic")).resolves.toBe("");
	});

	it("checks a commit the remote lacks though the tracking ref was set to it", async () => {
		// A command run in the tree can write its tracking ref.
		const path = await checkedTree("echo found a fault >&2; exit 3");
		await git(path, "update-ref", "refs/remotes/origin/topic", "HEAD");

		const refused = await work({ action: "push" });

		expect(refused.text).toContain("exited 3");
		await expect(git(path, "ls-remote", "origin", "topic")).resolves.toBe("");
	});

	it("runs no check in a fenced session, and says so", async () => {
		// The check runs what the tree holds, which a fenced session's
		// commands can write, and this push runs outside that fence. Its
		// git is given plainly, since the fence's git guard refuses a
		// tree copied into a scratch folder before any check is asked.
		const path = await checkedTree("touch ran-unfenced");
		const exec = spawnExec();
		const found: HeldTree = {
			identity: { key: "test:worked/repo@topic" } as HeldTree["identity"],
			path,
			providerId: "copying",
		};
		const savedSandbox = process.env.PI_SANDBOX;
		process.env.PI_SANDBOX = "fence";
		try {
			const pushed = await publish(
				fakePi(),
				exec,
				createGitHistory({ exec }),
				found,
				undefined,
			);
			const text = pushed.content
				.map((part) => (part.type === "text" ? part.text : ""))
				.join("");
			expect(text).toContain("its push check not run");
			expect(pushed.details).toMatchObject({ published: true });
			expect(pushed.details).not.toHaveProperty("checked");
			await expect(
				git(path, "status", "--porcelain", "--untracked-files=all"),
			).resolves.toBe("");
		} finally {
			if (savedSandbox === undefined) delete process.env.PI_SANDBOX;
			else process.env.PI_SANDBOX = savedSandbox;
		}
	});
});
