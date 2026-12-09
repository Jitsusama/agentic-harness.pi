/**
 * A room's seat that a carry brought: its node would wake it as a bare
 * session id, read from pi's sessions folder itself, and its record
 * lies in a folder of its own beneath, so it is never parked there.
 */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus, type EventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	type Parkable,
	type WatchOptions,
	watch,
} from "../../../extensions/park-workflow/watch.ts";
import { sessionFolderOf } from "../../../lib/internal/quest/reopening/carried.ts";
import {
	START_MISSES,
	START_UNREAD,
} from "../../../lib/internal/reload/laid.ts";
import {
	NAMED_PARK_AFTER_MS,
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
	vi.unstubAllEnvs();
	rmSync(folder, { recursive: true, force: true });
});

/** The seat watched on a machine of `env`, its log where `file` says. */
const watching = (
	env: NodeJS.ProcessEnv,
	over: Partial<WatchOptions> = {},
	file: () => string | undefined = () => join(lies, "session.jsonl"),
) =>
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
				getSessionFile: file,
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
			...over,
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

	it("is refused by the idle clock too, where the switch names it", () => {
		writeFileSync(parkSwitch(folder), `${SESSION}\n`);
		let at = 1_000;
		const watched = watching(ROOM, { now: () => at });

		at += NAMED_PARK_AFTER_MS;

		expect(watched.look()).toBe(START_MISSES);
		expect(kept, "its node was asked nothing").toBe(0);
		expect(exits).toEqual([]);
	});

	it("is told from where pi's own sessions folder lies, where no folder is named", () => {
		const agent = join(folder, "agent");
		const arrived = join(agent, "sessions", "--world-trees-a-tree--");
		mkdirSync(arrived, { recursive: true });
		writeFileSync(join(arrived, "session.jsonl"), "");
		vi.stubEnv("PI_CODING_AGENT_DIR", agent);
		watching(ROOM, { startReads: undefined }, () =>
			join(arrived, "session.jsonl"),
		);

		expect(ask().why).toBe(START_MISSES);
		expect(kept, "its node was asked nothing").toBe(0);
	});

	it("is refused where no record of it is named, whose wake nothing could find", () => {
		watching(ROOM, {}, () => undefined);

		expect(ask().why).toBe(START_UNREAD);
		expect(ask(true).why).toBe(START_UNREAD);
		expect(kept, "its node was asked nothing").toBe(0);
		expect(exits).toEqual([]);
	});

	describe("on a room whose launcher begins a wake in the folder it arrived in", () => {
		const BEGINS = { ...ROOM, PI_ROOM_BEGINS_CARRIED: "1" };
		/** The folder a start reads, and its record where a carry laid it. */
		const arrived = () => {
			const reads = realpathSync(folder);
			const tree = join(reads, "a-tree");
			mkdirSync(tree);
			const record = join(sessionFolderOf(reads, tree), "session.jsonl");
			mkdirSync(sessionFolderOf(reads, tree));
			writeFileSync(
				record,
				`${JSON.stringify({ type: "session", id: SESSION, cwd: tree })}\n`,
			);
			return { reads, tree, record };
		};

		it("is parked as any seat is, its wake finding its conversation there", async () => {
			const { reads, tree, record } = arrived();
			const begun: string[] = [];
			const asksBegins = (session: string) => {
				begun.push(session);
				return tree;
			};
			watching(BEGINS, { startReads: reads, asksBegins }, () => record);

			expect(ask(true)).toEqual({ session: SESSION, check: true, ready: true });
			expect(ask().why).toBeUndefined();
			await vi.waitFor(() => expect(kept, "its node was asked").toBe(1));
			expect(
				begun,
				"the launcher's program was asked by its id, once for the looks and afresh as it parked",
			).toEqual([SESSION, SESSION]);
		});

		it("is still refused where the launcher's program names no folder, as an older one that knows no such question", () => {
			const { reads, record } = arrived();
			const asksBegins = () => undefined;
			watching(BEGINS, { startReads: reads, asksBegins }, () => record);

			expect(ask().why).toBe(START_MISSES);
			expect(kept, "its node was asked nothing").toBe(0);
		});

		it("is still refused where the program names no folder as it parks, though a look was answered", () => {
			const { reads, tree, record } = arrived();
			let asked = 0;
			const asksBegins = () => {
				asked += 1;
				return asked === 1 ? tree : undefined;
			};
			watching(BEGINS, { startReads: reads, asksBegins }, () => record);

			expect(ask().why).toBe(START_MISSES);
			expect(kept, "its node was asked nothing").toBe(0);
		});

		it.each([
			["doesn't say so", ROOM],
			["says no", { ...ROOM, PI_ROOM_BEGINS_CARRIED: "0" }],
			["says yes in another word", { ...ROOM, PI_ROOM_BEGINS_CARRIED: "yes" }],
		])("is still refused where its room's launcher %s", (_what, env) => {
			const { reads, tree, record } = arrived();
			let asked = 0;
			const asksBegins = () => {
				asked += 1;
				return tree;
			};
			watching(env, { startReads: reads, asksBegins }, () => record);

			expect(ask().why).toBe(START_MISSES);
			expect(asked, "the launcher's program is asked nothing").toBe(0);
		});
	});

	it("is not refused for that off a room, where no node wakes it by its id", () => {
		watching({});

		expect(ask().why).not.toBe(START_MISSES);
	});
});
