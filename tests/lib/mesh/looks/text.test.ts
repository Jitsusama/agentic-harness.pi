/**
 * A file's look read as text, for a look that crosses to a machine the
 * file is not on.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { lookFileOf, lookTextOf } from "../../../../lib/mesh/looks/text.ts";

let folder = "";

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "look-text-"));
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

/** A file in the test's folder holding `content`. */
function file(name: string, content: string | Uint8Array): string {
	const at = join(folder, name);
	writeFileSync(at, content);
	return at;
}

describe("lookTextOf", () => {
	it("reads a file's text whole where it fits", () => {
		const report = "# A report\n\n\tIts first line, with caf\u00e9.\n";

		expect(lookTextOf(file("report.md", report), 100)).toEqual({
			text: report,
			cut: false,
		});
	});

	it("keeps the head of a longer file and says it was cut", () => {
		const long = `${"a".repeat(60)}${"b".repeat(60)}`;

		expect(lookTextOf(file("long.md", long), 100)).toEqual({
			text: long.slice(0, 100),
			cut: true,
		});
	});

	it("reads only the head of a file far past the bound", () => {
		const huge = "line of the report\n".repeat(200_000);

		const read = lookTextOf(file("huge.md", huge), 1000);

		expect(read?.cut, "said as cut").toBe(true);
		expect(read?.text).toBe(huge.slice(0, 1000));
	});

	it("cuts no character in two at the bound", () => {
		const accented = "\u00e9".repeat(50);

		expect(lookTextOf(file("accented.md", accented), 10)).toEqual({
			text: "\u00e9".repeat(10),
			cut: true,
		});
	});

	it("cuts neither a pair of characters nor a read's last one in two", () => {
		const faces = "\u{1f600}".repeat(50);

		expect(lookTextOf(file("faces.md", faces), 3)).toEqual({
			text: "\u{1f600}",
			cut: true,
		});
	});

	it("says a file cut whose unread rest is all it lost", () => {
		const padded = `ab${"\r".repeat(400)}`;

		expect(lookTextOf(file("padded.md", padded), 100)).toEqual({
			text: "ab",
			cut: true,
		});
	});

	it("drops control and format characters, keeping line breaks and tabs", () => {
		const marked = "one\u0007\ttwo\u202e\r\nthree\u001b[31m\n";

		expect(lookTextOf(file("marked.md", marked), 100)).toEqual({
			text: "one\ttwo\nthree[31m\n",
			cut: false,
		});
	});

	it("answers nothing for what is not text, or can't be read", () => {
		const binary = file("image.png", new Uint8Array([137, 80, 0, 255, 254]));
		const notUtf8 = file("latin.txt", new Uint8Array([99, 97, 102, 233, 10]));
		const zeroed = file("zeroed.txt", "words\u0000more words\n");
		mkdirSync(join(folder, "a-folder"));

		expect(lookTextOf(zeroed, 100), "text with a zero byte in it").toBe(
			undefined,
		);

		expect(lookTextOf(binary, 100), "bytes with a zero among them").toBe(
			undefined,
		);
		expect(lookTextOf(notUtf8, 100), "bytes that are not UTF-8").toBe(
			undefined,
		);
		expect(lookTextOf(join(folder, "a-folder"), 100), "a folder").toBe(
			undefined,
		);
		expect(lookTextOf(join(folder, "none"), 100), "no file").toBe(undefined);
		expect(lookTextOf(file("empty.md", ""), 100), "an empty file").toBe(
			undefined,
		);
	});

	it("answers nothing for a pipe, and waits on none", () => {
		// A pipe nobody writes to: opened to be waited on, this read
		// would never come back, and the session's turn with it.
		const pipe = join(folder, "a-pipe");
		execFileSync("mkfifo", [pipe]);

		expect(lookTextOf(pipe, 100), "a pipe with no writer").toBe(undefined);
	});
});

describe("lookFileOf", () => {
	it("says a file's whole size beside its text, cut or not", () => {
		const long = "a".repeat(120);

		expect(lookFileOf(file("short.md", "caf\u00e9\n"), 100)).toEqual({
			bytes: 6,
			text: { text: "caf\u00e9\n", cut: false },
		});
		expect(lookFileOf(file("long.md", long), 100)).toEqual({
			bytes: 120,
			text: { text: "a".repeat(100), cut: true },
		});
	});

	it("says the size and no text of a file that is empty or not text", () => {
		const image = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13]);

		expect(lookFileOf(file("empty.md", ""), 100), "empty").toEqual({
			bytes: 0,
		});
		expect(lookFileOf(file("image.png", image), 100), "not text").toEqual({
			bytes: 8,
		});
	});

	it("answers nothing where no file can be read", () => {
		expect(lookFileOf(join(folder, "none"), 100), "no file").toBe(undefined);
		expect(lookFileOf(folder, 100), "a folder").toBe(undefined);
	});
});
