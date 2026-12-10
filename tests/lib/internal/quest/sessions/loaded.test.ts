/**
 * Which quest a session has loaded, read off the session registry.
 */

import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	foldersOfSessionsNobodyClosed,
	questLoadedIn,
	sessionsNobodyClosed,
} from "../../../../../lib/internal/quest/sessions/loaded.ts";

/** A registry directory holding the given records by session id. */
async function registry(records: Record<string, unknown>): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), "quest-loaded-"));
	for (const [id, record] of Object.entries(records)) {
		await writeFile(join(dir, `${id}.json`), JSON.stringify(record), "utf8");
	}
	return dir;
}

/** A record the way the quest workflow writes one. */
function record(sessionId: string, quest?: string): Record<string, unknown> {
	return {
		sessionId,
		instanceId: "instance",
		cwd: "/work",
		openedAt: "2026-10-12T00:00:00.000Z",
		...(quest === undefined ? {} : { quest }),
	};
}

describe("the quest a session has loaded", () => {
	it("is the quest its record names", async () => {
		const dir = await registry({ s1: record("s1", "QEST-20261012-9JKNEV") });

		expect(await questLoadedIn("s1", dir)).toBe("QEST-20261012-9JKNEV");
	});

	it("is none once the session has put its quest down", async () => {
		const dir = await registry({ s1: record("s1") });

		expect(await questLoadedIn("s1", dir)).toBeUndefined();
	});

	it("is none for a session the registry never saw", async () => {
		const dir = await registry({});

		expect(await questLoadedIn("s1", dir)).toBeUndefined();
	});

	it("is none for a record that will not parse", async () => {
		const dir = await registry({});
		await writeFile(join(dir, "s1.json"), "{not json", "utf8");

		expect(await questLoadedIn("s1", dir)).toBeUndefined();
	});

	it("never reads outside the registry for an id with a path in it", async () => {
		const dir = await registry({ s1: record("s1", "QEST-1") });

		expect(await questLoadedIn("../s1", join(dir, "sub"))).toBeUndefined();
	});
});

describe("the sessions nobody closed", () => {
	/** A record closed for the given reason. */
	const closed = (sessionId: string, endReason: string) => ({
		...record(sessionId),
		closedAt: "2026-10-27T02:51:46.913Z",
		endReason,
	});

	it("are those still open and those taken away, which restore brings back", async () => {
		// A machine that shuts down signals every session, and one that
		// crashes leaves them to be found dead: neither was anyone's choice.
		const dir = await registry({
			open: record("open"),
			signalled: closed("signalled", "signalled"),
			died: closed("died", "died"),
			quit: closed("quit", "quit"),
			swapped: closed("swapped", "swapped"),
			vanished: closed("vanished", "vanished"),
		});

		expect([...(await sessionsNobodyClosed(dir))].sort()).toEqual([
			"died",
			"open",
			"signalled",
		]);
	});

	it("leave out one lost before the time given, but never one still open", async () => {
		const dir = await registry({
			open: record("open"),
			longLost: closed("longLost", "signalled"),
			justLost: {
				...closed("justLost", "died"),
				closedAt: "2026-10-28T02:51:46.913Z",
			},
		});

		const since = Date.parse("2026-10-28T00:00:00.000Z");
		expect([...(await sessionsNobodyClosed(dir, since))].sort()).toEqual([
			"justLost",
			"open",
		]);
	});

	it("count one parked for as long past the later of its park and the machine's boot", async () => {
		// A boot ends every park's marker, so a parked session reads gone
		// from the mesh until it is woken: its record is the one sign left.
		const dir = await registry({
			parked: closed("parked", "parked"),
			quit: closed("quit", "quit"),
		});
		const since = Date.parse("2026-10-28T00:00:00.000Z");
		const before = Date.parse("2026-10-27T00:00:00.000Z");
		const bootedAfter = () => Date.parse("2026-10-28T06:00:00.000Z");
		const bootedLongAgo = () => Date.parse("2026-10-20T00:00:00.000Z");

		expect(
			[...(await sessionsNobodyClosed(dir, since, bootedAfter))],
			"parked before a boot inside the time given",
		).toEqual(["parked"]);
		expect(
			[...(await sessionsNobodyClosed(dir, before, bootedLongAgo))],
			"parked inside the time given",
		).toEqual(["parked"]);
		expect(
			[...(await sessionsNobodyClosed(dir, since, bootedLongAgo))],
			"parked and booted before the time given",
		).toEqual([]);
		expect(
			[...(await sessionsNobodyClosed(dir, since, () => undefined))],
			"parked before the time given, on a machine that says no boot",
		).toEqual([]);
		expect(
			[...(await sessionsNobodyClosed(dir, before, () => undefined))],
			"parked inside the time given, on a machine that says no boot",
		).toEqual(["parked"]);
	});

	it("leave out a record that will not parse, and a registry that is not there", async () => {
		const dir = await registry({ open: record("open") });
		await writeFile(join(dir, "broken.json"), "{not json", "utf8");

		expect([...(await sessionsNobodyClosed(dir))]).toEqual(["open"]);
		expect((await sessionsNobodyClosed(join(dir, "absent"))).size).toBe(0);
	});

	it("work in the folders their records name, a parked one's included", async () => {
		// A wake takes a parked session up in the folder it left.
		const at = (one: Record<string, unknown>, cwd: string) => ({ ...one, cwd });
		const dir = await registry({
			open: at(record("open"), "/work/open"),
			parked: at(closed("parked", "parked"), "/work/parked"),
			died: at(closed("died", "died"), "/work/died"),
			quit: at(closed("quit", "quit"), "/work/quit"),
		});

		expect(
			(await foldersOfSessionsNobodyClosed(dir)).sort(),
			"the folders sessions may work in again",
		).toEqual(["/work/died", "/work/open", "/work/parked"]);
	});

	// One resumed by its log's file and gone on with in another folder
	// is recorded in its log's folder, which Restore starts it in, and
	// the tree it works in is at the other.
	it("work too in the folder their pi ran in, where their record names another for their log", async () => {
		const dir = await registry({
			open: { ...record("open"), cwd: "/logs/open", ranIn: "/work/open" },
			odd: { ...record("odd"), cwd: "/work/odd", ranIn: 7 },
			quit: { ...closed("quit", "quit"), ranIn: "/work/quit" },
		});

		expect((await foldersOfSessionsNobodyClosed(dir)).sort()).toEqual([
			"/logs/open",
			"/work/odd",
			"/work/open",
		]);
	});
});
