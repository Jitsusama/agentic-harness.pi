/**
 * A close ends the branch it closed, and a reopen puts it back.
 *
 * These run real git against a remote beside the checkout, since what
 * matters is what each is left holding: a closed change's commits are
 * on no trunk, so a branch that went with nothing else keeping them is
 * work lost.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Exec } from "../../../lib/core/exec/index.ts";
import {
	type ClosedChange,
	endClosedBranch,
	restoreClosedBranch,
} from "../../../lib/core/work/closed-ending.ts";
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

// Each case runs a dozen or more real git commands, more than the
// default five seconds allow on a busy machine.
vi.setConfig({ testTimeout: 20_000 });

const BRANCH = "lane/tidy-the-shelf";

/** Where the host here keeps a change's head, whatever its branch does. */
const KEPT = "refs/pull/7/head";

let root: string;
let origin: string;
let checkout: string;

beforeEach(async () => {
	root = mkdtempSync(join(tmpdir(), "closed-ending-"));
	// Named as a host names a repository, so the checkout's origin can be
	// told from another's.
	mkdirSync(join(root, "acme"));
	origin = join(root, "acme", "tern");
	const made = await freshRepo("closing-origin");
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

/**
 * The change as the act that closed it knows it, nothing holding it,
 * its host keeping its head under a ref of the change's own unless
 * `keeps` says another commit, or `false` for none.
 */
async function closed(
	over: Partial<ClosedChange> = {},
	keeps: string | false | undefined = undefined,
): Promise<ClosedChange> {
	const head = await pushedWork();
	if (keeps !== false) await git(origin, "update-ref", KEPT, keeps ?? head);
	const base = (await git(origin, "rev-parse", "--abbrev-ref", "HEAD")).trim();
	return {
		branch: BRANCH,
		head,
		base,
		repo: "acme/tern",
		proposedHere: true,
		holding: async () => 0,
		kept: async () => false,
		keptUnder: KEPT,
		...over,
	};
}

/** How a commit is said in a line. */
const short = (commit: string | undefined): string =>
	(commit ?? "").slice(0, 12);

/** The commit `ref` is at in the repository at `at`, or nothing. */
async function at(where: string, ref: string): Promise<string | undefined> {
	const found = await exec("git", [
		"-C",
		where,
		"rev-parse",
		"--verify",
		"--quiet",
		ref,
	]);
	return found.code === 0 ? found.stdout.trim() : undefined;
}

describe("the branch of a change that was just closed unmerged", () => {
	it("goes from the remote where its host keeps its commits under the change's own ref, and stays in the checkout", async () => {
		const change = await closed();

		const ended = await endClosedBranch(exec, checkout, change);

		expect(ended).toEqual({
			remote: true,
			local: false,
			said: `Its branch ${BRANCH} (${short(change.head)}) went from origin, which keeps its commits under ${KEPT}; a reopen through this tool puts it back. This checkout's own stays, since nothing merged it.`,
		});
		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBeUndefined();
		expect(await at(origin, KEPT), "what the host keeps").toBe(change.head);
		expect(await at(checkout, `refs/heads/${BRANCH}`), "local").toBe(
			change.head,
		);
		expect(
			await at(checkout, `refs/remotes/origin/${BRANCH}`),
			"the checkout's view of the remote's",
		).toBeUndefined();
	});

	it("says nothing of a checkout that has no branch of that name", async () => {
		const change = await closed();
		await git(checkout, "branch", "-q", "-D", BRANCH);

		const ended = await endClosedBranch(exec, checkout, change);

		expect(ended.said).toBe(
			`Its branch ${BRANCH} (${short(change.head)}) went from origin, which keeps its commits under ${KEPT}; a reopen through this tool puts it back.`,
		);
	});

	it("stays where its host keeps no ref of its own for a change, since the branch alone holds its commits", async () => {
		const change = await closed({ keptUnder: undefined }, false);

		const ended = await endClosedBranch(exec, checkout, change);

		expect(ended).toEqual({
			remote: false,
			local: false,
			said: `Its branch ${BRANCH} stays, since its host keeps a closed change's commits under no ref of its own, and nothing merged them.`,
		});
		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBe(
			change.head,
		);
	});

	it("stays where the ref its host keeps is not on origin", async () => {
		const change = await closed({}, false);

		const ended = await endClosedBranch(exec, checkout, change);

		expect(ended.said).toBe(
			`Its branch ${BRANCH} stays, since origin has no ${KEPT} keeping its commits, and nothing merged them.`,
		);
		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBe(
			change.head,
		);
	});

	it("stays where the ref its host keeps is at another commit than the head that closed", async () => {
		const trunk = (await git(origin, "rev-parse", "HEAD")).trim();
		const change = await closed({}, trunk);

		const ended = await endClosedBranch(exec, checkout, change);

		expect(ended.said).toBe(
			`Its branch ${BRANCH} stays, since origin has ${KEPT} at ${short(trunk)} and not the head that closed.`,
		);
		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBe(
			change.head,
		);
	});

	it("stays on a remote that has moved it since the close", async () => {
		const change = await closed();
		await git(origin, "checkout", "-q", BRANCH);
		writeFileSync(join(origin, "later.md"), "more\n");
		await git(origin, "add", ".");
		await git(origin, "commit", "-qm", "pushed after the close");
		const moved = (await git(origin, "rev-parse", "HEAD")).trim();

		const ended = await endClosedBranch(exec, checkout, change);

		expect(ended).toEqual({
			remote: false,
			local: false,
			said: `Its branch ${BRANCH} stays on origin, which has it at ${short(moved)} now and not the head that closed.`,
		});
		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBe(moved);
	});

	it.each([
		[
			"no record here says a tool put the change up",
			{ proposedHere: false },
			"no record on this machine says a tool here put the change up",
		],
		[
			"an open change is based on it",
			{ holding: async () => 1 },
			"1 open change is based on it or proposes it too",
		],
		[
			"another merged change was based on it",
			{ kept: async () => true },
			"another merged change was based on it or proposed it, so it is taken for one kept beyond this change",
		],
		[
			"the head it closed at wasn't read",
			{ head: undefined },
			"the head it closed at wasn't read",
		],
	] as const)("stays where %s", async (_what, over, why) => {
		const change = await closed(over as Partial<ClosedChange>);

		const ended = await endClosedBranch(exec, checkout, change);

		expect(ended).toEqual({
			remote: false,
			local: false,
			said: `Its branch ${BRANCH} stays, since ${why}.`,
		});
		expect(
			await at(origin, `refs/heads/${BRANCH}`),
			"remote",
		).not.toBeUndefined();
	});

	it("says the branch went where a step after the delete can't be run", async () => {
		const change = await closed();
		// The checkout's own view of the remote's branch is dropped only
		// after the delete went through.
		const after: Exec = async (command, args) => {
			if (args.includes("-d") && args.includes("-r")) {
				throw new Error("spawn git EAGAIN");
			}
			return exec(command, args);
		};

		const ended = await endClosedBranch(after, checkout, change);

		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBeUndefined();
		expect(ended.remote, "taken from the remote").toBe(true);
		expect(ended.said).toContain(
			`Its branch ${BRANCH} (${short(change.head)}) went from origin, which keeps its commits under ${KEPT}`,
		);
	});

	it("says why and fails nothing where git can't be run", async () => {
		const change = await closed();
		const broken: Exec = async () => {
			throw new Error("spawn git ENOENT");
		};

		const ended = await endClosedBranch(broken, checkout, change);

		expect(ended).toEqual({
			remote: false,
			local: false,
			said: `Its branch ${BRANCH} stays, since ending it failed (spawn git ENOENT).`,
		});
		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBe(
			change.head,
		);
	});

	it("fails nothing where the checkout is no repository", async () => {
		const change = await closed();

		const ended = await endClosedBranch(exec, join(root, "nowhere"), change);

		expect(ended.remote, "taken from the remote").toBe(false);
		expect(ended.said).toContain(`Its branch ${BRANCH} stays, since `);
	});
});

describe("the branch of a closed change that is opened again", () => {
	it("is put back on the remote from the ref its host kept, at the head that closed", async () => {
		const change = await closed();
		await endClosedBranch(exec, checkout, change);

		const back = await restoreClosedBranch(exec, checkout, change);

		expect(back).toBe(
			`Its branch ${BRANCH} was put back on origin at ${short(change.head)}, from ${KEPT}.`,
		);
		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBe(
			change.head,
		);
	});

	it("is put back from a checkout that never held its commits", async () => {
		const change = await closed();
		await endClosedBranch(exec, checkout, change);
		const other = join(root, "other");
		// Cloned as over a wire: a clone of a folder beside it copies every
		// object, held by a ref or not, and so would hold the commits.
		await git(root, "clone", "-q", "--no-local", origin, other);
		const held = await exec("git", [
			"-C",
			other,
			"cat-file",
			"-e",
			change.head ?? "",
		]);
		expect(held.code, "the commit is not in the other checkout").not.toBe(0);

		const back = await restoreClosedBranch(exec, other, change);

		expect(back).toContain("was put back on origin");
		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBe(
			change.head,
		);
	});

	it("leaves a branch that is still on the remote, saying nothing", async () => {
		const change = await closed();

		const back = await restoreClosedBranch(exec, checkout, change);

		expect(back).toBeUndefined();
		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBe(
			change.head,
		);
	});

	it("says a branch can't be put back where nothing on the remote keeps its commits", async () => {
		const change = await closed({}, false);
		await git(origin, "update-ref", "-d", `refs/heads/${BRANCH}`);

		const back = await restoreClosedBranch(exec, checkout, change);

		expect(back).toBe(
			`Its branch ${BRANCH} is not on origin, and origin has no ${KEPT} to put it back from.`,
		);
		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBeUndefined();
	});

	it("looks for no branch of a change no tool here put up, which may be a fork's", async () => {
		const change = await closed();
		await endClosedBranch(exec, checkout, change);

		const back = await restoreClosedBranch(exec, checkout, {
			...change,
			proposedHere: false,
		});

		expect(back).toBeUndefined();
		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBeUndefined();
	});

	it("takes no ref for the one its host keeps that names a branch or climbs out of its place", async () => {
		const trunk = (
			await git(origin, "rev-parse", "--abbrev-ref", "HEAD")
		).trim();
		const change = await closed();

		for (const named of [
			`refs/heads/${trunk}`,
			"refs/pull/../heads/x",
			"HEAD",
		]) {
			const ended = await endClosedBranch(exec, checkout, {
				...change,
				keptUnder: named,
			});

			expect(ended.said, named).toBe(
				`Its branch ${BRANCH} stays, since its host keeps a closed change's commits under no ref of its own, and nothing merged them.`,
			);
		}
		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBe(
			change.head,
		);
	});

	it("leaves a branch somebody put on the remote between its read and its push, wherever they put it", async () => {
		const change = await closed();
		await endClosedBranch(exec, checkout, change);
		const trunk = (await git(origin, "rev-parse", "HEAD")).trim();
		// Put at the trunk, which the head descends from: a push that
		// only refused to rewind would move it on to the head.
		const racing: Exec = async (command, args) => {
			if (args.includes("fetch")) {
				await git(origin, "update-ref", `refs/heads/${BRANCH}`, trunk);
			}
			return exec(command, args);
		};

		const back = await restoreClosedBranch(racing, checkout, change);

		expect(back).toContain(
			`Its branch ${BRANCH} couldn't be put back on origin (`,
		);
		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBe(trunk);
	});

	it("puts nothing back where the ref its host keeps is not at the change's head", async () => {
		const change = await closed();
		await endClosedBranch(exec, checkout, change);
		const trunk = (await git(origin, "rev-parse", "HEAD")).trim();
		await git(origin, "update-ref", KEPT, trunk);

		const back = await restoreClosedBranch(exec, checkout, change);

		expect(back).toBe(
			`Its branch ${BRANCH} is not on origin, which has ${KEPT} at ${short(trunk)} and not the change's head.`,
		);
		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBeUndefined();
	});

	it("puts nothing back through a checkout that fetches from another repository than it pushes to", async () => {
		const change = await closed();
		await endClosedBranch(exec, checkout, change);
		const elsewhere = join(root, "acme", "heron");
		await git(root, "clone", "-q", "--bare", origin, elsewhere);
		await git(checkout, "remote", "set-url", "--push", "origin", origin);
		await git(checkout, "remote", "set-url", "origin", elsewhere);

		const back = await restoreClosedBranch(exec, checkout, change);

		expect(back).toBe(
			`Its branch ${BRANCH} was not looked for, since the checkout's origin is not acme/tern.`,
		);
		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBeUndefined();
	});

	it("says why and fails nothing where git can't be run", async () => {
		const change = await closed();
		const broken: Exec = async () => {
			throw new Error("spawn git ENOENT");
		};

		const back = await restoreClosedBranch(broken, checkout, change);

		expect(back).toBe(
			`Its branch ${BRANCH} couldn't be put back on origin (spawn git ENOENT).`,
		);
	});

	it("puts nothing back through a checkout whose origin is another repository", async () => {
		const change = await closed();
		await endClosedBranch(exec, checkout, change);

		const back = await restoreClosedBranch(exec, checkout, {
			...change,
			repo: "acme/heron",
		});

		expect(back).toBe(
			`Its branch ${BRANCH} was not looked for, since the checkout's origin is not acme/heron.`,
		);
		expect(await at(origin, `refs/heads/${BRANCH}`), "remote").toBeUndefined();
	});
});
