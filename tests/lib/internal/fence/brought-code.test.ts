/**
 * The .pi code a carry brought to a tree, told from its repository's
 * own through real git, and the mark an arrival leaves of it.
 *
 * A carry can bring a tree into a checkout pi already trusts, and code
 * in its .pi would then run outside the fence at the next plain pi
 * started there. Only code the carry brought counts: a .pi that is the
 * repository's trunk's is the person's own and loads as ever.
 */

import {
	existsSync,
	mkdirSync,
	readdirSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	broughtHeld,
	codeBrought,
	liftBrought,
	markArrived,
	markBrought,
	namedBrought,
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

/** git run in `tree`, as an arrival runs it. */
const gitOf =
	(tree: string) =>
	(...args: string[]) =>
		exec("git", ["-C", tree, ...args]);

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

	it("reads the trunk as origin's main where the clone names no trunk of origin's", async () => {
		const tree = await treeOnTopic();
		await git(tree, "symbolic-ref", "-d", "refs/remotes/origin/HEAD");
		put(tree, ".pi/extensions/new.ts");
		await commitAll(tree);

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

	it("counts every file whole where no trunk of origin's can be read", async () => {
		const tree = await treeOnTopic();
		await git(tree, "symbolic-ref", "-d", "refs/remotes/origin/HEAD");
		await git(tree, "update-ref", "-d", "refs/remotes/origin/main");

		expect(await codeBrought(gitOf(tree))).toEqual({
			whole:
				"its repository's trunk couldn't be read here (no origin/HEAD, origin/main or origin/master)",
		});
	});

	it("counts every file whole where its head shares no commit with the trunk", async () => {
		const tree = await treeOnTopic();
		await git(tree, "checkout", "-q", "--orphan", "apart");
		await git(tree, "commit", "-q", "-m", "apart");

		expect(await codeBrought(gitOf(tree))).toEqual({
			whole:
				"its head shares no commit with its repository's trunk (origin/main)",
		});
	});

	it("counts every file whole where it brought more than are kept by name", async () => {
		const tree = await treeOnTopic();
		for (let nth = 0; nth < 201; nth++) {
			put(tree, `.pi/npm/node_modules/x/${nth}.js`);
		}
		await commitAll(tree);

		expect(await codeBrought(gitOf(tree))).toEqual({
			whole:
				"the carry brought 201 files of .pi code, more than the 200 kept by name",
		});
	});
});

describe("the mark an arrival leaves of the .pi code a carry brought", () => {
	/** A tree holding .pi code at its root and below, and where marks go. */
	function marked() {
		const tree = join(folder(made, "home"), "src", "app");
		put(tree, ".pi/extensions/brought.ts");
		put(tree, ".pi/extensions/own.ts");
		put(tree, "pkg/.pi/mcp.json");
		put(tree, "pkg/src/work.ts");
		return { tree, marks: join(folder(made, "state"), "brought") };
	}

	it("answers the brought files of the folder's own .pi that are still there, in the tree and below", () => {
		const { tree, marks } = marked();
		markBrought(
			tree,
			{
				files: [
					".pi/extensions/brought.ts",
					".pi/extensions/gone.ts",
					"pkg/.pi/mcp.json",
				],
			},
			marks,
		);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual({
			files: [".pi/extensions/brought.ts"],
		});
		expect(broughtHeld(join(tree, "pkg"), [".pi/mcp.json"], marks)).toEqual({
			files: [".pi/mcp.json"],
		});
		expect(
			broughtHeld(join(tree, "pkg", "src"), [".pi/extensions"], marks),
			"a folder below whose own .pi the carry brought nothing to",
		).toBeUndefined();
	});

	it("answers nothing for a folder no marked tree holds", () => {
		const { tree, marks } = marked();
		markBrought(tree, { files: [".pi/extensions/brought.ts"] }, marks);

		expect(broughtHeld(dirname(tree), [".pi/extensions"], marks)).toBe(
			undefined,
		);
		expect(broughtHeld(`${tree}-other`, [".pi/extensions"], marks)).toBe(
			undefined,
		);
	});

	it("counts a brought file only where the folder's .pi holds its entry as code now", () => {
		const { tree, marks } = marked();
		put(tree, ".pi/settings.json", '{"theme":"dark"}\n');
		markBrought(tree, { files: [".pi/settings.json"] }, marks);

		expect(
			broughtHeld(tree, [".pi/extensions"], marks),
			"settings that name no code are not what holds code here",
		).toBeUndefined();
		expect(
			broughtHeld(
				tree,
				[".pi/extensions", ".pi/settings.json (shellPath)"],
				marks,
			),
		).toEqual({ files: [".pi/settings.json"] });
	});

	it("counts a brought .pi that is itself a link for every entry it holds", () => {
		const { tree, marks } = marked();
		markBrought(tree, { files: [".pi"] }, marks);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual({
			files: [".pi"],
		});
	});

	it("finds a file written in another case than the folder's .pi is asked in", () => {
		const { tree, marks } = marked();
		markBrought(tree, { files: [".PI/Extensions/brought.ts"] }, marks);

		// Whether the file is there is the disk's to say: one without case
		// finds it, and one with case holds no such file, so nothing loads.
		const there = existsSync(join(tree, ".PI/Extensions/brought.ts"));
		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual(
			there ? { files: [".PI/Extensions/brought.ts"] } : undefined,
		);
	});

	it("counts every entry the folder holds where the tree is marked whole, saying why", () => {
		const { tree, marks } = marked();
		markBrought(tree, { whole: "its trunk couldn't be read" }, marks);

		expect(broughtHeld(join(tree, "pkg"), [".pi/mcp.json"], marks)).toEqual({
			whole: "its trunk couldn't be read",
		});
	});

	it("is taken away by an arrival that finds nothing brought", () => {
		const { tree, marks } = marked();
		markBrought(tree, { files: [".pi/extensions/brought.ts"] }, marks);

		markBrought(tree, { files: [] }, marks);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toBeUndefined();
		expect(readdirSync(marks)).toEqual([]);
	});

	it("writes nothing where nothing was brought and no mark stood", () => {
		const { tree, marks } = marked();

		markBrought(tree, { files: [] }, marks);

		expect(existsSync(marks), "the marks' folder was made").toBe(false);
	});

	it("is lifted for the tree a folder lies in, once", () => {
		const { tree, marks } = marked();
		markBrought(tree, { files: [".pi/extensions/brought.ts"] }, marks);

		expect(liftBrought(join(tree, "pkg"), marks), "a mark was lifted").toBe(
			true,
		);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toBeUndefined();
		expect(liftBrought(tree, marks), "a mark was lifted again").toBe(false);
	});

	it("counts whole where it can't be read, since something was brought", () => {
		const { tree, marks } = marked();
		markBrought(tree, { files: [".pi/extensions/brought.ts"] }, marks);
		const [file] = readdirSync(marks);
		writeFileSync(join(marks, file ?? "none"), "{ not json");

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual({
			whole: "the mark its arrival left of what was brought can't be read",
		});
	});

	it("drops the marks of trees that have gone when another is marked", () => {
		const { tree, marks } = marked();
		const gone = `${tree}-gone`;
		put(gone, ".pi/extensions/brought.ts");
		markBrought(gone, { files: [".pi/extensions/brought.ts"] }, marks);
		rmSync(gone, { recursive: true });

		markBrought(tree, { files: [".pi/extensions/brought.ts"] }, marks);

		expect(readdirSync(marks)).toHaveLength(1);
		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual({
			files: [".pi/extensions/brought.ts"],
		});
	});
});

describe("an arrival marking the tree it brought", () => {
	/** A tree whose .pi holds an extension and words, and where marks go. */
	function arrived() {
		const tree = join(folder(made, "home"), "src", "app");
		put(tree, ".pi/extensions/brought.ts");
		put(tree, ".pi/skills/own/SKILL.md");
		put(tree, "pkg/.pi/mcp.json");
		return { tree, marks: join(folder(made, "state"), "brought") };
	}

	it("leaves the mark and answers what a plain pi at the tree's root would be told", () => {
		const { tree, marks } = arrived();

		const told = markArrived(
			tree,
			{ files: [".pi/extensions/brought.ts", "pkg/.pi/mcp.json"] },
			marks,
		);

		expect(told).toEqual({ files: [".pi/extensions/brought.ts"] });
		expect(broughtHeld(join(tree, "pkg"), [".pi/mcp.json"], marks)).toEqual({
			files: [".pi/mcp.json"],
		});
	});

	it("answers why for a tree marked whole whose .pi holds code", () => {
		const { tree, marks } = arrived();

		expect(markArrived(tree, { whole: "no trunk" }, marks)).toEqual({
			whole: "no trunk",
		});
	});

	it("answers nothing for a tree marked whole whose .pi holds no code, the mark kept for folders below", () => {
		const { tree, marks } = arrived();
		rmSync(join(tree, ".pi", "extensions"), { recursive: true });

		expect(markArrived(tree, { whole: "no trunk" }, marks)).toBeUndefined();
		expect(broughtHeld(join(tree, "pkg"), [".pi/mcp.json"], marks)).toEqual({
			whole: "no trunk",
		});
	});

	it("takes an earlier mark away and answers nothing where this carry brought none", () => {
		const { tree, marks } = arrived();
		markArrived(tree, { files: [".pi/extensions/brought.ts"] }, marks);

		expect(markArrived(tree, { files: [] }, marks)).toBeUndefined();
		expect(broughtHeld(tree, [".pi/extensions"], marks)).toBeUndefined();
	});
});

describe("the brought files as a line names them", () => {
	const files = (count: number) =>
		["a", "b", "c", "d", "e", "f", "g"].slice(0, count).map((n) => `${n}.ts`);

	it.each([
		[1, "a.ts"],
		[6, "a.ts, b.ts, c.ts, d.ts, e.ts, f.ts"],
		[7, "a.ts, b.ts, c.ts, d.ts, e.ts and 2 more"],
	])("names %i as they are, or five and a count", (count, named) => {
		expect(namedBrought(files(count))).toBe(named);
	});
});
