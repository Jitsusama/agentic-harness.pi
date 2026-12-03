/**
 * The git tree provider against a git that answers as each case says:
 * cutting, reusing, releasing and refusing trees and snapshots.
 *
 * Long because each case is one more way git can answer one provider:
 * each scripts its own git and asks through the request builders and
 * stock answers at the top, which a split would copy into every file
 * without making a case easier to find.
 */

import { execFileSync } from "node:child_process";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { RepoLocator } from "../../../lib/core/review/index.ts";
import {
	createGitTreeProvider,
	namesTheCutGives,
} from "../../../lib/core/work/providers/git.ts";
import { GUARD_WORDS } from "../../../lib/core/work/stranded.ts";
import { type TreeRequest, treeIdentity } from "../../../lib/core/work/tree.ts";
import { fakeExec } from "../../support/fake-exec.ts";

const checkedOut: RepoLocator = {
	key: "github:Shopify/world",
	localPath: "/src/world",
	remoteUrl: "https://github.com/Shopify/world.git",
};
const remoteOnly: RepoLocator = {
	key: "github:Shopify/world",
	remoteUrl: "https://github.com/Shopify/world.git",
};
const unplaceable: RepoLocator = { key: "meteorite:shop/world" };

const snapshot = (repo = checkedOut): TreeRequest => ({
	intent: "snapshot",
	repo,
	purpose: "Shopify/world#42",
	commit: "abc123",
});
/** A snapshot pinned at `commit`. */
const pinned = (commit: string): TreeRequest => ({
	intent: "snapshot",
	repo: checkedOut,
	purpose: "Shopify/world#42",
	commit,
});
const worktree = (
	repo = checkedOut,
): Extract<TreeRequest, { intent: "worktree" }> => ({
	intent: "worktree",
	repo,
	purpose: "fix-the-thing",
	branch: "fix/thing",
});

describe("the names a cut gives git", () => {
	it("gives a remote base in full too, as refreshStart hands it", () => {
		const names = namesTheCutGives({ ...worktree(), baseBranch: "origin/v1" });

		expect(names, "the base, alone and in full").toEqual(
			expect.arrayContaining(["origin/v1", "refs/remotes/origin/v1"]),
		);
	});

	it.each(["remotes/origin/v1", "refs/remotes/origin/v1"])(
		"gives a base spelled %s by the tracking name refreshStart hands git",
		(baseBranch) => {
			const names = namesTheCutGives({ ...worktree(), baseBranch });

			expect(names.at(-1), "the base's tracking name").toBe(
				"refs/remotes/origin/v1",
			);
		},
	);

	it("gives a snapshot's commit alone", () => {
		expect(namesTheCutGives(snapshot()), "the commit").toEqual(["abc123"]);
	});
});

/**
 * A repo where `worktree add` works and no tree has been cut yet.
 *
 * The second half matters: `ensure` asks whether one is already there
 * before cutting, so a fake that answers every command happily would
 * report a tree at every path and nothing would ever be cut.
 */
const ok = [
	{ when: ["rev-parse", "HEAD"], code: 128, stderr: "not a git repository" },
	{ when: ["--verify", "refs/heads/"], stdout: "abc123\n" },
	{ when: ["cat-file"], stdout: "" },
	{ when: ["worktree"], stdout: "" },
];

/** A repo where the branch asked for is on neither side yet. */
const fresh = [
	{ when: ["rev-parse", "HEAD"], code: 128, stderr: "not a git repository" },
	{ when: ["--verify"], code: 1 },
	{ when: ["symbolic-ref"], stdout: "refs/remotes/origin/main\n" },
	{ when: ["worktree"], stdout: "" },
];

/** The `worktree add` among the calls, which is no longer the first one. */
function addition(
	calls: readonly { command: string; args: string[] }[],
): { command: string; args: string[] } | undefined {
	return calls.find((call) => call.args.includes("add"));
}

describe("createGitTreeProvider", () => {
	it("applies to any repo, as the general case", () => {
		const { exec } = fakeExec(ok);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		expect(
			provider.appliesTo(checkedOut),
			"it applies to a repo checked out on this machine",
		).toBe(true);
		expect(
			provider.appliesTo(unplaceable),
			"it applies to a repo on no host it knows, with no checkout",
		).toBe(true);
		expect(provider.specificity).toBe(0);
	});

	it("says its release needs the folder, since `worktree remove` runs on it", () => {
		const { exec } = fakeExec(ok);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		expect(provider.releaseNeedsFolder, "a release needs the folder").toBe(
			true,
		);
	});

	it("detaches a snapshot at its commit", async () => {
		const { exec, calls } = fakeExec(ok);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		const { path } = await provider.ensure(snapshot());

		expect(addition(calls)?.command).toBe("git");
		expect(addition(calls)?.args).toEqual([
			"-C",
			"/src/world",
			"worktree",
			"add",
			"--detach",
			path,
			"abc123",
		]);
	});

	it("checks a worktree out at its branch", async () => {
		const { exec, calls } = fakeExec(ok);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		const { path } = await provider.ensure(worktree());

		expect(addition(calls)?.args).toEqual([
			"-C",
			"/src/world",
			"worktree",
			"add",
			path,
			"fix/thing",
		]);
	});

	it("makes a branch nobody has yet from the remote's default, tracking nothing", async () => {
		// `worktree add <path> <branch>` needs the branch to exist, so every
		// new piece of work began with `invalid reference` and a retry.
		// Tracking origin's default would make a later lease compare the
		// branch against main.
		const { exec, calls } = fakeExec(fresh);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		const { path } = await provider.ensure(worktree());

		expect(addition(calls)?.args).toEqual([
			"-C",
			"/src/world",
			"worktree",
			"add",
			"--no-track",
			"-b",
			"fix/thing",
			path,
			"origin/main",
		]);
	});

	it("makes the new branch from the base it was asked for", async () => {
		const { exec, calls } = fakeExec(fresh);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await provider.ensure({ ...worktree(), baseBranch: "release" });

		expect(addition(calls)?.args.at(-1)).toBe("release");
	});

	it("follows the remote's branch when only the remote has it", async () => {
		const { exec, calls } = fakeExec([
			{ when: ["rev-parse", "HEAD"], code: 128 },
			{ when: ["--verify", "refs/heads/"], code: 1 },
			{ when: ["--verify", "refs/remotes/origin/fix/thing"], stdout: "a\n" },
			{ when: ["worktree"], stdout: "" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		const { path } = await provider.ensure(worktree());

		expect(addition(calls)?.args.slice(4)).toEqual([
			"--track",
			"-b",
			"fix/thing",
			path,
			"origin/fix/thing",
		]);
	});

	it("says what to do when another checkout holds the branch", async () => {
		const { exec } = fakeExec([
			{ when: ["rev-parse", "HEAD"], code: 128 },
			{ when: ["--verify"], stdout: "a\n" },
			{
				when: ["worktree"],
				code: 128,
				stderr: "fatal: 'main' is already used by worktree at '/src/world'",
			},
		]);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await expect(
			provider.ensure({ ...worktree(), branch: "main" }),
		).rejects.toThrow(/\/src\/world.*new branch/s);
	});

	it("refuses a remote's branch as the branch to work on", async () => {
		// Asked for origin/main, it found no local branch and no
		// origin/origin/main, and made a local branch called origin/main,
		// which then shadowed origin's own in every command that named it.
		const { exec, calls } = fakeExec([
			{ when: ["rev-parse", "HEAD"], code: 128 },
			{ when: ["--verify", "refs/heads/origin/main"], code: 1 },
			{ when: ["--verify", "refs/remotes/origin/origin/main"], code: 1 },
			{ when: ["--verify", "refs/remotes/origin/main"], stdout: "a\n" },
			{ when: ["symbolic-ref"], stdout: "refs/remotes/origin/main\n" },
			{ when: ["worktree"], stdout: "" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await expect(
			provider.ensure({ ...worktree(), branch: "origin/main" }),
		).rejects.toThrow(
			/origin\/main is a remote's branch.*shadow.*name the branch.*snapshot/s,
		);
		expect(addition(calls)).toBeUndefined();
	});

	it("refuses a ref's full name as the branch to work on", async () => {
		// Given refs/remotes/origin/main, nothing bore it under refs/heads
		// or the remotes, so a branch refs/heads/refs/remotes/origin/main
		// was made, shadowing origin's main for git's every lookup.
		const { exec, calls } = fakeExec([
			{ when: ["rev-parse", "HEAD"], code: 128 },
			{ when: ["--verify"], code: 1 },
			{ when: ["symbolic-ref"], stdout: "refs/remotes/origin/main\n" },
			{ when: ["worktree"], stdout: "" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await expect(
			provider.ensure({ ...worktree(), branch: "refs/remotes/origin/main" }),
		).rejects.toThrow(/refs\/remotes\/origin\/main is a ref's full name/);
		expect(addition(calls)).toBeUndefined();
	});

	it("refuses a worktree from a checkout that mirrors its remote", async () => {
		// pi-packages keeps each package as a mirror, and its timed fetch
		// deleted a branch made there while a tree was working on it.
		const { exec, calls } = fakeExec([
			{
				when: ["--get-regexp", "mirror"],
				stdout: "remote.origin.mirror true\n",
			},
			...ok,
		]);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await expect(provider.ensure(worktree())).rejects.toThrow(
			/is a mirror.*Cut the worktree from a working checkout/,
		);
		expect(addition(calls)).toBeUndefined();
	});

	it("still pins a snapshot from a checkout that mirrors its remote", async () => {
		const { exec, calls } = fakeExec([
			{
				when: ["--get-regexp", "mirror"],
				stdout: "remote.origin.mirror true\n",
			},
			...ok,
		]);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await provider.ensure(snapshot());

		expect(addition(calls)?.args).toContain("--detach");
	});

	it("cuts a worktree where a remote says it is not a mirror", async () => {
		const { exec, calls } = fakeExec([
			{
				when: ["--get-regexp", "mirror"],
				stdout: "remote.origin.mirror false\n",
			},
			...ok,
		]);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await provider.ensure(worktree());

		expect(addition(calls)).toBeDefined();
	});

	it("works on a local branch of that name when there is one", async () => {
		const { exec, calls } = fakeExec([
			{ when: ["rev-parse", "HEAD"], code: 128 },
			{ when: ["--verify", "refs/heads/origin/main"], stdout: "a\n" },
			{ when: ["worktree"], stdout: "" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		const { path } = await provider.ensure({
			...worktree(),
			branch: "origin/main",
		});

		expect(addition(calls)?.args.slice(4)).toEqual([path, "origin/main"]);
	});

	const FULL = "fd2a6a5c8a1e21dc0dc2d2d5caabcbadbd32c7ae";

	it("fetches a commit it does not have before pinning it", async () => {
		const { exec, calls } = fakeExec([
			{ when: ["rev-parse", "HEAD"], code: 128 },
			{ when: ["cat-file"], code: 1 },
			{ when: ["fetch"], stdout: "" },
			{ when: ["worktree"], stdout: "" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await provider.ensure(pinned(FULL));

		const fetched = calls.findIndex((call) => call.args.includes("fetch"));
		expect(calls[fetched]?.args).toContain(FULL);
		expect(fetched).toBeLessThan(
			calls.findIndex((call) => call.args.includes("add")),
		);
	});

	it("looks for a short commit it does not have on origin's branches", async () => {
		// git fetches by a full id only. Asked for fd2a6a5c8a1e, a merge
		// just made on origin's main, the fetch by that id fetched
		// nothing, and the cut failed with git's bare "invalid
		// reference". Origin's branches are where a commit somebody
		// means usually is, so they are fetched instead.
		const { exec: before, calls } = fakeExec([
			{ when: ["rev-parse", "HEAD"], code: 128 },
			{ when: ["cat-file"], code: 1 },
			{ when: ["fetch"], stdout: "" },
			{ when: ["worktree"], stdout: "" },
		]);
		// The commit is here once origin's branches are.
		let came = false;
		const exec: typeof before = async (command, args) => {
			if (args.includes("fetch")) came = true;
			if (came && args.includes("cat-file")) {
				calls.push({ command, args });
				return { code: 0, stdout: "", stderr: "" };
			}
			return before(command, args);
		};
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await provider.ensure(pinned(FULL.slice(0, 12)));

		expect(addition(calls)?.args).toContain(FULL.slice(0, 12));
		const fetched = calls.find((call) => call.args.includes("fetch"));
		expect(fetched?.args).toEqual([
			"-C",
			"/src/world",
			"fetch",
			"--quiet",
			"--no-tags",
			"origin",
		]);
	});

	it("says a short commit is on neither side, and what to give instead", async () => {
		const { exec, calls } = fakeExec([
			{ when: ["rev-parse", "HEAD"], code: 128 },
			{ when: ["cat-file"], code: 1 },
			{ when: ["fetch"], stdout: "" },
			{ when: ["worktree"], stdout: "" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await expect(provider.ensure(pinned("0123456789ab"))).rejects.toThrow(
			/0123456789ab.*origin.*full id/s,
		);
		expect(addition(calls)).toBeUndefined();
	});

	it("puts the tree under the state directory, named by its identity", async () => {
		const { exec } = fakeExec(ok);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		const { path } = await provider.ensure(snapshot());

		expect(path).toBe(`/state/${treeIdentity(snapshot()).key}`);
	});

	// ISXEG8 on #2660: on a room the trees sit where fenced commands
	// write, so a link swapped in after the first cut could aim the next
	// one anywhere the worker can write.
	it("refuses a cut once its state directory leads somewhere else", async () => {
		const top = mkdtempSync(join(tmpdir(), "git-provider-root-"));
		try {
			mkdirSync(join(top, "first"));
			mkdirSync(join(top, "swapped"));
			const stateDir = join(top, "trees");
			symlinkSync(join(top, "first"), stateDir);
			const { exec, calls } = fakeExec(ok);
			const provider = createGitTreeProvider({
				exec,
				stateDir,
				subvolumes: async () => false,
			});
			await provider.ensure(snapshot());
			const cuts = calls.filter((call) => call.args.includes("add")).length;

			rmSync(stateDir);
			symlinkSync(join(top, "swapped"), stateDir);

			await expect(provider.ensure(worktree())).rejects.toThrow(
				/now leads to .*swapped.*, not to .*first.* where its trees go/,
			);
			expect(
				calls.filter((call) => call.args.includes("add")),
				"nothing more was cut",
			).toHaveLength(cuts);
		} finally {
			rmSync(top, { recursive: true, force: true });
		}
	});

	describe("confined, as on a cloud room", () => {
		let top: string;
		let stateDir: string;
		beforeEach(() => {
			top = realpathSync(mkdtempSync(join(tmpdir(), "git-provider-lane-")));
			mkdirSync(join(top, "lane"));
			mkdirSync(join(top, "elsewhere"));
			stateDir = join(top, "lane", "trees");
		});
		afterEach(() => rmSync(top, { recursive: true, force: true }));

		/** A provider confined to `top`, whose git makes the tree it cuts. */
		const confinedProvider = (answers = ok) => {
			const fake = fakeExec(answers);
			const exec: typeof fake.exec = (command, args) => {
				const at = args.indexOf("add");
				if (command === "git" && at >= 0) {
					const made = args.find((arg) => arg.startsWith(stateDir));
					if (made !== undefined) mkdirSync(made, { recursive: true });
				}
				return fake.exec(command, args);
			};
			const provider = createGitTreeProvider({
				exec,
				stateDir,
				confined: top,
				subvolumes: async () => false,
			});
			return { provider, calls: fake.calls };
		};

		it("refuses a cut through a link planted before its first, and cuts once none stands", async () => {
			symlinkSync(join(top, "elsewhere"), stateDir);
			const { provider, calls } = confinedProvider();

			await expect(provider.ensure(snapshot())).rejects.toThrow(/is a link/);
			expect(addition(calls), "nothing cut").toBeUndefined();

			rmSync(stateDir);
			const { path } = await provider.ensure(snapshot());
			expect(addition(calls), "cut where nothing stands yet").toBeDefined();
			expect(path).toBe(join(stateDir, treeIdentity(snapshot()).key));
		});

		it.each([
			["the lane's folder", () => join(top, "lane")],
			["the lane's trees folder", () => stateDir],
		])("refuses a cut through a link at %s", async (_level, at) => {
			rmSync(at(), { recursive: true, force: true });
			mkdirSync(join(top, "elsewhere", "trees"), { recursive: true });
			symlinkSync(join(top, "elsewhere"), at());
			const { provider, calls } = confinedProvider();

			await expect(provider.ensure(snapshot())).rejects.toThrow(/is a link/);
			expect(addition(calls), "nothing cut").toBeUndefined();
		});

		it("refuses a cut when the confinement's top is itself a link", async () => {
			const linked = `${top}-linked`;
			symlinkSync(top, linked);
			try {
				const fake = fakeExec(ok);
				const provider = createGitTreeProvider({
					exec: fake.exec,
					stateDir: join(linked, "lane", "trees"),
					confined: linked,
					subvolumes: async () => false,
				});

				await expect(provider.ensure(snapshot())).rejects.toThrow(/is a link/);
				expect(addition(fake.calls), "nothing cut").toBeUndefined();
			} finally {
				rmSync(linked, { force: true });
			}
		});

		it("refuses a link leading nowhere at the tree's own name", async () => {
			mkdirSync(stateDir);
			symlinkSync(
				join(top, "elsewhere", "not-yet"),
				join(stateDir, treeIdentity(snapshot()).key),
			);
			const { provider, calls } = confinedProvider();

			await expect(provider.ensure(snapshot())).rejects.toThrow(/is a link/);
			expect(addition(calls), "nothing cut").toBeUndefined();
		});

		it("hands over no standing tree reached through a link", async () => {
			symlinkSync(join(top, "elsewhere"), stateDir);
			const { provider, calls } = confinedProvider([
				{ when: ["rev-parse", "HEAD"], stdout: "abc123\n" },
			]);

			await expect(provider.ensure(snapshot())).rejects.toThrow(/is a link/);
			expect(
				calls.some((call) => call.args.includes("rev-parse")),
				"the tree wasn't even read",
			).toBe(false);
		});

		it("takes out a tree git made outside the lane, where it really is, unforced", async () => {
			const { provider, calls } = createGitTreeProviderMakingElsewhere();

			await expect(provider.ensure(snapshot())).rejects.toThrow(
				/was made at .*elsewhere.*taken out again/,
			);
			const removal = calls.find((call) => call.args.includes("remove"));
			expect(removal?.args, "removed by its real path, not forced").toEqual([
				"-C",
				"/src/world",
				"worktree",
				"remove",
				join(top, "elsewhere", treeIdentity(snapshot()).key),
			]);
		});

		it("says so when the tree git made outside the lane won't come out", async () => {
			const { provider } = createGitTreeProviderMakingElsewhere([
				{ when: ["remove"], code: 128, stderr: "fatal: has changes" },
				...ok,
			]);

			await expect(provider.ensure(snapshot())).rejects.toThrow(
				/couldn't be taken out \(fatal: has changes\); remove it by hand/,
			);
		});

		it("releases a lane's tree where it really is", async () => {
			const tree = join(stateDir, treeIdentity(snapshot()).key);
			mkdirSync(tree, { recursive: true });
			const { provider, calls } = confinedProvider();

			await provider.release({
				identity: treeIdentity(snapshot()),
				path: tree,
				providerId: provider.id,
			});

			const removal = calls.find((call) => call.args.includes("remove"));
			expect(removal?.args).toEqual(["-C", tree, "worktree", "remove", tree]);
		});

		it("releases nothing a link at the tree's name leads to", async () => {
			const other = join(top, "elsewhere", "another-lanes-tree");
			mkdirSync(other, { recursive: true });
			mkdirSync(stateDir);
			const tree = join(stateDir, treeIdentity(snapshot()).key);
			symlinkSync(other, tree);
			const { provider, calls } = confinedProvider();

			await expect(
				provider.release({
					identity: treeIdentity(snapshot()),
					path: tree,
					providerId: provider.id,
				}),
			).rejects.toThrow(/outside this session's own trees/);
			expect(calls, "git never asked").toHaveLength(0);
		});

		/**
		 * A provider whose git swaps the lane's trees folder for a link
		 * just as it cuts, as a lane racing the last check could.
		 */
		function createGitTreeProviderMakingElsewhere(answers = ok) {
			const fake = fakeExec(answers);
			const exec: typeof fake.exec = (command, args) => {
				if (command === "git" && args.includes("add")) {
					rmSync(stateDir, { recursive: true, force: true });
					symlinkSync(join(top, "elsewhere"), stateDir);
					mkdirSync(join(stateDir, treeIdentity(snapshot()).key));
				}
				return fake.exec(command, args);
			};
			const provider = createGitTreeProvider({
				exec,
				stateDir,
				confined: top,
				subvolumes: async () => false,
			});
			return { provider, calls: fake.calls };
		}
	});

	it("runs against the checkout the substrate already found", async () => {
		// Not a path derived from the repo key. That derivation is
		// the bug this whole library started from.
		const { exec, calls } = fakeExec(ok);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await provider.ensure(snapshot());

		expect(addition(calls)?.args.slice(0, 2)).toEqual(["-C", "/src/world"]);
	});

	it("refuses a remote-only repo rather than cloning it", async () => {
		// A clone of an unasked-for repo can be enormous, and
		// silently spending ten minutes on one is a surprising
		// thing for a tool to do. Say what is needed instead.
		const { exec, calls } = fakeExec(ok);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await expect(provider.ensure(snapshot(remoteOnly))).rejects.toThrow(
			/https:\/\/github.com\/Shopify\/world.git/,
		);
		expect(calls).toHaveLength(0);
	});

	it("refuses a repo it cannot place, naming it", async () => {
		const { exec } = fakeExec(ok);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await expect(provider.ensure(snapshot(unplaceable))).rejects.toThrow(
			/meteorite:shop\/world/,
		);
	});

	it("keeps git's own words when git fails", async () => {
		const { exec } = fakeExec([
			{ when: ["cat-file"], stdout: "" },
			{ when: ["worktree"], code: 128, stderr: "fatal: invalid reference" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await expect(provider.ensure(snapshot())).rejects.toThrow(
			/fatal: invalid reference/,
		);
	});

	it("removes a tree it is asked to release", async () => {
		const { exec, calls } = fakeExec(ok);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await provider.release({
			identity: treeIdentity(snapshot()),
			path: "/state/snapshot-github-Shopify-world-abc123",
			providerId: provider.id,
		});

		// The whole argv, not two things it contains. This assertion
		// used toContain and so could not see that the command carried
		// no -C at all, which meant release ran against whatever repo
		// the process happened to sit in. git then says the path is not
		// a working tree, which is true of that repo and beside the
		// point. A loose assertion about argv cannot catch a missing
		// scope flag, and scope is most of what a git argv says. It is
		// found rather than taken first, since the branch the tree stands
		// on is read before it goes.
		const removal = calls.find((call) => call.args.includes("remove"));
		expect(removal?.args).toEqual([
			"-C",
			"/state/snapshot-github-Shopify-world-abc123",
			"worktree",
			"remove",
			"/state/snapshot-github-Shopify-world-abc123",
		]);
	});
});

// Agents' builds in a tree beside Joel's files held btrfs's lock and log
// for that subvolume, so an app's save waited behind them: p99 600 ms
// beside 20 builds, 18 ms with the builds in a subvolume of their own.
describe("a tree cut on btrfs", () => {
	const onBtrfs = async () => true;
	const path = "/state/worktree-github-Shopify-world-fix-thing";

	it("is a subvolume of its own, made before git fills it", async () => {
		const { exec, calls } = fakeExec([
			...ok,
			{ when: ["subvolume", "create"], stdout: "" },
		]);
		const provider = createGitTreeProvider({
			exec,
			stateDir: "/state",
			subvolumes: onBtrfs,
		});

		await provider.ensure(worktree());

		const made = calls.findIndex((call) => call.command === "btrfs");
		expect(calls[made]?.args).toEqual(["subvolume", "create", path]);
		expect(made).toBeLessThan(
			calls.findIndex((call) => call.args.includes("add")),
		);
	});

	it("is a plain directory where the state directory isn't on btrfs", async () => {
		const { exec, calls } = fakeExec(ok);
		const provider = createGitTreeProvider({
			exec,
			stateDir: "/state",
			subvolumes: async () => false,
		});

		await provider.ensure(snapshot());

		expect(calls.map((call) => call.command)).not.toContain("btrfs");
		expect(addition(calls)).toBeDefined();
	});

	it("is a plain directory when no subvolume can be made", async () => {
		const { exec, calls } = fakeExec([
			...ok,
			{ when: ["subvolume", "create"], code: 127, stderr: "btrfs: not found" },
		]);
		const provider = createGitTreeProvider({
			exec,
			stateDir: "/state",
			subvolumes: onBtrfs,
		});

		await expect(provider.ensure(worktree())).resolves.toEqual({ path });
		expect(addition(calls)).toBeDefined();
	});

	it("leaves no empty subvolume behind when git won't cut the tree", async () => {
		const { exec, calls } = fakeExec([
			{
				when: ["rev-parse", "HEAD"],
				code: 128,
				stderr: "not a git repository",
			},
			{ when: ["--verify", "refs/heads/"], stdout: "abc123\n" },
			{ when: ["subvolume", "create"], stdout: "" },
			{ when: ["worktree"], code: 128, stderr: "fatal: invalid reference" },
			{ when: [path], stdout: "" },
		]);
		const provider = createGitTreeProvider({
			exec,
			stateDir: "/state",
			subvolumes: onBtrfs,
		});

		await expect(provider.ensure(worktree())).rejects.toThrow(
			/fatal: invalid reference/,
		);
		// An empty subvolume goes with rmdir, as its owner, needing no root.
		expect(calls.at(-1)).toEqual({ command: "rmdir", args: [path] });
	});
});

describe("a tree that is already there", () => {
	/** An exec that reports a worktree standing at the given commit. */
	function standingAt(head: string, seen: string[][]) {
		return async (_file: string, args: readonly string[]) => {
			seen.push([...args]);
			if (args.includes("rev-parse") && args.includes("HEAD")) {
				return { code: 0, stdout: `${head}\n`, stderr: "" };
			}
			return { code: 0, stdout: "", stderr: "" };
		};
	}

	const SHA = "1f271300bc9bfff279d77f012281c6c1f20af598";

	it("hands back the snapshot a previous session cut", async () => {
		// The broker only remembers within a session while the directory
		// outlives it, so the second reader of a commit found the tree and
		// died on `already exists`, then read the working checkout instead.
		const seen: string[][] = [];
		const provider = createGitTreeProvider({
			exec: standingAt(SHA, seen),
			stateDir: "/state",
		});

		const held = await provider.ensure({
			intent: "snapshot",
			repo: { key: "github:o/r", localPath: "/checkout" },
			purpose: "review",
			commit: SHA,
		});

		expect(held.path).toContain("snapshot-github-o-r-");
		expect(seen.filter((args) => args.includes("add"))).toEqual([]);
	});

	it("refuses one standing at a different commit", async () => {
		// Reviewing a commit nobody asked about, while reporting the one
		// they did, is the only outcome here that cannot be noticed.
		const provider = createGitTreeProvider({
			exec: standingAt("0000000000000000000000000000000000000000", []),
			stateDir: "/state",
		});

		await expect(
			provider.ensure({
				intent: "snapshot",
				repo: { key: "github:o/r", localPath: "/checkout" },
				purpose: "review",
				commit: SHA,
			}),
		).rejects.toThrow(/stands at 0000000/);
	});

	it("takes a short id for the full one it begins", async () => {
		const provider = createGitTreeProvider({
			exec: standingAt(SHA, []),
			stateDir: "/state",
		});

		const held = await provider.ensure({
			intent: "snapshot",
			repo: { key: "github:o/r", localPath: "/checkout" },
			purpose: "review",
			commit: SHA.slice(0, 12),
		});

		expect(held.path).toContain("snapshot-github-o-r-");
	});

	it("hands back a worktree still on the branch asked for", async () => {
		const { exec, calls } = fakeExec([
			{ when: ["rev-parse", "HEAD"], stdout: `${SHA}\n` },
			{ when: ["symbolic-ref", "HEAD"], stdout: "fix/thing\n" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		const held = await provider.ensure(worktree());

		expect(held.path).toBe(`/state/${treeIdentity(worktree()).key}`);
		expect(addition(calls)).toBeUndefined();
	});

	it("refuses a worktree that has moved to another branch since it was cut", async () => {
		// A tree is named for the branch it was cut on. One moved to another
		// branch afterwards was handed back to the next caller asking for the
		// first, for a purpose of its own, still on the other branch.
		const { exec } = fakeExec([
			{ when: ["rev-parse", "HEAD"], stdout: `${SHA}\n` },
			{ when: ["symbolic-ref", "HEAD"], stdout: "jg/test-in-containers\n" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await expect(provider.ensure(worktree())).rejects.toThrow(
			/stands on jg\/test-in-containers rather than fix\/thing.*[Rr]elease it.*ask for jg\/test-in-containers/s,
		);
	});

	it("refuses a worktree whose branch was left for a bare commit", async () => {
		const { exec } = fakeExec([
			{ when: ["rev-parse", "HEAD"], stdout: `${SHA}\n` },
			{ when: ["symbolic-ref", "HEAD"], code: 1 },
		]);
		const provider = createGitTreeProvider({ exec, stateDir: "/state" });

		await expect(provider.ensure(worktree())).rejects.toThrow(
			/stands detached at 1f271300bc9b rather than on fix\/thing/,
		);
	});

	it("cuts one when nothing is there", async () => {
		const seen: string[][] = [];
		const provider = createGitTreeProvider({
			exec: async (_file, args) => {
				seen.push([...args]);
				// What git says from a path that is not a worktree.
				if (args.includes("rev-parse")) {
					return { code: 128, stdout: "", stderr: "not a git repository" };
				}
				return { code: 0, stdout: "", stderr: "" };
			},
			stateDir: "/state",
		});

		await provider.ensure({
			intent: "snapshot",
			repo: { key: "github:o/r", localPath: "/checkout" },
			purpose: "review",
			commit: SHA,
		});

		expect(seen).toContainEqual(expect.arrayContaining(["add"]));
	});

	it("runs a call's git under that call's signal, so stopping the call stops git", async () => {
		const standing = fakeExec(ok);
		const stoppable = fakeExec(ok);
		const asked: AbortSignal[] = [];
		const provider = createGitTreeProvider({
			exec: standing.exec,
			execFor(signal) {
				asked.push(signal);
				return stoppable.exec;
			},
			stateDir: "/state",
		});
		const { signal } = new AbortController();

		const held = await provider.ensure(snapshot(), { signal });
		await provider.release(
			{
				identity: treeIdentity(snapshot()),
				path: held.path,
				providerId: provider.id,
			},
			{ signal },
		);

		expect(asked).toEqual([signal, signal]);
		expect(addition(stoppable.calls)).toBeDefined();
		expect(stoppable.calls.map((call) => call.args)).toContainEqual(
			expect.arrayContaining(["remove"]),
		);
		expect(standing.calls).toEqual([]);
	});

	it("keeps its standing exec for a call nobody can stop", async () => {
		const standing = fakeExec(ok);
		const provider = createGitTreeProvider({
			exec: standing.exec,
			execFor: () => {
				throw new Error("asked for a stoppable exec with no signal");
			},
			stateDir: "/state",
		});

		await provider.ensure(snapshot());

		expect(addition(standing.calls)).toBeDefined();
	});
});

describe("a tree standing where git won't read it", () => {
	const REFUSED =
		"/state/x is a worktree of /elsewhere/.git, which the sandbox doesn't keep read-only, so a sandboxed command could have set what git runs there, and pi runs git outside the sandbox.";
	let stateDir = "";
	beforeEach(() => {
		stateDir = mkdtempSync(join(tmpdir(), "git-provider-stranded-"));
	});
	afterEach(() => {
		rmSync(stateDir, { recursive: true, force: true });
	});

	/**
	 * A worktree's folder at the snapshot's name, its `.git` naming a git
	 * folder that stands, as a clone's would.
	 */
	function standingTree(): string {
		const path = join(stateDir, treeIdentity(snapshot()).key);
		mkdirSync(gitDirOf(), { recursive: true });
		mkdirSync(path);
		writeFileSync(join(path, ".git"), `gitdir: ${gitDirOf()}\n`);
		return path;
	}

	/** The git folder a standing tree's `.git` names. */
	function gitDirOf(): string {
		return join(stateDir, "elsewhere", ".git", "worktrees", "x");
	}

	it("says why and what to do, rather than cutting over it", async () => {
		// The guard answers git's refusal with 126, which `ensure` read as no
		// tree there, and git's `worktree add` then said only `already exists`.
		const { exec, calls } = fakeExec([
			{ when: ["rev-parse", "HEAD"], code: 126, stderr: REFUSED },
			{ when: ["cat-file"], stdout: "" },
			{ when: ["worktree"], code: 128, stderr: "fatal: already exists" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir });
		standingTree();

		const cut = provider.ensure(snapshot());

		await expect(cut).rejects.toThrow("which git here won't read");
		// The guard's own words name a path a fenced command can choose, so
		// ours are said in their place.
		await expect(cut).rejects.toThrow(GUARD_WORDS);
		await expect(cut).rejects.not.toThrow("/elsewhere/.git");
		await expect(cut).rejects.toThrow(
			"`work tidy` lists it and `work reclaim` moves it aside whole",
		);
		expect(addition(calls), "nothing is cut over it").toBeUndefined();
	});

	it("sends a git that only failed back to ask again, not to reclaim", async () => {
		// A timeout or a stopped call fails the same read, and reclaim
		// would never move a tree git reads, so it isn't named.
		const { exec, calls } = fakeExec([
			{ when: ["rev-parse", "HEAD"], code: 128, stderr: "" },
			{ when: ["cat-file"], stdout: "" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir });
		standingTree();

		const cut = provider.ensure(snapshot());

		await expect(cut).rejects.toThrow(
			"won't read: git exited 128 reading it. If git was only slow or stopped, ask again.",
		);
		await expect(cut).rejects.not.toThrow("work reclaim");
		expect(addition(calls), "nothing is cut over it").toBeUndefined();
	});

	it("says git's words as one line, ending as a sentence", async () => {
		const { exec } = fakeExec([
			{ when: ["rev-parse", "HEAD"], code: 128, stderr: "refused\nhere\n" },
			{ when: ["cat-file"], stdout: "" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir });
		standingTree();

		await expect(provider.ensure(snapshot())).rejects.toThrow(
			"won't read: refused here. If git was only slow or stopped",
		);
	});

	it("names reclaim for a cut tree whose git folder is gone", async () => {
		// Whatever git answered, a git folder that is gone won't come back.
		const { exec } = fakeExec([
			{ when: ["rev-parse", "HEAD"], code: 128, stderr: "fatal: not a git" },
			{ when: ["cat-file"], stdout: "" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir });
		standingTree();
		rmSync(gitDirOf(), { recursive: true });

		const cut = provider.ensure(snapshot());

		await expect(cut).rejects.toThrow(
			"the git folder its .git file names is gone",
		);
		await expect(cut).rejects.toThrow("`work reclaim` moves it aside whole");
	});

	it("names no reclaim for a refused folder that is no cut tree", async () => {
		// A clone of its own, its `.git` a folder: reclaim never lists one.
		const { exec } = fakeExec([
			{ when: ["rev-parse", "HEAD"], code: 126, stderr: REFUSED },
			{ when: ["cat-file"], stdout: "" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir });
		mkdirSync(join(stateDir, treeIdentity(snapshot()).key, ".git"), {
			recursive: true,
		});

		const cut = provider.ensure(snapshot());

		await expect(cut).rejects.toThrow("move it aside by hand");
		await expect(cut).rejects.not.toThrow("work reclaim");
	});

	it("asks again in a minute while git marks the tree locked", async () => {
		// Another session's cut is filling it, and will be done shortly.
		const { exec } = fakeExec([
			{ when: ["rev-parse", "HEAD"], code: 126, stderr: REFUSED },
			{ when: ["cat-file"], stdout: "" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir });
		standingTree();
		writeFileSync(join(gitDirOf(), "locked"), "initializing\n");

		const cut = provider.ensure(snapshot());

		await expect(cut).rejects.toThrow("so ask again in a minute");
		await expect(cut).rejects.not.toThrow("work reclaim");
	});

	it("says a lock no cut gives stays until it is taken away", async () => {
		// Nothing here takes a hand lock away, so asking again never helps.
		const { exec } = fakeExec([
			{ when: ["rev-parse", "HEAD"], code: 126, stderr: REFUSED },
			{ when: ["cat-file"], stdout: "" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir });
		standingTree();
		writeFileSync(join(gitDirOf(), "locked"), "on a drive away\n");

		const cut = provider.ensure(snapshot());

		await expect(cut).rejects.toThrow("nothing here takes that lock away");
		await expect(cut).rejects.toThrow(
			"from /src/world, the clone this cut comes from, never inside it or in a folder its `.git` names",
		);
		await expect(cut).rejects.toThrow(
			"`work tidy` says whether `work reclaim`, run from there, can set it aside",
		);
		await expect(cut).rejects.not.toThrow("ask again");
	});

	it("reads a lock in the clone's own entry where the tree's .git points elsewhere", async () => {
		// Once the clone has moved, the tree's `.git` names its old place,
		// and only the clone's entry still says the lock is there.
		const { exec } = fakeExec([
			{ when: ["rev-parse", "HEAD"], code: 128, stderr: "fatal: not a git" },
			{ when: ["cat-file"], stdout: "" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir });
		const clone = join(stateDir, "moved");
		const request = snapshot({ ...checkedOut, localPath: clone });
		const path = join(stateDir, treeIdentity(request).key);
		mkdirSync(path);
		writeFileSync(join(path, ".git"), `gitdir: ${gitDirOf()}\n`);
		const entry = join(clone, ".git", "worktrees", "x");
		mkdirSync(entry, { recursive: true });
		writeFileSync(join(entry, "gitdir"), `${join(path, ".git")}\n`);
		writeFileSync(join(entry, "locked"), "on a drive away\n");

		const cut = provider.ensure(request);

		await expect(cut).rejects.toThrow("nothing here takes that lock away");
		await expect(cut).rejects.toThrow("the clone this cut comes from");
	});

	it.skipIf(process.getuid?.() === 0)(
		"says a lock it may not look at can't be told, sending nobody to unlock it",
		async () => {
			// An unsearchable entry would read as a hand lock, and its words
			// would send Joel to unlock a lock that may not be there.
			const { exec } = fakeExec([
				{ when: ["rev-parse", "HEAD"], code: 126, stderr: REFUSED },
				{ when: ["cat-file"], stdout: "" },
			]);
			const provider = createGitTreeProvider({ exec, stateDir });
			standingTree();
			chmodSync(gitDirOf(), 0o600);
			try {
				const cut = provider.ensure(snapshot());

				await expect(cut).rejects.toThrow(
					"couldn't be looked at or its lock read (EACCES)",
				);
				await expect(cut).rejects.not.toThrow("git worktree unlock");
			} finally {
				chmodSync(gitDirOf(), 0o700);
			}
		},
	);

	it.skipIf(process.getuid?.() === 0)(
		"says the clone's own lock where the tree's .git names a folder it may not look in",
		async () => {
			// Anything in the tree can point its `.git` at such a folder, and
			// the clone's entry, whose tree nothing there can change, answers
			// first.
			const { exec } = fakeExec([
				{ when: ["rev-parse", "HEAD"], code: 126, stderr: REFUSED },
				{ when: ["cat-file"], stdout: "" },
			]);
			const provider = createGitTreeProvider({ exec, stateDir });
			const clone = join(stateDir, "moved");
			const request = snapshot({ ...checkedOut, localPath: clone });
			const path = join(stateDir, treeIdentity(request).key);
			mkdirSync(path);
			mkdirSync(gitDirOf(), { recursive: true });
			writeFileSync(join(path, ".git"), `gitdir: ${gitDirOf()}\n`);
			const entry = join(clone, ".git", "worktrees", "x");
			mkdirSync(entry, { recursive: true });
			writeFileSync(join(entry, "gitdir"), `${join(path, ".git")}\n`);
			writeFileSync(join(entry, "locked"), "on a drive away\n");
			chmodSync(gitDirOf(), 0o600);
			try {
				const cut = provider.ensure(request);

				await expect(cut).rejects.toThrow("nothing here takes that lock away");
				await expect(cut).rejects.not.toThrow("couldn't be looked at");
			} finally {
				chmodSync(gitDirOf(), 0o700);
			}
		},
	);

	/**
	 * An entry for the snapshot's tree in a clone's common git folder,
	 * which git there names as `common`, and the exec that says so.
	 */
	function cloneEntry(common: string): {
		entry: string;
		exec: ReturnType<typeof fakeExec>["exec"];
	} {
		const path = join(stateDir, treeIdentity(snapshot()).key);
		const entry = join(common, "worktrees", "x");
		mkdirSync(entry, { recursive: true });
		writeFileSync(join(entry, "gitdir"), `${join(path, ".git")}\n`);
		const { exec } = fakeExec([
			{ when: ["--git-common-dir"], stdout: `${common}\n` },
			{ when: ["rev-parse", "HEAD"], code: 126, stderr: REFUSED },
			{ when: ["cat-file"], stdout: "" },
		]);
		return { entry, exec };
	}

	it("reads a hand lock in a clone whose .git is a file, through the common folder git names", async () => {
		// A `--separate-git-dir` clone keeps its entries apart from its
		// `.git`, which is a file, so only git's own answer finds them.
		const { entry, exec } = cloneEntry(join(stateDir, "apart"));
		writeFileSync(join(entry, "locked"), "on a drive away\n");
		const provider = createGitTreeProvider({ exec, stateDir });
		standingTree();

		const cut = provider.ensure(snapshot());

		await expect(cut).rejects.toThrow("nothing here takes that lock away");
	});

	it("says when more than one entry names the path, so the right one is unlocked", async () => {
		const common = join(stateDir, "apart");
		const { entry, exec } = cloneEntry(common);
		writeFileSync(join(entry, "locked"), "on a drive away\n");
		const second = join(common, "worktrees", "y");
		mkdirSync(second, { recursive: true });
		writeFileSync(
			join(second, "gitdir"),
			readFileSync(join(entry, "gitdir"), "utf8"),
		);
		const provider = createGitTreeProvider({ exec, stateDir });
		standingTree();

		const cut = provider.ensure(snapshot());

		await expect(cut).rejects.toThrow(
			"2 of git's entries there name this path, as git leaves when a folder is cut again",
		);
	});

	it("says a clone's fifo lock alone, sending nobody to unlock over it", async () => {
		// `git worktree unlock` reads the lock it takes away, so over a fifo it
		// waits as long as any git would.
		const { entry, exec } = cloneEntry(join(stateDir, "apart"));
		execFileSync("mkfifo", [join(entry, "locked")]);
		const provider = createGitTreeProvider({ exec, stateDir });
		standingTree();

		const cut = provider.ensure(snapshot());

		await expect(cut).rejects.toThrow(
			`In the clone, git's entry at ${entry} is locked by something other than a plain file`,
		);
		await expect(cut).rejects.not.toThrow("git worktree unlock");
	});

	it("asks again in a minute while only the clone's entry says a cut is filling it", async () => {
		const { entry, exec } = cloneEntry(join(stateDir, "apart"));
		writeFileSync(join(entry, "locked"), "initializing\n");
		const provider = createGitTreeProvider({ exec, stateDir });
		standingTree();

		const cut = provider.ensure(snapshot());

		await expect(cut).rejects.toThrow("so ask again in a minute");
		// A process left running in the tree can keep that lock fresh.
		await expect(cut).rejects.toThrow(
			"something still running in the tree may be writing that lock",
		);
	});

	it.skipIf(process.getuid?.() === 0)(
		"asks again, never unlocking by hand, while the clone's entry lock won't read",
		async () => {
			// A lock too many open files keep from reading may be a cut's
			// still running, which a hand unlock would cut across.
			const { entry, exec } = cloneEntry(join(stateDir, "apart"));
			const lock = join(entry, "locked");
			writeFileSync(lock, "initializing\n");
			chmodSync(lock, 0o000);
			try {
				const provider = createGitTreeProvider({ exec, stateDir });
				standingTree();

				const refused = await provider.ensure(snapshot()).then(
					() => "",
					(error: unknown) => String(error),
				);

				expect(refused).toContain("couldn't be looked at or read (EACCES)");
				expect(refused).toContain("Ask again once it can be read.");
				expect(refused).not.toContain("git worktree unlock");
			} finally {
				chmodSync(lock, 0o600);
			}
		},
	);

	it("names no reclaim from a clone whose git still lists the tree", async () => {
		// Reclaim leaves alone a tree its checkout's `git worktree list`
		// names, so sending the person there would come to nothing.
		const { exec } = cloneEntry(join(stateDir, "apart"));
		const provider = createGitTreeProvider({ exec, stateDir });
		standingTree();

		const cut = provider.ensure(snapshot());

		await expect(cut).rejects.toThrow(
			"The clone this cut comes from still names it in its `git worktree list`, so `work reclaim` run there leaves it. Once nothing in it is wanted, move it aside by hand, and the next cut forgets git's entry for it",
		);
		await expect(cut).rejects.not.toThrow("`work tidy` lists it");
	});

	it("asks git for no cut where an entry naming the path is locked by a fifo", async () => {
		// git reads that entry's lock waiting before it cuts, so the cut
		// would hold until its time ran out and then say only that.
		const common = join(stateDir, "clone", ".git");
		const { exec, calls } = fakeExec([
			{ when: ["--git-common-dir"], stdout: `${common}\n` },
			...ok,
		]);
		const provider = createGitTreeProvider({ exec, stateDir });
		const path = join(stateDir, treeIdentity(snapshot()).key);
		const entry = join(common, "worktrees", "x");
		mkdirSync(entry, { recursive: true });
		writeFileSync(join(entry, "gitdir"), `${join(path, ".git")}\n`);
		execFileSync("mkfifo", [join(entry, "locked")]);

		const cut = provider.ensure(snapshot());

		await expect(cut).rejects.toThrow(
			`git's entry at ${entry} is locked by something other than a plain file`,
		);
		await expect(cut).rejects.toThrow("move that entry's locked aside by hand");
		expect(addition(calls), "no worktree add").toBeUndefined();
	});

	it("runs no git at all where the branch a worktree is asked for is a fifo", async () => {
		// The cut asks git of that branch long before it lists an entry, and
		// a fenced command can write a repository's refs.
		const checkout = join(stateDir, "checkout");
		const heads = join(checkout, ".git", "refs", "heads", "fix");
		mkdirSync(heads, { recursive: true });
		writeFileSync(join(checkout, ".git", "HEAD"), "ref: refs/heads/main\n");
		execFileSync("mkfifo", [join(heads, "thing")]);
		const { exec, calls } = fakeExec(ok);
		const provider = createGitTreeProvider({ exec, stateDir });

		const cut = provider.ensure(
			worktree({ key: "github:o/r", localPath: checkout }),
		);

		await expect(cut).rejects.toThrow(
			`the checkout whose git folder is ${join(checkout, ".git")} holds "refs/heads/fix/thing" as a fifo or a device`,
		);
		expect(
			calls.filter((call) => call.args.includes(checkout)),
			"no git in the checkout",
		).toEqual([]);
	});

	it.each([
		["the branch asked for", ["refs", "heads", "fix", "thing"]],
		["origin's default", ["refs", "remotes", "origin", "HEAD"]],
	])(
		"runs no git at all where %s names a ref outside refs, as git never writes one",
		async (_, at) => {
			// Git follows such a name wherever it leads, loose objects among
			// them, which the walk leaves unjudged.
			const checkout = join(stateDir, "checkout");
			mkdirSync(join(checkout, ".git", ...at.slice(0, -1)), {
				recursive: true,
			});
			writeFileSync(join(checkout, ".git", "HEAD"), "ref: refs/heads/main\n");
			writeFileSync(join(checkout, ".git", ...at), "ref: objects/ab/cdef\n");
			const { exec, calls } = fakeExec(ok);
			const provider = createGitTreeProvider({ exec, stateDir });

			const cut = provider.ensure(
				worktree({ key: "github:o/r", localPath: checkout }),
			);

			await expect(cut).rejects.toThrow(
				`holds ${JSON.stringify(at.join("/"))} as a ref git never writes`,
			);
			expect(
				calls.filter((call) => call.args.includes(checkout)),
				"no git in the checkout",
			).toEqual([]);
		},
	);

	it.each([
		["the branch asked for", "fix/thing", undefined],
		["the base asked for", "release/v1", "release/v1"],
		["a snapshot's commit", "abc123", undefined],
	])(
		"runs no git at all where a fifo stands at the top of the git folder named for %s",
		async (what, at, baseBranch) => {
			// git reads a name at the git folder's top first of all, in a
			// folder there no walk reaches. A snapshot's commit, having no
			// folder, stands where the walk of the top finds it too.
			const checkout = join(stateDir, "checkout");
			mkdirSync(join(checkout, ".git", dirname(at)), { recursive: true });
			writeFileSync(join(checkout, ".git", "HEAD"), "ref: refs/heads/main\n");
			execFileSync("mkfifo", [join(checkout, ".git", at)]);
			const { exec, calls } = fakeExec(ok);
			const provider = createGitTreeProvider({ exec, stateDir });
			const repo = { key: "github:o/r", localPath: checkout };

			const cut = provider.ensure(
				what === "a snapshot's commit"
					? snapshot(repo)
					: { ...worktree(repo), ...(baseBranch ? { baseBranch } : {}) },
			);

			await expect(cut).rejects.toThrow(
				`holds ${JSON.stringify(at)} as a fifo or a device`,
			);
			expect(
				calls.filter((call) => call.args.includes(checkout)),
				"no git in the checkout",
			).toEqual([]);
		},
	);

	it("hands over a tree already standing beside a fifo in the checkout's reflogs, which its git never reads", async () => {
		const checkout = join(stateDir, "checkout");
		const logs = join(checkout, ".git", "logs", "refs", "heads");
		mkdirSync(logs, { recursive: true });
		writeFileSync(join(checkout, ".git", "HEAD"), "ref: refs/heads/main\n");
		execFileSync("mkfifo", [join(logs, "y")]);
		const { exec } = fakeExec([
			{ when: ["rev-parse", "HEAD"], stdout: `${"a".repeat(40)}\n` },
			{ when: ["symbolic-ref"], stdout: "fix/thing\n" },
		]);
		const provider = createGitTreeProvider({ exec, stateDir });
		const request = worktree({ key: "github:o/r", localPath: checkout });

		const tree = await provider.ensure(request);

		expect(tree.path).toBe(join(stateDir, treeIdentity(request).key));
	});

	it("cuts into an empty folder, as git does", async () => {
		const { exec, calls } = fakeExec(ok);
		const provider = createGitTreeProvider({ exec, stateDir });
		mkdirSync(join(stateDir, treeIdentity(snapshot()).key));

		await provider.ensure(snapshot());

		expect(addition(calls)).toBeDefined();
	});
});
