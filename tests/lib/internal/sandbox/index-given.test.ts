/**
 * The gitlinks of an index file a git is given in place of its
 * repository's own (lib/internal/sandbox/index-gitlinks.ts,
 * `listedThere`): read from that file, by the look and by a reading
 * made ahead of it. Real git and real files, since what is told is
 * which file git read.
 */

import { copyFileSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type Gitlinks,
	gitlinksOf,
	keptAhead,
	listed,
	listedThere,
	writeOutTells,
} from "../../../../lib/internal/sandbox/index-gitlinks.ts";
import { disposeRepo, freshRepo, git } from "../../../support/git-fixture.ts";
import { swollenIndex } from "../../../support/slow-listing.ts";

let repo: string;
let given: string;

beforeEach(async () => {
	repo = await freshRepo("index-given");
	given = realpathSync(mkdtempSync(join(tmpdir(), "index-given-")));
});

afterEach(() => {
	rmSync(given, { recursive: true, force: true });
	disposeRepo(repo);
});

const naming = () => ["-C", repo];

/**
 * Names `inner` in the repository's index as a repository inside it,
 * copies that index to the folder given, and takes the name out of
 * the repository's own again.
 */
async function copiedWhileNamed(): Promise<void> {
	const head = await git(repo, "rev-parse", "HEAD");
	await git(
		repo,
		"update-index",
		"--add",
		"--cacheinfo",
		`160000,${head},inner`,
	);
	copyFileSync(join(repo, ".git", "index"), join(given, "index"));
	await git(repo, "update-index", "--force-remove", "inner");
}

describe("the gitlinks of an index file a git is given", () => {
	it("are those the file in the folder named holds, whatever the repository's own index names", async () => {
		await copiedWhileNamed();

		expect(listedThere(naming(), given), "the file given").toEqual(["inner"]);
		expect(listed(naming(), given), "the repository's own").toEqual([]);
	});

	// A large index is listed off pi's loop, ahead of the look, and
	// kept under the stamp of the file that was read: the repository's
	// own index kept under the given file's stamp would name other
	// folders than the git reads.
	it.skipIf(!writeOutTells(tmpdir()))(
		"are kept by a reading made ahead of that file, where it is large",
		async () => {
			swollenIndex(repo);
			await copiedWhileNamed();
			let asked = 0;
			const counted: Gitlinks = () => {
				asked++;
				return [];
			};

			expect(await keptAhead(given, naming(), true), "kept").toBe(true);

			expect(
				gitlinksOf(repo, given, naming(), counted, Date.now() + 1_000),
			).toEqual({ links: ["inner"], closed: false });
			expect(asked, "listings the look made itself").toBe(0);
		},
	);
});
