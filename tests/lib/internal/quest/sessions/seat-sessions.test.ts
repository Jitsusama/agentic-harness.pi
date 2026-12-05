/**
 * What a room keeps of a quest's sessions beside its README: laid over
 * the README's list as it is read, and split from it as it is written.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	keepSeatSessions,
	readSeatSessions,
	seatKeepsSessions,
	seatSessionsFor,
	seatSessionsPath,
	sessionsRead,
	withSeatSessions,
} from "../../../../../lib/internal/quest/sessions/seat-sessions.ts";
import type { QuestSession } from "../../../../../lib/quest/types.ts";

const HOME: QuestSession = { id: "home", status: "active", cwd: "/home/x" };
const OLD: QuestSession = { id: "old", status: "detached" };
const SEAT: QuestSession = { id: "seat", status: "active", cwd: "/world/t" };

describe("withSeatSessions", () => {
	it("reads the README's list as it is where the machine keeps none", () => {
		expect(withSeatSessions([HOME, OLD], undefined)).toEqual([HOME, OLD]);
	});

	it("appends the machine's own after the README's, in the order kept", () => {
		const other: QuestSession = { id: "seat-2", status: "detached" };
		expect(
			withSeatSessions([HOME], { sessions: [SEAT, other], gone: [] }),
		).toEqual([HOME, SEAT, other]);
	});

	it("reads one the README holds as the machine holds it, in the README's place", () => {
		const detached: QuestSession = { ...HOME, status: "detached" };
		expect(
			withSeatSessions([HOME, OLD], { sessions: [detached], gone: [] }),
		).toEqual([detached, OLD]);
	});

	it("leaves out one the machine took out, though the README still holds it", () => {
		expect(
			withSeatSessions([HOME, OLD], { sessions: [SEAT], gone: ["old"] }),
		).toEqual([HOME, SEAT]);
	});
});

describe("seatSessionsFor", () => {
	it("keeps nothing for a list the README already holds", () => {
		expect(seatSessionsFor([HOME, OLD], [HOME, OLD])).toEqual({
			sessions: [],
			gone: [],
		});
	});

	it("keeps one the README lacks, one it holds otherwise, and names one taken out", () => {
		const detached: QuestSession = { ...HOME, status: "detached" };
		expect(seatSessionsFor([HOME, OLD], [detached, SEAT])).toEqual({
			sessions: [detached, SEAT],
			gone: ["old"],
		});
	});

	it("reads a process whose keys are ordered apart as the one the README holds", () => {
		const process = { hostId: "h", pid: 7, startToken: "t", bootToken: "b" };
		const reordered = { bootToken: "b", startToken: "t", pid: 7, hostId: "h" };
		expect(
			seatSessionsFor(
				[{ id: "s", process }],
				[{ id: "s", process: reordered }],
			),
		).toEqual({ sessions: [], gone: [] });
	});

	it("lays back over the README as the list it was split from", () => {
		const detached: QuestSession = { ...HOME, status: "detached" };
		const next = [detached, SEAT];
		expect(
			withSeatSessions([HOME, OLD], seatSessionsFor([HOME, OLD], next)),
		).toEqual(next);
	});
});

describe("a seat's file", () => {
	let questDir = "";
	beforeEach(() => {
		questDir = mkdtempSync(join(tmpdir(), "seat-sessions-"));
	});
	afterEach(() => {
		rmSync(questDir, { recursive: true, force: true });
	});

	it("is named for its machine, among the quest's attachments", () => {
		expect(seatSessionsPath(questDir, "room-7")).toBe(
			join(questDir, "attachments", "sessions-from-room-7.json"),
		);
	});

	it("reads back what was kept, each session as front matter would read it", () => {
		const process = { hostId: "h", pid: 7, startToken: "t" };
		const kept = { sessions: [{ ...SEAT, process }], gone: ["old"] };
		expect(keepSeatSessions(questDir, kept, "room-7"), "wrote").toBe(true);
		expect(readSeatSessions(questDir, "room-7")).toEqual(kept);
		expect(readSeatSessions(questDir, "room-8")).toBeUndefined();
	});

	it("writes nothing where the file already says it", () => {
		const kept = { sessions: [SEAT], gone: [] };
		keepSeatSessions(questDir, kept, "room-7");
		expect(keepSeatSessions(questDir, kept, "room-7"), "wrote").toBe(false);
	});

	it("makes no file for a quest the machine keeps nothing of", () => {
		expect(
			keepSeatSessions(questDir, { sessions: [], gone: [] }, "room-7"),
			"wrote",
		).toBe(false);
		expect(readSeatSessions(questDir, "room-7")).toBeUndefined();
	});

	it("empties a file whose last session went, rather than leave it saying one", () => {
		keepSeatSessions(questDir, { sessions: [SEAT], gone: [] }, "room-7");
		expect(
			keepSeatSessions(questDir, { sessions: [], gone: [] }, "room-7"),
			"wrote",
		).toBe(true);
		expect(readSeatSessions(questDir, "room-7")).toEqual({
			sessions: [],
			gone: [],
		});
	});

	it.each([
		["text that is no JSON", "{ sessions: ["],
		["a list where a record goes", "[]"],
		[
			"a file past what is read",
			`${JSON.stringify({ sessions: [SEAT], gone: [] })}${" ".repeat(1024 * 1024)}`,
		],
	])("reads %s as a machine that keeps none", (_what, text) => {
		const path = seatSessionsPath(questDir, "room-7");
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, text);
		expect(readSeatSessions(questDir, "room-7")).toBeUndefined();
	});

	it("leaves out an entry that names no session and an id that is no text", () => {
		const path = seatSessionsPath(questDir, "room-7");
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(
			path,
			JSON.stringify({ sessions: [{ cwd: "/x" }, SEAT], gone: [7, "old"] }),
		);
		expect(readSeatSessions(questDir, "room-7")).toEqual({
			sessions: [SEAT],
			gone: ["old"],
		});
	});
});

describe("which machine keeps its sessions beside the README", () => {
	it("is a room, which names its node's worker socket", () => {
		expect(
			seatKeepsSessions({ MYCELIUM_WORKER_SOCKET: "/run/mycelium/w.sock" }),
			"a room",
		).toBe(true);
		expect(seatKeepsSessions({}), "no room").toBe(false);
	});

	it("reads the README's list alone on a machine a person sits at", () => {
		const questDir = mkdtempSync(join(tmpdir(), "seat-sessions-"));
		try {
			keepSeatSessions(questDir, { sessions: [SEAT], gone: [] });
			expect(sessionsRead(questDir, [HOME], {})).toEqual([HOME]);
			expect(
				sessionsRead(questDir, [HOME], {
					MYCELIUM_WORKER_SOCKET: "/run/mycelium/w.sock",
				}),
			).toEqual([HOME, SEAT]);
		} finally {
			rmSync(questDir, { recursive: true, force: true });
		}
	});
});
