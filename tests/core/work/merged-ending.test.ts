/**
 * A merge ends the branch it merged.
 *
 * These run real git against a remote beside the checkout, since what
 * matters is what each is left holding: a branch that went though
 * something still stood on it is work or a pull request lost.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Exec } from "../../../lib/core/exec/index.ts";
import {
	endMergedBranch,
	type MergedChange,
} from "../../../lib/core/work/merged-ending.ts";
import { disposeRepo, freshRepo, git } from "../../support/git-fixture.ts";

/** Real git, answering as the work layer's exec does. */
const exec: Exec = async (command, args) => {
	const { execFile } = await import("node:child_process");
	const { promisify } = await import("node:util");
	try {
		const { stdout, stderr } = await promisify(execFile)(command, [...args]);
		return { code: 0, stdout, stderr };
	} catch (error) {
		const e = error as { code?: number; stdout?: string; stderr?: string };
		return {
			code: typeof e.code === "number" ? e.code : 1,
			stdout: e.stdout ?? "",
			stderr: e.stderr ?? "",
		};
	}
};

const BRANCH = "lane/tidy-the-shelf";

let root: string;
let origin: string;
let checkout: string;

beforeEach(async () => {
	root = mkdtempSync(join(tmpdir(), "merged-ending-"));
	// Named as a host names a repository, so the checkout's origin can be
	// told from another's.
	mkdirSync(join(root, "acme"));
	origin = join(root, "acme", "tern");
	const made = await freshRepo("ending-origin");
	await git(made, "clone", "-q", made, origin);
	disposeRepo(made);
	checkout = join(root, "checkout");
	await git(root, "clone", "-q", origin, checkout);
	await git(checkout, "config", "user.email", "test@example.com");
	await git(checkout, "config", "user.name", "Test");
	await git(checkout, "config", "commit.gpgsign", "false");
	await git(origin, "config", "user.email", "test@example.com");
	await git(origin, "config", "user.name", "Test");
	await git(origin, "config", "commit.gpgsign", "false");
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** Commit on the branch in the checkout, push it, and go back to trunk. */
async function pushedWork(): Promise<string> {
	const trunk = await git(checkout, "rev-parse", "--abbrev-ref", "HEAD");
	await git(checkout, "checkout", "-q", "-b", BRANCH);
	writeFileSync(join(checkout, "shelf.md"), "tidy\n");
	await git(checkout, "add", ".");
	await git(checkout, "commit", "-qm", "tidy the shelf");
	await git(checkout, "push", "-q", "-u", "origin", BRANCH);
	await git(checkout, "checkout", "-q", trunk.trim());
	return (await git(checkout, "rev-parse", BRANCH)).trim();
}

/** Merge the branch into the remote's trunk, as its host does. */
async function mergedOnOrigin(): Promise<void> {
	await git(origin, "merge", "-q", "--no-ff", "-m", "merge it", BRANCH);
}

/** The change as the act that merged it knows it, nothing holding it. */
async function merged(over: Partial<MergedChange> = {}): Promise<MergedChange> {
	const head = await pushedWork();
	await mergedOnOrigin();
	const base = (await git(origin, "rev-parse", "--abbrev-ref", "HEAD")).trim();
	return {
		branch: BRANCH,
		head,
		base,
		repo: "acme/tern",
		proposedHere: true,
		holding: async () => 0,
		...over,
	};
}

/** Whether `ref` stands in the repository at `at`. */
async function stands(at: string, ref: string): Promise<boolean> {
	const found = await exec("git", [
		"-C",
		at,
		"rev-parse",
		"--verify",
		"--quiet",
		ref,
	]);
	return found.code === 0;
}

describe("the branch of a change that has just merged", () => {
	it("goes from the remote and from the checkout, said in one line", async () => {
		const change = await merged();

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended).toEqual({
			remote: true,
			local: true,
			said: `Its branch ${BRANCH} went from origin and from this checkout.`,
		});
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(false);
		expect(await stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(false);
		expect(
			await stands(checkout, `refs/remotes/origin/${BRANCH}`),
			"the checkout's view of the remote's",
		).toBe(false);
	});

	it("stays where an open change is based on it, since its host would close that change for good", async () => {
		const change = await merged({ holding: async () => 1 });

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended).toEqual({
			remote: false,
			local: false,
			said: `Its branch ${BRANCH} stays, since 1 open change is based on it or proposes it too.`,
		});
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
		expect(await stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(true);
	});

	it("stays where what holds it couldn't be read", async () => {
		const change = await merged({ holding: async () => undefined });

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended.said).toBe(
			`Its branch ${BRANCH} stays, since whether an open change is based on it couldn't be read.`,
		);
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
	});

	it("stays where no record here says a tool put the change up", async () => {
		const change = await merged({ proposedHere: false });

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended.said).toBe(
			`Its branch ${BRANCH} stays, since no record on this machine says a tool here put the change up.`,
		);
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
		expect(await stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(true);
	});

	it("stays on a remote that has moved it since the merge, and still goes from the checkout", async () => {
		const change = await merged();
		await git(origin, "checkout", "-q", BRANCH);
		writeFileSync(join(origin, "later.md"), "more\n");
		await git(origin, "add", ".");
		await git(origin, "commit", "-qm", "pushed after the merge");
		const moved = (await git(origin, "rev-parse", "HEAD")).trim();
		await git(origin, "checkout", "-q", change.base);

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended).toEqual({
			remote: false,
			local: true,
			said: `Its branch ${BRANCH} stays on origin, which has it at ${moved.slice(0, 12)} now and not the head that merged, and went from this checkout.`,
		});
		expect(
			(await git(origin, "rev-parse", `refs/heads/${BRANCH}`)).trim(),
		).toBe(moved);
	});

	it("stays in a checkout that has it out, and still goes from the remote", async () => {
		const change = await merged();
		await git(checkout, "checkout", "-q", BRANCH);

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended).toEqual({
			remote: true,
			local: false,
			said: `Its branch ${BRANCH} went from origin, and stays in this checkout, where a tree has it out, a branch is stacked on it or trunk as fetched lacks it.`,
		});
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(false);
		expect(await stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(true);
	});

	it("is said gone already where the remote took it itself", async () => {
		const change = await merged();
		await git(origin, "branch", "-q", "-D", BRANCH);

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended).toEqual({
			remote: false,
			local: true,
			said: `Its branch ${BRANCH} was gone from origin already, and went from this checkout.`,
		});
	});

	it("stays where the checkout's origin is another repository's", async () => {
		const change = await merged({ repo: "acme/heron" });

		const ended = await endMergedBranch(exec, checkout, change);

		expect(ended.said).toBe(
			`Its branch ${BRANCH} stays, since the checkout's origin is not acme/heron.`,
		);
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
		expect(await stands(checkout, `refs/heads/${BRANCH}`), "local").toBe(true);
	});

	it("stays where the head it merged at wasn't read, or no checkout was named", async () => {
		const change = await merged();

		const unread = await endMergedBranch(exec, checkout, {
			...change,
			head: undefined,
		});
		const nowhere = await endMergedBranch(exec, undefined, change);

		expect(unread.said).toBe(
			`Its branch ${BRANCH} stays, since the head it merged at wasn't read.`,
		);
		expect(nowhere.said).toBe(
			`Its branch ${BRANCH} stays, since no checkout of its repository was named.`,
		);
		expect(await stands(origin, `refs/heads/${BRANCH}`), "remote").toBe(true);
	});

	it("never deletes the branch a change merged into, or a name that is no branch's", async () => {
		const change = await merged();

		const trunk = await endMergedBranch(exec, checkout, {
			...change,
			branch: change.base,
		});
		const odd = await endMergedBranch(exec, checkout, {
			...change,
			branch: "refs/heads/x y",
		});

		expect(trunk.said).toBe(
			`Its branch ${change.base} stays, since its name is not one this tool deletes.`,
		);
		expect(odd.remote || odd.local, "an odd name").toBe(false);
		expect(await stands(origin, `refs/heads/${change.base}`), "trunk").toBe(
			true,
		);
	});

	it("says why and fails nothing where git can't be run", async () => {
		const change = await merged();
		const broken: Exec = async () => {
			throw new Error("spawn git ENOENT");
		};

		const ended = await endMergedBranch(broken, checkout, change);

		expect(ended).toEqual({
			remote: false,
			local: false,
			said: `Its branch ${BRANCH} stays, since ending it failed (spawn git ENOENT).`,
		});
	});
});
