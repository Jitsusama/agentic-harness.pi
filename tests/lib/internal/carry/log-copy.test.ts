/**
 * A session's log copied into a carry's staging folder: as it is, or
 * gzipped past a size, and refused only past what the share takes or
 * what an arrival unzips one to.
 */

import { randomBytes } from "node:crypto";
import {
	readdirSync,
	readFileSync,
	truncateSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";
import {
	copyBeside,
	GZIPPED_PAST,
	SHARE_TAKES,
} from "../../../../lib/internal/carry/log-copy.ts";
import { folder, removeAll } from "./support/machines.ts";

const made: string[] = [];
afterEach(() => removeAll(made));

const MIB = 1024 * 1024;
const NAME = "2026-12-10_s-1.jsonl";

/** A session's log holding `bytes`, and an empty staging folder. */
function logOf(bytes: Buffer | string) {
	const file = join(folder(made, "sessions"), NAME);
	writeFileSync(file, bytes);
	return { file, stage: folder(made, "stage") };
}

describe("a session's log copied for a carry", () => {
	it("holds a file to what mycelium's share takes, and gzips a log from what it took before", () => {
		expect(SHARE_TAKES, "mycelium's LARGEST_FILE, 512 << 20").toBe(512 * MIB);
		expect(GZIPPED_PAST, "what the share took until it was raised").toBe(
			64 * MIB,
		);
	});

	it("leaves a log of 64 MiB as it is and gzips one a byte longer", async () => {
		// Sparse, so it takes no room as it stands; its copy and its gzip
		// read all 64 MiB of it once each.
		const { file, stage } = logOf("");
		truncateSync(file, GZIPPED_PAST);

		expect(await copyBeside(file, stage)).toBe(NAME);

		truncateSync(file, GZIPPED_PAST + 1);

		expect(await copyBeside(file, stage)).toBe(`${NAME}.gz`);
	});

	it("gzips a log past the size one goes plain to, and takes it where its gzip is under the share's", async () => {
		const log = "a".repeat(200);
		const { file, stage } = logOf(log);

		expect(await copyBeside(file, stage, 300, 100)).toBe(`${NAME}.gz`);

		expect(readdirSync(stage), "no plain copy beside it").toEqual([
			`${NAME}.gz`,
		]);
		expect(
			gunzipSync(readFileSync(join(stage, `${NAME}.gz`))).toString(),
			"it unzips to the same bytes",
		).toBe(log);
	});

	it("leaves a log as it is up to that size, though the share takes more", async () => {
		const { file, stage } = logOf("a".repeat(100));

		expect(await copyBeside(file, stage, 300, 100)).toBe(NAME);
	});

	it("refuses a log whose gzip is still past what the share takes, saying both sizes", async () => {
		const { file, stage } = logOf(randomBytes(3 * MIB));

		await expect(copyBeside(file, stage, 2 * MIB, MIB)).rejects.toThrow(
			/^its file 2026-12-10_s-1\.jsonl is 3\.0 MiB, and 3\.0 MiB gzipped, still over the 2\.0 MiB the share carries, so it stays here until the share takes larger files$/,
		);
	});

	it("refuses a log longer than an arrival unzips one to, gzipping nothing", async () => {
		const { file, stage } = logOf("a".repeat(3 * MIB));

		await expect(
			copyBeside(file, stage, MIB, MIB / 2, 2 * MIB),
		).rejects.toThrow(
			/^its file 2026-12-10_s-1\.jsonl is 3\.0 MiB, over the 2\.0 MiB an arrival unzips a log to, so it stays here until an arrival unzips longer ones$/,
		);

		expect(readdirSync(stage), "nothing written for the share").toEqual([]);
	});

	it("takes a log exactly as long as an arrival unzips one to", async () => {
		const { file, stage } = logOf("a".repeat(2 * MIB));

		expect(await copyBeside(file, stage, MIB, MIB / 2, 2 * MIB)).toBe(
			`${NAME}.gz`,
		);
	});

	it("never holds a log that goes as it is to what an arrival unzips", async () => {
		const { file, stage } = logOf("a".repeat(300));

		expect(await copyBeside(file, stage, 1000, 500, 200)).toBe(NAME);
	});
});
