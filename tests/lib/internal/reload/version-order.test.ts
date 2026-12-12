/**
 * Which of two versions of an install came first: by each version's
 * own history where it is a clone of the install's mirror, and by its
 * folder's name and the mirror where it holds the package's files
 * alone.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cameBefore } from "../../../../lib/internal/reload/version-order.ts";
import { disposeRepo, freshRepo, git } from "../../../support/git-fixture.ts";

let source: string;
let install: string;
let older: string;
let newer: string;
let aside: string;

beforeEach(async () => {
	source = await freshRepo("version-order");
	older = await git(source, "rev-parse", "HEAD");
	await git(source, "commit", "-q", "--allow-empty", "-m", "newer");
	newer = await git(source, "rev-parse", "HEAD");
	await git(source, "checkout", "-q", "-b", "aside", older);
	await git(source, "commit", "-q", "--allow-empty", "-m", "aside");
	aside = await git(source, "rev-parse", "HEAD");
	install = mkdtempSync(join(tmpdir(), "version-order-"));
	mkdirSync(join(install, "versions"));
});
afterEach(() => {
	vi.unstubAllEnvs();
	disposeRepo(source);
	rmSync(install, { recursive: true, force: true });
});

/** The install's mirror of the source, as its builder keeps one. */
async function mirrored(): Promise<void> {
	await git(
		source,
		"clone",
		"-q",
		"--mirror",
		source,
		join(install, "mirror.git"),
	);
}

/** A version holding the package's files alone, named `name`. */
function files(name: string): string {
	const folder = join(install, "versions", name);
	mkdirSync(folder);
	writeFileSync(join(folder, "package.json"), "{}\n");
	return folder;
}

/** A version built as a clone of the source, detached at `commit`. */
async function clone(name: string, commit = name): Promise<string> {
	const folder = join(install, "versions", name);
	await git(
		install,
		"clone",
		"-q",
		"--shared",
		"--no-checkout",
		source,
		folder,
	);
	await git(folder, "checkout", "-q", "--detach", commit);
	return folder;
}

describe("which of two versions came first", () => {
	it("says so of versions that hold no repository, by their names and the install's mirror", async () => {
		await mirrored();
		const own = files(newer);

		expect(await cameBefore(files(older), own), "an older commit").toBe(true);
		expect(await cameBefore(own, own), "its own").toBe(false);
		expect(
			await cameBefore(files(`${newer}+1795740138`), own),
			"a rebuild of its own commit",
		).toBe(false);
		expect(await cameBefore(files(aside), own), "beside").toBe(false);
		expect(
			await cameBefore(own, join(install, "versions", older)),
			"forward",
		).toBe(false);
		expect(
			await cameBefore(
				join(install, "versions", older),
				files(`${aside}+1795740138`),
			),
			"older than a rebuild",
		).toBe(true);
	});

	it("takes a name that is no commit's, or an install with no mirror, as no step back", async () => {
		const own = files(newer);
		const before = files(older);

		expect(await cameBefore(before, own), "no mirror").toBe(false);
		await mirrored();
		expect(await cameBefore(files("unread"), own), "no commit's name").toBe(
			false,
		);
		expect(
			await cameBefore(before, files("also-unread")),
			"its own unread",
		).toBe(false);
	});

	it("says so of versions that are clones, by their own history", async () => {
		const own = await clone(newer);

		expect(await cameBefore(await clone(older), own), "an older commit").toBe(
			true,
		);
		expect(await cameBefore(await clone(aside), own), "beside").toBe(false);
		expect(
			await cameBefore(await clone(`${newer}+1795740138`, newer), own),
			"a rebuild of its own commit",
		).toBe(false);
		// A clone's history lacks only what came after it.
		expect(
			await cameBefore(files("c".repeat(40)), own),
			"a commit its history lacks",
		).toBe(false);
	});

	// Every install passes through a day with both shapes in it: the
	// day its builder changes, and the day that is rolled back.
	it("says so across the two shapes, either way round", async () => {
		await mirrored();

		expect(
			await cameBefore(await clone(older), files(newer)),
			"a clone before a version of files",
		).toBe(true);
		expect(
			await cameBefore(
				files(`${older}+1795740138`),
				await clone(`${newer}+1795740139`, newer),
			),
			"a version of files before a clone",
		).toBe(true);
		expect(
			await cameBefore(await clone(aside), join(install, "versions", newer)),
			"a clone beside a version of files",
		).toBe(false);
	});

	// A clone's history lacks only what came after it. A mirror is
	// fetched before a version is built, so one that lacks a commit is
	// mid-fetch or broken, and its answer is none to keep.
	it("says neither where the mirror lacks a commit, so it is asked again", async () => {
		await mirrored();
		const own = files(newer);

		expect(await cameBefore(files("c".repeat(40)), own)).toBeUndefined();
	});

	it("says neither where git can't be run", async () => {
		await mirrored();
		const own = files(newer);
		const before = files(older);
		vi.stubEnv("PATH", "/nowhere");

		expect(await cameBefore(before, own)).toBeUndefined();
	});
});
