import { execFileSync } from "node:child_process";
import {
	appendFileSync,
	chmodSync,
	existsSync,
	linkSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	statSync,
	symlinkSync,
	truncateSync,
	unlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { entryUnder } from "../../../../lib/internal/quest/discovery/discovery-walk.ts";
import {
	type JournalMark,
	journalIn,
	journalNow,
	journalSince,
	noteQuestWrite,
} from "../../../../lib/internal/quest/write-journal.ts";

let folder: string;
let file: string;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "write-journal-"));
	file = journalIn(folder);
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

/**
 * The folders `journalSince` reads from `mark`, its fresh start, or
 * "no journal" when `journalNow` gave no mark.
 */
function dirsSince(mark: JournalMark | undefined): readonly string[] | string {
	if (mark === undefined) return "no journal";
	const read = journalSince(file, mark);
	return read === "started afresh" ? read : read.dirs;
}

/** What opens the line a fresh journal is born with, and that line. */
const BORN = "/dev/null/journal-born-";
const BORN_LINE = /^\/dev\/null\/journal-born-[0-9a-f]{24}\n/;

/** What the journal holds past the line it was born with. */
function noted(): string {
	const text = readFileSync(file, "utf8");
	if (!BORN_LINE.test(text)) throw new Error("born with no line of its own");
	return text.replace(BORN_LINE, "");
}

/** Where the journal stands now, which a plain journal always gives. */
function markNow(): JournalMark {
	const mark = journalNow(file);
	if (mark === undefined) throw new Error("no mark from a plain journal");
	return mark;
}

describe("the journal of quest writes", () => {
	it("reads the folders noted since a mark, and none before it", () => {
		noteQuestWrite(file, "/q/QEST-A");
		const mark = journalNow(file);
		noteQuestWrite(file, "/q/QEST-B");
		noteQuestWrite(file, "/q/QEST-C");
		expect(dirsSince(mark)).toEqual(["/q/QEST-B", "/q/QEST-C"]);
	});

	it("opens each fresh journal with a line of its own, which is no folder noted", () => {
		noteQuestWrite(file, "/q/QEST-A");
		const [first] = readFileSync(file, "utf8").split("\n");
		unlinkSync(file);
		noteQuestWrite(file, "/q/QEST-A");
		const [second] = readFileSync(file, "utf8").split("\n");

		expect(`${first}\n`).toMatch(BORN_LINE);
		expect(`${second}\n`).toMatch(BORN_LINE);
		expect(second).not.toBe(first);
		// As a reader on code from before the line takes it.
		expect(entryUnder(folder, first ?? ""), "outside any quests").toBe("");
		expect(dirsSince({ ino: 0, at: 0, aside: 0 })).toEqual(["/q/QEST-A"]);
	});

	// Written over in place it keeps its inode, as a journal removed and
	// made again does on a file system that hands a removed file's
	// inode to the next: only the line it was born with tells them apart.
	it("says it started afresh when another journal stands under the mark's inode, longer than the mark", () => {
		noteQuestWrite(file, "/q/QEST-A");
		const mark = markNow();
		writeFileSync(file, `${BORN}${"0".repeat(24)}\n/q/QEST-B\n/q/QEST-C\n`);

		expect(markNow().ino, "the same inode").toBe(mark.ino);
		expect(dirsSince(mark)).toBe("started afresh");
	});

	it("says it started afresh when one written by code from before the line stands under the mark's inode", () => {
		noteQuestWrite(file, "/q/QEST-A");
		const mark = markNow();
		writeFileSync(file, `${"/q/QEST-B\n".repeat(8)}`);

		expect(dirsSince(mark)).toBe("started afresh");
	});

	it("reads on in a journal written by code from before the line, which has none", () => {
		writeFileSync(file, "/q/QEST-A\n");
		const mark = markNow();
		noteQuestWrite(file, "/q/QEST-B");

		expect(mark.born, "no line to keep").toBeUndefined();
		expect(dirsSince(mark)).toEqual(["/q/QEST-B"]);
	});

	// Code from before the line shares a host's memo with this code and
	// hands each mark back without it: read as a fresh start, a host
	// with both would sign its whole tree at every ask.
	it("reads on from a mark that lost its line, as code from before the line hands it back", () => {
		noteQuestWrite(file, "/q/QEST-A");
		const { ino, at } = markNow();
		noteQuestWrite(file, "/q/QEST-B");

		const read = journalSince(file, { ino, at });

		if (read === "started afresh") throw new Error("not afresh");
		expect(read.dirs).toEqual(["/q/QEST-B"]);
		expect(read.mark.born, "the line taken up again").toMatch(/^\/dev\/null\//);
	});

	it("reads a journal from its start that was empty at the mark", () => {
		writeFileSync(file, "");
		const mark = markNow();
		noteQuestWrite(file, "/q/QEST-A");

		expect(dirsSince(mark)).toEqual(["/q/QEST-A"]);
	});

	it("reads past the second line of two writers that both found it empty", () => {
		writeFileSync(
			file,
			`${BORN}${"a".repeat(24)}\n/q/QEST-A\n${BORN}${"b".repeat(24)}\n/q/QEST-B\n`,
		);

		expect(markNow().born).toBe(`${BORN}${"a".repeat(24)}`);
		expect(dirsSince({ ino: 0, at: 0, aside: 0 })).toEqual([
			"/q/QEST-A",
			"/q/QEST-B",
		]);
	});

	it("reads on from the mark a read gives back", () => {
		const first = markNow();
		noteQuestWrite(file, "/q/QEST-A");
		const read = journalSince(file, first);
		if (read === "started afresh") throw new Error("not afresh");
		noteQuestWrite(file, "/q/QEST-B");
		expect(dirsSince(read.mark)).toEqual(["/q/QEST-B"]);
	});

	it("reads every line of a journal made after a mark taken before it", () => {
		const before = journalNow(file);
		expect(before).toEqual({ ino: 0, at: 0, aside: 0 });
		noteQuestWrite(file, "/q/QEST-A");
		expect(dirsSince(before)).toEqual(["/q/QEST-A"]);
	});

	it("says it started afresh when a journal made after a mark was moved aside", () => {
		const before = journalNow(file);
		noteQuestWrite(file, "/q/QEST-A");
		renameSync(file, `${file}.old`);
		noteQuestWrite(file, "/q/QEST-B");
		expect(dirsSince(before)).toBe("started afresh");
	});

	it("says it started afresh when one made after a mark was moved aside and none stands", () => {
		const before = journalNow(file);
		noteQuestWrite(file, "/q/QEST-A");
		renameSync(file, `${file}.old`);
		expect(dirsSince(before)).toBe("started afresh");
	});

	it("reads a journal made after a mark taken beside one moved aside before", () => {
		noteQuestWrite(file, "/q/QEST-OLD");
		renameSync(file, `${file}.old`);
		const before = journalNow(file);
		noteQuestWrite(file, "/q/QEST-A");
		expect(dirsSince(before)).toEqual(["/q/QEST-A"]);
	});

	it("reads nothing from a journal no write has made", () => {
		expect(dirsSince(journalNow(file))).toEqual([]);
	});

	it("leaves a line still being written for the next read", () => {
		const mark = markNow();
		noteQuestWrite(file, "/q/QEST-A");
		appendFileSync(file, "/q/QEST-");
		const read = journalSince(file, mark);
		if (read === "started afresh") throw new Error("not afresh");
		expect(read.dirs).toEqual(["/q/QEST-A"]);
		appendFileSync(file, "B\n");
		expect(dirsSince(read.mark)).toEqual(["/q/QEST-B"]);
	});

	it("says it started afresh when the file is another one", () => {
		noteQuestWrite(file, "/q/QEST-A");
		const mark = journalNow(file);
		renameSync(file, `${file}.gone`);
		writeFileSync(file, "/q/QEST-B\n/q/QEST-C\n/q/QEST-D\n");
		expect(dirsSince(mark)).toBe("started afresh");
	});

	it("says it started afresh when the file was replaced, not moved aside", () => {
		noteQuestWrite(file, "/q/QEST-A");
		const mark = journalNow(file);
		unlinkSync(file);
		noteQuestWrite(file, "/q/QEST-B");
		expect(dirsSince(mark)).toBe("started afresh");
	});

	it("reads the last line of a multi-byte name whole", () => {
		const mark = markNow();
		noteQuestWrite(file, "/q/QEST-\u00e9\u00e9");
		appendFileSync(file, Buffer.from([0x2f, 0xc3]));
		const read = journalSince(file, mark);
		if (read === "started afresh") throw new Error("not afresh");
		expect(read.dirs).toEqual(["/q/QEST-\u00e9\u00e9"]);
		appendFileSync(file, Buffer.from([0xa9, 0x0a]));
		expect(dirsSince(read.mark)).toEqual(["/\u00e9"]);
	});

	it("says it started afresh rather than read more than a writer keeps", () => {
		const mark = journalNow(file);
		writeFileSync(file, "/q/QEST-A\n".repeat(220_000));
		expect(dirsSince(mark)).toBe("started afresh");
	});

	it("says it started afresh when the file shrank under the mark", () => {
		noteQuestWrite(file, "/q/QEST-A");
		noteQuestWrite(file, "/q/QEST-B");
		const mark = journalNow(file);
		truncateSync(file, 0);
		expect(dirsSince(mark)).toBe("started afresh");
	});

	it("says it started afresh when the file a mark read is gone", () => {
		noteQuestWrite(file, "/q/QEST-A");
		const mark = journalNow(file);
		rmSync(file);
		expect(dirsSince(mark)).toBe("started afresh");
	});

	it("moves a full journal aside, and reads on through it", () => {
		writeFileSync(file, `${"/q/QEST-A\n".repeat(110_000)}`);
		const mark = journalNow(file);
		appendFileSync(file, "/q/QEST-B\n");
		noteQuestWrite(file, "/q/QEST-C");
		expect(existsSync(`${file}.old`), "the full one moved aside").toBe(true);
		expect(noted()).toBe("/q/QEST-C\n");
		expect(dirsSince(mark)).toEqual(["/q/QEST-B", "/q/QEST-C"]);
	});

	it("reads on through a journal moved aside before the next is made", () => {
		noteQuestWrite(file, "/q/QEST-A");
		const mark = markNow();
		noteQuestWrite(file, "/q/QEST-B");
		renameSync(file, `${file}.old`);
		const read = journalSince(file, mark);
		if (read === "started afresh") throw new Error("not afresh");
		expect(read.dirs).toEqual(["/q/QEST-B"]);
		noteQuestWrite(file, "/q/QEST-C");
		expect(dirsSince(read.mark)).toEqual(["/q/QEST-C"]);
	});

	it("says it started afresh when a journal moved twice since its mark", () => {
		noteQuestWrite(file, "/q/QEST-A");
		const mark = journalNow(file);
		renameSync(file, `${file}.old`);
		noteQuestWrite(file, "/q/QEST-B");
		renameSync(file, `${file}.old`);
		noteQuestWrite(file, "/q/QEST-C");
		expect(dirsSince(mark)).toBe("started afresh");
	});

	it("never follows a link planted at the journal's name", () => {
		const elsewhere = join(folder, "elsewhere");
		writeFileSync(elsewhere, "");
		symlinkSync(elsewhere, file);
		noteQuestWrite(file, "/q/QEST-A");
		expect(readFileSync(elsewhere, "utf8"), "the link's target").toBe("");
		expect(noted()).toBe("/q/QEST-A\n");
	});

	it("reads a link planted at the journal's name as a fresh start", () => {
		noteQuestWrite(file, "/q/QEST-A");
		const mark = journalNow(file);
		const elsewhere = join(folder, "elsewhere");
		writeFileSync(elsewhere, "/q/QEST-A\n/q/QEST-B\n");
		renameSync(file, join(folder, "moved"));
		symlinkSync(elsewhere, file);
		expect(dirsSince(mark)).toBe("started afresh");
	});

	it("never writes through a hard link planted at the journal's name", () => {
		const elsewhere = join(folder, "elsewhere");
		writeFileSync(elsewhere, "");
		chmodSync(elsewhere, 0o644);
		linkSync(elsewhere, file);
		expect(journalNow(file), "a hard link is no journal").toBeUndefined();
		noteQuestWrite(file, "/q/QEST-A");
		expect(readFileSync(elsewhere, "utf8"), "the link's target").toBe("");
		expect(statSync(elsewhere).mode & 0o777, "its mode").toBe(0o644);
		expect(noted()).toBe("/q/QEST-A\n");
	});

	it("never waits on a pipe planted at the journal's name", () => {
		execFileSync("mkfifo", [file]);
		expect(journalNow(file), "a pipe is no journal").toBeUndefined();
		noteQuestWrite(file, "/q/QEST-A");
		expect(statSync(file).isFile(), "the pipe moved aside").toBe(true);
		expect(noted()).toBe("/q/QEST-A\n");
	});

	it("moves aside a folder planted at the journal's name", () => {
		mkdirSync(file);
		expect(journalNow(file), "a folder is no journal").toBeUndefined();
		noteQuestWrite(file, "/q/QEST-A");
		noteQuestWrite(file, "/q/QEST-B");
		expect(noted()).toBe("/q/QEST-A\n/q/QEST-B\n");
	});

	it("clears a folder at the moved name that blocks moving a folder aside", () => {
		mkdirSync(file);
		mkdirSync(`${file}.old`);
		writeFileSync(join(`${file}.old`, "inside"), "x");
		noteQuestWrite(file, "/q/QEST-A");
		expect(noted()).toBe("/q/QEST-A\n");
		const mark = markNow();
		noteQuestWrite(file, "/q/QEST-B");
		expect(dirsSince(mark)).toEqual(["/q/QEST-B"]);
	});

	it("clears an empty folder at the moved name and moves a full folder aside", () => {
		mkdirSync(file);
		writeFileSync(join(file, "inside"), "x");
		mkdirSync(`${file}.old`);
		noteQuestWrite(file, "/q/QEST-A");
		expect(noted()).toBe("/q/QEST-A\n");
		expect(
			existsSync(join(`${file}.old`, "inside")),
			"the full folder moved aside whole",
		).toBe(true);
	});

	it("removes no folder's contents, going without a journal instead", () => {
		mkdirSync(file);
		writeFileSync(join(file, "inside"), "x");
		mkdirSync(`${file}.old`);
		writeFileSync(join(`${file}.old`, "inside"), "y");
		expect(() => noteQuestWrite(file, "/q/QEST-A")).not.toThrow();
		expect(readFileSync(join(file, "inside"), "utf8")).toBe("x");
		expect(readFileSync(join(`${file}.old`, "inside"), "utf8")).toBe("y");
		expect(journalNow(file), "no journal to read").toBeUndefined();
	});

	it("moves a folder aside over a plain journal moved aside before", () => {
		writeFileSync(`${file}.old`, "/q/QEST-OLD\n");
		mkdirSync(file);
		noteQuestWrite(file, "/q/QEST-A");
		expect(noted()).toBe("/q/QEST-A\n");
	});

	// Root reads a file whatever its mode.
	it.skipIf(process.getuid?.() === 0)(
		"gives no mark for a journal this user can't read",
		() => {
			noteQuestWrite(file, "/q/QEST-A");
			chmodSync(file, 0o200);
			expect(journalNow(file), "an unreadable journal").toBeUndefined();
		},
	);

	it("gives a journal its readers can't open back to its owner at the next write", () => {
		noteQuestWrite(file, "/q/QEST-A");
		chmodSync(file, 0o200);
		noteQuestWrite(file, "/q/QEST-B");
		expect(statSync(file).mode & 0o777).toBe(0o600);
		expect(noted()).toBe("/q/QEST-A\n/q/QEST-B\n");
	});

	it("never throws when it can't write, so the quest write stands", () => {
		const nowhere = journalIn(join(folder, "missing", "deeper"));
		expect(() => noteQuestWrite(nowhere, "/q/QEST-A")).not.toThrow();
		expect(
			existsSync(nowhere),
			"a journal made where its folder is missing",
		).toBe(false);
	});

	it("keeps the journal to its owner", () => {
		noteQuestWrite(file, "/q/QEST-A");
		expect(statSync(file).mode & 0o777).toBe(0o600);
	});
});
