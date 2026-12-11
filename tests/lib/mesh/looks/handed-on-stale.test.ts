/**
 * The handing on of a rolled-over session's looks where the listing
 * of the folder is behind what a look's file holds by then: a look
 * that no longer stands is left, and counted neither as handed on nor
 * as one that stays; one that stands still is handed on as its file
 * holds it; and one whose file can't be read stays, counted. The
 * listing is stood in for, since no real one can be made stale between
 * it and the read of the one file.
 */

import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handLooksOn } from "../../../../lib/mesh/looks/handed-on.ts";
import {
	clearLook,
	type Look,
	looksIn,
	openLook,
	pointAt,
} from "../../../../lib/mesh/looks/looks.ts";

// The listing as it was a moment before: what it is given to say, and
// how often it was asked.
const listing = vi.hoisted(() => ({ says: [] as Look[], asked: 0 }));
vi.mock("../../../../lib/mesh/looks/looks.ts", async (importOriginal) => {
	const looks =
		await importOriginal<
			typeof import("../../../../lib/mesh/looks/looks.ts")
		>();
	return {
		...looks,
		standingLooksListed: () => {
			listing.asked += 1;
			return Promise.resolve(listing.says);
		},
	};
});

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "handed-on-stale-"));
	listing.says = [];
	listing.asked = 0;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** The session whose log rolled over, and the one the fresh log is. */
const BEFORE = "01a19000-0000-7000-8000-0000000before";
const AFTER = "01a19111-0000-7000-8000-00000000after";

/** When the log rolled over. */
const ROLLED = Date.parse("2026-12-11T09:30:00.000Z");

/** A look the earlier session points at page `n`, a minute before the roll. */
const point = (n: number): Look =>
	pointAt(
		dir,
		{
			kind: "page",
			target: `https://example.com/${n}`,
			title: `Page ${n}`,
			why: "Worth a read.",
			ask: "Keep it or drop it.",
			choices: ["Keep It", "Drop It"],
		},
		{ session: BEFORE, address: "AAA000" },
		new Date(ROLLED - 60_000),
	);

/** Each look in the folder, by its title, as its session and state. */
const held = (): Record<string, string> =>
	Object.fromEntries(
		looksIn(dir).map((look) => [
			look.title,
			`${look.state} for ${look.session}`,
		]),
	);

describe("a look he cleared after the folder was listed", () => {
	it("is left as he left it and counted as neither, the rest handed on", async () => {
		const cleared = point(1);
		const standing = point(2);
		listing.says = [cleared, standing];
		clearLook(dir, cleared.id);

		const handed = await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(handed).toEqual({ handed: 1, stayed: 0 });
		expect(held()).toEqual({
			"Page 1": `cleared for ${BEFORE}`,
			"Page 2": `waiting for ${AFTER}`,
		});
	});
});

describe("a look he opened after the folder was listed", () => {
	it("is handed on as he left it, opened", async () => {
		const opened = point(1);
		listing.says = [opened];
		openLook(dir, opened.id);

		const handed = await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(handed).toEqual({ handed: 1, stayed: 0 });
		expect(held()).toEqual({ "Page 1": `opened for ${AFTER}` });
	});
});

describe("a look whose file can't be read after the folder was listed", () => {
	it("stays, counted, and the rest are handed on", async () => {
		const unread = point(1);
		const standing = point(2);
		listing.says = [unread, standing];
		// There, and no file to read: a folder under the look's name.
		rmSync(join(dir, `${unread.id}.json`));
		mkdirSync(join(dir, `${unread.id}.json`));

		const handed = await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(handed).toEqual({ handed: 1, stayed: 1 });
		expect(held()).toEqual({ "Page 2": `waiting for ${AFTER}` });
	});
});

describe("a roll that says no time, or a session handed its own", () => {
	it("lists no folder", async () => {
		listing.says = [point(1)];

		await handLooksOn(dir, BEFORE, AFTER, Number.NaN);
		await handLooksOn(dir, BEFORE, BEFORE, ROLLED);

		expect(listing.asked, "how often the folder was listed").toBe(0);
		expect(held()).toEqual({ "Page 1": `waiting for ${BEFORE}` });
	});
});
