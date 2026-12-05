/**
 * A write beside a quest's record that goes ahead only where the file
 * is still what the writer's look read.
 */

import { execFileSync } from "node:child_process";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ATTACHMENT_LIMITS } from "../../../../lib/core/internal/quest/record.ts";
import {
	LeftUnread,
	writeIfUnchanged,
} from "../../../../lib/internal/carry/beside-record.ts";

let root: string;
let path: string;
beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "beside-record-"));
	mkdirSync(join(root, "attachments"));
	path = join(root, "attachments", "runs-from-room-4.json");
});
afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

describe("a write that goes ahead only where the file is as it was read", () => {
	it("writes where nothing was read and nothing is there, and where the file is what was read", () => {
		expect(writeIfUnchanged(path, undefined, "one"), "nothing there").toBe(
			true,
		);
		expect(writeIfUnchanged(path, "one", "two"), "as it was read").toBe(true);
		expect(readFileSync(path, "utf8")).toBe("two");
	});

	it("writes nothing where the file is no longer what was read", () => {
		writeFileSync(path, "theirs");

		expect(writeIfUnchanged(path, undefined, "mine"), "one appeared").toBe(
			false,
		);
		expect(writeIfUnchanged(path, "older", "mine"), "one changed").toBe(false);
		expect(readFileSync(path, "utf8")).toBe("theirs");
	});

	it("puts a file in the place of a link, following it nowhere, whichever the writer says", () => {
		const outside = join(root, "outside.json");
		writeFileSync(outside, "theirs");
		symlinkSync(outside, path);

		expect(writeIfUnchanged(path, undefined, "mine", "left"), "it wrote").toBe(
			true,
		);

		expect(readFileSync(outside, "utf8")).toBe("theirs");
		expect(readFileSync(path, "utf8")).toBe("mine");
	});

	// The round on #2763, F3: what a writer that leaves an unopened file
	// does where the file can be opened was pinned for the other writer
	// alone.
	describe("for a writer that leaves a file it can't open", () => {
		it("writes where nothing is there and where the file is what was read", () => {
			expect(
				writeIfUnchanged(path, undefined, "one", "left"),
				"nothing there",
			).toBe(true);
			expect(
				writeIfUnchanged(path, "one", "two", "left"),
				"as it was read",
			).toBe(true);
			expect(readFileSync(path, "utf8")).toBe("two");
		});

		it("writes nothing where the file is no longer what was read", () => {
			writeFileSync(path, "theirs");

			expect(
				writeIfUnchanged(path, undefined, "mine", "left"),
				"one appeared",
			).toBe(false);
			expect(
				writeIfUnchanged(path, "older", "mine", "left"),
				"one changed",
			).toBe(false);
			expect(readFileSync(path, "utf8")).toBe("theirs");
		});

		it("puts a file in the place of a pipe, waiting on no writer of it", () => {
			execFileSync("mkfifo", [path]);

			expect(
				writeIfUnchanged(path, undefined, "mine", "left"),
				"it wrote",
			).toBe(true);

			expect(readFileSync(path, "utf8")).toBe("mine");
		});

		it("puts a file in the place of one past the size an attachment may be", () => {
			writeFileSync(path, "x".repeat(ATTACHMENT_LIMITS.textBytes + 1));

			expect(
				writeIfUnchanged(path, undefined, "mine", "left"),
				"it wrote",
			).toBe(true);

			expect(readFileSync(path, "utf8")).toBe("mine");
		});
	});

	// Root opens whatever a file's mode says, so the refusal these need
	// can't be had as root; the builders and CI run them as a user.
	describe.skipIf(process.getuid?.() === 0)(
		"over a file that can't be opened",
		() => {
			beforeEach(() => {
				writeFileSync(path, "rows");
				chmodSync(path, 0o000);
			});

			/** What the file holds, once it may be read again. */
			const held = (): string => {
				chmodSync(path, 0o644);
				return readFileSync(path, "utf8");
			};

			// The round on #2755: read as nothing there, a table that
			// appeared after a look that found none was written over.
			it("fails and leaves it as it lies, for a writer whose file holds what no later write makes again", () => {
				expect(() => writeIfUnchanged(path, undefined, "mine", "left")).toThrow(
					LeftUnread,
				);
				expect(() => writeIfUnchanged(path, undefined, "mine", "left")).toThrow(
					"it can't be read (EACCES)",
				);

				expect(held()).toBe("rows");
			});

			it("says why with the failure it met, so a caller can tell it from a record it may not write", () => {
				let thrown: unknown;
				try {
					writeIfUnchanged(path, undefined, "mine", "left");
				} catch (error) {
					thrown = error;
				}

				expect(thrown).toBeInstanceOf(LeftUnread);
				expect(thrown).toMatchObject({
					message: "it can't be read (EACCES)",
					cause: { code: "EACCES" },
				});
			});

			it("writes over it for a writer that makes its file anew each time", () => {
				expect(writeIfUnchanged(path, undefined, "mine"), "it wrote").toBe(
					true,
				);

				expect(readFileSync(path, "utf8")).toBe("mine");
			});
		},
	);
});
