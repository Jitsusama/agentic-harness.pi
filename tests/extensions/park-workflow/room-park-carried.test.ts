/**
 * A room's seat that a carry brought: its node would wake it as a bare
 * session id, read from pi's sessions folder itself, and its record
 * lies in a folder of its own beneath, so it is never parked there.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus, type EventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	type Parkable,
	watch,
} from "../../../extensions/park-workflow/watch.ts";
import { START_MISSES } from "../../../lib/internal/reload/laid.ts";
import {
	PARK_NOW_ASK,
	type ParkNowAsk,
	parkSwitch,
} from "../../../lib/internal/session/park.ts";

const SESSION = "01a1af3c-26bc-7b80-990f-37848859ff67";
/** A room whose launcher keeps a seat's conversation across a start. */
const ROOM = {
	MYCELIUM_WORKER_SOCKET: "/run/mycelium/work-worker.sock",
	PI_ROOM_KEEPS_SESSIONS: "1",
};

let folder: string;
/** The folder the seat's log lies in, beneath the one a start reads. */
let lies: string;
let events: EventBus;
let exits: number[];
/** Each ask of its node to name and mark its hold. */
let kept: number;

beforeEach(() => {
	folder = mkdtempSync(join(tmpdir(), "room-park-carried-"));
	lies = join(folder, "--world-trees-a-tree--");
	mkdirSync(lies);
	writeFileSync(join(lies, "session.jsonl"), "");
	events = createEventBus();
	exits = [];
	kept = 0;
});

afterEach(() => {
	rmSync(folder, { recursive: true, force: true });
});

const watching = (env: NodeJS.ProcessEnv) =>
	watch(
		{
			hasUI: true,
			cwd: "/src/agentic-harness.pi",
			isIdle: () => true,
			hasPendingMessages: () => false,
			shutdown: () => {},
			ui: { getEditorText: () => "" },
			sessionManager: {
				getSessionId: () => SESSION,
				getSessionFile: () => join(lies, "session.jsonl"),
			} as unknown as Parkable["sessionManager"],
		},
		events,
		{
			env,
			args: [],
			switchPath: parkSwitch(folder),
			folder,
			startReads: folder,
			now: () => 1_000,
			exitWith: (code) => exits.push(code),
			clock: false,
			say: () => {},
			keepOwn: async () => {
				kept += 1;
				return "its hold here is marked parked and named";
			},
			endOwn: async () => undefined,
		},
	);

/** Ask on the bus, as the mesh's pausing does, answering what came back. */
const ask = (check = false): ParkNowAsk => {
	const asked: ParkNowAsk = { session: SESSION, ...(check ? { check } : {}) };
	events.emit(PARK_NOW_ASK, asked);
	return asked;
};

describe("a room's seat that a carry brought", () => {
	it("is refused a park, whose wake wouldn't find its conversation", () => {
		watching(ROOM);

		expect(ask().why).toBe(START_MISSES);
		expect(ask(true)).toEqual({
			session: SESSION,
			check: true,
			why: START_MISSES,
		});
		expect(kept, "its node was asked nothing").toBe(0);
		expect(exits).toEqual([]);
	});

	it("is not refused for that off a room, where no node wakes it by its id", () => {
		watching({});

		expect(ask().why).not.toBe(START_MISSES);
	});
});
