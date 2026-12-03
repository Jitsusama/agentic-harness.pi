/**
 * How pi's guard knows an index has changed since it listed it: by the
 * file's times once it is written out, where that is known to tell,
 * and by its bytes anywhere else. Real files throughout, on the run's
 * own folder and on a tmpfs where the machine has one.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type Gitlinks,
	keptAhead,
} from "../../../../lib/internal/sandbox/index-gitlinks.ts";
import { nestedGits } from "../../../../lib/internal/sandbox/nested-gits.ts";
import { disposeRepo, freshRepo } from "../../../support/git-fixture.ts";
import {
	compiles,
	mappedWriter,
	tmpfs,
} from "../../../support/mapped-writer.ts";
import { swollenIndex } from "../../../support/slow-listing.ts";

let template: string;
const made: string[] = [];

/** A repository of its own in a new folder under `base`. */
function repoIn(base: string): string {
	const folder = realpathSync(mkdtempSync(join(base, "nested-stamp-")));
	made.push(folder);
	const repo = join(folder, "r");
	cpSync(template, repo, { recursive: true });
	return repo;
}

beforeEach(async () => {
	template = await freshRepo("nested-stamp");
});

afterEach(() => {
	for (const folder of made.splice(0)) {
		rmSync(folder, { recursive: true, force: true });
	}
	disposeRepo(template);
});

const outer = (repo: string) => ({
	top: repo,
	gitDir: join(repo, ".git"),
	naming: [`--git-dir=${join(repo, ".git")}`],
});

/** A clock past the tick the fixture's index was written in. */
const later = () => Date.now() + 1_000;

/** A listing that counts how often it is asked, naming no gitlink. */
function counted(): { list: Gitlinks; asked: () => number } {
	let asked = 0;
	return {
		list: () => {
			asked++;
			return [];
		},
		asked: () => asked,
	};
}

/**
 * How often the index of `repo` is listed over two looks and a third
 * after a write through a shared mapping, to a page already dirty.
 */
async function listedAcrossAMappedWrite(repo: string): Promise<number[]> {
	const writer = await mappedWriter(join(repo, ".."), join(repo, ".git/index"));
	const { list, asked } = counted();
	try {
		nestedGits(outer(repo), list, later);
		nestedGits(outer(repo), list, later);
		const alone = asked();
		await writer.write();
		nestedGits(outer(repo), list, later);
		return [alone, asked()];
	} finally {
		writer.stop();
	}
}

describe("the listing kept of an index", () => {
	// Lab on ext4, 3 December, and council 000006 on #2675 (F17): a write
	// through a shared mapping changes a file's times only when it first
	// dirties a page, so a command that dirtied the index before the look
	// could change it afterwards under the stamp the look had read.
	it.skipIf(!compiles)(
		"isn't trusted past a write through a shared mapping, which changes no time by itself",
		async () => {
			const listed = await listedAcrossAMappedWrite(repoIn(tmpdir()));

			expect(listed, "left alone, then written through the mapping").toEqual([
				1, 2,
			]);
		},
	);

	// Council 000007 on #2678 (F1, F17): a tmpfs writes nothing out, so
	// no write through a mapping there changes a time, before or after.
	it.skipIf(!compiles || tmpfs === undefined)(
		"isn't trusted past one on a tmpfs either, where its bytes say it changed",
		async () => {
			const listed = await listedAcrossAMappedWrite(repoIn(tmpfs ?? ""));

			expect(listed, "left alone, then written through the mapping").toEqual([
				1, 2,
			]);
		},
	);

	it.skipIf(tmpfs === undefined)(
		"isn't kept at all for a large index on a tmpfs, whose bytes take as long to read as to list",
		async () => {
			const repo = repoIn(tmpfs ?? "");
			swollenIndex(repo);
			const { list, asked } = counted();

			const ahead = await keptAhead(outer(repo).gitDir, outer(repo).naming);
			nestedGits(outer(repo), list, later);
			nestedGits(outer(repo), list, later);

			expect(
				[ahead, asked()],
				"the reading ahead, and the listings two looks made",
			).toEqual([false, 2]);
		},
	);

	// Council 000007 on #2678 (F4, F9): opening a pipe waits for its
	// writer, which a command that put one there never sends.
	it("isn't waited for where a pipe stands at the index", () => {
		const repo = repoIn(tmpdir());
		const index = join(repo, ".git", "index");
		rmSync(index);
		const piped = spawnSync("mkfifo", [index]);

		const answer = nestedGits(outer(repo), counted().list, later);

		expect(piped.status, "mkfifo").toBe(0);
		expect(
			"refused" in answer ? answer.refused : "",
			"a pipe at the index",
		).toContain("isn't one plain file pi could open and write out");
	});
});
