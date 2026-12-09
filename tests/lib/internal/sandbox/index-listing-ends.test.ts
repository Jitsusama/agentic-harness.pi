/**
 * How a listing of an index ends
 * (lib/internal/sandbox/index-gitlinks.ts): one whose git or whose
 * shell ended before its last word reads as an index that couldn't be
 * listed, never as one that names less, and its git is asked in its
 * own English whatever language the machine speaks.
 *
 * Real git for the index. Where a git has to end at a chosen moment, a
 * git of the test's own stands first on the path, which does so for
 * the one command named and is the real git for every other.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	gitlinksNow,
	gitlinksOf,
	listed,
	listedThere,
} from "../../../../lib/internal/sandbox/index-gitlinks.ts";
import { disposeRepo, freshRepo, git } from "../../../support/git-fixture.ts";

let repo: string;
let bin: string;

beforeEach(async () => {
	repo = await freshRepo("index-listing-ends");
	bin = mkdtempSync(join(tmpdir(), "index-listing-ends-bin-"));
	for (const folder of ["open", "closed"]) {
		mkdirSync(join(repo, folder));
		writeFileSync(join(repo, folder, "deep.txt"), `in ${folder}\n`);
	}
	await git(repo, "add", "open", "closed");
	await git(repo, "commit", "-q", "-m", "two folders");
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(bin, { recursive: true, force: true });
	disposeRepo(repo);
});

const naming = () => ["-C", repo];
const gitDir = () => join(repo, ".git");

/** The real git, by its whole path. */
const REAL = execFileSync("sh", ["-c", "command -v git"], {
	encoding: "utf8",
}).trim();

/**
 * Puts a git first on the path that runs the shell words `instead`
 * where it is asked for `command`, and is the real git otherwise.
 */
function gitThat(command: string, instead: string): void {
	writeFileSync(
		join(bin, "git"),
		`#!/bin/sh\nfor word in "$@"; do\n\tif test "$word" = ${command}; then\n\t\t${instead}\n\tfi\ndone\nexec '${REAL}' "$@"\n`,
		{ mode: 0o755 },
	);
	vi.stubEnv("PATH", `${bin}${delimiter}${process.env.PATH ?? ""}`);
}

/** Puts a shell first on the path that writes `listing` and ends well. */
function shellSaying(listing: string): void {
	writeFileSync(join(bin, "sh"), `#!/bin/sh\nprintf '${listing}'\n`, {
		mode: 0o755,
	});
	vi.stubEnv("PATH", `${bin}${delimiter}${process.env.PATH ?? ""}`);
}

/** What each of the three listings answers, by what it is for. */
const listings = async () => ({
	look: listed(naming(), gitDir()),
	given: listedThere(naming(), gitDir()),
	ahead: await gitlinksNow(naming()),
});

/** Each listing saying the index couldn't be read. */
const UNREAD = { look: undefined, given: undefined, ahead: undefined };

describe("a listing whose git ends before its last entry", () => {
	// Git writes its entries in blocks, which end where they end: one
	// killed as it writes leaves half an entry, and the listing's word
	// that it failed must not join that half and be cut away as a file.
	it("couldn't be read where its git was killed inside a file's name", async () => {
		gitThat(
			"ls-files",
			"printf '100644 0123456789abcdef 0\\tsrc/fo'; kill -9 $$",
		);

		expect(await listings()).toEqual(UNREAD);
	});

	it("couldn't be read where its git failed and said nothing", async () => {
		gitThat("ls-files", "exit 1");

		expect(await listings()).toEqual(UNREAD);
	});

	// What the listing adds for a git that failed is read by the line.
	it("couldn't be read where its git failed with its last line unended", async () => {
		gitThat("ls-files", "printf 'warning: cut short' >&2; exit 1");

		expect(await listings()).toEqual(UNREAD);
	});
});

describe("a listing whose shell ends before its last word", () => {
	// The git asked for the settings is started by the shell that goes
	// on to list the index, so its parent is the one to end.
	it("couldn't be read where the shell was killed as it asked the settings", async () => {
		gitThat("config", "kill -9 $PPID");

		expect(await listings()).toEqual(UNREAD);
	});

	// The git that lists is started by a shell of its own, which says
	// how that git ended: gone, it says nothing, which is no good end.
	it("couldn't be read where the shell that waits on its git was killed as the git listed", async () => {
		gitThat("ls-files", "kill -9 $PPID");

		expect(await listings()).toEqual(UNREAD);
	});

	it("couldn't be read where the settings couldn't be asked", async () => {
		gitThat("config", "exit 128");

		expect(await listings()).toEqual(UNREAD);
	});

	// What a shell wrote before it ended can pass every filter, so the
	// last line is what says the rest is whole.
	it.each([
		["never said it ended", "SPARSE\\n"],
		[
			"said more after it said it ended",
			"DONE\\n160000 0123456789abcdef 0\\tinner\\n",
		],
	])("couldn't be read where the listing %s", async (_, listing) => {
		shellSaying(listing);

		expect(await listings()).toEqual(UNREAD);
	});

	it("is read where the listing ends with the line that says so", async () => {
		shellSaying("160000 0123456789abcdef 0\\tinner\\nDONE\\n");

		expect(await listings()).toEqual({
			look: ["inner"],
			given: ["inner"],
			ahead: [Buffer.from("inner")],
		});
	});
});

describe("a listing kept of an index that stands unchanged", () => {
	/** A clock past the tick the fixture's index was written in. */
	const later = () => Date.now() + 1_000;

	it("is made anew where git can't say what the settings allow", () => {
		const kept = gitlinksOf(repo, gitDir(), naming(), listed, later());
		gitThat("config", "exit 128");

		const after = gitlinksOf(repo, gitDir(), naming(), listed, later());

		expect(kept, "the look before").toEqual({ links: [], closed: false });
		expect(after, "the look after, its listing made by that git").toBe(
			undefined,
		);
	});
});

/**
 * A locale this machine's git speaks German under, where it has one
 * and its git was built to translate: what git says of a folder that
 * isn't there then opens with another word than `fatal:`.
 */
const translated = [
	{ LANGUAGE: "de", LC_ALL: "de_DE.UTF-8" },
	{ LANGUAGE: "de", LC_ALL: "en_US.UTF-8" },
].find((locale) =>
	/^(?!fatal:)\S+: /u.test(
		spawnSync("git", ["-C", join(tmpdir(), "no", "such", "folder"), "status"], {
			env: { ...process.env, ...locale },
			encoding: "utf8",
		}).stderr,
	),
);

describe("a listing on a machine that speaks another language", () => {
	it.skipIf(translated === undefined)(
		"couldn't be read where its git says in that language that it couldn't read a tree",
		async () => {
			await git(
				repo,
				"sparse-checkout",
				"set",
				"--cone",
				"--sparse-index",
				"open",
			);
			const closed = await git(repo, "rev-parse", "HEAD:closed");
			rmSync(join(gitDir(), "objects", closed.slice(0, 2), closed.slice(2)));
			await git(repo, "config", "--worktree", "index.sparse", "false");
			for (const [name, value] of Object.entries(translated ?? {})) {
				vi.stubEnv(name, value);
			}
			const said = spawnSync("git", ["-C", repo, "ls-files"], {
				env: { ...process.env, GIT_NO_LAZY_FETCH: "1" },
				encoding: "utf8",
			});

			expect(await listings()).toEqual(UNREAD);
			expect(
				`${said.status} ${said.stderr}`,
				"the case rests on a git that ends well and says so in no English",
			).toMatch(/^0 (?!error:|fatal:)\S+: /u);
		},
	);
});
