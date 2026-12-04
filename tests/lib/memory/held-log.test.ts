/**
 * The record of held facts: a line a hold, stamped, with its reason and
 * origin, and nothing written when nothing was held.
 */

import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { logHeld } from "../../../lib/memory/held-log.ts";

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "held-log-"));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

describe("the held record", () => {
	it("adds a stamped line a hold, after what it held already", async () => {
		const path = join(dir, "held.jsonl");
		await logHeld(
			[{ quest: "Q1", way: "leaving", reason: "talent", fact: 7 }],
			path,
		);
		await logHeld(
			[
				{
					quest: "Q1",
					way: "arriving",
					reason: "reads-others",
					origin: { tool: "slack_search_public", call: "c1" },
				},
			],
			path,
		);

		const lines = readFileSync(path, "utf8")
			.trim()
			.split("\n")
			.map((line) => JSON.parse(line));
		expect(lines.map(({ at: _at, ...rest }) => rest)).toEqual([
			{ quest: "Q1", way: "leaving", reason: "talent", fact: 7 },
			{
				quest: "Q1",
				way: "arriving",
				reason: "reads-others",
				origin: { tool: "slack_search_public", call: "c1" },
			},
		]);
		expect(
			lines.every((line) => !Number.isNaN(Date.parse(line.at))),
			"each line is stamped with when",
		).toBe(true);
	});

	it("answers false rather than throwing when the record can't be written", async () => {
		const path = join(dir, "no-such-folder", "held.jsonl");
		expect(
			await logHeld([{ quest: "Q1", way: "leaving", reason: "talent" }], path),
			"a record that can't be written answers false",
		).toBe(false);
	});

	it("writes nothing when nothing was held", async () => {
		const path = join(dir, "held.jsonl");
		await logHeld([], path);
		expect(existsSync(path), "no record file was written").toBe(false);
	});
});
