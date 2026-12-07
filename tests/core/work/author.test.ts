import { describe, expect, it } from "vitest";
import {
	createGitAuthor,
	namingComplaints,
	safeBranchName,
} from "../../../lib/core/work/index.ts";
import { fakeExec } from "../../support/fake-exec.ts";

const ok = [{ when: [], stdout: "" }];

/** A repo where no remote has a branch of the name being made. */
const noRemoteHasIt = [{ when: ["rev-parse", "--verify"], code: 1 }, ...ok];

/** The checkout that makes the branch, among the calls. */
const checkout = (calls: { args: string[] }[]) =>
	calls.find((call) => call.args.includes("checkout"))?.args;

describe("safeBranchName", () => {
	it("accepts an ordinary branch name", () => {
		expect(safeBranchName("topic/fix-410")).toBe("topic/fix-410");
	});

	it("trims surrounding space rather than refusing over it", () => {
		expect(safeBranchName("  topic  ")).toBe("topic");
	});

	// git itself rejects some of these, but not all, and the ones it
	// accepts are worse: a name beginning with a dash is read as a
	// flag by every command that later takes it.
	it.each([
		["", "empty"],
		["   ", "blank"],
		["-topic", "a leading dash reads as a flag"],
		["a b", "a space"],
		["a..b", "a double dot"],
		["a~b", "a tilde"],
		["a^b", "a caret"],
		["a:b", "a colon"],
		["a?b", "a question mark"],
		["a*b", "a glob"],
		["a[b", "a bracket"],
		["a\\b", "a backslash"],
		["a b; rm -rf /", "a shell reach"],
		["topic/", "a trailing slash"],
		["/topic", "a leading slash"],
		["topic.lock", "the reserved .lock suffix"],
		["a\u0000b", "a null byte"],
	])("refuses %j because of %s", (name) => {
		expect(safeBranchName(name)).toBeUndefined();
	});
});

describe("recording work", () => {
	it("stages the paths it was given, in the tree it was given", async () => {
		const { exec, calls } = fakeExec(ok);
		const author = createGitAuthor({ exec });

		await author.stage("/trees/one", ["a.ts", "b.ts"]);

		expect(calls[0]?.args).toEqual([
			"-C",
			"/trees/one",
			"add",
			"--",
			"a.ts",
			"b.ts",
		]);
	});

	// A bare `git add` with no paths stages nothing, which looks like
	// success and commits nothing. Everything has to be asked for.
	it("stages everything when asked for everything", async () => {
		const { exec, calls } = fakeExec(ok);
		const author = createGitAuthor({ exec });

		await author.stage("/trees/one");

		expect(calls[0]?.args).toEqual(["-C", "/trees/one", "add", "--all"]);
	});

	it("commits with the subject as the first message", async () => {
		const { exec, calls } = fakeExec(ok);
		const author = createGitAuthor({ exec });

		await author.commit("/trees/one", { subject: "fix(a): do the thing" });

		expect(calls[0]?.args).toEqual([
			"-C",
			"/trees/one",
			"commit",
			"-m",
			"fix(a): do the thing",
		]);
	});

	// Two -m flags rather than one string with a blank line in it,
	// because git is the thing that knows how a body is separated
	// from a subject and doing it by hand invites getting it wrong.
	it("passes a body as its own message rather than splicing it", async () => {
		const { exec, calls } = fakeExec(ok);
		const author = createGitAuthor({ exec });

		await author.commit("/trees/one", {
			subject: "fix(a): do the thing",
			body: "Because it was broken.",
		});

		expect(calls[0]?.args).toEqual([
			"-C",
			"/trees/one",
			"commit",
			"-m",
			"fix(a): do the thing",
			"-m",
			"Because it was broken.",
		]);
	});

	it("refuses a commit with a blank subject", async () => {
		const { exec, calls } = fakeExec(ok);
		const author = createGitAuthor({ exec });

		await expect(
			author.commit("/trees/one", { subject: "  " }),
		).rejects.toThrow(/subject/i);
		expect(calls).toEqual([]);
	});
});

describe("moving a tree onto a branch", () => {
	it("creates the branch and checks it out", async () => {
		const { exec, calls } = fakeExec(noRemoteHasIt);
		const author = createGitAuthor({ exec });

		await author.branch("/trees/one", "topic/fix");

		expect(checkout(calls)).toEqual([
			"-C",
			"/trees/one",
			"checkout",
			"-b",
			"topic/fix",
		]);
	});

	it("starts the branch where it was told to", async () => {
		const { exec, calls } = fakeExec(noRemoteHasIt);
		const author = createGitAuthor({ exec });

		await author.branch("/trees/one", "topic/fix", { from: "origin/main" });

		expect(checkout(calls)).toEqual([
			"-C",
			"/trees/one",
			"checkout",
			"-b",
			"topic/fix",
			"origin/main",
		]);
	});

	// Git reads a start point twice, once for the files and the index
	// and once, by its name, for the branch. In a store other sessions
	// fetch into, a fetch between the two left a branch at the new
	// commit over an index at the old, and the next commit undid 151
	// files of main (7 December).
	it("starts the branch from the commit its start names, read once", async () => {
		const commit = "9b4e9e1a3700bf1c2d3e4f5a6b7c8d9e0f1a2b3c";
		const { exec, calls } = fakeExec([
			{
				when: ["rev-parse", "refs/remotes/origin/main^{commit}"],
				stdout: `${commit}\n`,
			},
			...noRemoteHasIt,
		]);
		const author = createGitAuthor({ exec });

		await author.branch("/trees/one", "topic/fix", {
			from: "refs/remotes/origin/main",
		});

		expect(checkout(calls)).toEqual([
			"-C",
			"/trees/one",
			"checkout",
			"-b",
			"topic/fix",
			commit,
		]);
		expect(
			calls
				.map((call) => call.args.slice(2))
				.filter(([verb]) => verb === "branch"),
			"its upstream, as a start named by a remote's branch gives",
		).toEqual([
			[
				"branch",
				"-q",
				"--set-upstream-to=refs/remotes/origin/main",
				"topic/fix",
			],
		]);
	});

	it("sets no upstream for a start that is no remote's branch", async () => {
		const commit = "9b4e9e1a3700bf1c2d3e4f5a6b7c8d9e0f1a2b3c";
		const { exec, calls } = fakeExec([
			{ when: ["rev-parse", "jules/base^{commit}"], stdout: `${commit}\n` },
			...noRemoteHasIt,
		]);
		const author = createGitAuthor({ exec });

		await author.branch("/trees/one", "topic/fix", { from: "jules/base" });

		expect(checkout(calls)?.at(-1)).toBe(commit);
		expect(calls.filter((call) => call.args.includes("branch"))).toEqual([]);
	});

	// The refusal has to happen before git is called, or an unsafe
	// name reaches a command line and the check was decoration.
	it("refuses an unsafe branch name without calling git", async () => {
		const { exec, calls } = fakeExec(ok);
		const author = createGitAuthor({ exec });

		await expect(author.branch("/trees/one", "-rf")).rejects.toThrow(
			/branch name/i,
		);
		expect(calls).toEqual([]);
	});

	// The work tool's branch action, given refs/remotes/origin/main on
	// 24 October, made refs/heads/refs/remotes/origin/main and checked it
	// out: a local branch shadowing origin's main.
	it("refuses a ref's full name without calling git", async () => {
		const { exec, calls } = fakeExec(noRemoteHasIt);
		const author = createGitAuthor({ exec });

		for (const name of ["refs/remotes/origin/main", "refs/heads/topic"]) {
			await expect(author.branch("/trees/one", name)).rejects.toThrow(
				/full name.*name the branch itself/s,
			);
		}
		expect(calls).toEqual([]);
	});

	it("refuses a remote's branch as the branch to make", async () => {
		const { exec, calls } = fakeExec([
			{ when: ["rev-parse", "--verify", "refs/remotes/origin/main"] },
			...ok,
		]);
		const author = createGitAuthor({ exec });

		await expect(author.branch("/trees/one", "origin/main")).rejects.toThrow(
			/origin\/main is a remote's branch.*shadow.*as where it starts/s,
		);
		expect(checkout(calls)).toBeUndefined();
	});

	it("refuses an unsafe start point without calling git", async () => {
		const { exec, calls } = fakeExec(ok);
		const author = createGitAuthor({ exec });

		await expect(
			author.branch("/trees/one", "topic", { from: "--upload-pack=evil" }),
		).rejects.toThrow(/start/i);
		expect(calls).toEqual([]);
	});
});

describe("where a branch name departs from the convention", () => {
	it("is quiet about a name that follows it", () => {
		expect(namingComplaints("joel/oauth-refresh")).toEqual([]);
	});

	it("notices a missing username prefix", () => {
		expect(namingComplaints("oauth-refresh")[0]).toContain(
			"username/what-it-does",
		);
	});

	it("counts the characters rather than saying too long", () => {
		const long = `joel/${"x".repeat(40)}`;

		expect(namingComplaints(long)[0]).toContain("45 characters");
	});

	it("notices capitals and underscores", () => {
		expect(namingComplaints("joel/Fix_The_Thing")).toHaveLength(2);
	});

	// Advice and safety answer different questions, and confusing them
	// would either block a workable branch or wave through an unusable
	// one. A name can be perfectly safe for git and still off-convention.
	it("is separate from whether git will accept the name", () => {
		expect(namingComplaints("Some_Branch")).not.toEqual([]);
		expect(safeBranchName("Some_Branch")).toBe("Some_Branch");
	});
});
