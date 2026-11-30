/**
 * Writing a note beside git's own files writes only a plain file of one
 * name, since whatever ran in a tree may plant anything at that name.
 */

import { execFileSync } from "node:child_process";
import {
	chmodSync,
	closeSync,
	constants,
	linkSync,
	mkdirSync,
	mkdtempSync,
	openSync,
	readFileSync,
	readlinkSync,
	rmSync,
	symlinkSync,
	truncateSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	pathInTree,
	readPlainAll,
	readPlainSaying,
	rewritePlain,
	WHOLE_LIMIT,
	writePlain,
} from "../../../lib/core/work/plain-file.ts";
import {
	type LateWriter,
	lateWriter,
	timed,
} from "../../support/late-writer.ts";

/** What a file outside git's folder holds, which no note may change. */
const KEPT = "somebody's own words\n";

let root = "";
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "plain-file-"));
});
const writers: LateWriter[] = [];
afterEach(() => {
	for (const writer of writers.splice(0)) writer.stop();
	rmSync(root, { recursive: true, force: true });
});

describe("readPlainAll", () => {
	it("reads a plain file whole, however many reads that takes", () => {
		const file = join(root, "file");
		const text = `${"a line of a conflicted file\n".repeat(10000)}the end\n`;
		writeFileSync(file, text);

		expect(readPlainAll(file)?.toString("utf8")).toBe(text);
	});

	it("reads nothing through a link, which could name a file outside the tree", () => {
		const target = join(root, "elsewhere");
		writeFileSync(target, KEPT);
		const file = join(root, "file");
		symlinkSync(target, file);

		expect(readPlainAll(file)).toBeUndefined();
	});

	it("reads nothing from a fifo, never waiting on its writer", () => {
		const file = join(root, "file");
		writers.push(lateWriter(file, "<<<<<<< ours\n"));

		const { value, tookMs } = timed(() => readPlainAll(file));

		expect(value).toBeUndefined();
		expect(tookMs, "it didn't wait for the writer").toBeLessThan(1000);
	});

	it("reads nothing from a file claiming more than it reads whole", () => {
		// A sparse file claims its size for no disk, and read whole would
		// hold all of it in memory.
		const file = join(root, "file");
		writeFileSync(file, "<<<<<<< ours\n");
		truncateSync(file, WHOLE_LIMIT + 1);

		expect(readPlainAll(file)).toBeUndefined();
		expect(readPlainAll(file, WHOLE_LIMIT + 1)?.length).toBe(WHOLE_LIMIT + 1);
	});
});

describe("rewritePlain", () => {
	it("rewrites a plain file through one open, cutting what was longer", () => {
		const file = join(root, "file");
		writeFileSync(file, "a longer text than the next\n");

		expect(
			rewritePlain(file, (text) => text.slice(0, 9)),
			"said it rewrote the file",
		).toBe(true);
		expect(readFileSync(file, "utf8")).toBe("a longer ");
	});

	it("leaves the file be when the rewrite says nothing", () => {
		const file = join(root, "file");
		writeFileSync(file, KEPT);

		expect(
			rewritePlain(file, () => undefined),
			"said it rewrote nothing",
		).toBe(false);
		expect(readFileSync(file, "utf8")).toBe(KEPT);
	});

	it("neither reads nor writes through a link, a shared file or a fifo", () => {
		const target = join(root, "elsewhere");
		writeFileSync(target, KEPT);
		const linked = join(root, "linked");
		symlinkSync(target, linked);
		const shared = join(root, "shared");
		linkSync(target, shared);
		const fifo = join(root, "fifo");
		writers.push(lateWriter(fifo, "<<<<<<< ours\n"));
		const asked: string[] = [];
		const rewrite = (text: string): string => {
			asked.push(text);
			return "main\n";
		};

		const { value, tookMs } = timed(() => [
			rewritePlain(linked, rewrite),
			rewritePlain(shared, rewrite),
			rewritePlain(fifo, rewrite),
		]);

		expect(value).toEqual([false, false, false]);
		expect(asked, "nothing was read").toEqual([]);
		expect(readFileSync(target, "utf8")).toBe(KEPT);
		expect(tookMs, "it didn't wait for the writer").toBeLessThan(1000);
	});

	it("reads nothing from a file claiming more than it reads whole", () => {
		const file = join(root, "file");
		writeFileSync(file, "<<<<<<< ours\n");
		truncateSync(file, WHOLE_LIMIT + 1);

		expect(
			rewritePlain(file, () => "main\n"),
			"said it rewrote nothing past its limit",
		).toBe(false);
	});
});

describe("pathInTree", () => {
	it("names a file whose every folder stands as a folder in the tree", () => {
		mkdirSync(join(root, "docs", "notes"), { recursive: true });

		expect(pathInTree(root, "docs/notes/a.md")).toBe(
			join(root, "docs", "notes", "a.md"),
		);
	});

	it("names nothing past a folder that is a link, which could lead outside the tree", () => {
		const outside = mkdtempSync(join(tmpdir(), "plain-file-outside-"));
		try {
			writeFileSync(join(outside, "a.md"), KEPT);
			symlinkSync(outside, join(root, "docs"));

			expect(pathInTree(root, "docs/a.md")).toBeUndefined();
		} finally {
			rmSync(outside, { recursive: true, force: true });
		}
	});

	it("names nothing past a folder that isn't there or is a file", () => {
		writeFileSync(join(root, "plain"), KEPT);

		expect(pathInTree(root, "gone/a.md")).toBeUndefined();
		expect(pathInTree(root, "plain/a.md")).toBeUndefined();
	});

	it("names nothing with an empty, `.` or `..` part, which git never names", () => {
		mkdirSync(join(root, "docs"));

		for (const file of [
			"../a.md",
			"docs/../../a.md",
			"/a.md",
			"docs//a.md",
			"./a.md",
		]) {
			expect(pathInTree(root, file), file).toBeUndefined();
		}
	});
});

describe("readPlainSaying", () => {
	it("reads a plain file's start", () => {
		const file = join(root, "file");
		writeFileSync(file, "initializing\n");

		expect(readPlainSaying(file)).toEqual({
			kind: "plain",
			text: "initializing\n",
		});
	});

	it("says nothing stands where there is no file", () => {
		expect(readPlainSaying(join(root, "file"))).toEqual({ kind: "none" });
	});

	it("says a link is no plain file, never reading what it names", () => {
		const target = join(root, "elsewhere");
		writeFileSync(target, KEPT);
		const file = join(root, "file");
		symlinkSync(target, file);

		expect(readPlainSaying(file)).toEqual({ kind: "other" });
	});

	it("says a fifo is no plain file, never waiting on its writer", () => {
		const file = join(root, "file");
		writers.push(lateWriter(file, "initializing\n"));

		const { value, tookMs } = timed(() => readPlainSaying(file));

		expect(value).toEqual({ kind: "other" });
		expect(tookMs, "it didn't wait for the writer").toBeLessThan(1000);
	});

	it.skipIf(process.getuid?.() === 0)(
		"tells a plain file that wouldn't read apart from one that isn't plain",
		() => {
			const file = join(root, "file");
			writeFileSync(file, "initializing\n");
			chmodSync(file, 0o000);

			expect(readPlainSaying(file)).toEqual({ kind: "unread", code: "EACCES" });
		},
	);
});

describe("writePlain", () => {
	it("writes a plain file whole, cutting what was longer", () => {
		const note = join(root, "note");
		writeFileSync(note, "a longer note than the next\n");

		expect(writePlain(note, "main\n"), "the plain file was written").toBe(true);
		expect(readFileSync(note, "utf8")).toBe("main\n");
	});

	it("writes nothing through a link, leaving the link and what it names", () => {
		const target = join(root, "elsewhere");
		writeFileSync(target, KEPT);
		const note = join(root, "note");
		symlinkSync(target, note);

		expect(
			writePlain(note, "main\n"),
			"nothing was written through the link",
		).toBe(false);
		expect(readFileSync(target, "utf8")).toBe(KEPT);
		expect(readlinkSync(note)).toBe(target);
	});

	it("writes nothing into a file another name shares", () => {
		const target = join(root, "elsewhere");
		writeFileSync(target, KEPT);
		const note = join(root, "note");
		linkSync(target, note);

		expect(
			writePlain(note, "main\n"),
			"nothing was written into the shared file",
		).toBe(false);
		expect(readFileSync(target, "utf8")).toBe(KEPT);
	});

	it("writes nothing into a fifo something reads", () => {
		// With a reader its open succeeds. The look at what it opened
		// keeps the note out, and the positional write, which a pipe
		// refuses, would too, so this pins the outcome, not the look.
		const note = join(root, "note");
		execFileSync("mkfifo", [note]);
		const reader = openSync(note, constants.O_RDONLY | constants.O_NONBLOCK);
		try {
			expect(
				writePlain(note, "main\n"),
				"nothing was written into the fifo",
			).toBe(false);
		} finally {
			closeSync(reader);
		}
	});
});
