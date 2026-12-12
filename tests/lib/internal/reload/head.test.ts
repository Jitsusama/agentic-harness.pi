/**
 * A checkout's HEAD read from git's own files agrees with what git says,
 * for a branch in its own file or packed, a detached HEAD and a worktree.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	headFromFiles,
	repositoryOf,
	upstreamFromFiles,
} from "../../../../lib/internal/reload/head.ts";
import { disposeRepo, freshRepo, git } from "../../../support/git-fixture.ts";

describe("reading HEAD from git's files", () => {
	let repo: string | undefined;
	const made: string[] = [];
	afterEach(() => {
		if (repo) disposeRepo(repo);
		repo = undefined;
		for (const dir of made.splice(0))
			rmSync(dir, { recursive: true, force: true });
	});

	let commits = 0;
	async function committed(where: string): Promise<string> {
		commits++;
		writeFileSync(join(where, `file-${commits}`), "x");
		await git(where, "add", "-A");
		await git(where, "commit", "-qm", `commit ${commits}`);
		return git(where, "rev-parse", "HEAD");
	}

	it("follows a branch's own file", async () => {
		repo = await freshRepo();
		const head = await committed(repo);
		expect(headFromFiles(repo)).toBe(head);
	});

	it("follows a branch packed into packed-refs", async () => {
		repo = await freshRepo();
		const head = await committed(repo);
		await git(repo, "pack-refs", "--all");
		expect(headFromFiles(repo)).toBe(head);
	});

	it("reads a detached HEAD", async () => {
		repo = await freshRepo();
		const head = await committed(repo);
		await git(repo, "checkout", "-q", "--detach");
		expect(headFromFiles(repo)).toBe(head);
	});

	it("reads a worktree's HEAD through its .git file", async () => {
		repo = await freshRepo();
		const parent = mkdtempSync(join(tmpdir(), "head-tree-"));
		made.push(parent);
		const tree = join(parent, "tree");
		await git(repo, "worktree", "add", "-q", "-b", "side", tree);
		const head = await committed(tree);
		expect(headFromFiles(tree)).toBe(head);
		expect(headFromFiles(repo), "the main tree's own HEAD").toBe(
			await git(repo, "rev-parse", "HEAD"),
		);
	});

	it("says nothing where there is no checkout", () => {
		const dir = mkdtempSync(join(tmpdir(), "head-none-"));
		made.push(dir);
		expect(headFromFiles(dir)).toBeUndefined();
	});

	// A package moved into the repository of what installs it is one
	// folder of that repository, whose `.git` is a folder above.
	it("reads the HEAD of the repository a package is one folder of", async () => {
		repo = await freshRepo();
		const within = join(repo, "harness");
		mkdirSync(within);
		writeFileSync(join(within, "package.json"), "{}\n");
		const head = await committed(repo);

		expect(headFromFiles(within)).toBe(head);
		expect(repositoryOf(within)).toEqual({ top: repo, within: "harness" });
		expect(repositoryOf(repo)).toEqual({ top: repo, within: "" });
	});

	it("reads it through a worktree's .git file as well", async () => {
		repo = await freshRepo();
		const parent = mkdtempSync(join(tmpdir(), "head-tree-"));
		made.push(parent);
		const tree = join(parent, "tree");
		await git(repo, "worktree", "add", "-q", "-b", "side", tree);
		mkdirSync(join(tree, "harness"));
		const head = await committed(tree);

		expect(headFromFiles(join(tree, "harness"))).toBe(head);
	});

	it("reads none two folders down a repository, nor under its node_modules", async () => {
		repo = await freshRepo();
		await committed(repo);
		const deep = join(repo, "one", "two");
		const installed = join(repo, "node_modules", "package");
		mkdirSync(deep, { recursive: true });
		mkdirSync(installed, { recursive: true });

		expect(headFromFiles(deep), "two folders down").toBeUndefined();
		expect(repositoryOf(deep), "two folders down").toBeUndefined();
		expect(headFromFiles(installed), "installed there").toBeUndefined();
		expect(repositoryOf(installed), "installed there").toBeUndefined();
	});

	// git writes a worktree's pointer whole, but one written by hand, or
	// by a tool that moves checkouts, may be relative to the checkout.
	it("follows a relative .git pointer from the checkout's top, not the package's folder", async () => {
		repo = await freshRepo();
		const head = await committed(repo);
		const top = mkdtempSync(join(tmpdir(), "head-pointer-"));
		made.push(top);
		mkdirSync(join(top, "harness"));
		writeFileSync(
			join(top, ".git"),
			`gitdir: ${relative(top, join(repo, ".git"))}\n`,
		);

		expect(headFromFiles(join(top, "harness"))).toBe(head);
		expect(headFromFiles(top)).toBe(head);
	});
});

describe("reading a branch's upstream from git's files", () => {
	let repo: string | undefined;
	const made: string[] = [];
	afterEach(() => {
		if (repo) disposeRepo(repo);
		repo = undefined;
		for (const dir of made.splice(0))
			rmSync(dir, { recursive: true, force: true });
	});

	/** A clone of a fresh repository, tracking its main. */
	async function cloned(): Promise<string> {
		repo = await freshRepo();
		const parent = mkdtempSync(join(tmpdir(), "head-clone-"));
		made.push(parent);
		const clone = join(parent, "clone");
		await git(parent, "clone", "-q", repo, clone);
		return clone;
	}

	it("agrees with git as the upstream moves, loose or packed", async () => {
		const clone = await cloned();
		expect(upstreamFromFiles(clone), "as cloned").toBe(
			await git(clone, "rev-parse", "@{u}"),
		);
		writeFileSync(join(repo ?? "", "moved"), "x");
		await git(repo ?? "", "add", "-A");
		await git(repo ?? "", "commit", "-qm", "moved");
		await git(clone, "fetch", "-q");
		expect(upstreamFromFiles(clone), "after a fetch").toBe(
			await git(clone, "rev-parse", "@{u}"),
		);
		await git(clone, "pack-refs", "--all");
		expect(upstreamFromFiles(clone), "packed").toBe(
			await git(clone, "rev-parse", "@{u}"),
		);
	});

	it("says nothing for a branch with no upstream, or a detached HEAD", async () => {
		const clone = await cloned();
		await git(clone, "checkout", "-q", "-b", "alone");
		expect(upstreamFromFiles(clone), "no upstream").toBeUndefined();
		await git(clone, "checkout", "-q", "--detach");
		expect(upstreamFromFiles(clone), "detached").toBeUndefined();
	});
});
