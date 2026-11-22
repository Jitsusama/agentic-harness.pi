/**
 * Writing a note beside git's own files writes only a plain file of one
 * name, since whatever ran in a tree may plant anything at that name.
 */

import { execFileSync } from "node:child_process";
import {
	closeSync,
	constants,
	linkSync,
	mkdtempSync,
	openSync,
	readFileSync,
	readlinkSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readPlainAll, writePlain } from "../../../lib/core/work/plain-file.ts";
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
});

describe("writePlain", () => {
	it("writes a plain file whole, cutting what was longer", () => {
		const note = join(root, "note");
		writeFileSync(note, "a longer note than the next\n");

		expect(writePlain(note, "main\n")).toBe(true);
		expect(readFileSync(note, "utf8")).toBe("main\n");
	});

	it("writes nothing through a link, leaving the link and what it names", () => {
		const target = join(root, "elsewhere");
		writeFileSync(target, KEPT);
		const note = join(root, "note");
		symlinkSync(target, note);

		expect(writePlain(note, "main\n")).toBe(false);
		expect(readFileSync(target, "utf8")).toBe(KEPT);
		expect(readlinkSync(note)).toBe(target);
	});

	it("writes nothing into a file another name shares", () => {
		const target = join(root, "elsewhere");
		writeFileSync(target, KEPT);
		const note = join(root, "note");
		linkSync(target, note);

		expect(writePlain(note, "main\n")).toBe(false);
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
			expect(writePlain(note, "main\n")).toBe(false);
		} finally {
			closeSync(reader);
		}
	});
});
