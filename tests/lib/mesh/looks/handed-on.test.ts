/**
 * A session whose log rolled over into a fresh one carries on under a
 * new id, and the looks it pointed at before stand under the earlier
 * one: they are handed on to the fresh log's session, so it holds them
 * as its own.
 */

import {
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
import { looksAlong } from "../../../../lib/internal/carry/looks-along.ts";
import { ROLLOVER_RECORD } from "../../../../lib/internal/session/rollover.ts";
import { sessionAddress } from "../../../../lib/mesh/address.ts";
import {
	handLooksOn,
	handOn,
	rolledAt,
} from "../../../../lib/mesh/looks/handed-on.ts";
import {
	clearLook,
	type Look,
	type LookKind,
	looksIn,
	openLook,
	pointAt,
	takeBackThread,
	withdrawLook,
} from "../../../../lib/mesh/looks/looks.ts";

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "handed-on-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** The session whose log rolled over, and the one the fresh log is. */
const BEFORE = "01a19000-0000-7000-8000-0000000before";
const AFTER = "01a19111-0000-7000-8000-00000000after";

/** Another session, which neither of them is. */
const OTHER = "01a19222-0000-7000-8000-00000000other";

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

/** A look the earlier session points at `target`, signing as `address`. */
function pointed(
	kind: LookKind,
	target: string,
	address: string,
	thread?: string,
): Look {
	return pointAt(
		dir,
		{
			kind,
			target,
			title: "A question",
			why: "It waits on him.",
			ask: "Answer it.",
			happened: "A question waits on him.",
			matters: "Nothing goes on until he answers.",
			act: "Answer It",
			...(thread === undefined ? {} : { thread }),
		},
		{ session: BEFORE, address },
		new Date(ROLLED - 60_000),
	);
}

/** What a count of looks handed on and left says. */
const counted = (handed: number, stayed = 0) => ({ handed, stayed });

/** The file of look `id`, as it reads. */
const fileOf = (id: string): Record<string, unknown> =>
	JSON.parse(readFileSync(join(dir, `${id}.json`), "utf8"));

/** Each look in the folder, by its title, as the session it names. */
const holders = (): Record<string, string> =>
	Object.fromEntries(looksIn(dir).map((look) => [look.title, look.session]));

describe("the looks a session pointed at before its log rolled over", () => {
	it("are the fresh log's session's, each otherwise as it stood", async () => {
		const waiting = point(1);
		const second = point(2);
		const opened = openLook(dir, second.id) ?? second;

		const handed = await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(handed, "how many it handed on").toEqual(counted(2));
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

		expect(await handLooksOn(dir, BEFORE, AFTER, ROLLED)).toEqual(counted(0));
		expect(holders()).toEqual({ "Page 1": AFTER });
	});

	it("stay as they were where they no longer stand", async () => {
		const look = point(1);
		clearLook(dir, look.id);

		const handed = await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(handed).toEqual(counted(0));
		expect(holders()).toEqual({ "Page 1": BEFORE });
	});

	it("stay as they were beside one that stands and is handed on", async () => {
		const look = point(1);
		clearLook(dir, look.id);
		point(2);

		const handed = await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(handed).toEqual(counted(1));
		expect(holders()).toEqual({ "Page 1": BEFORE, "Page 2": AFTER });
	});

	it("stay, each tried and counted, where none can be written over, and are handed on once they can", async () => {
		point(1);
		point(2);
		// What a whole write stages in, as a file no write can stage in.
		rmSync(join(dir, ".writing"), { recursive: true, force: true });
		writeFileSync(join(dir, ".writing"), "");

		const first = await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(first).toEqual(counted(0, 2));
		expect(holders()).toEqual({ "Page 1": BEFORE, "Page 2": BEFORE });

		rmSync(join(dir, ".writing"));
		expect(await handLooksOn(dir, BEFORE, AFTER, ROLLED)).toEqual(counted(2));
		expect(holders()).toEqual({ "Page 1": AFTER, "Page 2": AFTER });
	});

	it("name the new session where the earlier one signed as itself, and no other address", async () => {
		const own = pointed("page", "https://example.com/own", "00BEFORE");
		expect(own.address, "its own address").toBe(sessionAddress(BEFORE));
		const quests = point(1);

		await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(fileOf(own.id).address).toBe(sessionAddress(AFTER));
		expect(fileOf(quests.id).address, "its quest's stays").toBe("AAA000");
	});

	it("open the new session's window where they opened the earlier one's, and are its to take back so", async () => {
		const look = pointed("terminal", BEFORE, "AAA000");
		const other = pointed("terminal", OTHER, "AAA000");

		await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(fileOf(look.id)).toMatchObject({
			target: AFTER,
			about: { kind: "terminal", target: AFTER, title: "A question" },
		});
		expect(fileOf(other.id).target, "another's window stays").toBe(OTHER);
		expect(
			withdrawLook(dir, { session: AFTER }, "terminal", AFTER),
			"taken back by what it opens",
		).toBe(true);
	});

	it("are the new session's to take back as it carries on past a question it parked", async () => {
		pointed("terminal", BEFORE, "AAA000", "parked question");

		await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(takeBackThread(dir, AFTER, "parked question")).toBe(1);
	});

	// Parking lays its question with no word of what it is about.
	it("are its to take back so where parking laid them, which says no more of them", async () => {
		const parked = pointAt(
			dir,
			{
				kind: "terminal",
				target: BEFORE,
				title: "A question waits for you",
				why: "It parked a question.",
				ask: "Answer it in its window.",
				thread: "parked question",
			},
			{ session: BEFORE, address: "AAA000" },
			new Date(ROLLED - 60_000),
		);

		expect(await handLooksOn(dir, BEFORE, AFTER, ROLLED)).toEqual(counted(1));

		expect(fileOf(parked.id)).toEqual({
			...parked,
			session: AFTER,
			cell: sessionAddress(AFTER),
			target: AFTER,
		});
		expect(takeBackThread(dir, AFTER, "parked question")).toBe(1);
	});

	// A file any session may have written: read as saying no showing.
	it("are handed on though a file says a showing that is no count", async () => {
		const look = point(1);
		writeFileSync(
			join(dir, `${look.id}.json`),
			JSON.stringify({ ...look, raised: 0 }),
		);

		expect(await handLooksOn(dir, BEFORE, AFTER, ROLLED)).toEqual(counted(1));

		expect(fileOf(look.id)).toMatchObject({ session: AFTER, raised: 0 });
	});

	it("leave another session's as it was", async () => {
		point(1);
		point(2, OTHER);

		await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(holders()).toEqual({
			"Page 1": AFTER,
			"Page 2": OTHER,
		});
	});

	it("leave one the earlier session, opened again, pointed at after the roll", async () => {
		point(1, BEFORE, 0);
		point(2, BEFORE, 5);

		const handed = await handLooksOn(dir, BEFORE, AFTER, ROLLED);

		expect(handed).toEqual(counted(1));
		expect(holders(), "that one is still its own").toEqual({
			"Page 1": AFTER,
			"Page 2": BEFORE,
		});
	});

	it("are none where no folder is, the roll says no time or the session is the same", async () => {
		point(1);

		const none = counted(0);
		expect(await handLooksOn(join(dir, "none"), BEFORE, AFTER, ROLLED)).toEqual(
			none,
		);
		expect(await handLooksOn(dir, BEFORE, AFTER, Number.NaN)).toEqual(none);
		expect(await handLooksOn(dir, BEFORE, BEFORE, ROLLED)).toEqual(none);
		expect(holders()).toEqual({ "Page 1": BEFORE });
	});

	// A folder that is there and can't be listed says nothing of its
	// looks: read as none, they would stay behind untold and untried.
	it("are not read as none where the folder is there and can't be listed", async () => {
		const looped = join(dir, "looped");
		symlinkSync(looped, looped);

		await expect(
			handLooksOn(looped, BEFORE, AFTER, ROLLED),
		).rejects.toMatchObject({ code: "ELOOP" });
	});
});

describe("one look handed on", () => {
	it("is written as its file holds it then, whatever was added since it was listed", () => {
		const listed = point(1);
		writeFileSync(
			join(dir, `${listed.id}.json`),
			JSON.stringify({ ...listed, kept: "since it was listed" }),
		);

		expect(handOn(dir, listed, AFTER), "it was written").toBe(true);

		expect(fileOf(listed.id)).toEqual({
			...handedOn(listed),
			kept: "since it was listed",
		});
	});

	it("is left where he cleared it since it was listed, and handed on opened where he opened it", () => {
		const cleared = point(1);
		const opened = point(2);
		clearLook(dir, cleared.id);
		openLook(dir, opened.id);

		expect(handOn(dir, cleared, AFTER), "the cleared one").toBe(false);
		expect(handOn(dir, opened, AFTER), "the opened one").toBe(true);

		expect(fileOf(cleared.id)).toMatchObject({
			session: BEFORE,
			state: "cleared",
		});
		expect(fileOf(opened.id)).toMatchObject({
			session: AFTER,
			state: "opened",
		});
	});

	it.each([
		["state", "opened"],
		["raised", 2],
		["openedAt", "2026-12-11T09:31:00.000Z"],
		["openedAt", { no: "time" }],
		["resolvedAt", "2026-12-11T09:32:00.000Z"],
		["answeredAt", "2026-12-11T09:33:00.000Z"],
	])("is handed on keeping another %s its file says by now", (part, now) => {
		const listed = point(1);
		writeFileSync(
			join(dir, `${listed.id}.json`),
			JSON.stringify({ ...listed, [part]: now }),
		);

		expect(handOn(dir, listed, AFTER), "it was written").toBe(true);

		expect(fileOf(listed.id)).toMatchObject({ session: AFTER, [part]: now });
	});

	/** What a look's file may say of it that is not standing. */
	const ended = ["cleared", "resolved", "expired", "a state no look has"];

	it.each(ended)("is left where its file says it is %s by now", (state) => {
		const listed = point(1);
		writeFileSync(
			join(dir, `${listed.id}.json`),
			JSON.stringify({ ...listed, state }),
		);

		expect(handOn(dir, listed, AFTER), "it was written").toBe(false);

		expect(fileOf(listed.id)).toMatchObject({ session: BEFORE, state });
	});

	it("is left where its file says it was pointed at another time by now", () => {
		const listed = point(1);
		const at = new Date(ROLLED + 60_000).toISOString();
		writeFileSync(
			join(dir, `${listed.id}.json`),
			JSON.stringify({ ...listed, at }),
		);

		expect(handOn(dir, listed, AFTER), "it was written").toBe(false);

		expect(fileOf(listed.id)).toMatchObject({ session: BEFORE, at });
	});

	it("is not taken for gone where its file is there and can't be read", () => {
		const listed = point(1);
		// There, and no file to read: a folder under the look's name.
		rmSync(join(dir, `${listed.id}.json`));
		mkdirSync(join(dir, `${listed.id}.json`));

		expect(() => handOn(dir, listed, AFTER)).toThrow(/EISDIR/);
	});

	it("keeps what it opens where that is no window, though it reads as the session", () => {
		const listed = point(1);
		writeFileSync(
			join(dir, `${listed.id}.json`),
			JSON.stringify({ ...listed, target: BEFORE }),
		);

		expect(handOn(dir, listed, AFTER), "it was written").toBe(true);

		expect(fileOf(listed.id)).toMatchObject({ session: AFTER, target: BEFORE });
	});

	it("keeps what it says it is about where that is not the earlier window", () => {
		const listed = pointed("terminal", BEFORE, "AAA000");
		const about = { kind: "page", target: OTHER, title: "A question" };
		writeFileSync(
			join(dir, `${listed.id}.json`),
			JSON.stringify({ ...listed, about }),
		);

		expect(handOn(dir, listed, AFTER), "it was written").toBe(true);

		expect(fileOf(listed.id)).toMatchObject({ target: AFTER, about });
	});

	it("is left where its file holds another look than it is named for", () => {
		const listed = point(1);
		const another = JSON.stringify({ ...listed, id: "0000000000000000" });
		writeFileSync(join(dir, `${listed.id}.json`), another);

		expect(handOn(dir, listed, AFTER), "it was written").toBe(false);

		expect(readFileSync(join(dir, `${listed.id}.json`), "utf8")).toBe(another);
	});

	it("is left where its file is gone, is no look's, or names another session by now", () => {
		const gone = point(1);
		const torn = point(2);
		const taken = point(3);
		rmSync(join(dir, `${gone.id}.json`));
		const nothing = point(4);
		const list = point(5);
		writeFileSync(join(dir, `${torn.id}.json`), "[1, 2");
		writeFileSync(join(dir, `${nothing.id}.json`), "null");
		writeFileSync(join(dir, `${list.id}.json`), "[1, 2]");
		writeFileSync(
			join(dir, `${taken.id}.json`),
			JSON.stringify({ ...taken, session: OTHER }),
		);

		expect(handOn(dir, gone, AFTER), "the one gone").toBe(false);
		// Torn as it is read again is a write caught half way: it says
		// nothing of the look, which stays to be tried again.
		expect(() => handOn(dir, torn, AFTER), "the torn one").toThrow(SyntaxError);
		expect(handOn(dir, nothing, AFTER), "one that says null").toBe(false);
		expect(handOn(dir, list, AFTER), "one that is a list").toBe(false);
		expect(handOn(dir, taken, AFTER), "the one taken").toBe(false);

		expect(readFileSync(join(dir, `${torn.id}.json`), "utf8")).toBe("[1, 2");
		expect(fileOf(taken.id).session).toBe(OTHER);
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

	it("is the time of the roll its earlier session is read from, the latest well formed", () => {
		const torn = {
			...record("2026-12-11T10:30:00.000Z"),
			data: { parentSession: "/logs/torn.jsonl" },
		};

		expect(rolledAt([...twice, torn], fresh)).toBe(ROLLED);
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
