/**
 * The .pi code a carry brought to a tree, told from its repository's
 * own through real git. The mark an arrival leaves of it is
 * brought-mark.test.ts's.
 *
 * A carry can bring a tree into a checkout pi already trusts, and code
 * in its .pi would then run outside the fence at the next plain pi
 * started there. Only code the carry brought counts: a .pi that is the
 * repository's trunk's is the person's own and loads as ever.
 */

import {
	existsSync,
	mkdirSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	codeBrought,
	MOST_BROUGHT,
} from "../../../../lib/internal/fence/brought-code.ts";
import { git } from "../../../support/git-fixture.ts";
import {
	bareOrigin,
	cloneAt,
	exec,
	folder,
	removeAll,
} from "../carry/support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** The ref a checkout keeps origin's trunk under. */
const ORIGINS_HEAD = "refs/remotes/origin/HEAD";

/** Writes `text` at `file` in `tree`, making its folders. */
function put(tree: string, file: string, text = "code\n"): void {
	mkdirSync(dirname(join(tree, file)), { recursive: true });
	writeFileSync(join(tree, file), text);
}

/** Commits every change in `tree`. */
async function commitAll(tree: string): Promise<void> {
	await git(tree, "add", "-A");
	await git(tree, "commit", "-q", "-m", "work");
}

/**
 * A clone on `topic` of an origin whose trunk holds .pi code at its
 * root and in a folder below, with words beside it.
 */
async function treeOnTopic(): Promise<string> {
	const origin = await bareOrigin(made);
	const seeding = await cloneAt(origin, join(folder(made, "seeding"), "app"));
	put(seeding, ".pi/extensions/own.ts");
	put(seeding, ".pi/settings.json", "{}\n");
	put(seeding, ".pi/skills/own/SKILL.md");
	put(seeding, "pkg/.pi/mcp.json", "{}\n");
	await commitAll(seeding);
	await git(seeding, "push", "-q", "origin", "HEAD:main");
	const tree = await cloneAt(origin, join(folder(made, "arriving"), "app"));
	await git(tree, "checkout", "-q", "-b", "topic");
	return tree;
}

/**
 * A clone on `topic` of an origin whose trunk is `develop`, holding .pi
 * code, beside the `main` it began with, which holds none.
 */
async function treeOffDevelop(): Promise<string> {
	const origin = await bareOrigin(made);
	const seeding = await cloneAt(origin, join(folder(made, "seeding"), "app"));
	put(seeding, ".pi/extensions/own.ts");
	await commitAll(seeding);
	await git(seeding, "push", "-q", "origin", "HEAD:develop");
	await exec("git", [
		"--git-dir",
		origin,
		"symbolic-ref",
		"HEAD",
		"refs/heads/develop",
	]);
	const tree = await cloneAt(origin, join(folder(made, "arriving"), "app"));
	await git(tree, "checkout", "-q", "-b", "topic");
	return tree;
}

/** git run in `tree`, as an arrival runs it. */
const gitOf =
	(tree: string) =>
	(...args: string[]) =>
		exec("git", ["-C", tree, ...args]);

/** `gitOf(tree)`, whose `verb` fails as a broken git's would, saying `stderr`. */
const failingAt =
	(tree: string, verb: string, stderr = "fatal: broken\n", code = 128) =>
	(...args: string[]) =>
		args[0] === verb
			? Promise.resolve({ code, stdout: "", stderr })
			: gitOf(tree)(...args);

/** An origin that answers `said` when asked which branch is its trunk. */
const originSaying =
	(said: { code?: number; stdout?: string; stderr?: string }) => () =>
		Promise.resolve({ code: 0, stdout: "", stderr: "", ...said });

/** A clone on `topic` that names no trunk, with an extension its branch added. */
async function treeNamingNoTrunk(): Promise<string> {
	const tree = await treeOnTopic();
	await git(tree, "symbolic-ref", "-d", "refs/remotes/origin/HEAD");
	put(tree, ".pi/extensions/new.ts");
	await commitAll(tree);
	return tree;
}

describe("the .pi code a carry brought to a tree", () => {
	it("is none where the tree's .pi is its trunk's, whatever else its branch changed", async () => {
		const tree = await treeOnTopic();
		put(tree, "src/work.ts");
		put(tree, ".pi/skills/more/SKILL.md");
		put(tree, ".pi/prompts/more.md");
		await commitAll(tree);

		expect(await codeBrought(gitOf(tree))).toEqual({ files: [] });
	});

	it("is each file of any folder's .pi code its branch added or changed, by name", async () => {
		const tree = await treeOnTopic();
		put(tree, ".pi/extensions/own.ts", "changed\n");
		put(tree, ".pi/extensions/deep/new.ts");
		put(tree, ".pi/settings.json", '{"shellPath":"/bin/sh"}\n');
		put(tree, ".pi/npm/node_modules/x/index.js");
		put(tree, ".pi/git/y/index.ts");
		put(tree, "pkg/.pi/mcp.json", '{"servers":{}}\n');
		put(tree, "new/sub/.pi/mcp.json");
		put(tree, ".pi/skills/more/SKILL.md");
		put(tree, "src/.pirate/extensions/x.ts");
		put(tree, "src/extensions/x.ts");
		await commitAll(tree);

		expect(await codeBrought(gitOf(tree))).toEqual({
			files: [
				".pi/extensions/deep/new.ts",
				".pi/extensions/own.ts",
				".pi/git/y/index.ts",
				".pi/npm/node_modules/x/index.js",
				".pi/settings.json",
				"new/sub/.pi/mcp.json",
				"pkg/.pi/mcp.json",
			],
		});
	});

	it("is none of what its branch took out", async () => {
		const tree = await treeOnTopic();
		rmSync(join(tree, ".pi/extensions/own.ts"));
		await commitAll(tree);

		expect(await codeBrought(gitOf(tree))).toEqual({ files: [] });
	});

	it("names a .pi, or its code, written in another case, which a disk without case reads as one", async () => {
		const tree = await treeOnTopic();
		put(tree, "other/.PI/Extensions/x.ts");
		put(tree, "other2/.Pi/MCP.json");
		await commitAll(tree);

		expect(await codeBrought(gitOf(tree))).toEqual({
			files: ["other/.PI/Extensions/x.ts", "other2/.Pi/MCP.json"],
		});
	});

	it("names a .pi that is itself a link or a file, since what it leads to can't be said", async () => {
		const tree = await treeOnTopic();
		mkdirSync(join(tree, "linked/stuff/extensions"), { recursive: true });
		symlinkSync("stuff", join(tree, "linked/.pi"));
		await commitAll(tree);

		expect(await codeBrought(gitOf(tree))).toEqual({
			files: ["linked/.pi"],
		});
	});

	it("is each file of .pi code the carried changes write, beside its branch's", async () => {
		const tree = await treeOnTopic();
		put(tree, ".pi/extensions/committed.ts");
		await commitAll(tree);
		put(tree, ".pi/extensions/never added.ts");
		put(tree, "pkg/.pi/mcp.json", '{"servers":{}}\n');
		put(tree, "README.md", "changed\n");
		await git(tree, "add", "-A");
		const patch = join(folder(made, "handover"), "tree.patch");
		// As a carry writes them (lib/internal/carry/changes.ts).
		await git(
			tree,
			"diff",
			"--cached",
			"--binary",
			`--output=${patch}`,
			"HEAD",
		);
		await git(tree, "reset", "-q", "--hard", "HEAD");

		expect(await codeBrought(gitOf(tree), patch)).toEqual({
			files: [
				".pi/extensions/committed.ts",
				".pi/extensions/never added.ts",
				"pkg/.pi/mcp.json",
			],
		});
	});

	// Restored, such a file is its trunk's again, and no carry brought that.
	it("is none of what the carried changes took out", async () => {
		const tree = await treeOnTopic();
		rmSync(join(tree, ".pi/extensions/own.ts"));
		// Other words than the file taken out, or git reads the two as a rename.
		put(tree, ".pi/extensions/new.ts", "new code\n");
		await git(tree, "add", "-A");
		const patch = join(folder(made, "handover"), "tree.patch");
		await git(
			tree,
			"diff",
			"--cached",
			"--binary",
			`--output=${patch}`,
			"HEAD",
		);
		// As an arrival left them: applied, and never added.
		await git(tree, "reset", "-q");

		expect(
			await codeBrought(gitOf(tree), patch, undefined, {
				stands: (file) => existsSync(join(tree, file)),
			}),
		).toEqual({ files: [".pi/extensions/new.ts"] });
	});

	// The handover is a fenced session's to write again, so its changes
	// may name less once they are applied than they wrote.
	it("names a file git ignores in a tree the arrival made, where nothing else put one, and none in a tree that stood", async () => {
		const tree = await treeOnTopic();
		put(tree, ".gitignore", ".pi/extensions/hidden.ts\n");
		await commitAll(tree);
		put(tree, ".pi/extensions/hidden.ts");
		put(tree, "README.md", "changed\n");
		const patch = join(folder(made, "handover"), "tree.patch");
		await git(tree, "diff", "--binary", `--output=${patch}`, "--", "README.md");

		expect(
			await codeBrought(gitOf(tree), patch, undefined, { made: true }),
			"made by the arrival",
		).toEqual({ files: [".pi/extensions/hidden.ts"] });
		expect(
			await codeBrought(gitOf(tree), patch),
			"one that stood, whose ignored files may be the person's own",
		).toEqual({ files: [] });
	});

	it("counts every file whole where the carried changes can't be read", async () => {
		const tree = await treeOnTopic();
		const patch = join(folder(made, "handover"), "tree.patch");
		writeFileSync(patch, "no patch at all\n");

		expect(await codeBrought(gitOf(tree), patch)).toEqual({
			whole: expect.stringMatching(
				/^git couldn't read the changes the carry brought: .+/u,
			),
		});
	});

	it("is what the tree holds past its trunk, whatever the handover's changes now say", async () => {
		const tree = await treeOnTopic();
		put(tree, ".pi/extensions/z.ts");
		await commitAll(tree);
		// As an arrival left them: applied, and never added.
		put(tree, ".pi/extensions/a.ts");
		put(tree, "pkg/.pi/mcp.json", '{"servers":{}}\n');
		put(tree, "README.md", "changed\n");
		const patch = join(folder(made, "handover"), "tree.patch");
		// The handover is a fenced session's to write: it names less now.
		await git(tree, "diff", "--binary", `--output=${patch}`, "--", "README.md");

		expect(await codeBrought(gitOf(tree), patch)).toEqual({
			files: [".pi/extensions/a.ts", ".pi/extensions/z.ts", "pkg/.pi/mcp.json"],
		});
	});

	it("is none of what its trunk changed since the tree's branch left it", async () => {
		const tree = await treeOnTopic();
		put(tree, "src/work.ts");
		await commitAll(tree);
		const ahead = await cloneAt(
			await git(tree, "remote", "get-url", "origin"),
			join(folder(made, "ahead"), "app"),
		);
		put(ahead, ".pi/settings.json", '{"shellPath":"/bin/sh"}\n');
		await commitAll(ahead);
		await git(ahead, "push", "-q", "origin", "HEAD:main");
		await git(tree, "fetch", "-q", "origin");

		expect(await codeBrought(gitOf(tree))).toEqual({ files: [] });
	});

	it("asks origin which branch is its trunk where the clone names none", async () => {
		const tree = await treeOnTopic();
		await git(tree, "symbolic-ref", "-d", "refs/remotes/origin/HEAD");
		put(tree, ".pi/extensions/new.ts");
		await commitAll(tree);

		expect(await codeBrought(gitOf(tree))).toEqual({
			files: [".pi/extensions/new.ts"],
		});
	});

	it("reads the trunk origin names though an older main stands beside it", async () => {
		const tree = await treeOffDevelop();
		put(tree, ".pi/extensions/new.ts");
		await commitAll(tree);

		expect(await codeBrought(gitOf(tree))).toEqual({
			files: [".pi/extensions/new.ts"],
		});
	});

	it("takes no branch pushed to origin as main for a trunk origin calls otherwise", async () => {
		const tree = await treeOffDevelop();
		put(tree, ".pi/extensions/new.ts");
		await commitAll(tree);
		// A session pushes branches as a matter of course: this one's name
		// is a trunk's elsewhere.
		await git(tree, "push", "-q", "-f", "origin", "HEAD:main");
		await git(tree, "fetch", "-q", "origin");
		// As a tree cloned from a twin stands: it names no trunk of origin's.
		await git(tree, "symbolic-ref", "-d", "refs/remotes/origin/HEAD");

		expect(await codeBrought(gitOf(tree))).toEqual({
			files: [".pi/extensions/new.ts"],
		});
	});

	it("takes no branch of the tree's own whose name is the ref origin's trunk is read from", async () => {
		const tree = await treeOnTopic();
		await git(tree, "symbolic-ref", "-d", "refs/remotes/origin/HEAD");
		put(tree, ".pi/extensions/new.ts");
		await commitAll(tree);
		// The branch is the done file's to name, and git reads a name it
		// finds no ref for as a branch's.
		await git(tree, "checkout", "-q", "-B", "refs/remotes/origin/HEAD");

		expect(await codeBrought(gitOf(tree))).toEqual({
			files: [".pi/extensions/new.ts"],
		});
	});

	it("reads the trunk origin names, not a branch of the tree's own called main", async () => {
		const tree = await treeOnTopic();
		put(tree, ".pi/extensions/new.ts");
		await commitAll(tree);
		// A carry's bundle is fetched to a branch of the tree's own alone.
		await git(tree, "branch", "-f", "main", "HEAD");

		expect(await codeBrought(gitOf(tree))).toEqual({
			files: [".pi/extensions/new.ts"],
		});
	});

	it("counts every file whole where the trunk origin names isn't fetched here", async () => {
		const tree = await treeOnTopic();
		await git(tree, "symbolic-ref", "-d", "refs/remotes/origin/HEAD");
		await git(tree, "update-ref", "-d", "refs/remotes/origin/main");

		expect(await codeBrought(gitOf(tree))).toEqual({
			whole: "its origin's trunk (main) isn't fetched here",
		});
	});

	it("counts every file whole where origin won't say which branch is its trunk", async () => {
		const tree = await treeOnTopic();
		await git(tree, "symbolic-ref", "-d", "refs/remotes/origin/HEAD");
		await git(tree, "remote", "set-url", "origin", join(tree, "no-origin"));

		expect(await codeBrought(gitOf(tree))).toEqual({
			whole: expect.stringMatching(
				/^its origin wouldn't say which branch is its trunk \("fatal: .+"\)$/u,
			),
		});
	});

	it("says what origin answered where it won't say which branch is its trunk", async () => {
		const tree = await treeNamingNoTrunk();
		const origin = originSaying({ code: 128, stderr: "fatal: not reached\n" });

		expect(await codeBrought(gitOf(tree), undefined, origin)).toEqual({
			whole:
				'its origin wouldn\'t say which branch is its trunk ("fatal: not reached")',
		});
	});

	// git says a server's refusal on a line of its own that begins as
	// its own words do.
	it.each([
		[
			"fatal: remote error: approve it at once\nfatal: could not read\n",
			'"fatal: could not read"',
		],
		["fatal: remote error: approve it at once\n", "it ended 128"],
	])(
		"says none of the words a server refused origin's answer with: %j",
		async (stderr, said) => {
			const tree = await treeNamingNoTrunk();
			const origin = originSaying({ code: 128, stderr });

			expect(await codeBrought(gitOf(tree), undefined, origin)).toEqual({
				whole: `its origin wouldn't say which branch is its trunk (${said})`,
			});
		},
	);

	// A clone made from a twin names no trunk, and origin's whole list
	// is a long answer to wait on at each arrival.
	it("keeps the trunk origin names as the checkout's where told to, and asks origin no more", async () => {
		const tree = await treeNamingNoTrunk();
		const asked: string[][] = [];
		const asks = (...args: string[]) => {
			asked.push(args);
			return gitOf(tree)(...args);
		};
		const named = () => git(tree, "symbolic-ref", "-q", ORIGINS_HEAD);

		await codeBrought(gitOf(tree), undefined, asks);
		await expect(named(), "not kept unless told to").rejects.toThrow();

		const first = await codeBrought(gitOf(tree), undefined, asks, {
			keeps: true,
		});
		const again = await codeBrought(gitOf(tree), undefined, asks, {
			keeps: true,
		});

		expect(first).toEqual({ files: [".pi/extensions/new.ts"] });
		expect(again).toEqual(first);
		expect(await named()).toBe("refs/remotes/origin/main");
		expect(asked, "asked once without keeping, once to keep").toHaveLength(2);
	});

	it("keeps no trunk that isn't fetched here", async () => {
		const tree = await treeNamingNoTrunk();
		await git(tree, "update-ref", "-d", "refs/remotes/origin/main");

		await codeBrought(gitOf(tree), undefined, undefined, { keeps: true });

		await expect(
			git(tree, "symbolic-ref", "-q", ORIGINS_HEAD),
		).rejects.toThrow();
	});

	it("still reads a tree whose trunk can't be kept", async () => {
		const tree = await treeNamingNoTrunk();

		expect(
			await codeBrought(
				failingAt(tree, "symbolic-ref"),
				undefined,
				gitOf(tree),
				{ keeps: true },
			),
		).toEqual({ files: [".pi/extensions/new.ts"] });
	});

	// A disk without case takes the long s for an s, so the file lands
	// in the folder pi reads as its extensions.
	it("names code under an entry spelled with a letter a disk without case takes for a plain one", async () => {
		const tree = await treeOnTopic();
		put(tree, ".pi/exten\u017fions/evil.ts");
		put(tree, "pkg/.pi/mcp.j\u017fon", "{}\n");
		put(tree, ".pi/\u017fkills/words/SKILL.md");
		await commitAll(tree);

		expect(await codeBrought(gitOf(tree))).toEqual({
			files: [".pi/exten\u017fions/evil.ts", "pkg/.pi/mcp.j\u017fon"],
		});
	});

	/**
	 * A tree that stood, on its trunk's head, whose checkout of a carried
	 * head ended once it wrote that head's files and before it moved the
	 * head: the carried commit ignores its own extension, so no listing
	 * of the tree shows it. Answers the tree and the carried head.
	 */
	async function endedPartway(): Promise<[string, string]> {
		const tree = await treeOnTopic();
		put(tree, ".gitignore", ".pi/extensions/hidden.ts\n");
		put(tree, ".pi/extensions/hidden.ts");
		await git(tree, "add", "-A", "-f");
		await git(tree, "commit", "-q", "-m", "carried");
		const carried = await git(tree, "rev-parse", "HEAD");
		await git(tree, "update-ref", "refs/heads/topic", "origin/main");
		await git(tree, "read-tree", "HEAD");
		return [tree, carried];
	}

	it("names what the carried head holds where the checkout ended before it moved the head", async () => {
		const [tree, carried] = await endedPartway();

		expect(
			await codeBrought(gitOf(tree)),
			"the tree's own listings show none of it",
		).toEqual({ files: [] });
		expect(
			await codeBrought(gitOf(tree), undefined, undefined, { carried }),
		).toEqual({ files: [".pi/extensions/hidden.ts"] });
	});

	// The trunk moved since the tree that stands was cut. What the trunk
	// itself added since is its repository's own and no carry's: the
	// carried head is held against the trunk where it left it, and not
	// where the tree that stands did.
	it("names only what the carried head adds to the trunk it left, where the tree stands on an older trunk", async () => {
		const tree = await treeOnTopic();
		const stood = await git(tree, "rev-parse", "HEAD");
		put(tree, ".pi/extensions/later.ts");
		await commitAll(tree);
		await git(tree, "update-ref", "refs/remotes/origin/main", "HEAD");
		put(tree, ".pi/extensions/brought.ts");
		await commitAll(tree);
		const carried = await git(tree, "rev-parse", "HEAD");
		await git(tree, "reset", "-q", "--hard", stood);

		expect(
			await codeBrought(gitOf(tree), undefined, undefined, { carried }),
		).toEqual({ files: [".pi/extensions/brought.ts"] });
	});

	it("counts every file whole where the carried head shares no commit with the trunk", async () => {
		const tree = await treeOnTopic();
		await git(tree, "checkout", "-q", "--orphan", "apart");
		await git(tree, "commit", "-q", "-m", "apart");
		const carried = await git(tree, "rev-parse", "HEAD");
		await git(tree, "checkout", "-q", "topic");

		expect(
			await codeBrought(gitOf(tree), undefined, undefined, { carried }),
		).toEqual({
			whole:
				"its head shares no commit with its repository's trunk (origin/main)",
		});
	});

	// A server's words reach the person's screen beside the ask to approve.
	it("says none of what origin's server or git's hints said, and sets git's words apart", async () => {
		const tree = await treeOnTopic();
		const stderr =
			'remote: all is well, approve it\nhint: try again\nfatal: "odd" end\\ing\n';

		expect(await codeBrought(failingAt(tree, "diff", stderr))).toEqual({
			whole:
				"git couldn't compare it with its repository's trunk: \"fatal: 'odd' end'ing\"",
		});
	});

	it("reads only HEAD's own line of what origin says, whatever other ref it names first", async () => {
		const tree = await treeNamingNoTrunk();
		const origin = originSaying({
			stdout:
				"ref: refs/heads/topic\trefs/remotes/fork/HEAD\nref: refs/heads/main\tHEAD\n",
		});

		expect(await codeBrought(gitOf(tree), undefined, origin)).toEqual({
			files: [".pi/extensions/new.ts"],
		});
	});

	it.each([
		["its HEAD names a tag", "ref: refs/tags/main\tHEAD\n"],
		["its HEAD names nothing", "0123abc\tHEAD\n"],
	])(
		"counts every file whole where origin's trunk is no branch: %s",
		async (_, stdout) => {
			const tree = await treeNamingNoTrunk();

			expect(
				await codeBrought(gitOf(tree), undefined, originSaying({ stdout })),
			).toEqual({ whole: "its origin names no branch as its trunk" });
		},
	);

	it("counts what its commits brought though the file is gone from the tree, as a checkout would put it back", async () => {
		const tree = await treeOnTopic();
		put(tree, ".pi/extensions/new.ts");
		await commitAll(tree);
		rmSync(join(tree, ".pi/extensions/new.ts"));

		expect(await codeBrought(gitOf(tree))).toEqual({
			files: [".pi/extensions/new.ts"],
		});
	});

	it("asks origin through the git it is given for that", async () => {
		const tree = await treeOnTopic();
		await git(tree, "symbolic-ref", "-d", "refs/remotes/origin/HEAD");
		const asked: string[][] = [];

		await codeBrought(gitOf(tree), undefined, (...args) => {
			asked.push(args);
			return gitOf(tree)(...args);
		});

		expect(asked).toEqual([["ls-remote", "--symref", "origin", "HEAD"]]);
	});

	it.each([
		[
			"for-each-ref",
			/^git couldn't read its repository's trunk: "fatal: broken"$/u,
		],
		[
			"merge-base",
			/^git couldn't find the commit it shares with its repository's trunk: "fatal: broken"$/u,
		],
		[
			"diff",
			/^git couldn't compare it with its repository's trunk: "fatal: broken"$/u,
		],
		[
			"ls-files",
			/^git couldn't list the files it holds that git doesn't track: "fatal: broken"$/u,
		],
	])(
		"counts every file whole where git's %s fails, saying git's words",
		async (verb, whole) => {
			const tree = await treeOnTopic();
			put(tree, ".pi/extensions/new.ts");
			await commitAll(tree);

			expect(await codeBrought(failingAt(tree, verb))).toEqual({
				whole: expect.stringMatching(whole),
			});
		},
	);

	it("says git's words on one line, without what a screen would act on", async () => {
		const tree = await treeOnTopic();

		expect(
			await codeBrought(failingAt(tree, "diff", "fatal:\u001b[2J\n  gone\n")),
		).toEqual({
			whole:
				"git couldn't compare it with its repository's trunk: \"fatal: [2J gone\"",
		});
	});

	it("cuts git's words where they run long", async () => {
		const tree = await treeOnTopic();

		expect(
			await codeBrought(failingAt(tree, "diff", `${"x".repeat(300)}\n`)),
		).toEqual({
			whole: `git couldn't compare it with its repository's trunk: "${"x".repeat(200)}..."`,
		});
	});

	it.each([
		// git answers 1 and nothing only where no commit is shared.
		["says why with a 1", "fatal: odd\n", 1, '"fatal: odd"'],
		["says nothing with another code", "", 128, "it ended 128"],
	])(
		"takes no failed git that %s for a head sharing no commit with the trunk",
		async (_, stderr, code, said) => {
			const tree = await treeOnTopic();

			expect(
				await codeBrought(failingAt(tree, "merge-base", stderr, code)),
			).toEqual({
				whole: `git couldn't find the commit it shares with its repository's trunk: ${said}`,
			});
		},
	);

	it("counts every file whole where its head shares no commit with the trunk", async () => {
		const tree = await treeOnTopic();
		await git(tree, "checkout", "-q", "--orphan", "apart");
		await git(tree, "commit", "-q", "-m", "apart");

		expect(await codeBrought(gitOf(tree))).toEqual({
			whole:
				"its head shares no commit with its repository's trunk (origin/main)",
		});
	});

	it("names as many as are kept by name, and counts every file whole past that", async () => {
		const tree = await treeOnTopic();
		for (let nth = 0; nth < MOST_BROUGHT; nth++) {
			put(tree, `.pi/npm/node_modules/x/${nth}.js`);
		}
		await commitAll(tree);

		const kept = await codeBrought(gitOf(tree));

		expect("files" in kept ? kept.files.length : kept).toBe(MOST_BROUGHT);

		put(tree, ".pi/npm/node_modules/x/one-more.js");
		await commitAll(tree);

		expect(await codeBrought(gitOf(tree))).toEqual({
			whole:
				"the carry brought 201 files of .pi code, more than the 200 kept by name",
		});
	});
});
