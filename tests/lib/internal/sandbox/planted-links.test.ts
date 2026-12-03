/**
 * pi's git outside the sandbox runs where no link stands in the parts
 * of the git folders sandboxed commands write, and reads no index that
 * names a path outside the tree. Real git throughout: what is judged
 * is whether a file outside the tree is written or read.
 */
import { spawnSync } from "node:child_process";
import {
	chmodSync,
	cpSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "../../../../lib/internal/priority/linkless-git.sh";
import { plantedLink } from "../../../../lib/internal/sandbox/planted-links.ts";
import {
	type GitRules,
	type GitRun,
	gitRun,
	heldGit,
} from "../../../../lib/internal/sandbox/tree-git.ts";
import {
	disposeRepo,
	freshRepo,
	git,
	withoutGitSettings,
} from "../../../support/git-fixture.ts";

let home: string;
let trees: string;
let template: string;
/** A repository under ~/src, which the fence keeps read-only. */
let repo: string;
/** A worktree of it where the work tool cuts them. */
let cut: string;
/** That worktree's own git folder, which its session writes. */
let own: string;
/** A file outside the tree and the sandbox, which the person keeps. */
let outside: string;

beforeEach(async () => {
	home = realpathSync(mkdtempSync(join(tmpdir(), "planted-links-home-")));
	trees = join(home, ".local/state/work/trees");
	mkdirSync(trees, { recursive: true });
	template = await freshRepo("planted-links");
	repo = join(home, "src", "r");
	mkdirSync(repo, { recursive: true });
	cpSync(template, repo, { recursive: true });
	cut = join(trees, "t");
	await git(repo, "worktree", "add", "-q", "-b", "side", cut);
	own = join(repo, ".git", "worktrees", "t");
	outside = join(home, "startup");
	writeFileSync(outside, "the person's own\n");
	writeFileSync(join(cut, "f"), "changed\n");
	await git(cut, "add", "f");
});

afterEach(() => {
	rmSync(home, { recursive: true, force: true });
	disposeRepo(template);
});

const fenced = (): GitRules => ({
	home,
	fenced: true,
	trees,
	room: join(home, "no-room"),
});

/** The environment a git of these cases runs in: no settings but the repository's. */
const bare = () => ({
	...withoutGitSettings(process.env),
	GIT_CONFIG_GLOBAL: "/dev/null",
	GIT_CONFIG_NOSYSTEM: "1",
	GIT_AUTHOR_NAME: "a",
	GIT_AUTHOR_EMAIL: "a@example.test",
	GIT_COMMITTER_NAME: "a",
	GIT_COMMITTER_EMAIL: "a@example.test",
});

/** Runs git in `folder` with `args`, and says how it ended. */
const runs = (folder: string, args: readonly string[]) =>
	spawnSync("git", args, { cwd: folder, env: bare() }).status;

/** What the guard says of a git it won't run over a link at `path`. */
const refusedOver = (top: string, path: string) => ({
	top,
	curable: true,
	refused: expect.stringContaining(`${path} is a link`),
});

// Lab 28 on git 2.56.1; council 000017 on #2690 (F3, F15).
describe("a link in the parts of a git folder a sandboxed command writes", () => {
	it("has git write the commit's message over the file it leads to, and pi's git not run", () => {
		symlinkSync(outside, join(own, "COMMIT_EDITMSG"));
		const run = gitRun(cut, ["commit", "-m", "words"], fenced());
		const plain = runs(cut, ["commit", "-q", "-m", "a line; a program"]);

		expect(plain, "git's own commit").toBe(0);
		expect(readFileSync(outside, "utf8"), "what git itself does").toBe(
			"a line; a program\n",
		);
		expect(run).toEqual(refusedOver(cut, join(own, "COMMIT_EDITMSG")));
	});

	it.each([
		["the tree's own record of its head", () => join(own, "logs", "HEAD")],
		["a folder deep in the tree's own", () => join(own, "a", "b", "c")],
		[
			"the repository's record of a branch",
			() => join(repo, ".git", "logs", "refs", "heads", "planted"),
		],
		[
			"the repository's branches",
			() => join(repo, ".git", "refs", "heads", "planted"),
		],
	])("stops every git of pi's there: %s", (_, at) => {
		const path = at();
		rmSync(path, { force: true });
		mkdirSync(join(path, ".."), { recursive: true });
		symlinkSync(outside, path);

		for (const words of [["status"], ["commit", "-m", "m"], ["add", "--all"]]) {
			expect(gitRun(cut, words, fenced()), words.join(" ")).toEqual(
				refusedOver(cut, path),
			);
		}
	});

	it("stops a git in the repository's own checkout, whose records a sandboxed command writes", () => {
		const path = join(repo, ".git", "logs", "HEAD");
		rmSync(path, { force: true });
		symlinkSync(outside, path);

		expect(gitRun(repo, ["status"], fenced())).toEqual(refusedOver(repo, path));
	});

	it.each([
		["the tree's own", () => join(own, "logs")],
		["the repository's", () => join(repo, ".git", "logs")],
	])("stops a git where a part is a link itself: %s", (_, at) => {
		const logs = at();
		rmSync(logs, { recursive: true, force: true });
		symlinkSync(home, logs);

		expect(gitRun(cut, ["status"], fenced())).toEqual(refusedOver(cut, logs));
	});

	// 85PKB2's lab on #2693: git opens a file by its name in a folder
	// nobody can list. Root lists any folder.
	it.skipIf(process.getuid?.() === 0)(
		"stops a git where a folder there can't be listed",
		() => {
			const heads = join(repo, ".git", "logs", "refs", "heads");
			chmodSync(heads, 0o300);
			const run = gitRun(cut, ["status"], fenced());
			chmodSync(heads, 0o700);

			expect(run).toEqual({
				top: cut,
				curable: true,
				refused: expect.stringContaining(
					`${heads} couldn't be looked through for a link`,
				),
			});
		},
	);

	it("leaves a git to run where none stands, held to the parts it looked through", () => {
		const shared = ["logs", "refs", "reftable", "lfs"].map((name) =>
			join(repo, ".git", name),
		);

		expect(gitRun(cut, ["status"], fenced())).toMatchObject({
			args: expect.arrayContaining(["status"]),
			linkless: [own, ...shared],
		});
		expect(gitRun(repo, ["status"], fenced())).toMatchObject({
			linkless: shared,
		});
		expect(
			heldGit(fenced)("git", ["-C", cut, "status"]),
			"through the look every git of pi's passes",
		).toMatchObject({ linkless: [own, ...shared] });
	});

	it("reads a folder that isn't there as holding none", () => {
		expect(plantedLink([join(home, "nowhere"), own])).toBeUndefined();
	});
});

/** The script a queued git held to git folders with no link runs behind. */
const LINKLESS = readFileSync(
	join(
		import.meta.dirname,
		"../../../../lib/internal/priority/linkless-git.sh",
	),
	"utf8",
);

/** How `LINKLESS` ends for a git held as `run` was, once its turn comes. */
function later(run: GitRun): { status: number | null; said: string } {
	if (!("args" in run) || run.linkless === undefined) {
		return { status: null, said: "held to nothing" };
	}
	const ended = spawnSync(
		"bash",
		[
			"-c",
			LINKLESS,
			"pi-linkless-git",
			`${run.linkless.length}`,
			...run.linkless,
			"git",
			...run.args,
		],
		{ cwd: cut, encoding: "utf8", timeout: 20_000, env: bare() },
	);
	return { status: ended.status, said: ended.stderr };
}

describe("a git that waits its turn where a sandboxed command writes", () => {
	it.skipIf(process.getuid?.() === 0)(
		"won't run once a folder there can't be listed, whatever it holds",
		() => {
			const run = gitRun(cut, ["commit", "-q", "-m", "words"], fenced());

			const heads = join(repo, ".git", "logs", "refs", "heads");
			rmSync(join(heads, "side"));
			symlinkSync(outside, join(heads, "side"));
			chmodSync(heads, 0o300);
			const ended = later(run);
			chmodSync(heads, 0o700);

			expect(ended.status, ended.said).toBe(126);
			expect(ended.said).toContain(
				`${join(repo, ".git", "logs")} couldn't be looked through`,
			);
			expect(readFileSync(outside, "utf8")).toBe("the person's own\n");
		},
	);

	it("runs where no link was made while it waited", () => {
		const run = gitRun(cut, ["commit", "-q", "-m", "words"], fenced());

		const ended = later(run);

		expect(ended.status, ended.said).toBe(0);
		expect(readFileSync(outside, "utf8")).toBe("the person's own\n");
	});

	it.each([
		["in the tree's own git folder", () => join(own, "COMMIT_EDITMSG")],
		[
			"in the repository's records",
			() => join(repo, ".git", "logs", "refs", "heads", "side"),
		],
	])("won't run once a link was made while it waited: %s", (_, at) => {
		const run = gitRun(cut, ["commit", "-q", "-m", "words"], fenced());

		const path = at();
		rmSync(path, { force: true });
		symlinkSync(outside, path);
		const ended = later(run);

		expect(ended.status, ended.said).toBe(126);
		expect(ended.said).toContain(`${path} is a link`);
		expect(readFileSync(outside, "utf8")).toBe("the person's own\n");
	});

	it.each([
		["the tree's own", () => join(own, "logs")],
		["the repository's", () => join(repo, ".git", "logs")],
	])(
		"won't run once a part was swapped for a link while it waited: %s",
		(_, at) => {
			const run = gitRun(cut, ["commit", "-q", "-m", "words"], fenced());

			const logs = at();
			rmSync(logs, { recursive: true, force: true });
			symlinkSync(home, logs);
			const ended = later(run);

			expect(ended.status, ended.said).toBe(126);
			expect(ended.said).toContain(`${logs} is a link`);
		},
	);
});

/** Renames the index's entry `from` as `to`, of the same length, as a command writing its own index can. */
function renamed(index: string, from: string, to: string): void {
	const bytes = readFileSync(index);
	const at = bytes.indexOf(from, 0, "latin1");
	bytes.write(to, at, "latin1");
	// A closing hash of zeros is one git doesn't check.
	bytes.fill(0, bytes.length - 20);
	writeFileSync(index, bytes);
}

// Lab 29 on git 2.56.1; council 000017 on #2690 (F16).
describe("an index that names a path outside the tree", () => {
	beforeEach(async () => {
		mkdirSync(join(cut, "AA"));
		writeFileSync(join(cut, "AA", "out_s"), "old\n");
		await git(cut, "add", "AA/out_s");
		rmSync(join(cut, "AA"), { recursive: true });
		mkdirSync(join(trees, "out"));
		writeFileSync(join(trees, "out", "s"), "kept from the sandbox\n");
	});

	it("has git copy the file it names into the objects, and pi's git not run", async () => {
		renamed(join(own, "index"), "AA/out_s", "../out/s");
		const run = gitRun(cut, ["add", "--all"], fenced());
		const plain = runs(cut, ["add", "--all"]);
		const listed = await git(cut, "ls-files", "--stage", "--", ":/");
		const [, object] =
			/^100644 ([0-9a-f]+) 0\t\.\.\/out\/s$/m.exec(listed) ?? [];

		expect(plain, "git's own add").toBe(0);
		expect(
			await git(cut, "cat-file", "-p", object ?? "none"),
			"what git itself does",
		).toBe("kept from the sandbox");
		expect(run).toEqual({
			top: cut,
			refused: expect.stringContaining("leads out of the tree"),
		});
	});

	it.each(["../out/s", ".git/aaa", ".GIT/aaa", "AA/../zz", "AA/./zzz"])(
		"stops every git of pi's there: %s",
		(name) => {
			renamed(join(own, "index"), "AA/out_s", name);

			for (const words of [["status"], ["diff"], ["commit", "-a", "-m", "m"]]) {
				expect(gitRun(cut, words, fenced()), words.join(" ")).toEqual({
					top: cut,
					refused: expect.stringContaining("leads out of the tree"),
				});
			}
		},
	);

	// 85PKB2's gate on #2693: a gitlink reaches pi whatever its name.
	it("stops every git of pi's where a gitlink is named into a git folder", async () => {
		const entry = `160000,${"1".repeat(40)},A0/out_s`;
		await git(cut, "update-index", "--add", "--cacheinfo", entry);
		renamed(join(own, "index"), "A0/out_s", ".git/aaa");

		expect(gitRun(cut, ["status"], fenced())).toEqual({
			top: cut,
			refused: expect.stringContaining("leads out of the tree"),
		});
	});

	it.each(["..a/outs", ".gitx/ab", ".g/out_s", "AA/.gi/s", "AA/...zz"])(
		"leaves a git to run where a name only looks like one: %s",
		(name) => {
			renamed(join(own, "index"), "AA/out_s", name);

			expect(gitRun(cut, ["status"], fenced())).toHaveProperty("args");
		},
	);
});
