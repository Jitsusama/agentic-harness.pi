/**
 * A session whose log rolled over into a fresh one carries on under a
 * new id, and the looks it pointed at before stand under the earlier
 * one: they are handed on to the fresh log's session, so it holds them
 * as its own.
 */

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { looksAlong } from "../../../../lib/internal/carry/looks-along.ts";
import { ROLLOVER_RECORD } from "../../../../lib/internal/session/rollover.ts";
import { sessionAddress } from "../../../../lib/mesh/address.ts";
import { handLooksOn, rolledAt } from "../../../../lib/mesh/looks/handed-on.ts";
import {
	clearLook,
	type Look,
	looksIn,
	openLook,
	pointAt,
} from "../../../../lib/mesh/looks/looks.ts";

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "handed-on-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** The session whose log rolled over, and the one the fresh log is. */
const BEFORE = "01a19000-0000-7000-8000-0000000before";
const AFTER = "01a19111-0000-7000-8000-00000000after";

/** When the log rolled over. */
const ROLLED = Date.parse("2026-12-11T09:30:00.000Z");

/** A look `session` points at page `n`, `minutes` from the roll. */
function point(n: number, session = BEFORE, minutes = -n): Look {
	return pointAt(
		dir,
		{
			kind: "page",
			target: `https://example.com/${n}`,
			title: `Page ${n}`,
			why: "Worth a read.",
			ask: "Keep it or drop it.",
			choices: ["Keep It", "Drop It"],
		},
		{ session, address: "AAA000" },
		new Date(ROLLED + minutes * 60_000),
	);
}

/** `look` as the fresh log's session holds it. */
const handedOn = (look: Look): Look => ({
	...look,
	session: AFTER,
	cell: sessionAddress(AFTER),
});

/** Each look in the folder, by its title, as the session it names. */
const holders = (): Record<string, string> =>
	Object.fromEntries(looksIn(dir).map((look) => [look.title, look.session]));

describe("the looks a session pointed at before its log rolled over", () => {
	it("are the fresh log's session's, each otherwise as it stood", async () => {
		const waiting = point(1);
		const second = point(2);
		const opened = openLook(dir, second.id) ?? second;

		const handed = await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(handed, "how many it handed on").toBe(2);
		expect(opened.state).toBe("opened");
		expect(looksIn(dir)).toEqual([handedOn(waiting), handedOn(opened)]);
	});

	it("are then its own for a carry to name", async () => {
		const look = point(1);

		await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(looksAlong(AFTER, dir)).toEqual([handedOn(look)]);
		expect(looksAlong(BEFORE, dir), "and no longer the earlier one's").toBe(
			undefined,
		);
	});

	it("are handed on once, a second start finding none", async () => {
		point(1);
		await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(await handLooksOn(dir, BEFORE, AFTER, ROLLED)).toBe(0);
		expect(holders()).toEqual({ "Page 1": AFTER });
	});

	it("stay as they were where they no longer stand", async () => {
		const look = point(1);
		clearLook(dir, look.id);

		const handed = await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(handed).toBe(0);
		expect(holders()).toEqual({ "Page 1": BEFORE });
	});

	it("stay as they were beside one that stands and is handed on", async () => {
		const look = point(1);
		clearLook(dir, look.id);
		point(2);

		const handed = await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(handed).toBe(1);
		expect(holders()).toEqual({ "Page 1": BEFORE, "Page 2": AFTER });
	});

	it("say so where one can't be written over, which stays as it stood", async () => {
		point(1);
		// What a whole write stages in, as a file no write can stage in.
		rmSync(join(dir, ".writing"), { recursive: true, force: true });
		writeFileSync(join(dir, ".writing"), "");

		await expect(handLooksOn(dir, BEFORE, AFTER, ROLLED)).rejects.toThrow(
			/nothing is staged there/,
		);
		expect(holders()).toEqual({ "Page 1": BEFORE });
	});

	it("leave another session's as it was", async () => {
		point(1);
		point(2, "01a19222-0000-7000-8000-00000000other");

		await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(holders()).toEqual({
			"Page 1": AFTER,
			"Page 2": "01a19222-0000-7000-8000-00000000other",
		});
	});

	it("leave one the earlier session, opened again, pointed at after the roll", async () => {
		point(1, BEFORE, 0);
		point(2, BEFORE, 5);

		const handed = await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(handed).toBe(1);
		expect(holders(), "that one is still its own").toEqual({
			"Page 1": AFTER,
			"Page 2": BEFORE,
		});
	});

	it("are none where no folder is, the roll says no time or the session is the same", async () => {
		point(1);

		expect(await handLooksOn(join(dir, "none"), BEFORE, AFTER, ROLLED)).toBe(0);
		expect(await handLooksOn(dir, BEFORE, AFTER, Number.NaN)).toBe(0);
		expect(await handLooksOn(dir, BEFORE, BEFORE, ROLLED)).toBe(0);
		expect(holders()).toEqual({ "Page 1": BEFORE });
	});
});

describe("when a log rolled over", () => {
	/** The log that rolled over, and the header of the fresh one it wrote. */
	const EARLIER = "/logs/before.jsonl";
	const fresh = { parentSession: EARLIER };

	/** The record a roll of `parentSession` leaves, written at `timestamp`. */
	const record = (timestamp?: string, parentSession = EARLIER) => ({
		type: "custom",
		id: "r1",
		...(timestamp === undefined ? {} : { timestamp }),
		customType: ROLLOVER_RECORD,
		data: { parentSession, parentLeaf: "e0" },
	});

	/** A log that rolled twice, the second time at the roll's time. */
	const twice = [
		record("2026-12-11T08:00:00.000Z", "/logs/first.jsonl"),
		{ type: "message", id: "e1", timestamp: "2026-12-11T09:00:00.000Z" },
		record("2026-12-11T09:30:00.000Z"),
		{ type: "message", id: "e2", timestamp: "2026-12-11T10:00:00.000Z" },
	];

	it("is when its record was written, the latest where it rolled twice", () => {
		expect(rolledAt(twice, fresh)).toBe(ROLLED);
	});

	it("is no time for a log made of the fresh one, which copies its record", () => {
		expect(rolledAt(twice, { parentSession: "/logs/fresh.jsonl" })).toBeNaN();
		expect(
			rolledAt(twice, { parentSession: "/logs/first.jsonl" }),
			"nor for one made of the log an earlier roll wrote",
		).toBeNaN();
	});

	it("is no time where the log says no header, or one naming no log", () => {
		expect(rolledAt(twice, undefined)).toBeNaN();
		expect(rolledAt(twice, null)).toBeNaN();
		expect(rolledAt(twice, {})).toBeNaN();
	});

	it("is no time where the record names no log that rolled, as no header does", () => {
		const unnamed = {
			...record("2026-12-11T09:30:00.000Z"),
			data: { parentLeaf: "e0" },
		};

		expect(rolledAt([unnamed], {})).toBeNaN();
	});

	it("is no time where the branch holds no record, or one that says none", () => {
		const said = { type: "message", id: "e1", timestamp: "2026-12-11" };

		expect(rolledAt([], fresh)).toBeNaN();
		expect(rolledAt([said], fresh)).toBeNaN();
		expect(rolledAt([record()], fresh)).toBeNaN();
		expect(rolledAt([record("not a time")], fresh)).toBeNaN();
	});
});
