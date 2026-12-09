/**
 * Where a start made again begins a session a carry brought: the
 * folder its record names, only where a start begun there reads it.
 */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { beginsOf } from "../../../../lib/internal/carry/begins.ts";
import { sessionFolderOf } from "../../../../lib/internal/quest/reopening/carried.ts";

const SESSION = "01a1af3c-26bc-7b80-990f-37848859ff67";
const OTHER = "01a1af3c-26bc-7b80-990f-000000000000";

let root: string;
/** pi's sessions folder, as a room's launcher names it. */
let sessions: string;
/** The folder the session arrived in. */
let tree: string;

beforeEach(() => {
	root = realpathSync(mkdtempSync(join(tmpdir(), "begins-")));
	sessions = join(root, "sessions");
	tree = join(root, "trees", "a-tree");
	mkdirSync(sessions);
	mkdirSync(tree, { recursive: true });
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

/** The folder a start made again begins `session` in, where one is told. */
function beginsIn(store: string, session: string): string | undefined {
	const begins = beginsOf(store, session);
	return begins !== undefined && "folder" in begins ? begins.folder : undefined;
}

/** Why no folder is told for `session`, where a carried record of it lies. */
function whyNone(store: string, session: string): string | undefined {
	const begins = beginsOf(store, session);
	return begins !== undefined && "why" in begins ? begins.why : undefined;
}

/** A record of `id` that says it runs in `cwd`, laid in `folder`. */
function lay(folder: string, id: string, cwd: unknown, name = `${id}.jsonl`) {
	mkdirSync(folder, { recursive: true });
	writeFileSync(
		join(folder, name),
		`${JSON.stringify({ type: "session", version: 3, id, cwd })}\n${JSON.stringify({ type: "message" })}\n`,
	);
}

describe("the folder a start made again begins a carried session in", () => {
	it("is the one its record names, lying alone in the folder pi keeps for it", () => {
		lay(sessionFolderOf(sessions, tree), SESSION, tree);
		lay(sessionFolderOf(sessions, tree), OTHER, tree);

		expect(beginsIn(sessions, SESSION)).toBe(tree);
	});

	it("is none where a record of it lies directly in the sessions folder, which a start reads as it is", () => {
		lay(sessionFolderOf(sessions, tree), SESSION, tree);
		lay(sessions, SESSION, tree);

		expect(beginsIn(sessions, SESSION)).toBeUndefined();
	});

	it("is none where two folders each hold a record of it", () => {
		const second = join(root, "trees", "b-tree");
		mkdirSync(second);
		lay(sessionFolderOf(sessions, tree), SESSION, tree);
		lay(sessionFolderOf(sessions, second), SESSION, second);

		expect(beginsIn(sessions, SESSION)).toBeUndefined();
	});

	it("is none where one folder holds two records of it", () => {
		lay(sessionFolderOf(sessions, tree), SESSION, tree);
		lay(sessionFolderOf(sessions, tree), SESSION, tree, "again.jsonl");

		expect(beginsIn(sessions, SESSION)).toBeUndefined();
	});

	it("is none where its record lies in another folder than pi keeps for the one it names", () => {
		lay(join(sessions, "--somewhere-else--"), SESSION, tree);

		expect(beginsIn(sessions, SESSION)).toBeUndefined();
	});

	it("is none where the folder it names isn't there", () => {
		const gone = join(root, "trees", "gone");
		lay(sessionFolderOf(sessions, gone), SESSION, gone);

		expect(beginsIn(sessions, SESSION)).toBeUndefined();
	});

	it("is none where the folder it names is a file", () => {
		const file = join(root, "trees", "a-file");
		writeFileSync(file, "");
		lay(sessionFolderOf(sessions, file), SESSION, file);

		expect(beginsIn(sessions, SESSION)).toBeUndefined();
	});

	it("is none where it names its folder through a link, which pi would keep another folder for", () => {
		const linked = join(root, "linked");
		symlinkSync(tree, linked);
		lay(sessionFolderOf(sessions, linked), SESSION, linked);

		expect(beginsIn(sessions, SESSION)).toBeUndefined();
	});

	it.each([
		["no folder", undefined],
		["a folder by no whole path", "trees/a-tree"],
		["something other than words", 7],
	])("is none where its record names %s", (_what, cwd) => {
		lay(join(sessions, "--trees-a-tree--"), SESSION, cwd);

		expect(beginsIn(sessions, SESSION)).toBeUndefined();
	});

	it("is none where the folder it names holds a line break, which no launcher reads whole", () => {
		const broken = join(root, "trees", "a\ntree");
		mkdirSync(broken);
		lay(sessionFolderOf(sessions, broken), SESSION, broken);

		expect(beginsIn(sessions, SESSION)).toBeUndefined();
	});

	it.each([
		["a carriage return", "a\rtree"],
		["a line separator", "a\u2028tree"],
		["a paragraph separator", "a\u2029tree"],
		["a tab", "a\ttree"],
		["an escape", "a\u001btree"],
	])("is none where the folder it names holds %s", (_what, name) => {
		const broken = join(root, "trees", name);
		mkdirSync(broken);
		lay(sessionFolderOf(sessions, broken), SESSION, broken);

		expect(beginsIn(sessions, SESSION)).toBeUndefined();
	});

	it("is none where its record names a folder by a path longer than any that is there", () => {
		const long = join(root, "d".repeat(5_000));
		lay(join(sessions, "--a-long-one--"), SESSION, long);

		expect(whyNone(sessions, SESSION)).toBe(
			"its record names no folder that is there, by its own whole path on one line",
		);
	});

	it("is none where its record names a file, not a folder", () => {
		const file = join(root, "trees", "a-file");
		writeFileSync(file, "");
		lay(sessionFolderOf(sessions, file), SESSION, file);

		expect(beginsIn(sessions, SESSION)).toBeUndefined();
	});

	it("is none where its record lies in a folder kept for another than it names", () => {
		lay(join(sessions, "--somewhere-else--"), SESSION, tree);

		expect(beginsIn(sessions, SESSION)).toBeUndefined();
	});

	it("passes over what bears a record's name and is no file to read, a folder among them", () => {
		lay(sessionFolderOf(sessions, tree), SESSION, tree);
		mkdirSync(join(sessionFolderOf(sessions, tree), "a-folder.jsonl"));
		symlinkSync(
			join(root, "nowhere"),
			join(sessionFolderOf(sessions, tree), "a-link.jsonl"),
		);

		expect(beginsIn(sessions, SESSION)).toBe(tree);
	});

	it("reads a record laid as a link to a file, as pi does", () => {
		lay(join(root, "kept"), SESSION, tree);
		mkdirSync(sessionFolderOf(sessions, tree));
		symlinkSync(
			join(root, "kept", `${SESSION}.jsonl`),
			join(sessionFolderOf(sessions, tree), "linked.jsonl"),
		);

		expect(beginsIn(sessions, SESSION)).toBe(tree);
	});

	it("is none for a session no record names", () => {
		lay(sessionFolderOf(sessions, tree), OTHER, tree);

		expect(beginsIn(sessions, SESSION)).toBeUndefined();
	});

	it("is none where there is no sessions folder", () => {
		expect(beginsIn(join(root, "none"), SESSION)).toBeUndefined();
	});

	it("reads a record by what its first line says, whatever its file is called", () => {
		lay(sessionFolderOf(sessions, tree), SESSION, tree, "a-name.jsonl");
		writeFileSync(
			join(sessionFolderOf(sessions, tree), "torn.jsonl"),
			'{"type":"session","id":',
		);
		writeFileSync(join(sessionFolderOf(sessions, tree), "notes.txt"), "");

		expect(beginsIn(sessions, SESSION)).toBe(tree);
	});

	it("passes over a line that isn't a session's first, though it names the id", () => {
		mkdirSync(sessionFolderOf(sessions, tree), { recursive: true });
		writeFileSync(
			join(sessionFolderOf(sessions, tree), "one.jsonl"),
			`${JSON.stringify({ type: "message", id: SESSION, cwd: tree })}\n`,
		);

		expect(beginsIn(sessions, SESSION)).toBeUndefined();
	});
});

describe("why no folder is told for a session a carry brought", () => {
	it("is that more than one record of it lies beneath, a start being led to one alone", () => {
		lay(sessionFolderOf(sessions, tree), SESSION, tree);
		lay(join(sessions, "--another--"), SESSION, tree);

		expect(whyNone(sessions, SESSION)).toBe(
			"2 records of it lie beneath pi's sessions folder, and a start is led to one alone",
		);
	});

	it("is that its record names no folder that is there", () => {
		lay(sessionFolderOf(sessions, tree), SESSION, join(root, "gone"));

		expect(whyNone(sessions, SESSION)).toBe(
			"its record names no folder that is there, by its own whole path on one line",
		);
	});

	it("is that its record lies in another folder than pi keeps for the one it names", () => {
		lay(join(sessions, "--somewhere-else--"), SESSION, tree);

		expect(whyNone(sessions, SESSION)).toBe(
			"its record lies in another folder than the one pi keeps for the folder it names",
		);
	});

	it("is never said where a plain start reads what there is: a record directly in the sessions folder, or none of it at all", () => {
		lay(sessionFolderOf(sessions, tree), SESSION, join(root, "gone"));
		lay(sessions, SESSION, tree);

		expect(beginsOf(sessions, SESSION)).toBeUndefined();
		expect(beginsOf(sessions, OTHER)).toBeUndefined();
	});

	it("is never said where a folder is told", () => {
		lay(sessionFolderOf(sessions, tree), SESSION, tree);

		expect(beginsOf(sessions, SESSION)).toEqual({ folder: tree });
	});
});
