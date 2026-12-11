/**
 * What a sealing quest says of the changes it proposed that still
 * stand open: which, how many, and nothing where none does.
 */

import { chmodSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	keepProposed,
	ownerFolder,
} from "../../../../lib/mesh/looks/own-changes.ts";
import {
	keepStands,
	ownChanges,
} from "../../../../lib/mesh/looks/own-landed.ts";
import {
	MOST_OPEN_NAMED,
	openLeftSaid,
} from "../../../../lib/mesh/looks/own-open.ts";

const QUEST = "QEST-20261201-OPEN01";
const NOON = Date.parse("2026-12-08T12:00:00Z");

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "own-open-"));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

/** A pull request's page in a made-up repository. */
function pull(number: number): string {
	return `https://github.com/acme/widgets/pull/${number}`;
}

/** Keep that the quest proposed `url`, and how it stood when read. */
function proposed(url: string, state?: "open" | "merged" | "closed"): void {
	keepProposed(dir, QUEST, [url]);
	if (state === undefined) return;
	const kept = ownChanges(dir, QUEST).find((one) => one.url === url);
	if (kept === undefined) throw new Error(`${url} is not kept`);
	keepStands(kept, {
		state,
		readAt: NOON,
		...(state === "merged" ? { mergedAt: NOON, onTrunk: true } : {}),
	});
}

describe("what a sealing quest says of its open changes", () => {
	it("says nothing of a quest that proposed nothing", () => {
		expect(openLeftSaid(dir, QUEST)).toBeUndefined();
	});

	it("says nothing where every change it proposed merged or was closed", () => {
		proposed(pull(1), "merged");
		proposed(pull(2), "closed");

		expect(openLeftSaid(dir, QUEST)).toBeUndefined();
	});

	it("names the one that stood open when last read, and what ends it", () => {
		proposed(pull(1), "merged");
		proposed(pull(2), "open");

		expect(openLeftSaid(dir, QUEST)).toBe(
			`1 change it proposed stood open when last read, and nothing closes it with the quest: ${pull(2)}. Close what is abandoned with review_offer close, which ends its branch too.`,
		);
	});

	it("counts one never read on its host among them, since it may be open", () => {
		proposed(pull(3), "open");
		proposed(pull(4));

		expect(openLeftSaid(dir, QUEST)).toBe(
			`2 changes it proposed stood open when last read or were never read, and nothing closes them with the quest: ${pull(3)}, ${pull(4)}. Close what is abandoned with review_offer close, which ends its branch too.`,
		);
	});

	it("names no more than a line holds, and counts the rest", () => {
		const most = MOST_OPEN_NAMED;
		for (let at = 1; at <= most + 3; at += 1) proposed(pull(100 + at), "open");

		const said = openLeftSaid(dir, QUEST) ?? "";

		expect(said).toContain(`${most + 3} changes it proposed stood open`);
		expect(said).toContain(`${pull(100 + most)} and 3 more.`);
		expect(said).not.toContain(pull(100 + most + 1));
	});

	// One who may read anything reads it all the same.
	it.skipIf(process.getuid?.() === 0)(
		"says it is not known where what the quest proposed can't be read",
		() => {
			proposed(pull(5), "open");
			const folder = ownerFolder(dir, QUEST);
			chmodSync(folder, 0o000);
			try {
				expect(openLeftSaid(dir, QUEST)).toBe(
					"What it proposed couldn't be read, so whether a change of its still stands open is not known.",
				);
			} finally {
				chmodSync(folder, 0o700);
			}
		},
	);

	it("says nothing of another quest's open change", () => {
		keepProposed(dir, "QEST-20261201-OTHER1", [pull(9)]);

		expect(openLeftSaid(dir, QUEST)).toBeUndefined();
	});
});
