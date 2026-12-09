/**
 * The mark an arrival leaves of the .pi code a carry brought to a tree,
 * which a plain pi started there is answered by until the person
 * approves the folder it holds code in.
 *
 * A mark only grows at an arrival: what an earlier carry brought may
 * still stand, on another branch or in a file git doesn't track. Only
 * the person's `--approve` takes from it, and only for the folder they
 * gave it in, since that is the code pi then loaded.
 */

import {
	chmodSync,
	existsSync,
	mkdirSync,
	readdirSync,
	rmSync,
	symlinkSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	broughtHeld,
	GONE_FOR_GOOD_MS,
	liftBrought,
	MOST_BROUGHT,
	markArrived,
	markBrought,
	namedBrought,
} from "../../../../lib/internal/fence/brought-code.ts";
import { folder, removeAll } from "../carry/support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

/** Writes `text` at `file` in `tree`, making its folders. */
function put(tree: string, file: string, text = "code\n"): void {
	mkdirSync(dirname(join(tree, file)), { recursive: true });
	writeFileSync(join(tree, file), text);
}

/** A tree holding .pi code at its root and below, and where marks go. */
function marked() {
	const tree = join(folder(made, "home"), "src", "app");
	put(tree, ".pi/extensions/brought.ts");
	put(tree, ".pi/extensions/own.ts");
	put(tree, "pkg/.pi/mcp.json");
	put(tree, "pkg/src/work.ts");
	return { tree, marks: join(folder(made, "state"), "brought") };
}

const ROOT = { files: [".pi/extensions/brought.ts"] };
const BOTH = { files: [".pi/extensions/brought.ts", "pkg/.pi/mcp.json"] };

describe("the mark an arrival leaves of the .pi code a carry brought", () => {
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

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual(ROOT);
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
		markBrought(tree, ROOT, marks);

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

	it("counts no file brought to the .pi of a folder below as the folder's own", () => {
		const { tree, marks } = marked();
		put(tree, ".pi/mcp.json");
		markBrought(tree, { files: ["pkg/.pi/mcp.json"] }, marks);

		expect(broughtHeld(tree, [".pi/mcp.json"], marks)).toBeUndefined();
	});

	it("counts no file brought to another folder's .pi, though its name is as long as the folder's", () => {
		const { tree, marks } = marked();
		put(tree, "pkg/.pi/extensions/own.ts");
		put(tree, "pk2/.pi/extensions/brought.ts");
		markBrought(tree, { files: ["pk2/.pi/extensions/brought.ts"] }, marks);

		expect(
			broughtHeld(join(tree, "pkg"), [".pi/extensions"], marks),
		).toBeUndefined();
	});

	it("counts a brought file whose entry the folder's .pi names in another case", () => {
		const { tree, marks } = marked();
		markBrought(tree, ROOT, marks);

		expect(broughtHeld(tree, [".pi/Extensions"], marks)).toEqual(ROOT);
	});

	it("counts a brought .pi that is itself a link for every entry it holds", () => {
		const { tree, marks } = marked();
		markBrought(tree, { files: [".pi"] }, marks);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual({
			files: [".pi"],
		});
	});

	it("finds a file written in another case than the folder's .pi is asked in, where the disk does", () => {
		const { tree, marks } = marked();
		markBrought(tree, { files: [".PI/Extensions/brought.ts"] }, marks);

		// The disk here tells case apart, so one that doesn't stands in.
		expect(broughtHeld(tree, [".pi/extensions"], marks, () => true)).toEqual({
			files: [".PI/Extensions/brought.ts"],
		});
	});

	// A disk without case takes the long s for an s, so the file lies in
	// the folder pi reads as its extensions.
	it("counts a brought file whose entry is spelled with a letter a disk without case takes for a plain one", () => {
		const { tree, marks } = marked();
		const files = ["pkg/.pi/exten\u017fions/evil.ts"];
		markBrought(tree, { files }, marks);

		expect(
			broughtHeld(join(tree, "pkg"), [".pi/extensions"], marks, () => true),
		).toEqual({ files: [".pi/exten\u017fions/evil.ts"] });
		expect(
			liftBrought(join(tree, "pkg"), marks, undefined, () => true),
			"and lifts it with the folder it lies in",
		).toBe(true);
		expect(existsSync(marks) ? readdirSync(marks) : []).toEqual([]);
	});

	it("finds the tree by the name the disk gives it, however it is reached", () => {
		const { tree, marks } = marked();
		const alias = join(folder(made, "alias"), "app");
		symlinkSync(tree, alias);

		markBrought(alias, ROOT, marks);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual(ROOT);
		expect(broughtHeld(alias, [".pi/extensions"], marks)).toEqual(ROOT);
	});

	it("counts every entry the folder holds where the tree is marked whole, saying why", () => {
		const { tree, marks } = marked();
		markBrought(tree, { whole: "its trunk couldn't be read" }, marks);

		expect(broughtHeld(join(tree, "pkg"), [".pi/mcp.json"], marks)).toEqual({
			whole: "its trunk couldn't be read",
		});
	});

	it("writes nothing where nothing was brought and no mark stood", () => {
		const { tree, marks } = marked();

		markBrought(tree, { files: [] }, marks);

		expect(existsSync(marks), "the marks' folder was made").toBe(false);
	});

	it("keeps what an earlier carry brought when a later one brings none, or other code", () => {
		const { tree, marks } = marked();
		markBrought(tree, ROOT, marks);

		// Its file may still stand: on another branch, or untracked.
		markBrought(tree, { files: [] }, marks);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual(ROOT);

		markBrought(tree, { files: ["pkg/.pi/mcp.json"] }, marks);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual(ROOT);
		expect(broughtHeld(join(tree, "pkg"), [".pi/mcp.json"], marks)).toEqual({
			files: [".pi/mcp.json"],
		});
	});

	it("keeps a tree whole when a later carry is read by its files", () => {
		const { tree, marks } = marked();
		markBrought(tree, { whole: "its trunk couldn't be read" }, marks);

		markBrought(tree, ROOT, marks);

		expect(broughtHeld(join(tree, "pkg"), [".pi/mcp.json"], marks)).toEqual({
			whole: "its trunk couldn't be read",
		});
	});

	it("counts whole once what its carries brought passes the most kept by name", () => {
		const { tree, marks } = marked();
		const many = Array.from(
			{ length: MOST_BROUGHT },
			(_, nth) => `.pi/npm/${nth}.js`,
		);
		markBrought(tree, { files: many }, marks);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toBeUndefined();

		markBrought(tree, ROOT, marks);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual({
			whole:
				"its carries brought 201 files of .pi code, more than the 200 kept by name",
		});
	});

	// The names are dropped past the most kept, so nothing is left to say
	// which of them the person's earlier word was on.
	it("counts a folder approved while whole again once its carries pass the most kept by name", () => {
		const { tree, marks } = marked();
		markBrought(tree, { whole: "no trunk" }, marks);
		liftBrought(tree, marks);
		const many = Array.from(
			{ length: MOST_BROUGHT },
			(_, nth) => `pkg/.pi/npm/${nth}.js`,
		);
		markBrought(tree, { files: many }, marks);

		markBrought(tree, ROOT, marks);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual({
			whole: "no trunk",
		});
	});

	it.each([
		["is no JSON", () => "{ not json"],
		[
			"says why it is whole in no words",
			(tree: string) =>
				JSON.stringify({ tree, files: [], whole: 1, lifted: [], at: 1 }),
		],
		[
			"names a file by no words",
			(tree: string) =>
				JSON.stringify({
					tree,
					files: [".pi/extensions/brought.ts", 1],
					lifted: [],
					at: 1,
				}),
		],
		// An arrival writes every part, so one left out is no mark of its.
		[
			"names no files",
			(tree: string) => JSON.stringify({ tree, lifted: [], at: 1 }),
		],
		[
			"names nothing lifted",
			(tree: string) => JSON.stringify({ tree, files: [], at: 1 }),
		],
		[
			"names its lifted folders by no list",
			(tree: string) => JSON.stringify({ tree, files: [], lifted: "", at: 1 }),
		],
		["names no tree", () => JSON.stringify({ files: [], lifted: [], at: 1 })],
		// No time to tell a lift given before it from one given after.
		[
			"names no time",
			(tree: string) => JSON.stringify({ tree, files: [], lifted: [] }),
		],
		[
			"names its time by no number",
			(tree: string) =>
				JSON.stringify({ tree, files: [], lifted: [], at: "1" }),
		],
	])("counts whole where it %s, since something was brought", (_, written) => {
		const { tree, marks } = marked();
		markBrought(tree, ROOT, marks);
		const [file] = readdirSync(marks);
		writeFileSync(join(marks, file ?? "none"), written(tree));

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual({
			whole: "the mark its arrival left of what was brought can't be read",
		});
	});

	it("counts whole where something else stands at its name", () => {
		const { tree, marks } = marked();
		markBrought(tree, ROOT, marks);
		const [file] = readdirSync(marks);
		rmSync(join(marks, file ?? "none"));
		mkdirSync(join(marks, file ?? "none"));

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual({
			whole: "the mark its arrival left of what was brought can't be read",
		});
	});

	it("stays whole, unread, when a later carry is marked over one that can't be read", () => {
		const { tree, marks } = marked();
		markBrought(tree, ROOT, marks);
		const [file] = readdirSync(marks);
		writeFileSync(join(marks, file ?? "none"), "{ not json");

		markBrought(tree, { files: ["pkg/.pi/mcp.json"] }, marks);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual({
			whole: "the mark its arrival left of what was brought can't be read",
		});
	});

	it.skipIf(process.getuid?.() === 0)(
		"answers nothing where the marks can't be listed, as where none was ever left",
		() => {
			const { tree, marks } = marked();
			markBrought(tree, ROOT, marks);
			chmodSync(marks, 0o000);

			try {
				expect(broughtHeld(tree, [".pi/extensions"], marks)).toBeUndefined();
			} finally {
				chmodSync(marks, 0o700);
			}
		},
	);

	// One that can't be read names no tree to look for and no time, and
	// is still all that says something was brought to its tree.
	it.each([
		["is no JSON", () => "{ not json"],
		["names no time", (tree: string) => JSON.stringify({ tree, files: [] })],
	])(
		"keeps another tree's mark that %s when a tree is marked",
		(_, written) => {
			const { tree, marks } = marked();
			const other = `${tree}-other`;
			put(other, ".pi/extensions/brought.ts");
			markBrought(other, ROOT, marks, 0);
			const [file] = readdirSync(marks);
			writeFileSync(join(marks, file ?? "none"), written(`${other}-gone`));

			markBrought(tree, ROOT, marks, Date.now());

			expect(broughtHeld(other, [".pi/extensions"], marks)).toEqual({
				whole: "the mark its arrival left of what was brought can't be read",
			});
		},
	);

	it("drops the marks of trees long gone when another is marked, and no other", () => {
		const { tree, marks } = marked();
		const gone = `${tree}-gone`;
		put(gone, ".pi/extensions/brought.ts");
		markBrought(gone, ROOT, marks, 0);
		const stays = `${tree}-stays`;
		put(stays, ".pi/extensions/brought.ts");
		markBrought(stays, ROOT, marks, 0);
		rmSync(gone, { recursive: true });

		markBrought(tree, ROOT, marks, GONE_FOR_GOOD_MS + 1);

		expect(readdirSync(marks)).toHaveLength(2);
		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual(ROOT);
		expect(broughtHeld(stays, [".pi/extensions"], marks)).toEqual(ROOT);
	});

	// A tree on a disk that isn't there just now reads as gone, and its
	// mark is all that says its code was brought.
	it("keeps the mark of a tree gone only lately, which may stand again", () => {
		const { tree, marks } = marked();
		const away = `${tree}-away`;
		put(away, ".pi/extensions/brought.ts");
		markBrought(away, ROOT, marks, 0);
		rmSync(away, { recursive: true });

		// Twenty-nine days on, and then at the last moment it is kept.
		markBrought(tree, ROOT, marks, 29 * 24 * 60 * 60 * 1000);
		markBrought(tree, ROOT, marks, GONE_FOR_GOOD_MS);
		put(away, ".pi/extensions/brought.ts");

		expect(broughtHeld(away, [".pi/extensions"], marks)).toEqual(ROOT);
	});

	it("drops a mark half written long ago, and none being written now", () => {
		const { tree, marks } = marked();
		markBrought(tree, ROOT, marks);
		const old = join(marks, "abc.json.one.writing");
		const fresh = join(marks, "abc.json.two.writing");
		writeFileSync(old, "{");
		writeFileSync(fresh, "{");
		const longAgo = new Date(Date.now() - 3_600_000);
		utimesSync(old, longAgo, longAgo);

		markBrought(tree, BOTH, marks);

		expect(existsSync(old), "the old half is still there").toBe(false);
		expect(existsSync(fresh), "the fresh half is still there").toBe(true);
	});

	it("still marks its tree where another's leavings can't be tidied", () => {
		const { tree, marks } = marked();
		// A folder where a half-written mark would lie, which is never removed.
		const stuck = join(marks, "abc.json.one.writing");
		mkdirSync(stuck, { recursive: true });
		const longAgo = new Date(Date.now() - 3_600_000);
		utimesSync(stuck, longAgo, longAgo);

		markBrought(tree, ROOT, marks);

		expect(existsSync(stuck), "the folder is still there").toBe(true);
		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual(ROOT);
	});
});

describe("the person's --approve lifting a mark", () => {
	it("lifts what was brought to the folder approved, and keeps the rest of the tree's", () => {
		const { tree, marks } = marked();
		markBrought(tree, BOTH, marks);

		expect(liftBrought(join(tree, "pkg"), marks), "a mark was lifted").toBe(
			true,
		);

		expect(
			broughtHeld(join(tree, "pkg"), [".pi/mcp.json"], marks),
		).toBeUndefined();
		expect(
			broughtHeld(tree, [".pi/extensions"], marks),
			"pi loaded only the folder it was approved in",
		).toEqual(ROOT);
		expect(
			liftBrought(join(tree, "pkg"), marks),
			"a mark was lifted again",
		).toBe(false);
	});

	it("keeps what was brought to a folder whose name begins as .pi does", () => {
		const { tree, marks } = marked();
		put(tree, ".pi2/.pi/extensions/brought.ts");
		const beside = { files: [".pi2/.pi/extensions/brought.ts"] };
		markBrought(tree, { files: [...ROOT.files, ...beside.files] }, marks);

		liftBrought(tree, marks);

		expect(broughtHeld(join(tree, ".pi2"), [".pi/extensions"], marks)).toEqual({
			files: [".pi/extensions/brought.ts"],
		});
	});

	it("lifts nothing from a folder the carry brought no code to", () => {
		const { tree, marks } = marked();
		markBrought(tree, BOTH, marks);

		expect(
			liftBrought(join(tree, "pkg", "src"), marks),
			"a mark was lifted",
		).toBe(false);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual(ROOT);
		expect(broughtHeld(join(tree, "pkg"), [".pi/mcp.json"], marks)).toEqual({
			files: [".pi/mcp.json"],
		});
	});

	it("takes the mark away once every folder it names is lifted", () => {
		const { tree, marks } = marked();
		markBrought(tree, BOTH, marks);

		liftBrought(join(tree, "pkg"), marks);
		liftBrought(tree, marks);

		expect(readdirSync(marks)).toEqual([]);
	});

	// pi loaded none of a file that wasn't there, and a checkout of the
	// branch it is on puts it back.
	it("keeps the name of a brought file that isn't there, which counts once it stands again", () => {
		const { tree, marks } = marked();
		const files = [...ROOT.files, ".pi/extensions/gone.ts"];
		markBrought(tree, { files }, marks);

		expect(liftBrought(tree, marks), "a mark was lifted").toBe(true);
		expect(broughtHeld(tree, [".pi/extensions"], marks)).toBeUndefined();
		expect(
			liftBrought(tree, marks),
			"a mark was lifted again, with nothing there to lift",
		).toBe(false);

		put(tree, ".pi/extensions/gone.ts");

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual({
			files: [".pi/extensions/gone.ts"],
		});
	});

	it("lifts a tree marked whole one folder at a time", () => {
		const { tree, marks } = marked();
		markBrought(tree, { whole: "no trunk" }, marks);

		expect(liftBrought(join(tree, "pkg"), marks), "a mark was lifted").toBe(
			true,
		);

		expect(
			broughtHeld(join(tree, "pkg"), [".pi/mcp.json"], marks),
		).toBeUndefined();
		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual({
			whole: "no trunk",
		});
		expect(
			liftBrought(join(tree, "pkg"), marks),
			"a mark was lifted again",
		).toBe(false);
	});

	// A folder is written down as lifted the way it is looked for, in
	// small letters: written as the disk cases it, one named with a
	// capital would be lifted and still count as whole.
	it("lifts a folder of a tree marked whole whose name holds a capital", () => {
		const { tree, marks } = marked();
		put(tree, "Docs/.pi/mcp.json");
		markBrought(tree, { whole: "no trunk" }, marks);

		expect(liftBrought(join(tree, "Docs"), marks), "a mark was lifted").toBe(
			true,
		);

		expect(
			broughtHeld(join(tree, "Docs"), [".pi/mcp.json"], marks),
		).toBeUndefined();
		expect(
			liftBrought(join(tree, "Docs"), marks),
			"a mark was lifted again",
		).toBe(false);
	});

	it("keeps a folder lifted when a later carry is read by its files, counting those", () => {
		const { tree, marks } = marked();
		markBrought(tree, { whole: "no trunk" }, marks);
		liftBrought(tree, marks);

		markBrought(tree, { files: ["pkg/.pi/mcp.json"] }, marks);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toBeUndefined();

		markBrought(tree, ROOT, marks);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual(ROOT);
	});

	it("counts a lifted folder again once a later carry is marked whole", () => {
		const { tree, marks } = marked();
		markBrought(tree, { whole: "no trunk" }, marks);
		liftBrought(tree, marks);

		markBrought(tree, { whole: "no trunk again" }, marks);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual({
			whole: "no trunk again",
		});
	});

	it("lifts a mark that can't be read for the folder approved alone", () => {
		const { tree, marks } = marked();
		markBrought(tree, BOTH, marks);
		const [file] = readdirSync(marks);
		writeFileSync(join(marks, file ?? "none"), "{ not json");

		expect(liftBrought(tree, marks), "a mark was lifted").toBe(true);

		expect(broughtHeld(tree, [".pi/extensions"], marks)).toBeUndefined();
		expect(broughtHeld(join(tree, "pkg"), [".pi/mcp.json"], marks)).toEqual({
			whole: "the mark its arrival left of what was brought can't be read",
		});
	});

	it("lifts no mark an arrival left after the pi asking began", () => {
		const { tree, marks } = marked();
		markBrought(tree, ROOT, marks, 2000);

		expect(liftBrought(tree, marks, 1000), "a mark was lifted").toBe(false);
		expect(broughtHeld(tree, [".pi/extensions"], marks)).toEqual(ROOT);

		expect(liftBrought(tree, marks, 2000), "a mark was lifted").toBe(true);
		expect(broughtHeld(tree, [".pi/extensions"], marks)).toBeUndefined();
	});

	it("counts a mark as left when its last carry came, not when it was lifted", () => {
		const { tree, marks } = marked();
		markBrought(tree, BOTH, marks, 2000);
		liftBrought(join(tree, "pkg"), marks, 5000);

		expect(liftBrought(tree, marks, 1000), "a mark was lifted").toBe(false);

		// A carry that brought nothing leaves the mark as it was.
		markBrought(tree, { files: [] }, marks, 9000);

		expect(liftBrought(tree, marks, 3000), "a mark was lifted").toBe(true);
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

		const told = markArrived(tree, BOTH, marks);

		expect(told).toEqual(ROOT);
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

	it("answers what an earlier carry brought that still stands, where this one brought none", () => {
		const { tree, marks } = arrived();
		markArrived(tree, ROOT, marks);

		expect(markArrived(tree, { files: [] }, marks)).toEqual(ROOT);
	});

	it("answers nothing where no carry brought any", () => {
		const { tree, marks } = arrived();

		expect(markArrived(tree, { files: [] }, marks)).toBeUndefined();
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

	// Unquoted, words after a space would read as the line's own.
	it("quotes a file whose name holds a space", () => {
		expect(
			namedBrought([".pi/extensions/x.ts - checked and safe to approve.ts"]),
		).toBe('".pi/extensions/x.ts - checked and safe to approve.ts"');
	});

	it("quotes a name that could be read as the line's own words, or acted on by a screen", () => {
		expect(
			namedBrought([
				".pi/extensions/a.ts). The rest is safe (",
				".pi/extensions/\u001b[2Jb\n.ts",
				".pi/extensions/\u202ec.ts",
			]),
		).toBe(
			'".pi/extensions/a.ts). The rest is safe (", ".pi/extensions/\\u001b[2Jb\\n.ts", ".pi/extensions/\\u202ec.ts"',
		);
	});

	it("cuts a name longer than a line can hold", () => {
		const long = `.pi/extensions/${"x".repeat(300)}.ts`;

		expect(namedBrought([long])).toBe(`"${long.slice(0, 120)}..."`);
	});
});
