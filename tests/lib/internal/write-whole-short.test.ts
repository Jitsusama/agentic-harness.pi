/**
 * A file written whole where the disk takes less than it was handed
 * in one write: the rest is written too, so a file is never renamed
 * into place short.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** How many bytes one write takes at most. */
const TAKEN = 4;

vi.mock("node:fs", async (original) => {
	const real = await original<typeof import("node:fs")>();
	return {
		...real,
		writeSync: (fd: number, data: string | Uint8Array, from?: number) => {
			const bytes = typeof data === "string" ? Buffer.from(data) : data;
			const at = from ?? 0;
			return real.writeSync(fd, bytes, at, Math.min(TAKEN, bytes.length - at));
		},
	};
});

let dir = "";
let writeWhole: typeof import("../../../lib/internal/write-whole.ts").writeWhole;

beforeEach(async () => {
	dir = mkdtempSync(join(tmpdir(), "write-whole-short-"));
	// Read afresh: the suite's setup read it before this file's writes
	// were made to land short.
	vi.resetModules();
	({ writeWhole } = await import("../../../lib/internal/write-whole.ts"));
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

describe("a file written whole and durably through writes that land short", () => {
	it("holds every character of its text", () => {
		const file = join(dir, "words.txt");

		writeWhole(file, "every word of it, to its end\n", { durable: true });

		expect(readFileSync(file, "utf8")).toBe("every word of it, to its end\n");
	});

	it("holds every byte where it is given as bytes", () => {
		const file = join(dir, "bytes.bin");
		const bytes = Uint8Array.from({ length: 23 }, (_, at) => at);

		writeWhole(file, bytes, { durable: true });

		expect([...readFileSync(file)]).toEqual([...bytes]);
	});
});
